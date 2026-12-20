import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Film,
  Flag,
  RefreshCw,
  Sparkles,
} from "@/components/ui/icons";
import type {
  EntrantInfo,
  QualifyingResultRow,
  RaceDetailResponse,
  RaceSummary,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiTelemetryPayload,
} from "@shared/types";
import { api } from "@/lib/api";
import {
  buildNightFlightData,
  findNextCorner,
  type NightFlightDriverPayloadInput,
} from "@/lib/nightflight-track";
import {
  DEFAULT_NIGHT_FLIGHT_LAYERS,
  SECTOR_NEON_HEX,
  type BuiltCircuit3D,
  type MiniMapCarDot,
  type NightFlightAtmosphere,
  type NightFlightAudioMode,
  type NightFlightCameraMode,
  type NightFlightDriverLap,
  type NightFlightEngineHandle,
  type NightFlightFrameSnapshot,
  type NightFlightLayers,
  type NightFlightMode,
} from "@/lib/nightflight-types";
import {
  parseSessionDriverLaps,
  resolveTeamColor,
  type DriverLapGroup,
  type ParsedDriverLap,
} from "@/lib/telemetry-math";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { NightFlightCanvas } from "@/components/nightflight/NightFlightCanvas";
import { NightFlightHud } from "@/components/nightflight/NightFlightHud";

// ============================================================================
// Constants & Pure Helpers
// ============================================================================

type LoadStage = "geometry" | "telemetry" | "shaders" | "ready";

interface DriverTelemetryCandidate {
  rank: number;
  driverId: string | null;
  driverCode: string;
  driverName: string;
  teamName: string;
  teamColor: string;
  lapNumber: number;
  lapTimeSec: number;
  gapToPoleSec: number;
  s1Sec: number | null;
  s2Sec: number | null;
  s3Sec: number | null;
  compound: string | null;
}

interface ToastState {
  message: string;
  tone: "success" | "info";
}

const CAMERA_CYCLE_ORDER: ReadonlyArray<Exclude<NightFlightCameraMode, "orbit">> = [
  "tcam",
  "cockpit",
  "chase",
  "heli",
];

const LOADING_STEPS: ReadonlyArray<{
  id: Exclude<LoadStage, "ready">;
  label: string;
  sector: 1 | 2 | 3;
}> = [
  { id: "geometry", label: "Syncing Circuit Geometry", sector: 1 },
  { id: "telemetry", label: "Loading Pole Telemetry", sector: 2 },
  { id: "shaders", label: "Compiling WebGL Shaders", sector: 3 },
];

const STAGE_ORDER: Record<LoadStage, number> = {
  geometry: 0,
  telemetry: 1,
  shaders: 2,
  ready: 3,
};

const DEFAULT_VISIBLE_RIVALS_COUNT = 5;
const MAX_TOP_DRIVERS = 10;

function parseModeParam(raw: string | null): NightFlightMode {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "onboard" || normalized === "track") {
    return normalized;
  }
  return "track";
}

function defaultCameraForMode(mode: NightFlightMode): NightFlightCameraMode {
  return mode === "onboard" ? "tcam" : "orbit";
}

function pickBestTelemetrySession(tiSessions: string[] | null | undefined): string {
  const sessions = tiSessions ?? [];
  if (sessions.includes("Qualifying")) return "Qualifying";
  if (sessions.includes("Sprint Qualifying")) return "Sprint Qualifying";
  if (sessions.includes("Sprint Shootout")) return "Sprint Shootout";
  if (sessions.includes("Race")) return "Race";
  if (sessions.includes("Sprint")) return "Sprint";
  if (sessions.length > 0) return sessions[sessions.length - 1];
  return "Qualifying";
}

function isUsableTelemetryPayload(
  payload: TiTelemetryPayload | null | undefined,
): payload is TiTelemetryPayload {
  const tel = payload?.tel;
  if (!tel) return false;
  const xLen = Array.isArray(tel.x) ? tel.x.length : 0;
  const yLen = Array.isArray(tel.y) ? tel.y.length : 0;
  const tLen = Array.isArray(tel.time) ? tel.time.length : 0;
  return Math.min(xLen, yLen, tLen) >= 16;
}

function findMatchingLapForQualiRow(
  group: DriverLapGroup,
  qRow: QualifyingResultRow,
): ParsedDriverLap | null {
  const targetMillis =
    qRow.q3Millis != null && qRow.q3Millis > 0
      ? qRow.q3Millis
      : qRow.bestMillis != null && qRow.bestMillis > 0
        ? qRow.bestMillis
        : null;

  if (targetMillis != null) {
    const targetSec = targetMillis / 1000;
    let bestClean: ParsedDriverLap | null = null;
    let bestCleanDiff = Number.POSITIVE_INFINITY;
    let bestAny: ParsedDriverLap | null = null;
    let bestAnyDiff = Number.POSITIVE_INFINITY;

    for (const lap of group.laps) {
      if (lap.lapNumber <= 0 || lap.lapTimeSec == null || lap.isDeleted) continue;
      const diff = Math.abs(lap.lapTimeSec - targetSec);
      if (diff <= 0.06) {
        if (lap.isCleanFlyingLap && diff < bestCleanDiff) {
          bestClean = lap;
          bestCleanDiff = diff;
        }
        if (diff < bestAnyDiff) {
          bestAny = lap;
          bestAnyDiff = diff;
        }
      }
    }

    if (bestClean) return bestClean;
    if (bestAny) return bestAny;
  }

  return group.fastestLap && group.fastestLap.lapNumber > 0 ? group.fastestLap : null;
}

