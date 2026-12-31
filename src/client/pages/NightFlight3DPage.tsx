import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { createStore } from "zustand";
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
  CircuitSeasonRaceOption,
  EntrantInfo,
  QualifyingResultRow,
  RaceDetailResponse,
  RaceSummary,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiTelemetryPayload,
} from "@shared/types";
import { hasLapData } from "@shared/f1-constants";
import { api } from "@/lib/api";
import {
  buildLapOnCircuit,
  buildNightFlightData,
  extractSurname,
  type NightFlightDriverPayloadInput,
} from "@/lib/nightflight-track";
import {
  LINEUP_WORD, cameraParam, fitLapToCircuit, lapKey, orderSeasons, parseCameraParam, parseDriverParam, parseVsParam,
} from "@/lib/nightflight-duel";
import { lightFor } from "@/lib/nightflight-light";
import type { BrakingPoint } from "@/lib/nightflight-brake";
import { buildCircuitTour } from "@/lib/nightflight-tour";
import { prefersReducedMotion } from "@/lib/motion";
import { QUALITY_LADDER, afterStep, newQualityBudget, pushFrameGap, RENDER_QUALITY, type QualityBudget, type RenderQuality } from "@/lib/nightflight-quality";
import {
  DEFAULT_NIGHT_FLIGHT_LAYERS,
  SECTOR_NEON_HEX,
  type BuiltCircuit3D,
  type NightFlightAudioMode,
  type NightFlightCameraMode,
  type NightFlightDriverLap,
  type NightFlightEngineHandle,
  type NightFlightFrameSnapshot,
  type NightFlightLapEntry,
  type NightFlightLayers,
  type NightFlightLineup,
} from "@/lib/nightflight-types";
import {
  assignDistinctDriverColors,
  parseSessionDriverLaps,
  resolveTeamColor,
  type DriverLapGroup,
  type ParsedDriverLap,
} from "@/lib/telemetry-math";
import { formatNumber, t, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** Text for code outside components (loaders, toasts), in the language chosen right now. */
const tl = (key: MessageKey, vars?: Record<string, string | number>) => t(key, useSlipstreamStore.getState().language, vars);
import { isResultVisible } from "@/lib/spoiler-free";
import { NightFlightCanvas } from "@/components/nightflight/NightFlightCanvas";
import { NightFlightHud, type SnapshotStore } from "@/components/nightflight/NightFlightHud";
import { NightFlightTour } from "@/components/nightflight/NightFlightTour";

// ============================================================================
// Constants & Pure Helpers
// ============================================================================

type LoadStage = "circuit" | "car" | "track" | "frame" | "ready";

/** A round that is ready to drive: its track, its classified laps, and every lap loaded so far. */
interface Scene {
  circuitId: string;
  circuit: BuiltCircuit3D;
  poleLap: NightFlightDriverLap | null;
  entries: NightFlightLapEntry[];
  laps: Map<string, Promise<LapResult>>;
}

/** A lap that can be shown, or the plain sentence that says why not. */
type LapResult = { lap: NightFlightDriverLap; problem?: undefined } | { lap: null; problem: string };

interface Opponents {
  lineup: NightFlightLineup;
  laps: NightFlightDriverLap[];
  note: string | null;
  isLoading: boolean;
}

const NO_OPPONENTS: Opponents = { lineup: "solo", laps: [], note: null, isLoading: false };

interface ToastState {
  message: string;
  tone: "success" | "info";
}

const CAMERA_CYCLE_ORDER: ReadonlyArray<Exclude<NightFlightCameraMode, "orbit">> = [
  "chase",
  "tcam",
  "cockpit",
  "heli",
];

// Order matters: the track is drawn from the pole lap, so the car and telemetry come before the track
const LOADING_STEPS: ReadonlyArray<{
  id: Exclude<LoadStage, "ready">;
  label: MessageKey;
  sector: 1 | 2 | 3;
}> = [
  { id: "circuit", label: "hud.page.load.circuit", sector: 1 },
  { id: "car", label: "hud.page.load.car", sector: 2 },
  { id: "track", label: "hud.page.load.track", sector: 3 },
  { id: "frame", label: "hud.page.load.frame", sector: 1 },
];

const STAGE_ORDER: Record<LoadStage, number> = {
  circuit: 0,
  car: 1,
  track: 2,
  frame: 3,
  ready: 4,
};

const TOP_COUNT = 10;
const RUN_UP_TIMEOUT_MS = 4000;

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

/** Race number as the API gives it; null when missing, never a made-up value. */
function numberText(v: number | string | null | undefined): string | null {
  const s = v == null ? "" : String(v).trim();
  return s === "" ? null : s;
}

function extractLapEntries(
  raceDetail: RaceDetailResponse,
  lapsBundle: SessionLapsBundleResponse | null,
  sessionName: string,
): NightFlightLapEntry[] {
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

  const rawCandidates: Array<Omit<NightFlightLapEntry, "key" | "season" | "round" | "session" | "rank" | "gapToPoleSec" | "surname">> = [];
  const seenCodes = new Set<string>();

  // 1. Primary ordering from official Qualifying / Sprint Qualifying classification
  for (const qRow of sortedQuali) {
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
      driverNumber: numberText(qRow.driverNumber ?? entrant?.driverNumber ?? group.driverNumber),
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

  // 2. Add whoever the classification misses (everyone in Race / un-classified sessions) directly from lapsBundle
  for (const group of groups) {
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
      driverNumber: numberText(entrant?.driverNumber ?? group.driverNumber),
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
  const season = raceDetail.season.year;
  return rawCandidates.map((c, idx) => ({
    ...c,
    key: lapKey(season, c.driverCode),
    surname: extractSurname(c.driverName, c.driverCode),
    season,
    round: raceDetail.race.round,
    session: sessionName,
    rank: idx + 1,
    gapToPoleSec: idx === 0 ? 0 : Math.max(0, c.lapTimeSec - poleTimeSec),
  }));
}

/** The lap's telemetry, and for a flying lap the one before it, whose end is the run-up to the line. */
async function fetchLap(entry: NightFlightLapEntry): Promise<NightFlightDriverPayloadInput | null> {
  const get = (lapNumber: number) =>
    api.getLapTelemetry(entry.season, entry.round, entry.session, entry.driverCode, lapNumber).catch(() => null);
  const hasRunUp = entry.lapNumber > 1 && /Qualifying|Shootout/.test(entry.session);
  const [payload, previousLap] = await Promise.all([
    get(entry.lapNumber),
    // A nicety: a slow one must not hold up the lap itself
    hasRunUp ? Promise.race([get(entry.lapNumber - 1), new Promise<null>((r) => setTimeout(r, RUN_UP_TIMEOUT_MS, null))]) : null,
  ]);
  return isUsableTelemetryPayload(payload)
    ? { ...entry, payload, previousLap: isUsableTelemetryPayload(previousLap) ? previousLap : null }
    : null;
}

async function loadLap(scene: Scene, entry: NightFlightLapEntry, pageSeason: number): Promise<LapResult> {
  const cached = scene.laps.get(entry.key);
  if (cached) return cached;
  const load = fetchLap(entry).then((input): LapResult => {
    if (!input) {
      scene.laps.delete(entry.key); // Worth another try later
      return { lap: null, problem: tl("hud.page.noLapTel", { name: entry.driverName, year: entry.season }) };
    }
    if (entry.season === pageSeason) return { lap: buildLapOnCircuit(input, scene.circuit, scene.poleLap) };
    const fit = fitLapToCircuit(input.payload.tel, scene.circuit);
    if (fit.verdict === "layout") {
      return { lap: null, problem: tl("hud.page.layout", { year: entry.season, page: pageSeason }) };
    }
    if (fit.verdict === "gaps") return { lap: null, problem: tl("hud.page.gaps", { year: entry.season }) };
    return { lap: buildLapOnCircuit(input, scene.circuit, scene.poleLap, fit) };
  });
  scene.laps.set(entry.key, load);
  return load;
}

/** Everyone's best qualifying lap in another season's race at this circuit; the API layer caches both requests. */
async function loadSeasonEntries(race: CircuitSeasonRaceOption): Promise<NightFlightLapEntry[]> {
  const [detail, laps] = await Promise.all([
    api.getRaceDetail(race.seasonYear, race.round),
    api.getSessionLaps(race.seasonYear, race.round, "Qualifying"),
  ]);
  return extractLapEntries(detail, laps, "Qualifying");
}

const isWet = (lap: NightFlightLapEntry) => lap.compound === "INTERMEDIATE" || lap.compound === "WET";

function wetNote(laps: NightFlightLapEntry[]): string | null {
  const wet = [...new Set(laps.filter(isWet).map((l) => l.season))].sort((a, b) => b - a);
  return wet.length > 0 ? tl(wet.length > 1 ? "hud.page.wetMany" : "hud.page.wetOne", { years: wet.join(` ${tl("hud.page.and")} `) }) : null;
}

const EMPTY_SNAPSHOT: NightFlightFrameSnapshot = {
  lapTimeSec: 0, totalLapSec: 90, runUpSec: 0, progress: 0, speedKph: 0, throttle: 0, brake: 0, gear: 0, rpm: 0,
  drsActive: false, sector: 1, s1TimeSec: null, s2TimeSec: null, nextCorner: null, carDots: [], rival: null,
};

/** The driver one place ahead on the grid; for pole, whoever came second. */
function neighbourOf<T extends { key: string }>(entries: T[], key: string): T | null {
  const i = entries.findIndex((l) => l.key === key);
  return entries[i > 0 ? i - 1 : 1] ?? null;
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

  const locale = useSlipstreamStore((s) => s.language);
  const selectedSeason = useSlipstreamStore((s) => s.selectedSeason);
  const selectedRound = useSlipstreamStore((s) => s.selectedRound);
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const revealedRounds = useSlipstreamStore((s) => s.revealedRounds);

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

  // Camera, driver and opponents live in the URL, so any view can be shared
  const cameraChoice = parseCameraParam(searchParams.get("mode"));
  const wantedDriver = parseDriverParam(searchParams.get("driver"));
  const { lineup, season: vsSeason, code: vsCode } = useMemo(
    () => parseVsParam(searchParams.get("vs"), activeYear), [searchParams, activeYear],
  );
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;
  const updateParams = useCallback((patch: Partial<Record<"mode" | "driver" | "vs", string | null>>) => {
    setSearchParamsRef.current((prev) => {
      const next = new URLSearchParams(prev);
      for (const [name, value] of Object.entries(patch)) {
        if (value == null) next.delete(name);
        else next.set(name, value);
      }
      return next;
    }, { replace: true });
  }, []);

  const [audioMode, setAudioMode] = useState<NightFlightAudioMode>("off");
  const [layers, setLayers] = useState<NightFlightLayers>(() => ({
    ...DEFAULT_NIGHT_FLIGHT_LAYERS,
  }));
  // Opens paused: the lap starts only when the rider presses play
  const [isPaused, setIsPaused] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [seasonYears, setSeasonYears] = useState<number[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Telemetry & Circuit data state
  const [seasonRaces, setSeasonRaces] = useState<RaceSummary[]>([]);
  const [raceDetail, setRaceDetail] = useState<RaceDetailResponse | null>(null);
  // The race's own light; the circuit decides it, so the viewer cannot pick another.
  const atmosphere = lightFor(raceDetail?.race.circuitId ?? "");
  const [sessionName, setSessionName] = useState<string>("Qualifying");
  const [scene, setScene] = useState<Scene | null>(null);
  const [activeLap, setActiveLap] = useState<NightFlightDriverLap | null>(null);
  const [opponents, setOpponents] = useState<Opponents>(NO_OPPONENTS);
  const [circuitRaces, setCircuitRaces] = useState<CircuitSeasonRaceOption[]>([]);
  const [rivalSeasonEntries, setRivalSeasonEntries] = useState<NightFlightLapEntry[]>([]);
  const circuit = scene?.circuit ?? null;
  // Without a car to follow only the overview makes sense
  const cameraMode: NightFlightCameraMode = activeLap ? cameraChoice : "orbit";
  // Guided tour of three corners on the overview; it ends when the circuit or the camera changes
  // Each stop carries where the lap on screen first brakes for its corner (null when that lap cannot say); the brake challenge uses it too
  const tourStops = useMemo(
    () => (circuit ? buildCircuitTour(circuit, raceDetail?.race.circuitId ?? "", activeLap?.samples ?? null) : []),
    [circuit, raceDetail, activeLap],
  );
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  useEffect(() => { setTourIndex(null); }, [circuit]);
  useEffect(() => { if (cameraMode !== "orbit") setTourIndex(null); }, [cameraMode]);
  const tourStop = tourIndex != null ? tourStops[tourIndex] ?? null : null;
  const brakePoint = tourStop?.brakingPoint ?? null;
  const [snapshotStore] = useState<SnapshotStore>(() => createStore(() => EMPTY_SNAPSHOT));

  // Loading, error & toast state
  const [loadStage, setLoadStage] = useState<LoadStage>("circuit");
  // A lost GPU context: the page shows Retry / Back to 2D map over the kept canvas; Retry or a restore remounts the canvas at the same lap
  const [glLost, setGlLost] = useState(false);
  const [canvasEpoch, setCanvasEpoch] = useState(0);
  const [resumeAtSec, setResumeAtSec] = useState<number | undefined>(undefined);
  const onContextLost = useCallback((lapTimeSec: number) => { setResumeAtSec(lapTimeSec); setGlLost(true); }, []);
  const recoverCanvas = useCallback(() => { setGlLost(false); setCanvasEpoch((n) => n + 1); }, []);
  // Quality is fixed when the canvas is made, so a change remounts it at the lap on screen (the HUD snapshot has it)
  const renderQuality = useSlipstreamStore((s) => s.renderQuality);
  const setRenderQuality = useSlipstreamStore((s) => s.setRenderQuality);
  // Automatic step-down: a cap below the chosen preset while frames are slow. The saved preference is never written.
  const [autoQuality, setAutoQuality] = useState<RenderQuality | null>(null);
  const autoRef = useRef<RenderQuality | null>(null);
  const budgetRef = useRef<QualityBudget>(newQualityBudget());
  const chosenRef = useRef(renderQuality);
  chosenRef.current = renderQuality;
  const effectiveQuality = autoQuality ?? renderQuality;
  const changeQuality = useCallback((quality: RenderQuality) => {
    if (quality === renderQuality) return;
    setResumeAtSec(snapshotStore.getState().lapTimeSec);
    setRenderQuality(quality);
    // A manual choice ends any automatic cap and starts a fresh measurement
    autoRef.current = null; budgetRef.current = newQualityBudget(); setAutoQuality(null);
    setCanvasEpoch((n) => n + 1);
  }, [renderQuality, setRenderQuality, snapshotStore]);
  // Reported by the canvas once its track is built, once a picture is drawn, and when an asset fails
  const onTrackReady = useCallback(() => setLoadStage("frame"), []);
  const onFirstFrame = useCallback(() => setLoadStage("ready"), []);
  const onAssetError = useCallback((message: string) => setError(message), []);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Imperative handles & mutable refs
  const rootRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NightFlightEngineHandle | null>(null);
  const wantedDriverRef = useRef<string | null>(null);
  wantedDriverRef.current = wantedDriver ?? (lineup === "seasons" ? vsCode : null);

  const stoppingRecordRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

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

  // Called every frame while the picture moves. A window over budget steps the cap down one preset, a calm one steps it back up.
  const onFrameGap = useCallback((gapMs: number) => {
    const step = pushFrameGap(budgetRef.current, gapMs);
    if (!step) return;
    const top = QUALITY_LADDER.indexOf(chosenRef.current);
    const next = QUALITY_LADDER.indexOf(autoRef.current ?? chosenRef.current) + (step === "down" ? -1 : 1);
    if (next < 0 || next > top) return;
    budgetRef.current = afterStep(budgetRef.current, step);
    autoRef.current = next === top ? null : QUALITY_LADDER[next];
    setAutoQuality(autoRef.current);
    setResumeAtSec(snapshotStore.getState().lapTimeSec);
    setCanvasEpoch((n) => n + 1);
    const label = tl(`hud.quality.${QUALITY_LADDER[next]}`);
    showToast(step === "down"
      ? tl("hud.page.qualityDown", { label, chosen: tl(`hud.quality.${chosenRef.current}`) })
      : tl("hud.page.qualityUp", { label }), "info");
  }, [showToast, snapshotStore]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current != null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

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
  // Loader: the track from the pole lap, and the first car to show
  // ==========================================================================

  useEffect(() => {
    let cancelled = false;

    setError(null);
    setGlLost(false);
    setResumeAtSec(undefined);
    setLoadStage("circuit");
    setScene(null);
    setActiveLap(null);
    setOpponents(NO_OPPONENTS);
    setCircuitRaces([]);
    snapshotStore.setState(EMPTY_SNAPSHOT);
    setIsPaused(true);
    setIsRecording(false);

    if (!hasLapData(activeYear)) {
      setError(tl("hud.page.since2018"));
      return;
    }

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
            : tl("hud.page.metaFail", { year: activeYear, round: activeRound }),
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

      const entries = extractLapEntries(detail, lapsBundle, bestSession);

      // 3. The pole lap draws the track (or the next best one with telemetry); fetch the wanted driver along with it
      setLoadStage("car");
      const wanted = entries.find((e) => e.driverCode === wantedDriverRef.current);
      const wantedInput = wanted ? fetchLap(wanted) : null;
      let pole: NightFlightDriverPayloadInput | null = null;
      for (const entry of entries.slice(0, TOP_COUNT)) {
        pole = await (entry === wanted ? wantedInput : fetchLap(entry));
        if (cancelled) return;
        if (pole) break;
      }
      await wantedInput;
      if (cancelled) return;

      setLoadStage("track");
      const built = buildNightFlightData({ raceDetail: detail, lapsBundle, cornersRaw, pole });
      const next: Scene = { ...built, circuitId: detail.race.circuitId, entries, laps: new Map() };
      if (built.poleLap) next.laps.set(built.poleLap.key, Promise.resolve({ lap: built.poleLap }));
      const first = wanted && built.poleLap ? await loadLap(next, wanted, activeYear) : null;
      if (cancelled) return;
      setScene(next);
      setActiveLap(first?.lap ?? built.poleLap);
      // The canvas moves on from here: onTrackReady, then onFirstFrame ends the loading
    }

    loadNightFlightRound().catch((err: unknown) => {
      if (cancelled) return;
      setError(
        err instanceof Error ? err.message : tl("hud.page.initFail"),
      );
    });

    return () => {
      cancelled = true;
    };
  }, [activeYear, activeRound, reloadNonce, snapshotStore]);

  // The selected driver: the shown car stays until the wanted lap has arrived
  const activeEntry = useMemo(() => {
    const code = wantedDriver ?? (lineup === "seasons" ? vsCode : null);
    return scene?.entries.find((e) => e.driverCode === code) ?? scene?.poleLap ?? null;
  }, [scene, wantedDriver, lineup, vsCode]);
  useEffect(() => {
    if (!scene?.poleLap || !activeEntry) return;
    let cancelled = false;
    void loadLap(scene, activeEntry, activeYear).then((result) => {
      if (cancelled) return;
      if (result.lap) { setActiveLap(result.lap); return; }
      showToast(result.problem, "info");
      updateParams({ driver: activeLap?.driverCode ?? null });
    });
    return () => { cancelled = true; };
    // activeLap is only the car to fall back to, a change of it needs no new load
  }, [scene, activeEntry, activeYear]);

  // The other cars: each lineup loads only the laps it puts on track
  useEffect(() => {
    if (!scene || !activeLap || lineup === "solo") { setOpponents(NO_OPPONENTS); return; }
    let cancelled = false;
    const show = (laps: NightFlightDriverLap[], ...notes: Array<string | false | null | undefined>) => {
      if (!cancelled) setOpponents({ lineup, laps, note: notes.filter(Boolean).join(" ") || null, isLoading: false });
    };
    const load = (entry: NightFlightLapEntry) => loadLap(scene, entry, activeYear);
    const isActive = (e: NightFlightLapEntry) => e.key === activeLap.key;

    async function loadOpponents(scene: Scene, activeLap: NightFlightDriverLap) {
      if (lineup === "all") {
        const results = await Promise.all(scene.entries.slice(0, TOP_COUNT).filter((e) => !isActive(e)).map(load));
        return show(results.flatMap((r) => r.lap ?? []));
      }
      if (lineup === "battle" || lineup === "teammates") {
        const others = scene.entries.filter((e) => !isActive(e));
        const entry = lineup === "teammates"
          ? others.find((e) => e.teamName === activeLap.teamName)
          : others.find((e) => e.driverCode === vsCode) ?? neighbourOf(scene.entries, activeLap.key);
        if (!entry) return show([], lineup === "teammates" ? tl("hud.page.noTeammateLap", { name: activeLap.driverName }) : tl("hud.page.noOtherLap"));
        const { lap, problem } = await load(entry);
        return show(lap ? [lap] : [], problem);
      }

      if (activeLap.session !== "Qualifying") return show([], tl("hud.page.needQuali"));
      const { races } = await api.getCircuitRaces(scene.circuitId);
      const seasons = orderSeasons(races.filter((r) => r.tiSessions.includes("Qualifying")), activeYear);
      if (cancelled) return;
      setCircuitRaces(seasons);

      if (lineup === "poles") {
        const results = await Promise.all(seasons.map(async (race) => {
          const [pole] = await loadSeasonEntries(race).catch(() => []);
          return { season: race.seasonYear, lap: pole ? (await load(pole)).lap : null };
        }));
        const laps = results.flatMap((r) => r.lap ?? []).sort((a, b) => b.season - a.season);
        const missing = results.filter((r) => !r.lap).map((r) => r.season).sort((a, b) => b - a);
        return show(laps, missing.length > 0 && tl("hud.page.leftOut", { list: missing.join(", ") }), wetNote([activeLap, ...laps]));
      }

      if (vsSeason != null) {
        const race = seasons.find((r) => r.seasonYear === vsSeason);
        const entries = race ? await loadSeasonEntries(race) : [];
        if (cancelled) return;
        setRivalSeasonEntries(entries);
        const entry = entries.find((e) => e.driverCode === vsCode);
        if (!entry) return show([], race ? tl("hud.page.noVsLap", { code: vsCode ?? "", year: vsSeason }) : tl("hud.page.noQualiYear", { year: vsSeason }));
        const { lap, problem } = await load(entry);
        return show(lap ? [lap] : [], problem, lap && wetNote([activeLap, lap]));
      }

      // No lap named: the same driver in the nearest season that can be compared, else that season's pole
      let nearestPole: string | null = null;
      for (const race of seasons) {
        const entries = await loadSeasonEntries(race).catch(() => []);
        const same = entries.find((e) => e.driverCode === activeLap.driverCode);
        const candidate: NightFlightLapEntry | undefined = same ?? (nearestPole ? undefined : entries[0]);
        const found: NightFlightDriverLap | null = candidate ? (await load(candidate)).lap : null;
        if (cancelled) return;
        if (found && same) return updateParams({ vs: found.key, driver: activeLap.driverCode });
        if (found) nearestPole = found.key;
      }
      if (nearestPole) return updateParams({ vs: nearestPole, driver: activeLap.driverCode });
      show([], tl("hud.page.noOtherSeason"));
    }

    setOpponents((prev) => ({ lineup, laps: prev.lineup === lineup ? prev.laps : [], note: null, isLoading: true }));
    loadOpponents(scene, activeLap).catch(() => show([], tl("hud.page.loadFail")));
    return () => { cancelled = true; };
  }, [scene, activeLap, activeYear, lineup, vsSeason, vsCode, updateParams]);

  const rivals = useMemo(() => {
    const laps = opponents.lineup === lineup ? opponents.laps.filter((l) => l.key !== activeLap?.key) : [];
    if (!activeLap || lineup === "all") return laps;
    // Teammates and one driver's own older laps share a team colour, which would make them impossible to tell apart
    return assignDistinctDriverColors([activeLap, ...laps]).slice(1).map((c, i) => ({ ...laps[i], teamColor: c.traceColor }));
  }, [opponents, lineup, activeLap]);
  const isDuel = lineup === "battle" || lineup === "teammates" || lineup === "seasons";

  // ==========================================================================
  // Navigation & Control Handlers
  // ==========================================================================

  const prevRoundTarget = useMemo(() => {
    if (seasonRaces.length > 0) {
      const idx = seasonRaces.findIndex((r) => r.round === activeRound);
      if (idx !== -1) return idx > 0 ? seasonRaces[idx - 1].round : null;
      return seasonRaces.filter((r) => r.round < activeRound).pop()?.round ?? null;
    }
    return activeRound > 1 ? activeRound - 1 : null;
  }, [seasonRaces, activeRound]);

  // Another race keeps the camera and the kind of lineup, not the drivers
  const openRound = useCallback(
    (year: number, round: number) => {
      const view = new URLSearchParams();
      const mode = cameraParam(cameraChoice), vs = LINEUP_WORD[lineup];
      if (mode) view.set("mode", mode);
      if (vs) view.set("vs", vs);
      navigate({ pathname: `/${year}/race/${round}/3d`, search: view.toString() });
    },
    [cameraChoice, lineup, navigate],
  );
  const navigateToRound = useCallback((round: number) => openRound(activeYear, round), [activeYear, openRound]);

  useEffect(() => {
    let cancelled = false;
    api.getSeasons().then(({ seasons }) => {
      if (!cancelled) setSeasonYears(seasons.map((s) => s.year).filter(hasLapData));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Switching season keeps the same round number when the other season has it, else opens its first round
  const handleSelectYear = useCallback(
    async (year: number) => {
      try {
        const { races } = await api.getSeasonRaces(year, false);
        const rounds = races.map((r) => r.round).sort((a, b) => a - b);
        if (rounds.length === 0) return;
        openRound(year, rounds.includes(activeRound) ? activeRound : rounds[0]);
      } catch {
        // Keep the current season when the other one cannot be loaded
      }
    },
    [activeRound, openRound],
  );

  const handlePrevRound = useCallback(() => {
    if (prevRoundTarget != null) {
      navigateToRound(prevRoundTarget);
    }
  }, [prevRoundTarget, navigateToRound]);

  const handleCameraModeChange = useCallback(
    (camera: NightFlightCameraMode) => updateParams({ mode: cameraParam(camera) }), [updateParams],
  );

  // Test hook for playbook-3d/tools/shot.mjs: seek, read the lap length and switch the camera from a script.
  useEffect(() => {
    (window as unknown as { __scene3d: unknown }).__scene3d = {
      seek: (sec: number) => engineRef.current?.seekToTime(sec),
      getDuration: () => snapshotStore.getState().totalLapSec,
      setCamera: (name: NightFlightCameraMode) => handleCameraModeChange(name),
    };
  });

  const handleExit = useCallback(() => navigate(`/${activeYear}/race/${activeRound}`), [activeYear, activeRound, navigate]);

  // Cars are specks from the overview, so picking one goes to the helicopter
  const closeUp = cameraChoice === "orbit" ? { mode: null } : {};
  const activeCode = activeLap?.driverCode ?? null;
  const handleSelectDriver = (code: string) => {
    const vs = lineup === "seasons" ? { vs: LINEUP_WORD.seasons }
      // Choosing the opponent as the driver swaps the two
      : lineup === "battle" && activeCode && rivals[0]?.driverCode === code ? { vs: lapKey(activeYear, activeCode) } : {};
    updateParams({ driver: code, ...vs, ...closeUp });
  };
  const handleLineupChange = (next: NightFlightLineup) => updateParams({
    vs: LINEUP_WORD[next],
    // Pole laps race this season's pole; every other lineup keeps the car on screen
    driver: next === "poles" ? null : activeCode,
    ...(next === "solo" || next === "all" ? {} : closeUp),
  });
  const handleSelectRival = (key: string) => updateParams({ vs: key, driver: activeCode, ...closeUp });

  const handleSnapshot = useCallback((next: NightFlightFrameSnapshot) => snapshotStore.setState(next), [snapshotStore]);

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

  const handleSeekTime = useCallback((timeSec: number) => {
    engineRef.current?.seekToTime(timeSec);
  }, []);

  // Replay the braking: start 3 s before the brake goes on and play in chase camera with the tour card closed.
  const replayBraking = useCallback((point: BrakingPoint) => {
    const still = prefersReducedMotion();
    setTourIndex(null);
    handleCameraModeChange("chase");
    engineRef.current?.seekToTime(still ? point.timeSec : Math.max(0, point.timeSec - 3));
    setIsPaused(still);
  }, [handleCameraModeChange]);

  const handleAudioModeChange = useCallback((next: NightFlightAudioMode) => {
    if (next !== "off") engineRef.current?.unlockAudio?.();
    setAudioMode(next);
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
        showToast(tl("hud.page.noCapture"), "info");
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

        showToast(tl("hud.page.clipSaved"), "success");
      } else {
        showToast(tl("hud.page.clipEmpty"), "info");
      }
    } catch {
      setIsRecording(false);
      showToast(tl("hud.page.clipFail"), "info");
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

      // Escape: back to the race weekend
      if (key === "Escape") {
        event.preventDefault();
        handleExit();
        return;
      }

      // Space: pause/resume playback
      if (event.code === "Space" || key === " ") {
        // Someone tabbing through the controls uses Space to press them
        if (event.target instanceof HTMLElement && event.target.closest("button:focus-visible")) return;
        event.preventDefault();
        setIsPaused((prev) => !prev);
        return;
      }

      // ArrowLeft / ArrowRight: jump corners while following a car
      if (key === "ArrowLeft" || key === "ArrowRight") {
        if (cameraMode !== "orbit") {
          event.preventDefault();
          engineRef.current?.jumpCorner(key === "ArrowLeft" ? -1 : 1);
        }
        return;
      }

      if (event.repeat) return;

      // C: next camera on the car (chase -> tcam -> cockpit -> heli); from the overview it starts at chase
      if (lower === "c") {
        if (activeLap) {
          event.preventDefault();
          const next = CAMERA_CYCLE_ORDER.indexOf(cameraMode as Exclude<NightFlightCameraMode, "orbit">) + 1;
          handleCameraModeChange(CAMERA_CYCLE_ORDER[next % CAMERA_CYCLE_ORDER.length]);
        }
        return;
      }

      // P: toggle Pit Lane layer
      if (lower === "p") {
        event.preventDefault();
        setLayers((prev) => ({ ...prev, pitLane: !prev.pitLane }));
        return;
      }

      // T: top view in the overview
      if (lower === "t" && cameraMode === "orbit") {
        event.preventDefault();
        engineRef.current?.setTopView();
        return;
      }

      // R: reset the overview
      if (lower === "r" && cameraMode === "orbit") {
        event.preventDefault();
        engineRef.current?.resetOrbitView();
        return;
      }

      // M: toggle Audio ("off" <-> "v6")
      if (lower === "m") {
        event.preventDefault();
        setAudioMode((prev) => (prev === "off" ? "v6" : "off"));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cameraMode, activeLap, handleExit, handleCameraModeChange]);

  // ==========================================================================
  // Derived HUD Labels
  // ==========================================================================

  const roundOptions = useMemo(
    () => seasonRaces.map((r) => ({
      value: String(r.round),
      label: `R${r.round} · ${r.shortName.replace(/ Grand Prix$/i, " GP")}`,
      sublabel: formatCircuitLocation(r),
      keywords: `${r.officialName ?? ""} ${r.countryId ?? ""}`,
      dotColor: isResultVisible({ spoilerFree, revealed: revealedRounds, year: r.seasonYear, round: r.round }) ? (r.winnerTeamColor ?? undefined) : undefined,
    })),
    [seasonRaces, spoilerFree, revealedRounds],
  );
  const yearOptions = useMemo(
    () => [...new Set([activeYear, ...seasonYears])].sort((a, b) => b - a).map((y) => ({ value: String(y), label: String(y) })),
    [seasonYears, activeYear],
  );
  const circuitLocation = formatCircuitLocation(raceDetail?.race);

  const activeStageIndex = STAGE_ORDER[loadStage];
  const latestAvailableRound =
    seasonRaces.length > 0 ? seasonRaces[seasonRaces.length - 1].round : null;

  // ==========================================================================
  // Render: Full-Viewport Slipstream 3D Telemetry Studio
  // ==========================================================================

  return (
    <div
      ref={rootRef}
      className="@container fixed inset-0 z-50 overflow-hidden bg-surface-sunken text-white select-none lg:left-[var(--sidebar-w)]"
    >
      {/* 1. Telemetry Loading State */}
      {!error && (loadStage !== "ready" || !circuit) && (
        <div className={cn("flex h-full w-full flex-col items-center justify-center overflow-hidden bg-surface-sunken px-6", circuit ? "absolute inset-0 z-20" : "relative")}>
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-surface-sunken/88 px-3.5 py-1.5 font-display text-[11px] font-bold text-zinc-200 backdrop-blur-xl transition hover:border-white/28 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-brand" />
              <span>{t("hud.page.weekend", locale)}</span>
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
            <div className="mb-2 inline-flex items-center gap-2 rounded-md border border-white/12 bg-surface-sunken/85 px-3 py-1 text-[11px] font-bold text-zinc-300">
              <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse shadow-[0_0_10px_#e10600]" />
              <span>
                {t("hud.page.eyebrow", locale, { year: activeYear, round: activeRound })}
              </span>
            </div>

            {/* Grand Prix Heading */}
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
              {raceDetail?.race.shortName || t("hud.page.init", locale)}
            </h1>
            {circuitLocation && (
              <p className="mt-1.5 font-display text-xs sm:text-sm text-zinc-400">
                {circuitLocation}
              </p>
            )}

            {/* Pulsing Sector Progress Steps */}
            <div className="mt-8 w-full rounded-lg border border-white/[0.1] border-t-2 border-t-[#e10600] bg-surface-sunken/88 p-4 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.82)]">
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
                            "font-display text-xs sm:text-[13px] font-bold",
                            isActive
                              ? "text-white"
                              : isDone
                                ? "text-zinc-300"
                                : "text-zinc-500",
                          )}
                        >
                          {t(step.label, locale)}
                        </span>
                      </div>

                      <span
                        className="text-[11px] font-bold"
                        style={{
                          color: isDone || isActive ? hex : "rgba(255,255,255,0.3)",
                        }}
                      >
                        {isDone ? t("hud.page.synced", locale) : isActive ? t("hud.page.sLive", locale, { n: step.sector }) : `S${step.sector}`}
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
      {error && (
        <div className={cn("flex h-full w-full flex-col items-center justify-center overflow-hidden bg-surface-sunken px-6", circuit ? "absolute inset-0 z-30" : "relative")}>
          <div
            className="pointer-events-none absolute top-1/3 h-80 w-80 rounded-full blur-[140px] opacity-18"
            style={{ backgroundColor: SECTOR_NEON_HEX[1] }}
          />

          <div className="relative z-10 w-full max-w-md rounded-lg border border-red-500/25 border-t-2 border-t-[#e10600] bg-surface-sunken/92 p-6 text-center backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-red-500/40 bg-red-500/15 text-red-400 shadow-[0_0_24px_rgba(239,68,68,0.25)]">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <p className="text-[11px] font-bold text-red-400/90">
              {hasLapData(activeYear) ? t("hud.page.errKicker", locale) : t("hud.page.noTel", locale)} · {activeYear} R{activeRound}
            </p>
            <h1 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-white">
              {hasLapData(activeYear) ? t("hud.page.errTitle", locale) : t("hud.page.errNo3d", locale)}
            </h1>
            <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-zinc-400">
              {error}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              {hasLapData(activeYear) && <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 font-display text-xs font-bold text-white transition hover:border-white/35 hover:bg-white/18 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t("hud.page.retryLoad", locale)}</span>
              </button>}

              {latestAvailableRound != null && latestAvailableRound !== activeRound && (
                <button
                  type="button"
                  onClick={() => navigateToRound(latestAvailableRound)}
                  className="inline-flex items-center gap-2 rounded-lg border border-brand/55 bg-brand/20 px-4 py-2 font-display text-xs font-bold text-red-100 transition hover:border-brand hover:bg-brand/30 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{t("hud.page.openRound", locale, { n: latestAvailableRound })}</span>
                </button>
              )}

              <Link
                to={`/${activeYear}/race/${activeRound}`}
                className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-4 py-2 font-display text-xs font-bold text-zinc-200 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{t("hud.page.backRace", locale)}</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* 3. Live WebGL 3D Canvas + Original Slipstream Pit-Wall Studio HUD */}
      {circuit && (
        <>
          <NightFlightCanvas
            key={canvasEpoch}
            resumeAtSec={resumeAtSec}
            quality={effectiveQuality}
            onFrameGap={onFrameGap}
            onContextLost={onContextLost}
            onContextRestored={recoverCanvas}
            circuitId={raceDetail?.race.circuitId ?? ""}
            circuit={circuit}
            activeLap={activeLap}
            rivals={rivals}
            isDuel={isDuel}
            cameraMode={cameraMode}
            tourStop={tourStop}
            atmosphere={atmosphere}
            audioMode={audioMode}
            layers={layers}
            isPaused={isPaused}
            playbackSpeed={playbackSpeed}
            onSnapshot={handleSnapshot}
            onTrackReady={onTrackReady}
            onFirstFrame={onFirstFrame}
            onLoadError={onAssetError}
            onRecordingStateChange={setIsRecording}
            engineRef={engineRef}
          />

          {glLost && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-surface-sunken/80 p-6 backdrop-blur-sm">
              <div role="alert" className="w-full max-w-md rounded-lg border border-red-500/25 border-t-2 border-t-[#e10600] bg-surface-sunken/95 p-6 text-center shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
                <p className="text-[11px] font-bold text-red-400/90">{t("hud.page.glKicker", locale)} · {activeYear} R{activeRound}</p>
                <h2 className="mt-1.5 font-display text-xl font-bold text-white">{t("hud.page.glTitle", locale)}</h2>
                <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-zinc-400">
                  {t("hud.page.glBody", locale)}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={recoverCanvas}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 font-display text-xs font-bold text-white transition hover:border-white/35 hover:bg-white/18 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t("hud.page.retry", locale)}</span>
                  </button>
                  <Link
                    to={`/${activeYear}/race/${activeRound}/telemetry`}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-4 py-2 font-display text-xs font-bold text-zinc-200 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{t("hud.page.back2d", locale)}</span>
                  </Link>
                </div>
              </div>
            </div>
          )}

          <NightFlightHud
            year={activeYear}
            yearOptions={yearOptions}
            onSelectYear={handleSelectYear}
            round={activeRound}
            roundOptions={roundOptions}
            onSelectRound={navigateToRound}
            sessionName={sessionName}
            circuit={circuit}
            entries={scene?.entries ?? []}
            activeLap={activeLap}
            pendingKey={activeEntry && activeEntry.key !== activeLap?.key ? activeEntry.key : null}
            onSelectDriver={handleSelectDriver}
            lineup={lineup}
            onLineupChange={handleLineupChange}
            rivals={rivals}
            isDuel={isDuel}
            opponentNote={opponents.note}
            isLoadingOpponents={opponents.isLoading}
            circuitRaces={circuitRaces}
            rivalSeason={vsSeason}
            rivalSeasonEntries={rivalSeasonEntries}
            onSelectRival={handleSelectRival}
            cameraMode={cameraMode}
            onCameraModeChange={handleCameraModeChange}
            atmosphere={atmosphere}
            audioMode={audioMode}
            onAudioModeChange={handleAudioModeChange}
            renderQuality={renderQuality}
            onRenderQualityChange={changeQuality}
            layers={layers}
            onToggleLayer={handleToggleLayer}
            isPaused={isPaused}
            onTogglePause={handleTogglePause}
            playbackSpeed={playbackSpeed}
            onPlaybackSpeedChange={setPlaybackSpeed}
            isRecording={isRecording}
            onToggleRecording={handleToggleRecording}
            snapshotStore={snapshotStore}
            onPrevRound={handlePrevRound}
            canPrevRound={prevRoundTarget != null}
            onTopView={handleTopView}
            onResetView={handleResetView}
            onSeekProgress={handleSeekProgress}
            onSeekTime={handleSeekTime}
            onJumpCorner={handleJumpCorner}
            onToggleFullscreen={handleToggleFullscreen}
            isFullscreen={isFullscreen}
            onExit={handleExit}
            rootRef={rootRef}
          />

          {tourStops.length > 0 && (cameraMode === "orbit" || (cameraMode === "heli" && tourIndex == null)) && (
            <NightFlightTour
              stops={tourStops}
              index={tourIndex}
              onStart={() => {
                handleCameraModeChange("orbit");
                setTourIndex(0);
              }}
              onGo={setTourIndex}
              onExit={() => setTourIndex(null)}
              lap={activeLap}
              brakePoint={brakePoint}
              onReplay={replayBraking}
            />
          )}

          {/* Subtle Circuit Diorama notice when an un-run/legacy race has no car telemetry yet */}
          {!activeLap && (
            <div className="pointer-events-none absolute top-[124px] left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-amber-400/30 bg-surface-sunken/92 px-3 py-1.5 text-xs font-medium text-amber-200 @5xl:top-[76px]">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
              <span>{t("hud.page.circuitOnly", locale)}</span>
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
            "pointer-events-none absolute bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg border px-4 py-2 font-display text-xs font-bold shadow-[0_14px_40px_rgba(0,0,0,0.78)] transition-all",
            toast.tone === "success"
              ? "border-emerald-400/45 bg-[#06110e]/92 text-emerald-200"
              : "border-white/20 bg-surface-sunken/92 text-zinc-100",
          )}
        >
          {toast.tone === "success" ? (
            <Film className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-brand" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default NightFlight3DPage;