function extractTop10Candidates(
  raceDetail: RaceDetailResponse,
  lapsBundle: SessionLapsBundleResponse | null,
  sessionName: string,
): DriverTelemetryCandidate[] {
  if (!lapsBundle) return [];

  const groups = parseSessionDriverLaps(lapsBundle);
  if (groups.length === 0) return [];

  const groupByCode = new Map<string, DriverLapGroup>(
    groups.map((g) => [g.driverCode.toUpperCase(), g]),
  );
  const entrantByCode = new Map<string, EntrantInfo>(
    (raceDetail.entrants ?? []).map((e) => [e.driverCode.toUpperCase(), e]),
  );

  const qualiRows: QualifyingResultRow[] =
    sessionName === "Qualifying"
      ? (raceDetail.qualifyingResults ?? [])
      : sessionName === "Sprint Qualifying" || sessionName === "Sprint Shootout"
        ? (raceDetail.sprintQualifyingResults ?? [])
        : [];

  const sortedQuali = qualiRows
    .slice()
    .sort((a, b) => a.positionDisplayOrder - b.positionDisplayOrder);

  const rawCandidates: Array<Omit<DriverTelemetryCandidate, "rank" | "gapToPoleSec">> = [];
  const seenCodes = new Set<string>();

  // 1. Primary ordering from official Qualifying / Sprint Qualifying classification
  for (const qRow of sortedQuali) {
    if (rawCandidates.length >= MAX_TOP_DRIVERS) break;
    const code = qRow.driverCode.trim().toUpperCase();
    if (!code || seenCodes.has(code)) continue;

    const group = groupByCode.get(code);
    if (!group) continue;

    const chosenLap = findMatchingLapForQualiRow(group, qRow);
    if (!chosenLap || chosenLap.lapNumber <= 0) continue;

    const entrant = entrantByCode.get(code);
    const officialSec =
      qRow.q3Millis != null && qRow.q3Millis > 0
        ? qRow.q3Millis / 1000
        : qRow.bestMillis != null && qRow.bestMillis > 0
          ? qRow.bestMillis / 1000
          : null;
    const lapTimeSec =
      chosenLap.lapTimeSec != null && chosenLap.lapTimeSec > 20
        ? chosenLap.lapTimeSec
        : officialSec ?? 85;

    const teamName = qRow.teamName || entrant?.teamName || group.team || "";
    const teamColor = resolveTeamColor(
      teamName,
      qRow.teamColor || entrant?.teamColor || group.teamColor,
    );

    seenCodes.add(code);
    rawCandidates.push({
      driverId: qRow.driverId || entrant?.driverId || null,
      driverCode: code,
      driverName: qRow.driverName || entrant?.fullName || group.fullName || code,
      teamName,
      teamColor,
      lapNumber: chosenLap.lapNumber,
      lapTimeSec,
      s1Sec: chosenLap.s1Sec,
      s2Sec: chosenLap.s2Sec,
      s3Sec: chosenLap.s3Sec,
      compound: chosenLap.compound !== "UNKNOWN" ? chosenLap.compound : null,
    });
  }

  // 2. Fill remaining slots (or full top 10 for Race / un-classified sessions) directly from lapsBundle
  for (const group of groups) {
    if (rawCandidates.length >= MAX_TOP_DRIVERS) break;
    const code = group.driverCode.toUpperCase();
    if (!code || seenCodes.has(code)) continue;

    const fastest = group.fastestLap;
    if (!fastest || fastest.lapNumber <= 0 || fastest.lapTimeSec == null || fastest.lapTimeSec <= 20) {
      continue;
    }

    const entrant = entrantByCode.get(code);
    const teamName = entrant?.teamName || group.team || "";
    const teamColor = resolveTeamColor(teamName, entrant?.teamColor || group.teamColor);

    seenCodes.add(code);
    rawCandidates.push({
      driverId: entrant?.driverId ?? null,
      driverCode: code,
      driverName: entrant?.fullName || group.fullName || code,
      teamName,
      teamColor,
      lapNumber: fastest.lapNumber,
      lapTimeSec: fastest.lapTimeSec,
      s1Sec: fastest.s1Sec,
      s2Sec: fastest.s2Sec,
      s3Sec: fastest.s3Sec,
      compound: fastest.compound !== "UNKNOWN" ? fastest.compound : null,
    });
  }

  if (rawCandidates.length === 0) return [];

  const poleTimeSec = rawCandidates[0].lapTimeSec;
  return rawCandidates.map((c, idx) => ({
    ...c,
    rank: idx + 1,
    gapToPoleSec: idx === 0 ? 0 : Math.max(0, c.lapTimeSec - poleTimeSec),
  }));
}

function createInitialSnapshot(
  circuit: BuiltCircuit3D,
  driverLaps: NightFlightDriverLap[],
  activeDriverCode: string,
  visibleRivalCodes: Set<string>,
  mode: NightFlightMode,
): NightFlightFrameSnapshot {
  const primary =
    driverLaps.find((d) => d.driverCode === activeDriverCode) ?? driverLaps[0] ?? null;
  const firstSample = primary?.samples[0] ?? null;
  const firstFrame = circuit.frames[0] ?? null;

  const carDots: MiniMapCarDot[] = driverLaps
    .filter(
      (d) =>
        d.driverCode === (primary?.driverCode ?? activeDriverCode) ||
        visibleRivalCodes.has(d.driverCode),
    )
    .map((d) => {
      const s = d.samples[0];
      return {
        driverCode: d.driverCode,
        teamColor: d.teamColor,
        progress: s?.progress ?? 0,
        x: s?.x ?? firstFrame?.pos[0] ?? 0,
        z: s?.z ?? firstFrame?.pos[2] ?? 0,
        speedKph: s?.speed ?? firstFrame?.speedHintKph ?? 0,
        isPrimary: d.driverCode === (primary?.driverCode ?? activeDriverCode),
      };
    });

  return {
    mode,
    lapTimeSec: 0,
    totalLapSec: primary?.lapTimeSec ?? 85,
    progress: firstSample?.progress ?? 0,
    speedKph: firstSample?.speed ?? 0,
    throttle: firstSample?.throttle ?? 0,
    brake: firstSample?.brake ?? 0,
    gear: firstSample?.gear ?? 1,
    rpm: firstSample?.rpm ?? 4200,
    drsActive: firstSample?.drs ?? false,
    sector: 1,
    s1TimeSec: null,
    s2TimeSec: null,
    nextCorner: findNextCorner(circuit, firstSample?.progress ?? 0),
    carDots,
  };
}

function formatRaceDateBroadcast(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate.toUpperCase();
  return d
    .toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    })
    .toUpperCase();
}

function formatCircuitLocation(race: RaceSummary | undefined): string {
  if (!race) return "";
  const circuit = race.circuitName?.trim() || "";
  const place = race.placeName?.trim() || "";
  if (circuit && place && !circuit.toLowerCase().includes(place.toLowerCase())) {
    return `${circuit} · ${place}`;
  }
  return circuit || place;
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

// ============================================================================
// Main Page Component
// ============================================================================

export function NightFlight3DPage() {
  const { year: yearParam, round: roundParam } = useParams<{
    year?: string;
    round?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const selectedSeason = useSlipstreamStore((s) => s.selectedSeason);
  const selectedRound = useSlipstreamStore((s) => s.selectedRound);

  // Route & param resolution:
  // - `/:year/race/:round/3d` ALWAYS respects exact `:year` and `:round`.
  // - `/night-flight` defaults to Yas Marina R23 when store is on default 2026 R1.
  const hasExplicitRouteParams = yearParam != null && roundParam != null;
  const parsedYear = Number(yearParam);
  const parsedRound = Number(roundParam);

  const activeYear =
    hasExplicitRouteParams &&
    Number.isInteger(parsedYear) &&
    parsedYear >= 1950 &&
    parsedYear <= 2035
      ? parsedYear
      : selectedSeason || 2026;

  const activeRound =
    hasExplicitRouteParams &&
    Number.isInteger(parsedRound) &&
    parsedRound >= 1 &&
    parsedRound <= 40
      ? parsedRound
      : activeYear === 2026 && (!selectedRound || selectedRound === 1)
        ? 23
        : selectedRound || 23;

  // Sync global store cleanly without season change clobbering round
  useEffect(() => {
    const store = useSlipstreamStore.getState();
    if (store.selectedSeason !== activeYear) {
      store.setSeason(activeYear);
    }
    if (useSlipstreamStore.getState().selectedRound !== activeRound) {
      useSlipstreamStore.getState().setRound(activeRound);
    }
  }, [activeYear, activeRound]);

  // Mode & Camera state (seeded from optional `?mode=track|onboard`)
  const urlModeParam = searchParams.get("mode");
  const initialMode = parseModeParam(urlModeParam);
  const [mode, setMode] = useState<NightFlightMode>(initialMode);
  const [cameraMode, setCameraMode] = useState<NightFlightCameraMode>(() =>
    defaultCameraForMode(initialMode),
  );
  const prevUrlModeRef = useRef<string | null>(urlModeParam);

  const [atmosphere, setAtmosphere] = useState<NightFlightAtmosphere>("midnight");
  const [audioMode, setAudioMode] = useState<NightFlightAudioMode>("off");
  const [layers, setLayers] = useState<NightFlightLayers>(() => ({
    ...DEFAULT_NIGHT_FLIGHT_LAYERS,
  }));
  const [isPaused, setIsPaused] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isRecording, setIsRecording] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Telemetry & Circuit data state
  const [seasonRaces, setSeasonRaces] = useState<RaceSummary[]>([]);
  const [raceDetail, setRaceDetail] = useState<RaceDetailResponse | null>(null);
  const [sessionName, setSessionName] = useState<string>("Qualifying");
  const [circuit, setCircuit] = useState<BuiltCircuit3D | null>(null);
  const [driverLaps, setDriverLaps] = useState<NightFlightDriverLap[]>([]);
  const [activeDriverCode, setActiveDriverCode] = useState<string>("");
  const [visibleRivalCodes, setVisibleRivalCodes] = useState<Set<string>>(() => new Set());
  const [snapshot, setSnapshot] = useState<NightFlightFrameSnapshot | null>(null);

  // Loading, background hydration, error & toast state
  const [loadStage, setLoadStage] = useState<LoadStage>("geometry");
  const [hydratingRivals, setHydratingRivals] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Imperative handles & mutable refs
  const rootRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NightFlightEngineHandle | null>(null);
  const modeRef = useRef<NightFlightMode>(mode);
  modeRef.current = mode;

  const stoppingRecordRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const manuallyHiddenRivalsRef = useRef<Set<string>>(new Set());
  const manuallyShownRivalsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((message: string, tone: ToastState["tone"] = "success") => {
    setToast({ message, tone });
    if (toastTimerRef.current != null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current != null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Respond to external URL `?mode=` changes (e.g., deep links or browser history)
  useEffect(() => {
    if (urlModeParam !== prevUrlModeRef.current) {
      prevUrlModeRef.current = urlModeParam;
      const nextMode = parseModeParam(urlModeParam);
      modeRef.current = nextMode;
      setMode(nextMode);
      setCameraMode(defaultCameraForMode(nextMode));
    }
  }, [urlModeParam]);

  // Keep fullscreen state synchronized with browser Fullscreen API
  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  // Update browser document title cleanly while in Slipstream 3D Studio
  useEffect(() => {
    const prevTitle = document.title;
    const gpName = raceDetail?.race.shortName;
    document.title = gpName
      ? `Slipstream 3D · ${gpName} (${activeYear})`
      : `Slipstream 3D · ${activeYear} R${activeRound}`;
    return () => {
      document.title = prevTitle;
    };
  }, [activeYear, activeRound, raceDetail?.race.shortName]);

  // ==========================================================================
  // Two-Stage Progressive Real Telemetry Loader
  // ==========================================================================

  useEffect(() => {
    let cancelled = false;

    manuallyHiddenRivalsRef.current = new Set();
    manuallyShownRivalsRef.current = new Set();
    setError(null);
    setLoadStage("geometry");
    setHydratingRivals(false);
    setCircuit(null);
    setDriverLaps([]);
    setActiveDriverCode("");
    setVisibleRivalCodes(new Set());
    setSnapshot(null);
    setIsPaused(false);
    setIsRecording(false);

    async function loadNightFlightRound() {
      // 1. Fetch Season Calendar & Race Detail in parallel
      const [racesResult, detailResult] = await Promise.allSettled([
        api.getSeasonRaces(activeYear, false),
        api.getRaceDetail(activeYear, activeRound),
      ]);

      if (cancelled) return;

      if (racesResult.status === "fulfilled") {
        const sorted = racesResult.value.races
          .slice()
          .sort((a, b) => a.round - b.round);
        setSeasonRaces(sorted);
      }

      if (detailResult.status === "rejected") {
        const reason = detailResult.reason;
        setError(
          reason instanceof Error
            ? reason.message
            : `Unable to load ${activeYear} Round ${activeRound} telemetry metadata.`,
        );
        return;
      }

      const detail = detailResult.value;
      setRaceDetail(detail);

      const bestSession = pickBestTelemetrySession(detail.race.tiSessions);
      setSessionName(bestSession);

      // 2. Fetch Session Laps & Circuit Corners in parallel
      let lapsBundle: SessionLapsBundleResponse | null = null;
      let cornersRaw: TiCornersRaw | null = null;

      const hasSessionData =
        (detail.race.tiSessions?.length ?? 0) > 0 || Boolean(detail.race.tiEventName);

      if (hasSessionData) {
        const [lapsRes, cornersRes] = await Promise.allSettled([
          api.getSessionLaps(activeYear, activeRound, bestSession),
          api.getSessionCorners(activeYear, activeRound, bestSession),
        ]);

        if (cancelled) return;

        if (lapsRes.status === "fulfilled") {
          lapsBundle = lapsRes.value;
        }
        if (cornersRes.status === "fulfilled") {
          cornersRaw = cornersRes.value;
        }
      }

      const candidates = extractTop10Candidates(detail, lapsBundle, bestSession);

      // 3. Stage 1 (Doherty Threshold < 1s): Fetch Pole Sitter (P1) immediately
      setLoadStage("telemetry");

      let polePayload: NightFlightDriverPayloadInput | null = null;
      let rivalCandidates: DriverTelemetryCandidate[] = [];

      if (candidates.length > 0) {
        const pole = candidates[0];
        try {
          const telPayload = await api.getLapTelemetry(
            activeYear,
            activeRound,
            bestSession,
            pole.driverCode,
            pole.lapNumber,
          );
          if (cancelled) return;
          if (isUsableTelemetryPayload(telPayload)) {
            polePayload = { ...pole, payload: telPayload };
            rivalCandidates = candidates.slice(1);
          }
        } catch {
          if (cancelled) return;
        }
      }

      // Fast Path: Pole telemetry succeeded -> Build 3D Circuit immediately, hydrate P2-P10 in background!
      if (polePayload) {
        setLoadStage("shaders");

        const stage1 = buildNightFlightData({
          raceDetail: detail,
          lapsBundle,
          cornersRaw,
          driverPayloads: [polePayload],
        });

        const initialActiveCode = stage1.driverLaps[0]?.driverCode ?? polePayload.driverCode;
        const initialVisible = new Set<string>(
          stage1.driverLaps.slice(0, DEFAULT_VISIBLE_RIVALS_COUNT).map((d) => d.driverCode),
        );

        setCircuit(stage1.circuit);
        setDriverLaps(stage1.driverLaps);
        setActiveDriverCode(initialActiveCode);
        setVisibleRivalCodes(initialVisible);
        setSnapshot(
          createInitialSnapshot(
            stage1.circuit,
            stage1.driverLaps,
            initialActiveCode,
            initialVisible,
            modeRef.current,
          ),
        );
        setLoadStage("ready");

        // Stage 2: Seamlessly hydrate P2-P10 in parallel without rebuilding circuit or resetting camera
        if (rivalCandidates.length > 0) {
          setHydratingRivals(true);
          const rivalResults = await Promise.allSettled(
            rivalCandidates.map((c) =>
              api.getLapTelemetry(
                activeYear,
                activeRound,
                bestSession,
                c.driverCode,
                c.lapNumber,
              ),
            ),
          );

          if (cancelled) return;

          const hydratedPayloads: NightFlightDriverPayloadInput[] = [polePayload];
          for (let i = 0; i < rivalCandidates.length; i++) {
            const res = rivalResults[i];
            if (res.status === "fulfilled" && isUsableTelemetryPayload(res.value)) {
              hydratedPayloads.push({
                ...rivalCandidates[i],
                payload: res.value,
              });
            }
          }

          if (hydratedPayloads.length > 1) {
            const stage2 = buildNightFlightData({
              raceDetail: detail,
              lapsBundle,
              cornersRaw,
              driverPayloads: hydratedPayloads,
            });

            if (cancelled) return;

            setDriverLaps(stage2.driverLaps);
            setVisibleRivalCodes(() => {
              const next = new Set<string>();
              const topDefaults = stage2.driverLaps.slice(0, DEFAULT_VISIBLE_RIVALS_COUNT);
              for (const drv of topDefaults) {
                if (!manuallyHiddenRivalsRef.current.has(drv.driverCode)) {
                  next.add(drv.driverCode);
                }
              }
              for (const shownCode of manuallyShownRivalsRef.current) {
                next.add(shownCode);
              }
              return next;
            });
          }

          setHydratingRivals(false);
        }

        return;
      }

      // Fallback Path: P1 failed or no candidates — try P2..P10 in parallel, or build circuit from cornersRaw
      let fallbackPayloads: NightFlightDriverPayloadInput[] = [];
      if (candidates.length > 1) {
        const rest = candidates.slice(1);
        const restResults = await Promise.allSettled(
          rest.map((c) =>
            api.getLapTelemetry(
              activeYear,
              activeRound,
              bestSession,
              c.driverCode,
              c.lapNumber,
            ),
          ),
        );
        if (cancelled) return;

        fallbackPayloads = [];
        for (let i = 0; i < rest.length; i++) {
          const res = restResults[i];
          if (res.status === "fulfilled" && isUsableTelemetryPayload(res.value)) {
            fallbackPayloads.push({ ...rest[i], payload: res.value });
          }
        }
      }

      setLoadStage("shaders");
      const built = buildNightFlightData({
        raceDetail: detail,
        lapsBundle,
        cornersRaw,
        driverPayloads: fallbackPayloads,
      });

      if (cancelled) return;

      const primaryCode = built.driverLaps[0]?.driverCode ?? "";
      const initialVisible = new Set<string>(
        built.driverLaps.slice(0, DEFAULT_VISIBLE_RIVALS_COUNT).map((d) => d.driverCode),
      );

      setCircuit(built.circuit);
      setDriverLaps(built.driverLaps);
      setActiveDriverCode(primaryCode);
      setVisibleRivalCodes(initialVisible);
      setSnapshot(
        createInitialSnapshot(
          built.circuit,
          built.driverLaps,
          primaryCode,
          initialVisible,
          modeRef.current,
        ),
      );
      setLoadStage("ready");
    }

    loadNightFlightRound().catch((err: unknown) => {
      if (cancelled) return;
      setError(
        err instanceof Error ? err.message : "Unexpected error initializing Slipstream 3D Studio.",
      );
    });

    return () => {
      cancelled = true;
    };
  }, [activeYear, activeRound, reloadNonce]);

  // ==========================================================================
  // Navigation & Control Handlers
  // ==========================================================================

  const totalRounds = useMemo(() => {
    if (seasonRaces.length > 0) return seasonRaces.length;
    if (raceDetail?.season.totalRounds && raceDetail.season.totalRounds > 0) {
      return raceDetail.season.totalRounds;
    }
    return Math.max(activeRound, 24);
  }, [seasonRaces.length, raceDetail?.season.totalRounds, activeRound]);

  const { prevRoundTarget, nextRoundTarget } = useMemo(() => {
    if (seasonRaces.length > 0) {
      const idx = seasonRaces.findIndex((r) => r.round === activeRound);
      if (idx !== -1) {
        return {
          prevRoundTarget: idx > 0 ? seasonRaces[idx - 1].round : null,
          nextRoundTarget: idx < seasonRaces.length - 1 ? seasonRaces[idx + 1].round : null,
        };
      }
      const prev = seasonRaces.filter((r) => r.round < activeRound).pop() ?? null;
      const next = seasonRaces.find((r) => r.round > activeRound) ?? null;
      return {
        prevRoundTarget: prev?.round ?? null,
        nextRoundTarget: next?.round ?? null,
      };
    }
    return {
      prevRoundTarget: activeRound > 1 ? activeRound - 1 : null,
      nextRoundTarget: activeRound < totalRounds ? activeRound + 1 : null,
    };
  }, [seasonRaces, activeRound, totalRounds]);

  const navigateToRound = useCallback(
    (targetRound: number) => {
      const modeSuffix = modeRef.current !== "track" ? `?mode=${modeRef.current}` : "";
      navigate(`/${activeYear}/race/${targetRound}/3d${modeSuffix}`);
    },
    [activeYear, navigate],
  );

  const handlePrevRound = useCallback(() => {
    if (prevRoundTarget != null) {
      navigateToRound(prevRoundTarget);
    }
  }, [prevRoundTarget, navigateToRound]);

  const handleNextRound = useCallback(() => {
    if (nextRoundTarget != null) {
      navigateToRound(nextRoundTarget);
    }
  }, [nextRoundTarget, navigateToRound]);

  const handleModeChange = useCallback(
    (nextMode: NightFlightMode, targetCam?: NightFlightCameraMode) => {
      modeRef.current = nextMode;
      setMode(nextMode);
      setCameraMode(targetCam ?? defaultCameraForMode(nextMode));
      prevUrlModeRef.current = nextMode === "track" ? null : nextMode;
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextMode === "track") {
            next.delete("mode");
          } else {
            next.set("mode", nextMode);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleCameraModeChange = useCallback(
    (cam: NightFlightCameraMode) => {
      if (cam === "orbit") {
        if (modeRef.current !== "track") {
          handleModeChange("track", "orbit");
        } else {
          setCameraMode("orbit");
        }
        return;
      }
      if (driverLaps.length === 0) return;
      if (modeRef.current !== "onboard") {
        handleModeChange("onboard", cam);
      } else {
        setCameraMode(cam);
      }
    },
    [driverLaps.length, handleModeChange],
  );

  const handleExit = useCallback(() => {
    if (modeRef.current !== "track") {
      handleModeChange("track");
      return;
    }
    navigate(`/${activeYear}/race/${activeRound}`);
  }, [activeYear, activeRound, handleModeChange, navigate]);

  const handleSelectDriver = useCallback((code: string) => {
    setActiveDriverCode(code);
  }, []);

  const handleToggleRivalCode = useCallback((code: string) => {
    setVisibleRivalCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) {
        next.delete(code);
        manuallyHiddenRivalsRef.current.add(code);
        manuallyShownRivalsRef.current.delete(code);
      } else {
        next.add(code);
        manuallyShownRivalsRef.current.add(code);
        manuallyHiddenRivalsRef.current.delete(code);
      }
      return next;
    });
  }, []);

  const handleToggleLayer = useCallback((key: keyof NightFlightLayers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleTogglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
  }, []);

  const handleTopView = useCallback(() => {
    engineRef.current?.setTopView();
  }, []);

  const handleResetView = useCallback(() => {
    engineRef.current?.resetOrbitView();
  }, []);

  const handleSeekProgress = useCallback((progress: number) => {
    engineRef.current?.seekToProgress(progress);
  }, []);

  const handleJumpCorner = useCallback((delta: -1 | 1) => {
    engineRef.current?.jumpCorner(delta);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const isCurrentlyFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

    if (isCurrentlyFs) {
      if (doc.exitFullscreen) {
        doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitExitFullscreen) {
        doc.webkitExitFullscreen();
      }
      return;
    }

    const el = rootRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;

    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    }
  }, []);

  // Client-side 60fps WebM / MP4 video capture & browser download
  const handleToggleRecording = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;

    if (!isRecording) {
      const started = engine.startRecording();
      if (started) {
        setIsRecording(true);
      } else {
        showToast("Video capture is not supported in this browser.", "info");
      }
      return;
    }

    if (stoppingRecordRef.current) return;
    stoppingRecordRef.current = true;

    try {
      const blob = await engine.stopRecording();
      setIsRecording(false);

      if (blob && blob.size > 0) {
        const mime = (blob.type || "").toLowerCase();
        const ext = mime.includes("mp4") ? "mp4" : "webm";
        const filename = `slipstream-${activeYear}-r${activeRound}-3d.${ext}`;

        const blobUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = blobUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

        showToast("Saved 60fps 3D clip!", "success");
      } else {
        showToast("Recording stopped — no video frames captured.", "info");
      }
    } catch {
      setIsRecording(false);
      showToast("Failed to finalize 3D video clip.", "info");
    } finally {
      stoppingRecordRef.current = false;
    }
  }, [activeYear, activeRound, isRecording, showToast]);

  // ==========================================================================
  // Keyboard Shortcuts
  // ==========================================================================

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableEventTarget(event.target)) return;

      const key = event.key;
      const lower = key.toLowerCase();

      // Escape: exit onboard -> track, or from track -> race weekend
      if (key === "Escape") {
        event.preventDefault();
        handleExit();
        return;
      }

      // Space: pause/resume playback
      if (event.code === "Space" || key === " ") {
        event.preventDefault();
        setIsPaused((prev) => !prev);
        return;
      }

      // ArrowLeft / ArrowRight: jump corners in Onboard mode
      if (key === "ArrowLeft" || key === "ArrowRight") {
        if (mode === "onboard") {
          event.preventDefault();
          engineRef.current?.jumpCorner(key === "ArrowLeft" ? -1 : 1);
        }
        return;
      }

      if (event.repeat) return;

      // C: cycle onboard camera presets (tcam -> cockpit -> chase -> heli)
      if (lower === "c") {
        if (mode === "onboard") {
          event.preventDefault();
          setCameraMode((prev) => {
            const curIdx = CAMERA_CYCLE_ORDER.indexOf(
              prev as Exclude<NightFlightCameraMode, "orbit">,
            );
            return CAMERA_CYCLE_ORDER[(curIdx + 1) % CAMERA_CYCLE_ORDER.length];
          });
        } else if (driverLaps.length > 0) {
          event.preventDefault();
          handleModeChange("onboard", "tcam");
        }
        return;
      }

      // P: toggle Pit Lane layer
      if (lower === "p") {
        event.preventDefault();
        setLayers((prev) => ({ ...prev, pitLane: !prev.pitLane }));
        return;
      }

      // T: Top View in Circuit mode
      if (lower === "t" && mode === "track") {
        event.preventDefault();
        engineRef.current?.setTopView();
        return;
      }

      // R: Reset Orbit View in Circuit mode
      if (lower === "r" && mode === "track") {
        event.preventDefault();
        engineRef.current?.resetOrbitView();
        return;
      }

      // M: toggle Audio ("off" <-> "engine")
      if (lower === "m") {
        event.preventDefault();
        setAudioMode((prev) => (prev === "off" ? "engine" : "off"));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, driverLaps.length, handleExit, handleModeChange]);

  // ==========================================================================
  // Derived HUD Labels
  // ==========================================================================

  const raceName =
    raceDetail?.race.shortName ||
    raceDetail?.race.officialName ||
    `Round ${activeRound}`;
  const raceDateLabel = formatRaceDateBroadcast(raceDetail?.race.date);
  const circuitLocation = formatCircuitLocation(raceDetail?.race);

  const fallbackSnapshot = useMemo<NightFlightFrameSnapshot | null>(() => {
    if (!circuit) return null;
    return createInitialSnapshot(
      circuit,
      driverLaps,
      activeDriverCode,
      visibleRivalCodes,
      mode,
    );
  }, [circuit, driverLaps, activeDriverCode, visibleRivalCodes, mode]);

  const effectiveSnapshot = snapshot ?? fallbackSnapshot;
  const activeStageIndex = STAGE_ORDER[loadStage];
  const latestAvailableRound =
    seasonRaces.length > 0 ? seasonRaces[seasonRaces.length - 1].round : null;

  // ==========================================================================
  // Render: Full-Viewport Slipstream 3D Telemetry Studio
  // ==========================================================================

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 h-dvh w-screen overflow-hidden bg-[#04060b] text-white select-none"
    >
      {/* 1. Telemetry Loading State */}
      {!error && (loadStage !== "ready" || !circuit) && (
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#04060b] px-6">
          {/* Subtle sector atmosphere glows */}
          <div
            className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full blur-[140px] opacity-20"
            style={{ backgroundColor: SECTOR_NEON_HEX[1] }}
          />
          <div
            className="pointer-events-none absolute top-1/3 right-0 h-96 w-96 rounded-full blur-[150px] opacity-15"
            style={{ backgroundColor: SECTOR_NEON_HEX[2] }}
          />
          <div
            className="pointer-events-none absolute -bottom-24 left-1/3 h-80 w-80 rounded-full blur-[140px] opacity-15"
            style={{ backgroundColor: SECTOR_NEON_HEX[3] }}
          />

          {/* Top-left escape link during slow network fetches */}
          <div className="absolute top-5 left-5 z-10">
            <Link
              to={`/${activeYear}/race/${activeRound}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#090c12]/88 px-3.5 py-1.5 font-display text-[11px] font-bold uppercase tracking-[0.15em] text-zinc-200 backdrop-blur-xl transition hover:border-white/28 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#e10600]" />
              <span>Race Weekend</span>
            </Link>
          </div>

          <div className="relative z-10 flex w-full max-w-lg flex-col items-center text-center">
            {/* Tri-Sector Orbital Telemetry Spinner */}
            <div className="relative mb-7 flex h-20 w-20 items-center justify-center">
              <svg
                viewBox="0 0 80 80"
                className="h-20 w-20 animate-spin"
                style={{ animationDuration: "2.4s" }}
                aria-hidden="true"
              >
                <circle
                  cx="40"
                  cy="40"
                  r="33"
                  fill="none"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="3"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="33"
                  fill="none"
                  stroke={SECTOR_NEON_HEX[1]}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray="54 154"
                  strokeDashoffset="0"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="33"
                  fill="none"
                  stroke={SECTOR_NEON_HEX[2]}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray="54 154"
                  strokeDashoffset="-69"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="33"
                  fill="none"
                  stroke={SECTOR_NEON_HEX[3]}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray="54 154"
                  strokeDashoffset="-138"
                />
              </svg>
              <Sparkles className="absolute h-6 w-6 text-white/85 animate-pulse" />
            </div>

            {/* Eyebrow */}
            <div className="mb-2 inline-flex items-center gap-2 rounded-md border border-white/12 bg-[#090c12]/85 px-3 py-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.2em] text-zinc-300">
              <span className="h-1.5 w-1.5 rounded-full bg-[#e10600] animate-pulse shadow-[0_0_10px_#e10600]" />
              <span>
                SLIPSTREAM 3D · {activeYear} ROUND {activeRound}
              </span>
            </div>

            {/* Grand Prix Heading */}
            <h1 className="font-display text-2xl sm:text-4xl font-bold uppercase tracking-tight text-white">
              {raceDetail?.race.shortName || "INITIALIZING TELEMETRY"}
            </h1>
            {circuitLocation && (
              <p className="mt-1.5 font-display text-xs sm:text-sm uppercase tracking-[0.18em] text-zinc-400">
                {circuitLocation}
              </p>
            )}

            {/* Pulsing Sector Progress Steps */}
            <div className="mt-8 w-full rounded-lg border border-white/[0.1] border-t-2 border-t-[#e10600] bg-[#090c12]/88 p-4 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.82)]">
              <div className="flex flex-col gap-2.5">
                {LOADING_STEPS.map((step, idx) => {
                  const isDone = activeStageIndex > idx;
                  const isActive = activeStageIndex === idx;
                  const hex = SECTOR_NEON_HEX[step.sector];

                  return (
                    <div
                      key={step.id}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 transition-all duration-300",
                        isActive
                          ? "border-white/18 bg-white/[0.06]"
                          : isDone
                            ? "border-white/[0.07] bg-white/[0.02]"
                            : "border-transparent bg-transparent opacity-40",
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all",
                            isActive && "animate-pulse",
                          )}
                          style={{
                            borderColor: isDone || isActive ? hex : "rgba(255,255,255,0.2)",
                            backgroundColor: isDone
                              ? `${hex}2e`
                              : isActive
                                ? `${hex}22`
                                : "transparent",
                            boxShadow: isActive ? `0 0 14px ${hex}` : "none",
                          }}
                        >
                          {isDone ? (
                            <Check className="h-3 w-3" style={{ color: hex }} />
                          ) : (
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{
                                backgroundColor: isActive ? hex : "rgba(255,255,255,0.25)",
                              }}
                            />
                          )}
                        </span>

                        <span
                          className={cn(
                            "font-display text-xs sm:text-[13px] font-bold uppercase tracking-[0.14em]",
                            isActive
                              ? "text-white"
                              : isDone
                                ? "text-zinc-300"
                                : "text-zinc-500",
                          )}
                        >
                          {step.label}
                        </span>
                      </div>

                      <span
                        className="font-mono text-[10px] font-bold uppercase tracking-[0.16em]"
                        style={{
                          color: isDone || isActive ? hex : "rgba(255,255,255,0.3)",
                        }}
                      >
                        {isDone ? "SYNCED" : isActive ? `S${step.sector} LIVE` : `S${step.sector}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Error State (Full-Viewport #04060b with Retry + Back Controls) */}
      {error && !circuit && (
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#04060b] px-6">
          <div
            className="pointer-events-none absolute top-1/3 h-80 w-80 rounded-full blur-[140px] opacity-18"
            style={{ backgroundColor: SECTOR_NEON_HEX[1] }}
          />

          <div className="relative z-10 w-full max-w-md rounded-lg border border-red-500/25 border-t-2 border-t-[#e10600] bg-[#090c12]/92 p-6 text-center backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-red-500/40 bg-red-500/15 text-red-400 shadow-[0_0_24px_rgba(239,68,68,0.25)]">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-red-400/90">
              TELEMETRY LINK INTERRUPTED · {activeYear} R{activeRound}
            </p>
            <h1 className="mt-1.5 font-display text-xl sm:text-2xl font-bold uppercase tracking-wide text-white">
              Unable to Load 3D Studio
            </h1>
            <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-zinc-400">
              {error}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 font-display text-xs font-bold uppercase tracking-[0.14em] text-white transition hover:border-white/35 hover:bg-white/18 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Load</span>
              </button>

              {latestAvailableRound != null && latestAvailableRound !== activeRound && (
                <button
                  type="button"
                  onClick={() => navigateToRound(latestAvailableRound)}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#e10600]/55 bg-[#e10600]/20 px-4 py-2 font-display text-xs font-bold uppercase tracking-[0.14em] text-red-100 transition hover:border-[#e10600] hover:bg-[#e10600]/30 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Open Round {latestAvailableRound}</span>
                </button>
              )}

              <Link
                to={`/${activeYear}/race/${activeRound}`}
                className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-4 py-2 font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Race</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* 3. Live WebGL 3D Canvas + Original Slipstream Pit-Wall Studio HUD */}
      {circuit && effectiveSnapshot && (
        <>
          <NightFlightCanvas
            circuit={circuit}
            driverLaps={driverLaps}
            activeDriverCode={activeDriverCode}
            visibleRivalCodes={visibleRivalCodes}
            seasonYear={activeYear}
            mode={mode}
            cameraMode={cameraMode}
            atmosphere={atmosphere}
            audioMode={audioMode}
            layers={layers}
            isPaused={isPaused}
            playbackSpeed={playbackSpeed}
            onSnapshot={setSnapshot}
            onRecordingStateChange={setIsRecording}
            engineRef={engineRef}
          />

          <NightFlightHud
            year={activeYear}
            round={activeRound}
            totalRounds={totalRounds}
            raceName={raceName}
            raceDateLabel={raceDateLabel}
            circuitLocation={circuitLocation}
            sessionName={sessionName}
            circuit={circuit}
            driverLaps={driverLaps}
            activeDriverCode={activeDriverCode}
            onSelectDriver={handleSelectDriver}
            visibleRivalCodes={visibleRivalCodes}
            onToggleRivalCode={handleToggleRivalCode}
            mode={mode}
            onModeChange={handleModeChange}
            cameraMode={cameraMode}
            onCameraModeChange={handleCameraModeChange}
            atmosphere={atmosphere}
            onAtmosphereChange={setAtmosphere}
            audioMode={audioMode}
            onAudioModeChange={setAudioMode}
            layers={layers}
            onToggleLayer={handleToggleLayer}
            isPaused={isPaused}
            onTogglePause={handleTogglePause}
            playbackSpeed={playbackSpeed}
            onPlaybackSpeedChange={setPlaybackSpeed}
            isRecording={isRecording}
            onToggleRecording={handleToggleRecording}
            snapshot={effectiveSnapshot}
            onPrevRound={handlePrevRound}
            onNextRound={handleNextRound}
            canPrevRound={prevRoundTarget != null}
            canNextRound={nextRoundTarget != null}
            onTopView={handleTopView}
            onResetView={handleResetView}
            onSeekProgress={handleSeekProgress}
            onJumpCorner={handleJumpCorner}
            onToggleFullscreen={handleToggleFullscreen}
            isFullscreen={isFullscreen}
            onExit={handleExit}
          />

          {/* Subtle non-blocking background rival hydration pill (positioned cleanly below Zone A) */}
          {hydratingRivals && (
            <div className="pointer-events-none fixed top-[60px] left-1/2 z-30 hidden -translate-x-1/2 items-center gap-2 rounded-md border border-sky-400/25 bg-[#090c12]/88 px-3 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-sky-200/90 backdrop-blur-xl sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse shadow-[0_0_8px_#38bdf8]" />
              <span>Hydrating Top 10 Rivals</span>
            </div>
          )}

          {/* Subtle Circuit Diorama notice when an un-run/legacy race has no car telemetry yet */}
          {!hydratingRivals && driverLaps.length === 0 && (
            <div className="pointer-events-none fixed top-[60px] left-1/2 z-30 hidden -translate-x-1/2 items-center gap-2 rounded-md border border-amber-400/30 bg-[#090c12]/88 px-3.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.15em] text-amber-200/90 backdrop-blur-xl md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
              <span>Circuit Overview · No Session Telemetry Yet</span>
            </div>
          )}
        </>
      )}

      {/* 4. Crisp Toast Notification (60fps Video Download Confirmation) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "pointer-events-none fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg border px-4 py-2 font-display text-xs font-bold uppercase tracking-[0.14em] backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.78)] transition-all",
            toast.tone === "success"
              ? "border-emerald-400/45 bg-[#06110e]/92 text-emerald-200"
              : "border-white/20 bg-[#090c12]/92 text-zinc-100",
          )}
        >
          {toast.tone === "success" ? (
            <Film className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-[#e10600]" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default NightFlight3DPage;
