import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Compass,
  Disc,
  Download,
  Layers,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Thermometer,
  X,
  Zap,
} from "@/components/ui/icons";
import type {
  CircuitSeasonRaceOption,
  EntrantInfo,
  RaceDetailResponse,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiTelemetryPayload,
} from "@shared/types";
import {
  COMPOUND_COLORS,
  getTextSafeConstructorColor,
  SESSION_ORDER,
  SESSION_SHORT_LABELS,
  hasLapData,
} from "@shared/f1-constants";
import { api } from "@/lib/api";
import { buildLapStory } from "@/modules/telemetry/lib/lap-story";
import {
  exportStoryPng,
  TelemetryModeToggle,
  TelemetryStory,
  type TelemetryViewMode,
} from "@/modules/telemetry/components/TelemetryStory";
import {
  alignTelemetrySeries,
  assignDistinctDriverColors,
  computeCornerMetrics,
  computeSpeedRegimeDna,
  computeStraightModeDistanceRanges,
  computeTheoreticalBest,
  computeTrackDominance,
  parseSessionDriverLaps,
  type DriverLapGroup,
  type DriverTelemetryInput,
  type ParsedDriverLap,
  type TheoreticalBestInfo,
} from "@/lib/telemetry-math";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { TrackDominanceMap } from "@/modules/telemetry/components/TrackDominanceMap";
import { HaloTelemetryHud } from "@/modules/telemetry/components/HaloTelemetryHud";
import { GgTractionCircle } from "@/modules/telemetry/components/GgTractionCircle";
import { TelemetryChartsStack } from "@/modules/telemetry/components/TelemetryChartsStack";
import { TelemetryMoreMenu } from "@/modules/telemetry/components/TelemetryMoreMenu";
import {
  CornerAnalysisTable,
  DriverTelemetryKpiCards,
} from "@/modules/telemetry/components/CornerAnalysisTable";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { ReuiSelect, type SelectOption } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { cn, formatLapTime } from "@/lib/utils";

interface TelemetryCacheEntry {
  payload?: TiTelemetryPayload;
  loading: boolean;
  error?: string;
}

interface SlotSpec {
  uid: string;
  year: number;
  round: number;
  session: string;
  driverCode: string;
  lapNumber: number | null;
  preferredDriverCode?: string;
}

interface EraContextEntry {
  year: number;
  round: number;
  requestedSession: string;
  resolvedSession: string;
  raceDetail: RaceDetailResponse | null;
  lapsBundle: SessionLapsBundleResponse | null;
  corners: TiCornersRaw | null;
  driversWithLaps: DriverLapGroup[];
  driverGroupByCode: Map<string, DriverLapGroup>;
  entrantByCode: Map<string, EntrantInfo>;
  theoreticalBest: Record<string, TheoreticalBestInfo>;
  loading: boolean;
  error?: string;
}

interface ParsedCompareEntry {
  year: number;
  round: number;
  driverCode: string;
  lapNumber: number | null;
}

interface ResolvedSlot {
  uid: string;
  slotId: string;
  displayCode: string;
  year: number;
  round: number;
  requestedSession: string;
  resolvedSession: string;
  driverCode: string;
  driverName: string;
  team: string;
  teamColor: string;
  traceColor: string;
  isTeammateSecondary: boolean;
  entrant?: EntrantInfo;
  driverImagePath?: string | null;
  headshotUrl?: string | null;
  group: DriverLapGroup;
  lapNumber: number;
  lapMeta: ParsedDriverLap | null;
  cacheKey: string;
  theoreticalBest?: TheoreticalBestInfo;
}

type RailViewMode = "track" | "gg";

function sortSessions(sessions: string[]): string[] {
  const rank = new Map<string, number>(SESSION_ORDER.map((s, i) => [s, i]));
  return [...sessions].sort((a, b) => {
    const rA = rank.get(a) ?? 99;
    const rB = rank.get(b) ?? 99;
    if (rA !== rB) return rA - rB;
    return a.localeCompare(b);
  });
}

function pickDefaultSession(sessions: string[]): string {
  if (sessions.includes("Qualifying")) return "Qualifying";
  if (sessions.includes("Race")) return "Race";
  if (sessions.includes("Sprint Qualifying")) return "Sprint Qualifying";
  if (sessions.includes("Sprint Shootout")) return "Sprint Shootout";
  if (sessions.includes("Sprint")) return "Sprint";
  return sessions[sessions.length - 1] ?? "Qualifying";
}

/** The session to show when the one asked for is not on this weekend: Race if it ran, else the usual default. */
function fallbackSession(sessions: string[]): string {
  return sessions.includes("Race") ? "Race" : pickDefaultSession(sessions);
}

function resolveCompatibleSession(available: string[], targetSession: string): string {
  if (available.length === 0) return targetSession;
  if (available.includes(targetSession)) return targetSession;
  if (targetSession === "Sprint Qualifying" && available.includes("Sprint Shootout")) {
    return "Sprint Shootout";
  }
  if (targetSession === "Sprint Shootout" && available.includes("Sprint Qualifying")) {
    return "Sprint Qualifying";
  }
  return pickDefaultSession(available);
}

function getRegulationEraShort(seasonYear: number): string {
  if (seasonYear >= 2026) return "Active-Aero";
  if (seasonYear >= 2022) return "Ground-Effect";
  return "Turbo-Hybrid";
}

function buildCrossEraBannerLabel(years: number[]): string | null {
  const sorted = Array.from(new Set(years)).sort((a, b) => b - a);
  if (sorted.length < 2) return null;
  if (sorted.length === 2) {
    const [yA, yB] = sorted;
    const eraA = getRegulationEraShort(yA);
    const eraB = getRegulationEraShort(yB);
    if (eraA !== eraB) {
      return `Cross-Era Mode: ${yA} ${eraA} vs ${yB} ${eraB}`;
    }
    return `Cross-Era Mode: ${yA} vs ${yB} ${eraA}`;
  }
  const [first, ...rest] = sorted;
  return `Cross-Era Mode: ${first} ${getRegulationEraShort(first)} vs ${rest.join(" · ")}`;
}

function buildEraContextKey(year: number, round: number, session: string): string {
  return `${year}:${round}:${session}`;
}

function buildTelemetryKey(
  year: number,
  round: number,
  session: string,
  driverCode: string,
  lapNumber: number,
): string {
  return `${year}:${round}:${session}:${driverCode}:${lapNumber}`;
}

function parseCompareParam(raw: string | null): ParsedCompareEntry[] {
  if (!raw) return [];
  const out: ParsedCompareEntry[] = [];
  for (const token of raw.split(",")) {
    const parts = token.trim().split(":");
    if (parts.length < 3) continue;
    const y = Number(parts[0]);
    const r = Number(parts[1]);
    const code = parts[2].trim().toUpperCase();
    const lapRaw = parts.length >= 4 && parts[3].trim() !== "" ? Number(parts[3]) : null;
    if (!Number.isInteger(y) || !hasLapData(y) || y > 2035) continue;
    if (!Number.isInteger(r) || r < 1 || r > 30) continue;
    if (!code) continue;
    out.push({
      year: y,
      round: r,
      driverCode: code,
      lapNumber: lapRaw != null && Number.isInteger(lapRaw) && lapRaw > 0 ? lapRaw : null,
    });
  }
  return out.slice(0, 2);
}

export function TelemetryLabPage() {
  const { year: yearParam, round: roundParam } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    selectedSeason,
    selectedRound,
    showStraightModeZones,
    showCornerNumbers,
    showDirtyAirChannel,
    showElevationCheck,
    setSeason,
    setRound,
    setSession,
    setTelemetryDrivers,
    setTelemetryLap,
    setHoverDistance,
    setShowStraightModeZones,
    setShowCornerNumbers,
    setShowDirtyAirChannel,
    setShowElevationCheck,
    setTelemetryZoomRange,
  } = useSlipstreamStore();

  const year = Number(yearParam) || selectedSeason || 2026;
  const round = Number(roundParam) || selectedRound || 1;

  // Keep global store synchronized with route params
  useEffect(() => {
    if (year !== selectedSeason) setSeason(year);
  }, [year, selectedSeason, setSeason]);

  useEffect(() => {
    if (round !== selectedRound) setRound(round);
  }, [round, selectedRound, setRound]);

  // Sticky Rail tab ("track" | "gg") + Copy Link toast state + retry counters
  const [railView, setRailView] = useState<RailViewMode>("track");
  const [viewMode, setViewModeState] = useState<TelemetryViewMode>(() => {
    try {
      return window.localStorage.getItem("slipstream:telemetry-mode") === "pro" ? "pro" : "story";
    } catch {
      return "story";
    }
  });
  const setViewMode = useCallback((mode: TelemetryViewMode) => {
    setViewModeState(mode);
    try {
      window.localStorage.setItem("slipstream:telemetry-mode", mode);
    } catch {
      /* storage unavailable */
    }
  }, []);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [eraRetryTick, setEraRetryTick] = useState(0);
  const [raceReloadNonce, setRaceReloadNonce] = useState(0);
  const [sessionReloadNonce, setSessionReloadNonce] = useState(0);
  const cockpitSectionRef = useRef<HTMLDivElement | null>(null);
  const uidCounterRef = useRef(1);

  const nextSlotUid = useCallback(() => `slot-${uidCounterRef.current++}`, []);

  // Current race detail + sibling seasons at this circuit
  const [raceDetail, setRaceDetail] = useState<RaceDetailResponse | null>(null);
  const [raceLoading, setRaceLoading] = useState(true);
  const [raceError, setRaceError] = useState<string | null>(null);
  const [circuitRaces, setCircuitRaces] = useState<CircuitSeasonRaceOption[]>([]);

  // Active session & primary session-level payloads (laps + corners)
  const [activeSession, setActiveSession] = useState<string>("");
  // Set when the URL asked for a session this weekend lacks; kept after the URL is rewritten to the one shown.
  const [sessionFallback, setSessionFallback] = useState<{ requested: string; shown: string } | null>(null);
  const [lapsBundle, setLapsBundle] = useState<SessionLapsBundleResponse | null>(null);
  const [corners, setCorners] = useState<TiCornersRaw | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Unified multi-era slot specs (1..3 slots; Slot 2/3 can target other synced seasons at this circuit!)
  const [slotSpecs, setSlotSpecs] = useState<SlotSpec[]>([]);
  const slotSpecsRef = useRef<SlotSpec[]>(slotSpecs);
  slotSpecsRef.current = slotSpecs;
  const [hydratedSessionKey, setHydratedSessionKey] = useState<string>("");

  // Secondary season context cache (raceDetail + laps + corners per cross-year slot)
  const [eraContextMap, setEraContextMap] = useState<Record<string, EraContextEntry>>({});
  const eraInFlightRef = useRef<Set<string>>(new Set());
  const eraResolvedRef = useRef<Set<string>>(new Set());
  const eraFailedRef = useRef<Set<string>>(new Set());

  // Per-(year, round, session, driver, lap) telemetry payload store + strict-mode-safe trackers
  // IMPORTANT: resolvedKeysRef ONLY stores successful payloads (never failed fetches!)
  const [telemetryMap, setTelemetryMap] = useState<Record<string, TelemetryCacheEntry>>({});
  const isMountedRef = useRef(true);
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const resolvedKeysRef = useRef<Set<string>>(new Set());
  const failedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const urlSession = searchParams.get("session");
  const urlDrivers = searchParams.get("drivers");
  const urlLaps = searchParams.get("laps");
  const urlCompare = searchParams.get("compare");

  // 1. Load race detail when (year, round) changes
  useEffect(() => {
    let cancelled = false;
    setRaceLoading(true);
    setRaceError(null);
    setSessionError(null);
    setRaceDetail(null);
    setCircuitRaces([]);
    setActiveSession("");
    setSessionFallback(null);
    setLapsBundle(null);
    setCorners(null);
    setSlotSpecs([]);
    setHoverDistance(null);
    setTelemetryZoomRange(null);
    setHydratedSessionKey("");

    api
      .getRaceDetail(year, round)
      .then((detail) => {
        if (!cancelled) setRaceDetail(detail);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRaceDetail(null);
        setRaceError(err instanceof Error ? err.message : "Failed to load race weekend details.");
      })
      .finally(() => {
        if (!cancelled) setRaceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [year, round, raceReloadNonce, setHoverDistance, setTelemetryZoomRange]);

  // Discover all synced seasons that use this circuit.
  const circuitId = raceDetail?.race.circuitId ?? null;
  useEffect(() => {
    if (!circuitId) {
      setCircuitRaces([]);
      return;
    }
    let cancelled = false;

    api
      .getCircuitRaces(circuitId)
      .then((res) => {
        if (cancelled) return;
        const filtered = (res.races ?? [])
          .filter((r) => (r.tiSessions?.length ?? 0) > 0 || (r.seasonYear === year && r.round === round))
          .sort((a, b) => b.seasonYear - a.seasonYear || b.round - a.round);
        setCircuitRaces(filtered);
      })
      .catch(() => {
        if (!cancelled) setCircuitRaces([]);
      });

    return () => {
      cancelled = true;
    };
  }, [circuitId, year, round]);

  // Deduplicated season year map for this circuit (preferring the current round for the primary year)
  const circuitRaceByYear = useMemo(() => {
    const map = new Map<number, CircuitSeasonRaceOption>();
    for (const r of circuitRaces) {
      const existing = map.get(r.seasonYear);
      if (!existing || (r.seasonYear === year && r.round === round)) {
        map.set(r.seasonYear, r);
      }
    }
    if (raceDetail && !map.has(year)) {
      map.set(year, {
        seasonYear: year,
        round,
        shortName: raceDetail.race.shortName,
        officialName: raceDetail.race.officialName,
        date: raceDetail.race.date,
        tiEventName: raceDetail.race.tiEventName,
        tiSessions: raceDetail.race.tiSessions,
        poleDriverCode: raceDetail.race.poleDriverCode,
        poleTimeText: null,
        poleTimeMillis: null,
        winnerDriverCode: raceDetail.race.winnerDriverCode,
        winnerDriverName: raceDetail.race.winnerDriverName,
        winnerTeamColor: raceDetail.race.winnerTeamColor,
        fastestLapTime: raceDetail.race.fastestLapTime,
      });
    }
    return map;
  }, [circuitRaces, raceDetail, year, round]);

  const circuitYearOptions = useMemo<SelectOption[]>(() => {
    return Array.from(circuitRaceByYear.values())
      .sort((a, b) => b.seasonYear - a.seasonYear)
      .map((opt) => ({
        value: String(opt.seasonYear),
        label: String(opt.seasonYear),
        sublabel: getRegulationEraShort(opt.seasonYear),
        dotColor:
          opt.seasonYear >= 2026
            ? "#22D3EE"
            : opt.seasonYear >= 2022
              ? "#FACC15"
              : "#F472B6",
      }));
  }, [circuitRaceByYear]);

  const availableSessions = useMemo(
    () => sortSessions(raceDetail?.race.tiSessions ?? []),
    [raceDetail],
  );

  // 2. Resolve activeSession from raceDetail + URL ?session=... (no refetch loop!)
  useEffect(() => {
    if (!raceDetail || raceDetail.race.seasonYear !== year || raceDetail.race.round !== round) {
      return;
    }
    const ordered = sortSessions(raceDetail.race.tiSessions ?? []);
    if (ordered.length === 0) return;

    const missing = urlSession && !ordered.includes(urlSession) ? urlSession : null;
    const nextSession =
      urlSession && ordered.includes(urlSession)
        ? urlSession
        : missing
          ? fallbackSession(ordered)
          : activeSession && ordered.includes(activeSession)
            ? activeSession
            : pickDefaultSession(ordered);
    if (missing) setSessionFallback({ requested: missing, shown: nextSession });

    if (nextSession !== activeSession) {
      setActiveSession(nextSession);
      setSession(nextSession);
    }
  }, [raceDetail, year, round, urlSession, activeSession, setSession]);

  // 3. Load primary session laps bundle + corners.json whenever (year, round, activeSession) changes
  useEffect(() => {
    if (!activeSession) return;
    let cancelled = false;
    setSessionLoading(true);
    setSessionError(null);
    setLapsBundle(null);
    setCorners(null);
    setHoverDistance(null);
    setTelemetryZoomRange(null);
    failedKeysRef.current.clear();

    Promise.all([
      api.getSessionLaps(year, round, activeSession),
      api.getSessionCorners(year, round, activeSession).catch(() => null),
    ])
      .then(([bundle, cornersData]) => {
        if (cancelled) return;
        setLapsBundle(bundle);
        setCorners(cornersData);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSessionError(
          err instanceof Error ? err.message : `Unable to load ${activeSession} session telemetry.`,
        );
      })
      .finally(() => {
        if (!cancelled) setSessionLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [year, round, activeSession, sessionReloadNonce, setHoverDistance, setTelemetryZoomRange]);

  // Primary entrants lookup for DriverAvatar portraits
  const entrantByCode = useMemo(
    () =>
      new Map(
        (raceDetail?.entrants ?? []).map((e) => [e.driverCode.toUpperCase(), e]),
      ),
    [raceDetail?.entrants],
  );

  // Parse primary sorted driver lap groups (fastest drivers first)
  const driverGroups = useMemo<DriverLapGroup[]>(() => {
    if (!lapsBundle) return [];
    return parseSessionDriverLaps(lapsBundle);
  }, [lapsBundle]);

  const driversWithLaps = useMemo(
    () => driverGroups.filter((g) => g.laps.length > 0),
    [driverGroups],
  );

  const driverGroupByCode = useMemo(
    () => new Map(driversWithLaps.map((g) => [g.driverCode, g])),
    [driversWithLaps],
  );

  const theoreticalBestMap = useMemo(
    () => computeTheoreticalBest(lapsBundle?.laps),
    [lapsBundle?.laps],
  );

  // 4. Hydrate initial slots from URL (?drivers=...&laps=...&compare=2025:12:VER:17) or defaults
  useEffect(() => {
    if (!activeSession || driversWithLaps.length === 0) return;
    const sessionKey = `${year}:${round}:${activeSession}`;
    if (hydratedSessionKey === sessionKey) return;

    setHydratedSessionKey(sessionKey);

    const parsedCompare = parseCompareParam(urlCompare);
    const parsedUrlDrivers = (urlDrivers ?? "")
      .split(",")
      .map((c) => c.trim().toUpperCase())
      .filter((c, idx, arr) => c.length > 0 && driverGroupByCode.has(c) && arr.indexOf(c) === idx)
      .slice(0, 3);
    // Laps belong to the session in the URL; after a fallback they would name laps of another session.
    const lapsForSession = urlSession && urlSession !== activeSession ? null : urlLaps;
    const parsedUrlLaps = (lapsForSession ?? "")
      .split(",")
      .map((v) => Number(v.trim()));

    const buildPrimarySpec = (code: string, requestedLap?: number): SlotSpec | null => {
      const grp = driverGroupByCode.get(code);
      if (!grp || grp.laps.length === 0) return null;
      const validReqLap =
        requestedLap != null &&
        Number.isFinite(requestedLap) &&
        grp.laps.some((l) => l.lapNumber === requestedLap);
      const chosenLap = validReqLap
        ? requestedLap
        : grp.fastestLap?.lapNumber ?? grp.laps[0].lapNumber;
      return {
        uid: nextSlotUid(),
        year,
        round,
        session: activeSession,
        driverCode: code,
        lapNumber: chosenLap,
      };
    };

    // Case A: Deep-link ?compare=2025:12:VER[:17] present!
    if (parsedCompare.length > 0) {
      const maxPrimaryCount = Math.max(1, 3 - parsedCompare.length);
      const nextSpecs: SlotSpec[] = [];
      const usedInPrimary = new Set<string>();

      const primaryCandidates = parsedUrlDrivers.slice(0, maxPrimaryCount);
      primaryCandidates.forEach((code, idx) => {
        const spec = buildPrimarySpec(code, parsedUrlLaps[idx]);
        if (spec) {
          nextSpecs.push(spec);
          usedInPrimary.add(code);
        }
      });

      if (nextSpecs.length === 0) {
        // Auto-match primary driver to compare driver (e.g. ?compare=2025:12:VER -> VER 2026 vs VER 2025!)
        const preferredPrimary = parsedCompare[0].driverCode;
        const primaryCode = driverGroupByCode.has(preferredPrimary)
          ? preferredPrimary
          : driversWithLaps[0].driverCode;
        const spec = buildPrimarySpec(primaryCode);
        if (spec) {
          nextSpecs.push(spec);
          usedInPrimary.add(primaryCode);
        }
      }

      for (const cmp of parsedCompare) {
        if (nextSpecs.length >= 3) break;
        if (cmp.year === year && cmp.round === round) {
          if (usedInPrimary.has(cmp.driverCode)) continue;
          const spec = buildPrimarySpec(cmp.driverCode, cmp.lapNumber ?? undefined);
          if (spec) {
            nextSpecs.push(spec);
            usedInPrimary.add(cmp.driverCode);
          }
        } else {
          nextSpecs.push({
            uid: nextSlotUid(),
            year: cmp.year,
            round: cmp.round,
            session: activeSession,
            driverCode: cmp.driverCode,
            lapNumber: cmp.lapNumber,
            preferredDriverCode: cmp.driverCode,
          });
        }
      }

      setSlotSpecs(nextSpecs);
      return;
    }

    // Case B: Session switch on same weekend while cross-year slots were already active
    const existingSpecs = slotSpecsRef.current;
    const hasExistingCrossYear = existingSpecs.some((s) => s.year !== year || s.round !== round);
    if (hasExistingCrossYear && existingSpecs.length > 0) {
      const migrated: SlotSpec[] = [];
      const usedPrimary = new Set<string>();
      for (const prev of existingSpecs) {
        if (prev.year === year && prev.round === round) {
          const code =
            driverGroupByCode.has(prev.driverCode) && !usedPrimary.has(prev.driverCode)
              ? prev.driverCode
              : driversWithLaps.find((g) => !usedPrimary.has(g.driverCode))?.driverCode;
          if (!code) continue;
          const spec = buildPrimarySpec(code);
          if (spec) {
            migrated.push({ ...spec, uid: prev.uid });
            usedPrimary.add(code);
          }
        } else {
          migrated.push({
            ...prev,
            session: activeSession,
            lapNumber: null,
            preferredDriverCode: prev.driverCode || prev.preferredDriverCode,
          });
        }
      }
      if (migrated.length > 0) {
        setSlotSpecs(migrated);
        return;
      }
    }

    // Case C: Classic ?drivers=RUS,ANT&laps=12,12 same-year deep link
    if (parsedUrlDrivers.length > 0) {
      const nextSpecs: SlotSpec[] = [];
      parsedUrlDrivers.forEach((code, idx) => {
        const spec = buildPrimarySpec(code, parsedUrlLaps[idx]);
        if (spec) nextSpecs.push(spec);
      });
      if (nextSpecs.length > 0) {
        setSlotSpecs(nextSpecs);
        return;
      }
    }

    // Case D: Fallback to Zustand store selections (if valid in this session) or Top 2 fastest
    const storeState = useSlipstreamStore.getState();
    const validExisting = storeState.telemetryDrivers.filter((code) =>
      driverGroupByCode.has(code),
    );
    const targetDrivers =
      validExisting.length > 0
        ? validExisting
        : driversWithLaps.slice(0, 2).map((d) => d.driverCode);

    const nextSpecs: SlotSpec[] = [];
    for (const code of targetDrivers) {
      const spec = buildPrimarySpec(code, storeState.telemetryLaps[code]);
      if (spec) nextSpecs.push(spec);
    }
    setSlotSpecs(nextSpecs);
  }, [
    year,
    round,
    activeSession,
    hydratedSessionKey,
    driversWithLaps,
    driverGroupByCode,
    urlSession,
    urlDrivers,
    urlLaps,
    urlCompare,
    nextSlotUid,
  ]);

  // Suggested matchups so a first-time visitor can jump to an interesting pair.
  const matchups = useMemo(() => {
    const ranked = driversWithLaps
      .filter((g) => g.fastestLap?.lapTimeSec != null)
      .slice()
      .sort((a, b) => (a.fastestLap?.lapTimeSec ?? 0) - (b.fastestLap?.lapTimeSec ?? 0));
    const list: Array<{ id: string; label: string; hint: string; codes: [string, string] }> = [];
    if (ranked.length >= 2) {
      list.push({
        id: "fastest",
        label: "Two fastest laps",
        hint: `${ranked[0].driverCode} vs ${ranked[1].driverCode}`,
        codes: [ranked[0].driverCode, ranked[1].driverCode],
      });
      const mate = ranked.find((g) => g !== ranked[0] && g.team === ranked[0].team);
      if (mate) {
        list.push({
          id: "teammates",
          label: "Teammates",
          hint: `${ranked[0].driverCode} vs ${mate.driverCode}`,
          codes: [ranked[0].driverCode, mate.driverCode],
        });
      }
      const results =
        activeSession === "Race"
          ? raceDetail?.raceResults
          : activeSession === "Sprint"
            ? raceDetail?.sprintResults
            : undefined;
      if (results && results.length > 0) {
        // Races: "front" and "midfield" follow the official finishing order, not lap speed.
        const pos = new Map(
          results
            .filter((r) => r.positionNumber != null)
            .map((r) => [r.driverCode.toUpperCase(), r.positionNumber as number]),
        );
        const classified = driversWithLaps
          .map((g) => ({ g, p: pos.get(g.driverCode.toUpperCase()) }))
          .filter((x): x is { g: (typeof driversWithLaps)[number]; p: number } => x.p != null);
        const front = classified.reduce<(typeof classified)[number] | null>(
          (best, x) => (!best || x.p < best.p ? x : best),
          null,
        );
        const mid = classified
          .filter((x) => x.p >= 8 && x.p <= 14)
          .reduce<(typeof classified)[number] | null>(
            (best, x) => (!best || Math.abs(x.p - 10) < Math.abs(best.p - 10) ? x : best),
            null,
          );
        if (front && mid) {
          list.push({
            id: "midfield",
            label: "Front vs midfield",
            hint: `${front.g.driverCode} vs ${mid.g.driverCode}`,
            codes: [front.g.driverCode, mid.g.driverCode],
          });
        }
      } else {
        const mid = ranked[Math.min(7, ranked.length - 1)];
        if (mid !== ranked[0]) {
          list.push({
            id: "midfield",
            label: "Fastest vs 8th fastest",
            hint: `${ranked[0].driverCode} vs ${mid.driverCode}`,
            codes: [ranked[0].driverCode, mid.driverCode],
          });
        }
      }
    }
    return list;
  }, [driversWithLaps, activeSession, raceDetail]);

  const applyMatchup = useCallback(
    (codes: [string, string]) => {
      if (!activeSession) return;
      const specs: SlotSpec[] = [];
      for (const code of codes) {
        const group = driverGroupByCode.get(code);
        if (!group) continue;
        specs.push({
          uid: nextSlotUid(),
          year,
          round,
          session: activeSession,
          driverCode: code,
          lapNumber: group.fastestLap?.lapNumber ?? group.laps[0]?.lapNumber ?? null,
        });
      }
      if (specs.length === 2) setSlotSpecs(specs);
    },
    [activeSession, driverGroupByCode, nextSlotUid, year, round],
  );

  // Keep Zustand store loosely synced for primary-year slots (never clears cross-year state)
  const primarySyncSig = useMemo(
    () =>
      slotSpecs
        .filter((s) => s.year === year && s.round === round && s.driverCode)
        .map((s) => `${s.driverCode}:${s.lapNumber ?? ""}`)
        .join("|"),
    [slotSpecs, year, round],
  );

  useEffect(() => {
    if (!primarySyncSig) return;
    const primaryOnly = slotSpecs.filter(
      (s) => s.year === year && s.round === round && s.driverCode,
    );
    if (primaryOnly.length === 0) return;
    setTelemetryDrivers(primaryOnly.map((s) => s.driverCode));
    for (const s of primaryOnly) {
      if (s.lapNumber != null) {
        setTelemetryLap(s.driverCode, s.lapNumber);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primarySyncSig]);

  // 4b. Fetch secondary season contexts (raceDetail + session laps + corners) for any cross-year slot
  const crossEraKeysSig = useMemo(() => {
    const unique = new Set<string>();
    for (const spec of slotSpecs) {
      if (spec.year === year && spec.round === round && spec.session === activeSession) continue;
      unique.add(buildEraContextKey(spec.year, spec.round, spec.session));
    }
    return Array.from(unique).sort().join("|");
  }, [slotSpecs, year, round, activeSession]);

  useEffect(() => {
    if (!crossEraKeysSig) return;
    const neededSpecs = new Map<string, SlotSpec>();
    for (const spec of slotSpecs) {
      if (spec.year === year && spec.round === round && spec.session === activeSession) continue;
      const ctxKey = buildEraContextKey(spec.year, spec.round, spec.session);
      if (!neededSpecs.has(ctxKey)) neededSpecs.set(ctxKey, spec);
    }

    // Clear failed flags for contexts no longer active so selecting them again retries cleanly
    for (const fk of Array.from(eraFailedRef.current)) {
      if (!neededSpecs.has(fk)) eraFailedRef.current.delete(fk);
    }

    const toFetch = Array.from(neededSpecs.entries()).filter(
      ([ctxKey]) =>
        !eraInFlightRef.current.has(ctxKey) &&
        !eraResolvedRef.current.has(ctxKey) &&
        !eraFailedRef.current.has(ctxKey),
    );
    if (toFetch.length === 0) return;

    for (const [ctxKey] of toFetch) {
      eraInFlightRef.current.add(ctxKey);
    }

    setEraContextMap((prev) => {
      const next = { ...prev };
      for (const [ctxKey, spec] of toFetch) {
        if (!next[ctxKey]?.lapsBundle) {
          next[ctxKey] = {
            year: spec.year,
            round: spec.round,
            requestedSession: spec.session,
            resolvedSession: spec.session,
            raceDetail: null,
            lapsBundle: null,
            corners: null,
            driversWithLaps: [],
            driverGroupByCode: new Map(),
            entrantByCode: new Map(),
            theoreticalBest: {},
            loading: true,
          };
        }
      }
      return next;
    });

    for (const [ctxKey, spec] of toFetch) {
      api
        .getRaceDetail(spec.year, spec.round)
        .then(async (detail) => {
          const resolvedSession = resolveCompatibleSession(
            detail.race.tiSessions ?? [],
            spec.session,
          );
          const [bundle, cornersData] = await Promise.all([
            api.getSessionLaps(spec.year, spec.round, resolvedSession),
            api.getSessionCorners(spec.year, spec.round, resolvedSession).catch(() => null),
          ]);
          const parsedGroups = parseSessionDriverLaps(bundle).filter((g) => g.laps.length > 0);
          const groupMap = new Map(parsedGroups.map((g) => [g.driverCode, g]));
          const entrantMap = new Map(
            (detail.entrants ?? []).map((e) => [e.driverCode.toUpperCase(), e]),
          );
          const idealMap = computeTheoreticalBest(bundle.laps);

          eraInFlightRef.current.delete(ctxKey);
          eraFailedRef.current.delete(ctxKey);
          eraResolvedRef.current.add(ctxKey);
          if (!isMountedRef.current) return;

          setEraContextMap((prev) => ({
            ...prev,
            [ctxKey]: {
              year: spec.year,
              round: spec.round,
              requestedSession: spec.session,
              resolvedSession,
              raceDetail: detail,
              lapsBundle: bundle,
              corners: cornersData,
              driversWithLaps: parsedGroups,
              driverGroupByCode: groupMap,
              entrantByCode: entrantMap,
              theoreticalBest: idealMap,
              loading: false,
            },
          }));
        })
        .catch((err: unknown) => {
          eraInFlightRef.current.delete(ctxKey);
          eraFailedRef.current.add(ctxKey);
          if (!isMountedRef.current) return;
          setEraContextMap((prev) => ({
            ...prev,
            [ctxKey]: {
              year: spec.year,
              round: spec.round,
              requestedSession: spec.session,
              resolvedSession: spec.session,
              raceDetail: null,
              lapsBundle: null,
              corners: null,
              driversWithLaps: [],
              driverGroupByCode: new Map(),
              entrantByCode: new Map(),
              theoreticalBest: {},
              loading: false,
              error:
                err instanceof Error
                  ? err.message
                  : `Unable to load ${spec.year} ${spec.session} telemetry.`,
            },
          }));
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crossEraKeysSig, eraRetryTick]);

  // 4c. Auto-reconcile cross-year slot driver & fastest lap as soon as its era context finishes loading
  useEffect(() => {
    if (slotSpecs.length === 0) return;

    let changed = false;
    const nextSpecs = slotSpecs.map((spec, idx) => {
      const isPrimaryCtx =
        spec.year === year && spec.round === round && spec.session === activeSession;
      if (isPrimaryCtx) return spec;

      const ctxKey = buildEraContextKey(spec.year, spec.round, spec.session);
      const ctx = eraContextMap[ctxKey];
      if (!ctx || ctx.loading || ctx.error || ctx.driversWithLaps.length === 0) {
        return spec;
      }

      const usedInSameYear = new Set(
        slotSpecs
          .filter((other, oIdx) => oIdx !== idx && other.year === spec.year && other.round === spec.round && other.driverCode)
          .map((other) => other.driverCode),
      );

      let targetCode = spec.driverCode;
      if (!targetCode || !ctx.driverGroupByCode.has(targetCode)) {
        const candidates = [
          spec.preferredDriverCode,
          slotSpecs[0]?.driverCode,
        ].filter((c): c is string => Boolean(c));

        const matchedPreferred = candidates.find(
          (c) => ctx.driverGroupByCode.has(c) && !usedInSameYear.has(c),
        );
        const fallbackFastest =
          ctx.driversWithLaps.find((g) => !usedInSameYear.has(g.driverCode))?.driverCode ??
          ctx.driversWithLaps[0].driverCode;
        targetCode = matchedPreferred ?? fallbackFastest;
      }

      const grp = ctx.driverGroupByCode.get(targetCode);
      if (!grp || grp.laps.length === 0) return spec;

      const hasValidLap =
        spec.lapNumber != null && grp.laps.some((l) => l.lapNumber === spec.lapNumber);
      const targetLap = hasValidLap
        ? spec.lapNumber!
        : grp.fastestLap?.lapNumber ?? grp.laps[0].lapNumber;

      if (targetCode !== spec.driverCode || targetLap !== spec.lapNumber) {
        changed = true;
        return {
          ...spec,
          driverCode: targetCode,
          lapNumber: targetLap,
        };
      }
      return spec;
    });

    if (changed) {
      setSlotSpecs(nextSpecs);
    }
  }, [slotSpecs, eraContextMap, year, round, activeSession]);

  // Determine whether multiple seasons are active across slots
  const distinctSlotYears = useMemo(
    () => Array.from(new Set(slotSpecs.map((s) => s.year))).sort((a, b) => b - a),
    [slotSpecs],
  );
  const isCrossYearMode = distinctSlotYears.length > 1;

  // Build resolved active slots with unique slotId ("2026:VER"), displayCode ("VER '26"), & distinct trace colors
  const activeSlots = useMemo<ResolvedSlot[]>(() => {
    const rawSlots: Array<Omit<ResolvedSlot, "traceColor" | "isTeammateSecondary">> = [];

    for (const spec of slotSpecs) {
      const isPrimaryCtx =
        spec.year === year && spec.round === round && spec.session === activeSession;
      const ctx = isPrimaryCtx
        ? null
        : eraContextMap[buildEraContextKey(spec.year, spec.round, spec.session)];

      const group = isPrimaryCtx
        ? driverGroupByCode.get(spec.driverCode)
        : ctx?.driverGroupByCode.get(spec.driverCode);
      if (!group) continue;

      const chosenLapNum =
        spec.lapNumber ?? group.fastestLap?.lapNumber ?? group.laps[0]?.lapNumber ?? null;
      if (chosenLapNum == null) continue;

      const lapMeta = group.laps.find((l) => l.lapNumber === chosenLapNum) ?? null;
      const entrant = isPrimaryCtx
        ? entrantByCode.get(group.driverCode.toUpperCase())
        : ctx?.entrantByCode.get(group.driverCode.toUpperCase());
      const resolvedSession = isPrimaryCtx ? activeSession : (ctx?.resolvedSession ?? spec.session);
      const theoreticalBest = isPrimaryCtx
        ? theoreticalBestMap[group.driverCode.toUpperCase()]
        : ctx?.theoreticalBest[group.driverCode.toUpperCase()];

      const slotId = `${spec.year}:${group.driverCode}`;
      const displayCode = isCrossYearMode
        ? `${group.driverCode} '${String(spec.year).slice(-2)}`
        : group.driverCode;

      rawSlots.push({
        uid: spec.uid,
        slotId,
        displayCode,
        year: spec.year,
        round: spec.round,
        requestedSession: spec.session,
        resolvedSession,
        driverCode: group.driverCode,
        driverName: group.fullName,
        team: group.team,
        teamColor: entrant?.teamColor || group.teamColor,
        entrant,
        driverImagePath: entrant?.driverImagePath,
        headshotUrl: entrant?.headshotUrl,
        group,
        lapNumber: chosenLapNum,
        lapMeta,
        cacheKey: buildTelemetryKey(
          spec.year,
          spec.round,
          resolvedSession,
          group.driverCode,
          chosenLapNum,
        ),
        theoreticalBest,
      });
    }

    return assignDistinctDriverColors(rawSlots);
  }, [
    slotSpecs,
    year,
    round,
    activeSession,
    eraContextMap,
    driverGroupByCode,
    entrantByCode,
    theoreticalBestMap,
    isCrossYearMode,
  ]);

  const resolvedSlotByUid = useMemo(
    () => new Map(activeSlots.map((s) => [s.uid, s])),
    [activeSlots],
  );

  // Always prefer the newest year's valid corners.json (preferring 2026 when CornerNumber.length > 0)
  const canonicalCorners = useMemo<TiCornersRaw | null>(() => {
    const validCandidates: Array<{ seasonYear: number; data: TiCornersRaw }> = [];
    const fallbackCandidates: Array<{ seasonYear: number; data: TiCornersRaw }> = [];

    if (corners) {
      if ((corners.CornerNumber?.length ?? 0) > 0) {
        validCandidates.push({ seasonYear: year, data: corners });
      } else {
        fallbackCandidates.push({ seasonYear: year, data: corners });
      }
    }

    for (const spec of slotSpecs) {
      if (spec.year === year && spec.round === round && spec.session === activeSession) continue;
      const ctx = eraContextMap[buildEraContextKey(spec.year, spec.round, spec.session)];
      if (!ctx?.corners) continue;
      if ((ctx.corners.CornerNumber?.length ?? 0) > 0) {
        validCandidates.push({ seasonYear: spec.year, data: ctx.corners });
      } else {
        fallbackCandidates.push({ seasonYear: spec.year, data: ctx.corners });
      }
    }

    if (validCandidates.length > 0) {
      validCandidates.sort((a, b) => b.seasonYear - a.seasonYear);
      return validCandidates[0].data;
    }
    if (fallbackCandidates.length > 0) {
      fallbackCandidates.sort((a, b) => b.seasonYear - a.seasonYear);
      return fallbackCandidates[0].data;
    }
    return corners;
  }, [corners, year, round, activeSession, slotSpecs, eraContextMap]);

  // 5. Keep URL ?session=...&drivers=...&laps=...&compare=... synced cleanly with active slots
  const allSpecsResolved =
    slotSpecs.length > 0 &&
    slotSpecs.every((s) => s.driverCode.length > 0 && s.lapNumber != null);

  const primaryResolvedSlots = useMemo(
    () => activeSlots.filter((s) => s.year === year && s.round === round),
    [activeSlots, year, round],
  );
  const crossResolvedSlots = useMemo(
    () => activeSlots.filter((s) => s.year !== year || s.round !== round),
    [activeSlots, year, round],
  );

  const desiredDriversStr = primaryResolvedSlots.map((s) => s.driverCode).join(",");
  const desiredLapsStr = primaryResolvedSlots.map((s) => s.lapNumber).join(",");
  const desiredCompareStr = crossResolvedSlots
    .map((s) => `${s.year}:${s.round}:${s.driverCode}:${s.lapNumber}`)
    .join(",");

  useEffect(() => {
    const sessionKey = `${year}:${round}:${activeSession}`;
    if (
      !activeSession ||
      hydratedSessionKey !== sessionKey ||
      !allSpecsResolved ||
      activeSlots.length === 0
    ) {
      return;
    }

    const curCompare = urlCompare ?? "";
    const curDrivers = urlDrivers ?? "";
    const curLaps = urlLaps ?? "";

    if (
      urlSession === activeSession &&
      curDrivers === desiredDriversStr &&
      curLaps === desiredLapsStr &&
      curCompare === desiredCompareStr
    ) {
      return;
    }

    const next = new URLSearchParams(searchParams);
    next.set("session", activeSession);
    if (desiredDriversStr) {
      next.set("drivers", desiredDriversStr);
      next.set("laps", desiredLapsStr);
    } else {
      next.delete("drivers");
      next.delete("laps");
    }
    if (desiredCompareStr) {
      next.set("compare", desiredCompareStr);
    } else {
      next.delete("compare");
    }
    setSearchParams(next, { replace: true });
  }, [
    year,
    round,
    activeSession,
    hydratedSessionKey,
    allSpecsResolved,
    activeSlots.length,
    desiredDriversStr,
    desiredLapsStr,
    desiredCompareStr,
    urlSession,
    urlDrivers,
    urlLaps,
    urlCompare,
    searchParams,
    setSearchParams,
  ]);

  // 6. Fetch per-lap telemetry payloads in parallel across all active slot years
  const activeSlotSignature = activeSlots.map((s) => s.cacheKey).join("|");

  useEffect(() => {
    if (!activeSession || activeSlots.length === 0) return;

    const activeKeySet = new Set(activeSlots.map((s) => s.cacheKey));
    for (const fk of Array.from(failedKeysRef.current)) {
      if (!activeKeySet.has(fk)) {
        failedKeysRef.current.delete(fk);
      }
    }

    const toFetch = activeSlots.filter(
      (slot) =>
        !inFlightKeysRef.current.has(slot.cacheKey) &&
        !resolvedKeysRef.current.has(slot.cacheKey) &&
        !failedKeysRef.current.has(slot.cacheKey),
    );
    if (toFetch.length === 0) return;

    for (const slot of toFetch) {
      inFlightKeysRef.current.add(slot.cacheKey);
    }

    setTelemetryMap((prev) => {
      const next = { ...prev };
      for (const slot of toFetch) {
        if (!next[slot.cacheKey]?.payload) {
          next[slot.cacheKey] = { loading: true };
        }
      }
      return next;
    });

    for (const slot of toFetch) {
      const key = slot.cacheKey;
      api
        .getLapTelemetry(
          slot.year,
          slot.round,
          slot.resolvedSession,
          slot.driverCode,
          slot.lapNumber,
        )
        .then((payload) => {
          inFlightKeysRef.current.delete(key);
          failedKeysRef.current.delete(key);
          resolvedKeysRef.current.add(key);
          if (!isMountedRef.current) return;
          setTelemetryMap((prev) => ({
            ...prev,
            [key]: { payload, loading: false },
          }));
        })
        .catch((err: unknown) => {
          inFlightKeysRef.current.delete(key);
          failedKeysRef.current.add(key);
          if (!isMountedRef.current) return;
          setTelemetryMap((prev) => ({
            ...prev,
            [key]: {
              loading: false,
              error: err instanceof Error ? err.message : "Telemetry unavailable for this lap.",
            },
          }));
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlotSignature, activeSession, year, round, retryTick]);

  const handleRetrySlot = useCallback((cacheKey: string) => {
    failedKeysRef.current.delete(cacheKey);
    resolvedKeysRef.current.delete(cacheKey);
    setTelemetryMap((prev) => {
      const next = { ...prev };
      delete next[cacheKey];
      return next;
    });
    setRetryTick((n) => n + 1);
  }, []);

  const handleRetryEraContext = useCallback((ctxKey: string) => {
    eraFailedRef.current.delete(ctxKey);
    eraResolvedRef.current.delete(ctxKey);
    setEraContextMap((prev) => {
      const next = { ...prev };
      delete next[ctxKey];
      return next;
    });
    setEraRetryTick((n) => n + 1);
  }, []);

  // Build aligned telemetry bundle, adaptive mini-sector dominance, Speed-Regime DNA, & Corner metrics
  const aligned = useMemo(() => {
    const inputs: DriverTelemetryInput[] = [];
    for (const slot of activeSlots) {
      const entry = telemetryMap[slot.cacheKey];
      if (!entry?.payload) continue;
      inputs.push({
        slotId: slot.slotId,
        displayCode: slot.displayCode,
        driverCode: slot.driverCode,
        driverName: slot.driverName,
        team: slot.team,
        teamColor: slot.teamColor,
        traceColor: slot.traceColor,
        isTeammateSecondary: slot.isTeammateSecondary,
        lapNumber: slot.lapNumber,
        lapMeta: slot.lapMeta,
        payload: entry.payload,
        seasonYear: slot.year,
      });
    }
    if (inputs.length === 0) return null;
    return alignTelemetrySeries(inputs, 10, year);
  }, [activeSlots, telemetryMap, year]);

  const dominance = useMemo(() => {
    if (!aligned || aligned.drivers.length === 0) return null;
    return computeTrackDominance(aligned.drivers);
  }, [aligned]);

  const cornerRows = useMemo(() => {
    if (!aligned || aligned.drivers.length === 0) return [];
    return computeCornerMetrics(aligned.drivers, canonicalCorners);
  }, [aligned, canonicalCorners]);

  const speedRegimeDna = useMemo(() => {
    if (!aligned || aligned.drivers.length === 0) return [];
    return computeSpeedRegimeDna(aligned.drivers, canonicalCorners);
  }, [aligned, canonicalCorners]);

  const lapStory = useMemo(
    () =>
      aligned
        ? buildLapStory(aligned.drivers, cornerRows, speedRegimeDna, (d) => getTextSafeConstructorColor(d.traceColor))
        : null,
    [aligned, cornerRows, speedRegimeDna],
  );

  const straightModeZoneCount = useMemo(() => {
    const mapped = computeStraightModeDistanceRanges(aligned?.drivers[0], canonicalCorners).length;
    return mapped > 0 ? mapped : (canonicalCorners?.StraightModeStartX?.length ?? 0);
  }, [aligned, canonicalCorners]);

  const entrantsBySlot = useMemo(() => {
    const map: Record<string, EntrantInfo | undefined> = {};
    for (const slot of activeSlots) {
      map[slot.slotId] = slot.entrant;
    }
    return map;
  }, [activeSlots]);

  const theoreticalBestBySlot = useMemo(() => {
    const map: Record<string, TheoreticalBestInfo> = {};
    for (const slot of activeSlots) {
      if (slot.theoreticalBest) {
        map[slot.slotId] = slot.theoreticalBest;
      }
    }
    return map;
  }, [activeSlots]);

  const anyEraLoading = slotSpecs.some((spec) => {
    if (spec.year === year && spec.round === round && spec.session === activeSession) return false;
    const ctx = eraContextMap[buildEraContextKey(spec.year, spec.round, spec.session)];
    return !ctx || ctx.loading;
  });

  const anyTelemetryLoading =
    anyEraLoading ||
    activeSlots.some((slot) => telemetryMap[slot.cacheKey]?.loading === true);

  // Weather summary (primary session)
  const weatherSummary = useMemo(() => {
    const w = lapsBundle?.weather;
    if (!w || !w.wAT?.length || !w.wTT?.length) return null;
    const mid = Math.floor(w.wAT.length / 2);
    const air = w.wAT[mid];
    const track = w.wTT[mid];
    const rain = w.wR?.some((v) => Boolean(v));
    if (!Number.isFinite(air) || !Number.isFinite(track)) return null;
    return { air, track, rain: Boolean(rain) };
  }, [lapsBundle]);

  const buildDriverOptions = useCallback(
    (groups: DriverLapGroup[]): SelectOption[] =>
      groups.map((g, idx) => ({
        value: g.driverCode,
        label: `${g.driverCode} · ${g.lastName || g.fullName}`,
        sublabel: g.fastestLap?.lapTimeSec
          ? `P${idx + 1} ${formatLapTime(g.fastestLap.lapTimeSec)}`
          : g.team,
        dotColor: g.teamColor,
      })),
    [],
  );

  const primaryDriverSelectOptions = useMemo<SelectOption[]>(
    () => buildDriverOptions(driversWithLaps),
    [buildDriverOptions, driversWithLaps],
  );

  // Handlers
  const handleSelectSession = (nextSession: string) => {
    if (nextSession === activeSession) return;
    setHydratedSessionKey("");
    setActiveSession(nextSession);
    setSession(nextSession);
    setSessionFallback(null);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("session", nextSession);
    nextParams.delete("laps");
    const curCompare = nextParams.get("compare");
    if (curCompare) {
      const stripped = parseCompareParam(curCompare)
        .map((c) => `${c.year}:${c.round}:${c.driverCode}`)
        .join(",");
      if (stripped) nextParams.set("compare", stripped);
      else nextParams.delete("compare");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleSlotYearChange = (slotIdx: number, nextYearStr: string) => {
    const targetYear = Number(nextYearStr);
    const targetRace = circuitRaceByYear.get(targetYear);
    if (!targetRace) return;

    setSlotSpecs((prev) => {
      const current = prev[slotIdx];
      if (!current || (current.year === targetRace.seasonYear && current.round === targetRace.round)) {
        return prev;
      }

      const next = [...prev];
      const isReturningToPrimary =
        targetRace.seasonYear === year && targetRace.round === round;

      if (isReturningToPrimary) {
        const usedPrimary = new Set(
          prev
            .filter(
              (s, i) => i !== slotIdx && s.year === year && s.round === round && s.driverCode,
            )
            .map((s) => s.driverCode),
        );
        const preferred =
          current.driverCode &&
          driverGroupByCode.has(current.driverCode) &&
          !usedPrimary.has(current.driverCode)
            ? current.driverCode
            : driversWithLaps.find((g) => !usedPrimary.has(g.driverCode))?.driverCode ??
              driversWithLaps[0]?.driverCode ??
              "";
        const grp = driverGroupByCode.get(preferred);
        next[slotIdx] = {
          ...current,
          year,
          round,
          session: activeSession,
          driverCode: preferred,
          lapNumber: grp?.fastestLap?.lapNumber ?? grp?.laps[0]?.lapNumber ?? null,
          preferredDriverCode: undefined,
        };
        return next;
      }

      // Cross-year switch: if switching from the same year as Slot 0, default to Slot 0's driver (e.g. VER '26 -> VER '25!)
      const primaryRefDriver = prev[0]?.driverCode;
      const preferredDriverCode =
        current.year === (prev[0]?.year ?? year) && primaryRefDriver
          ? primaryRefDriver
          : current.driverCode || primaryRefDriver;

      next[slotIdx] = {
        ...current,
        year: targetRace.seasonYear,
        round: targetRace.round,
        session: activeSession,
        driverCode: "",
        lapNumber: null,
        preferredDriverCode,
      };
      return next;
    });
  };

  const handleDriverChange = (slotIdx: number, nextCode: string) => {
    setSlotSpecs((prev) => {
      const current = prev[slotIdx];
      if (!current) return prev;

      const isPrimaryCtx =
        current.year === year && current.round === round && current.session === activeSession;
      const ctx = isPrimaryCtx
        ? null
        : eraContextMap[buildEraContextKey(current.year, current.round, current.session)];
      const groupMap = isPrimaryCtx ? driverGroupByCode : ctx?.driverGroupByCode;
      const nextGrp = groupMap?.get(nextCode);

      const next = [...prev];
      const existingSameYearIdx = next.findIndex(
        (s, i) =>
          i !== slotIdx &&
          s.year === current.year &&
          s.round === current.round &&
          s.driverCode === nextCode,
      );

      if (existingSameYearIdx >= 0) {
        const other = next[existingSameYearIdx];
        next[slotIdx] = {
          ...current,
          driverCode: other.driverCode,
          lapNumber: other.lapNumber,
        };
        next[existingSameYearIdx] = {
          ...other,
          driverCode: current.driverCode,
          lapNumber: current.lapNumber,
        };
      } else {
        next[slotIdx] = {
          ...current,
          driverCode: nextCode,
          lapNumber: nextGrp?.fastestLap?.lapNumber ?? nextGrp?.laps[0]?.lapNumber ?? null,
          preferredDriverCode: nextCode,
        };
      }
      return next;
    });
  };

  const handleLapChange = (slotIdx: number, nextLap: number) => {
    setSlotSpecs((prev) => {
      const current = prev[slotIdx];
      if (!current || current.lapNumber === nextLap) return prev;
      const next = [...prev];
      next[slotIdx] = { ...current, lapNumber: nextLap };
      return next;
    });
  };

  const handleSwapPrimaryDrivers = () => {
    setSlotSpecs((prev) => {
      if (prev.length < 2) return prev;
      const next = [...prev];
      [next[0], next[1]] = [next[1], next[0]];
      return next;
    });
  };

  const handleAddDriver = () => {
    setSlotSpecs((prev) => {
      if (prev.length >= 3) return prev;
      const usedPrimary = new Set(
        prev.filter((s) => s.year === year && s.round === round).map((s) => s.driverCode),
      );
      const candidate = driversWithLaps.find((g) => !usedPrimary.has(g.driverCode));
      if (!candidate) return prev;
      return [
        ...prev,
        {
          uid: nextSlotUid(),
          year,
          round,
          session: activeSession,
          driverCode: candidate.driverCode,
          lapNumber: candidate.fastestLap?.lapNumber ?? candidate.laps[0]?.lapNumber ?? null,
        },
      ];
    });
  };

  const handleRemoveSlot = (slotIdx: number) => {
    setSlotSpecs((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, idx) => idx !== slotIdx);
    });
  };

  const handleCopyShareLink = useCallback(() => {
    const url = window.location.href;
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(url)
      .then(() => {
        if (!isMountedRef.current) return;
        setCopiedLink(true);
        if (copyTimerRef.current != null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          copyTimerRef.current = null;
          if (isMountedRef.current) {
            setCopiedLink(false);
          }
        }, 1800);
      })
      .catch(() => {});
  }, []);

  const handleRetryTopLevel = useCallback(() => {
    if (raceError) {
      setRaceReloadNonce((n) => n + 1);
    } else if (sessionError) {
      setSessionReloadNonce((n) => n + 1);
    }
  }, [raceError, sessionError]);

  const handleInspectCorner = useCallback(() => {
    cockpitSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const buildLapOptions = (group: DriverLapGroup): SelectOption[] =>
    group.laps.map((lap) => {
      const comp = COMPOUND_COLORS[lap.compound] ?? COMPOUND_COLORS.UNKNOWN;
      const flags: string[] = [];
      if (lap.isFastestForDriver) flags.push("★");
      if (lap.isDeleted) flags.push("DEL");
      if (lap.isPitOut) flags.push("OUT");
      if (lap.isPitIn) flags.push("IN");

      return {
        value: String(lap.lapNumber),
        label: `L${lap.lapNumber} · ${formatLapTime(lap.lapTimeSec)}`,
        sublabel:
          [comp.short, ...flags].filter(Boolean).join(" ") +
          (lap.tyreAge != null ? ` (${Math.round(lap.tyreAge)}L)` : ""),
        dotColor: comp.bg,
      };
    });

  const race = raceDetail?.race;
  const gpShortTitle = (race?.shortName ?? `Round ${round}`).replace(/ Grand Prix$/i, " GP");

  const hasStraightModeGeometry = (canonicalCorners?.StraightModeStartX?.length ?? 0) > 0;
  const hasDrsOrOvertakeGeometry = (canonicalCorners?.OvertakeActivationX?.length ?? 0) > 0;
  const has2026Slot = activeSlots.some((s) => s.year >= 2026) || year >= 2026;
  const showZoneTogglePill = has2026Slot || hasStraightModeGeometry || hasDrsOrOvertakeGeometry;
  const zoneToggleLabel = has2026Slot || hasStraightModeGeometry ? "Straight mode" : "DRS zones";

  const crossEraBanner = useMemo(
    () => buildCrossEraBannerLabel(distinctSlotYears),
    [distinctSlotYears],
  );

  // Top Rail Switcher (2D Track | G-G Circle) embedded directly in Sticky Rail Header
  const railHeaderSwitcher = (
    <div className="inline-flex items-center rounded-md border border-white/[0.08] bg-surface-raised p-0.5">
      <button
        type="button"
        onClick={() => setRailView("track")}
        className={cn(
          "data-touch-target min-h-6 min-w-6 inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-semibold transition cursor-pointer",
          railView === "track"
            ? "bg-brand text-white shadow-sm"
            : "text-zinc-400 hover:text-zinc-100",
        )}
      >
        <Compass className="h-3 w-3" />
        2D Track
      </button>
      <button
        type="button"
        onClick={() => setRailView("gg")}
        className={cn(
          "data-touch-target min-h-6 min-w-6 inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-semibold transition cursor-pointer",
          railView === "gg"
            ? "bg-brand text-white shadow-sm"
            : "text-zinc-400 hover:text-zinc-100",
        )}
      >
        <Disc className="h-3 w-3" />
        G-G Circle
      </button>
    </div>
  );

  if (!hasLapData(year)) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-4 p-8 text-center">
          <h1 className="font-display text-lg font-semibold text-white">{gpShortTitle} {year}</h1>
          <p className="text-sm text-zinc-300">Telemetry and lap times start in 2018, so there is nothing to show for this race.</p>
          <Link to={`/${year}/race/${round}`} className={buttonVariants({ variant: "default" })}>See the race result</Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {/* 1. Single Compact Command Bar — GP Badge + Inline Session Pills + Cross-Era Badge + Weather + Toggle Pills + Copy Link */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-surface-raised/95 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Badge variant="primary" className="px-1.5 py-0 font-mono text-xs">
              R{String(round).padStart(2, "0")}
            </Badge>
            <h1 className="font-display text-sm font-bold tracking-tight text-white truncate max-w-[170px] sm:max-w-[220px]">
              {gpShortTitle}
            </h1>
          </div>

          <div className="hidden h-4 w-px bg-white/10 sm:block" />

          {/* Session pills from sm up; one select on phones */}
          <div className="flex flex-wrap items-center gap-1">
            {raceLoading ? (
              <Skeleton className="h-9 w-44 sm:h-7" />
            ) : availableSessions.length > 0 ? (
              <>
                <ReuiSelect
                  ariaLabel="Select session"
                  value={activeSession}
                  onValueChange={handleSelectSession}
                  options={availableSessions.map((ses) => ({
                    value: ses,
                    label: SESSION_SHORT_LABELS[ses] ?? ses,
                  }))}
                  className="h-9 min-h-0 min-w-[112px] px-2.5 font-mono text-xs font-semibold sm:hidden"
                />
                <div className="hidden flex-wrap items-center gap-1 sm:flex">
                  {availableSessions.map((ses) => {
                    const isActive = ses === activeSession;
                    return (
                      <button
                        key={ses}
                        type="button"
                        onClick={() => handleSelectSession(ses)}
                        className={cn(
                          "data-touch-target h-9 rounded border px-2.5 font-mono text-xs font-semibold transition cursor-pointer sm:h-7 sm:px-2",
                          isActive
                            ? "border-red-500/50 bg-brand text-white shadow-sm shadow-red-950/60"
                            : "border-white/[0.08] bg-surface-raised text-zinc-400 hover:border-white/20 hover:text-zinc-100",
                        )}
                      >
                        {SESSION_SHORT_LABELS[ses] ?? ses}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <Badge variant="outline" className="text-xs text-zinc-500">
                No sessions synced
              </Badge>
            )}
          </div>

          {/* Sleek Cross-Era Mode Indicator Pill when comparing across multiple seasons */}
          {crossEraBanner && (
            <div className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 via-sky-500/10 to-amber-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-200 shadow-sm shadow-cyan-950/40">
              <Layers className="h-3 w-3 shrink-0 text-cyan-300" />
              <span className="truncate">{crossEraBanner}</span>
            </div>
          )}
        </div>

        {/* Right: Weather + Corners/Straight toggles (phones see these only in Pro mode), then one More menu */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className={cn("flex flex-wrap items-center gap-1.5", viewMode === "story" && "max-sm:hidden")}>
            {weatherSummary && (
              <div
                className="hidden items-center gap-1.5 rounded-md border border-white/[0.07] bg-surface-sunken px-2 py-0.5 font-mono text-xs text-zinc-300 xl:inline-flex tabular-nums"
                title={`Air ${weatherSummary.air.toFixed(1)}°C · Track ${weatherSummary.track.toFixed(1)}°C`}
              >
                <Thermometer className="h-3 w-3 text-amber-400" />
                <span>{weatherSummary.air.toFixed(0)}°</span>
                <span className="text-zinc-600">/</span>
                <span className="text-zinc-200">{weatherSummary.track.toFixed(0)}°C</span>
                {weatherSummary.rain && (
                  <span className="rounded bg-sky-500/20 px-1 text-xs font-bold text-sky-300">
                    WET
                  </span>
                )}
              </div>
            )}

            {[
              ...(showZoneTogglePill
                ? [
                    {
                      label: zoneToggleLabel,
                      tooltip:
                        zoneToggleLabel === "Straight mode"
                          ? "Highlight 2026 Active-Aero Straight Mode (low-drag wing) zones on the track map and telemetry charts."
                          : "Highlight DRS activation zones on the track map and telemetry charts.",
                      active: showStraightModeZones,
                      toggle: () => setShowStraightModeZones(!showStraightModeZones),
                      activeClass: "border-white/25 bg-white/10 text-zinc-100",
                    },
                  ]
                : []),
              {
                label: "Corners",
                tooltip:
                  "Show turn numbers (T1, T2, …) and vertical corner reference markers across the track map and speed trace.",
                active: showCornerNumbers,
                toggle: () => setShowCornerNumbers(!showCornerNumbers),
                activeClass: "border-white/25 bg-white/10 text-zinc-100",
              },
            ].map((pill) => (
              <SimpleTooltip key={pill.label} content={pill.tooltip}>
                <button
                  type="button"
                  aria-pressed={pill.active}
                  onClick={pill.toggle}
                  className={cn(
                    "h-9 rounded-md border px-2.5 text-xs font-medium transition cursor-pointer sm:h-8 sm:px-3",
                    pill.active
                      ? pill.activeClass
                      : "border-white/[0.07] bg-surface-raised text-zinc-400 hover:border-white/15 hover:text-zinc-200",
                  )}
                >
                  {pill.label}
                </button>
              </SimpleTooltip>
            ))}
          </div>

          <TelemetryMoreMenu>
            <Link
              to={`/${year}/race/${round}`}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full justify-start")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Race Weekend
            </Link>
            <Button
              variant="outline"
              size="sm"
              disabled={!lapStory}
              onClick={() => {
                if (lapStory) exportStoryPng(lapStory);
              }}
              className="w-full justify-start"
            >
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
              Save as image
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyShareLink}
              className={cn("w-full justify-start", copiedLink && "border-emerald-500/40 text-emerald-300")}
              title="Copy shareable telemetry URL (includes cross-era compare params)"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {copiedLink ? "Copied" : "Copy link"}
            </Button>
            {[
              {
                label: "Dirty air",
                tooltip:
                  "Show the gap-to-car-ahead channel to spot slipstream tow and aerodynamic dirty-air turbulence.",
                active: showDirtyAirChannel,
                toggle: () => setShowDirtyAirChannel(!showDirtyAirChannel),
              },
              {
                label: "Elevation",
                tooltip:
                  "Overlay the track elevation profile (Z-axis) to inspect gradient changes and verify lap distance alignment.",
                active: showElevationCheck,
                toggle: () => setShowElevationCheck(!showElevationCheck),
              },
            ].map((pill) => (
              <Button
                key={pill.label}
                variant="outline"
                size="sm"
                aria-pressed={pill.active}
                title={pill.tooltip}
                onClick={pill.toggle}
                className={cn("w-full justify-start", pill.active && "border-white/25 bg-white/10 text-zinc-100")}
              >
                {pill.label}
              </Button>
            ))}
            {slotSpecs.map((spec, idx) => {
              const resolved = resolvedSlotByUid.get(spec.uid) ?? null;
              const name = resolved?.displayCode ?? spec.driverCode;
              const fastestLapNum = resolved?.group.fastestLap?.lapNumber;
              const isOnFastest =
                resolved != null && fastestLapNum != null && resolved.lapNumber === fastestLapNum;
              return (
                <div key={spec.uid} className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                  <p className="font-mono text-xs font-semibold text-zinc-300">
                    Slot {idx + 1}{name ? ` · ${name}` : ""}
                  </p>
                  {circuitYearOptions.length > 1 && (idx >= 1 || spec.year !== year || spec.round !== round) && (
                    <div role="group" aria-label={`Season for slot ${idx + 1}`} className="flex flex-wrap gap-1">
                      {circuitYearOptions.map((opt) => {
                        const active = opt.value === String(spec.year);
                        return (
                          <Button
                            key={opt.value}
                            variant="outline"
                            size="sm"
                            aria-pressed={active}
                            title={opt.sublabel}
                            onClick={() => handleSlotYearChange(idx, opt.value)}
                            className={cn("font-mono", active && "border-white/25 bg-white/10 text-zinc-100")}
                          >
                            {opt.label}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!fastestLapNum || isOnFastest}
                    onClick={() => {
                      if (fastestLapNum != null) handleLapChange(idx, fastestLapNum);
                    }}
                    className="w-full justify-start whitespace-normal text-left"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    {isOnFastest
                      ? `On ${name}'s fastest valid lap`
                      : `Jump to fastest valid lap${fastestLapNum != null ? ` (L${fastestLapNum})` : ""}`}
                  </Button>
                  {idx >= 1 && slotSpecs.length > 1 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleRemoveSlot(idx)}
                      className="w-full justify-start whitespace-normal text-left"
                    >
                      <X className="h-3.5 w-3.5" />
                      Remove {name || `slot ${idx + 1}`} from comparison
                    </Button>
                  )}
                </div>
              );
            })}
            {slotSpecs.length >= 2 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleSwapPrimaryDrivers}
                className="w-full justify-start whitespace-normal text-left"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Swap reference driver 1 and compare driver 2
              </Button>
            )}
            {slotSpecs.length < 3 && driversWithLaps.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleAddDriver}
                className="w-full justify-start whitespace-normal text-left"
              >
                <Plus className="h-3.5 w-3.5 text-red-400" />
                {slotSpecs.length === 1 ? "Add compare driver" : "Add 3rd driver"}
              </Button>
            )}
          </TelemetryMoreMenu>
        </div>
      </div>

      {sessionFallback && (
        <p role="status" className="rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-300">
          {sessionFallback.requested} is not part of this weekend, so {sessionFallback.shown} is shown.
        </p>
      )}

      {/* Top-Level Error State */}
      {(raceError || sessionError) && (
        <Card className="border-red-500/30 bg-red-950/20">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs text-red-200">
            <div className="flex min-w-0 items-center gap-3">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <div className="min-w-0">
                <p className="font-semibold text-red-100">Telemetry source unavailable</p>
                <p className="mt-0.5 text-red-300/80">{raceError ?? sessionError}</p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleRetryTopLevel}
                className="h-8 border-red-400/30 bg-red-950/40 text-red-100 hover:border-red-300/50 hover:bg-red-900/50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
              <Link
                to={`/${year}/race/${round}`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8 border-white/15 bg-surface-raised/80 text-zinc-200 hover:border-white/25 hover:text-white",
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Race Weekend
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. Slim Horizontal Driver & Lap Deck (with Cross-Year Season Selector Pill on Compare Slots) */}
      <div className="flex flex-wrap items-stretch gap-2">
        {sessionLoading && slotSpecs.length === 0 ? (
          <>
            <Skeleton className="h-[52px] min-w-0 w-full rounded-xl sm:min-w-[280px] sm:w-auto sm:flex-1" />
            <Skeleton className="h-[52px] min-w-0 w-full rounded-xl sm:min-w-[280px] sm:w-auto sm:flex-1" />
          </>
        ) : (
          <>
            {slotSpecs.map((spec, idx) => {
              const resolved = resolvedSlotByUid.get(spec.uid) ?? null;
              const isPrimaryCtx =
                spec.year === year && spec.round === round && spec.session === activeSession;
              const ctxKey = buildEraContextKey(spec.year, spec.round, spec.session);
              const eraCtx = isPrimaryCtx ? null : eraContextMap[ctxKey];
              const isSlotCrossYear = spec.year !== year || spec.round !== round;

              const slotDriverOptions = isPrimaryCtx
                ? primaryDriverSelectOptions
                : buildDriverOptions(eraCtx?.driversWithLaps ?? []);

              const lapOptions = resolved ? buildLapOptions(resolved.group) : [];
              const fastestLapNum = resolved?.group.fastestLap?.lapNumber;
              const cacheEntry = resolved ? telemetryMap[resolved.cacheKey] : undefined;
              const accentColor =
                resolved?.traceColor ?? (isSlotCrossYear ? "#FACC15" : "#e10600");

              return (
                <div
                  key={spec.uid}
                  className={cn(
                    "relative flex min-w-0 w-full flex-col justify-center overflow-hidden rounded-xl border bg-surface-raised/95 px-2.5 py-2 pl-3.5 sm:min-w-[295px] sm:w-auto sm:flex-1",
                    isSlotCrossYear ? "border-amber-400/25" : "border-white/[0.08]",
                  )}
                >
                  {/* Left trace accent bar */}
                  <div
                    className="absolute inset-y-0 left-0 w-1"
                    style={{ backgroundColor: accentColor }}
                  />

                  <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                    <div className="order-1 flex shrink-0 items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: accentColor }}
                        title={
                          idx === 0
                            ? `Reference (${spec.year})`
                            : `Compare Slot ${idx + 1} (${spec.year})`
                        }
                      />

                      {resolved ? (
                        <DriverAvatar
                          year={resolved.year}
                          code={resolved.driverCode}
                          name={resolved.driverName}
                          teamColor={resolved.traceColor}
                          driverImagePath={resolved.driverImagePath}
                          headshotUrl={resolved.headshotUrl}
                          size="sm"
                        />
                      ) : (
                        <div className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-surface-raised font-mono text-xs text-zinc-400">
                          {spec.driverCode || "—"}
                        </div>
                      )}
                    </div>

                    {/* Season shown as a badge on cross-year slots; changed under More */}
                    {isCrossYearMode ? (
                      <span
                        className={cn(
                          "order-1 inline-flex h-7 shrink-0 items-center rounded-md border px-1.5 font-mono text-xs font-bold",
                          spec.year >= 2026
                            ? "border-cyan-400/35 bg-cyan-500/10 text-cyan-300"
                            : "border-amber-400/35 bg-amber-500/10 text-amber-300",
                        )}
                      >
                        {spec.year}
                      </span>
                    ) : null}

                    {/* Driver Dropdown */}
                    <ReuiSelect
                      ariaLabel={`Select Driver ${idx + 1}`}
                      value={resolved?.driverCode ?? spec.driverCode}
                      onValueChange={(nextCode) => handleDriverChange(idx, nextCode)}
                      options={slotDriverOptions}
                      disabled={Boolean(eraCtx?.loading) || slotDriverOptions.length === 0}
                      placeholder={eraCtx?.loading ? `Loading ${spec.year}...` : "Driver..."}
                      className="order-1 h-8 min-h-0 min-w-0 flex-1 px-2 text-xs sm:h-7 sm:min-w-[96px] sm:max-w-[144px]"
                    />

                    {/* Lap Dropdown (Row 2 full-width on <sm, inline middle on sm+) */}
                    <ReuiSelect
                      ariaLabel={`Select lap for ${resolved?.displayCode ?? spec.driverCode}`}
                      value={resolved ? String(resolved.lapNumber) : ""}
                      onValueChange={(val) => handleLapChange(idx, Number(val))}
                      options={lapOptions}
                      disabled={!resolved || lapOptions.length === 0}
                      placeholder={eraCtx?.loading ? "Syncing..." : "Lap..."}
                      className="order-last h-8 min-h-0 w-full basis-full min-w-0 px-2 font-mono text-xs sm:order-2 sm:h-7 sm:w-auto sm:basis-auto sm:min-w-[104px] sm:max-w-[152px] sm:flex-1"
                    />

                    {/* Slot actions (jump to fastest lap, swap, remove) live in the More menu */}
                    {(eraCtx?.loading || cacheEntry?.loading) && (
                      <Loader2 className="order-2 h-3.5 w-3.5 shrink-0 animate-spin text-red-400 sm:order-3" />
                    )}
                  </div>

                  {/* Cross-Year Session Error Recovery */}
                  {eraCtx?.error && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded border border-red-500/25 bg-red-950/30 px-2 py-0.5 text-xs text-red-300">
                      <span className="truncate">
                        {spec.year} session unavailable
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRetryEraContext(ctxKey)}
                          className="inline-flex items-center gap-1 font-semibold text-white hover:text-red-200 cursor-pointer"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSlotYearChange(idx, String(year))}
                          className="font-semibold text-amber-300 underline cursor-pointer"
                        >
                          Use {year}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Per-Slot Telemetry Error Recovery with Instant Retry */}
                  {!eraCtx?.error && resolved && cacheEntry?.error && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded border border-red-500/25 bg-red-950/30 px-2 py-0.5 text-xs text-red-300">
                      <span className="truncate">
                        {resolved.displayCode} Lap {resolved.lapNumber} telemetry failed
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRetrySlot(resolved.cacheKey)}
                          className="inline-flex items-center gap-1 font-semibold text-white hover:text-red-200 cursor-pointer"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          Retry
                        </button>
                        {fastestLapNum != null && fastestLapNum !== resolved.lapNumber && (
                          <button
                            type="button"
                            onClick={() => handleLapChange(idx, fastestLapNum)}
                            className="font-semibold text-emerald-300 underline cursor-pointer"
                          >
                            L{fastestLapNum}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

          </>
        )}
      </div>

      {/* 2b. Detail level + plain-English story */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-400">
          {viewMode === "story"
            ? "Showing the short version. Switch to Pro for every channel and corner."
            : "Showing every channel, table and corner."}
        </p>
        <TelemetryModeToggle mode={viewMode} onChange={setViewMode} />
      </div>
      {viewMode === "story" && matchups.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Suggested matchups">
          <span className="text-sm text-zinc-400">Try a matchup:</span>
          {matchups.map((matchup) => (
            <button
              key={matchup.id}
              type="button"
              onClick={() => applyMatchup(matchup.codes)}
              className="min-h-9 rounded-lg border border-border bg-surface-raised px-3 text-sm text-zinc-200 transition-colors hover:border-white/25 hover:text-white sm:min-h-8"
            >
              {matchup.label}
              <span className="ml-1.5 text-zinc-400">{matchup.hint}</span>
            </button>
          ))}
        </div>
      )}
      {viewMode === "story" && <TelemetryStory story={lapStory} loading={sessionLoading || anyTelemetryLoading} />}

      {/* 3. Main 12-Column Pit-Wall Workspace (lg:grid-cols-12 -> stays 2-column on 1080p @ 150% DPI!) */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-4 lg:sticky lg:top-[60px]">
          {railView === "track" || viewMode === "story" ? (
            <>
              <TrackDominanceMap
                aligned={aligned}
                dominance={dominance}
                corners={canonicalCorners}
                loading={sessionLoading || (anyTelemetryLoading && !aligned)}
                raceName={race?.shortName}
                circuitName={race?.circuitName}
                sessionName={activeSession}
                showStraightModeZones={showStraightModeZones}
                showCornerNumbers={showCornerNumbers}
                headerSwitcher={viewMode === "story" ? undefined : railHeaderSwitcher}
              />
              {viewMode === "pro" && (
                <HaloTelemetryHud
                  aligned={aligned}
                  year={year}
                  corners={canonicalCorners}
                  loading={sessionLoading || (anyTelemetryLoading && !aligned)}
                />
              )}
            </>
          ) : (
            <GgTractionCircle
              aligned={aligned}
              loading={sessionLoading || (anyTelemetryLoading && !aligned)}
              headerSwitcher={railHeaderSwitcher}
            />
          )}
        </div>

        <div ref={cockpitSectionRef} className="lg:col-span-8 scroll-mt-16">
          <TelemetryChartsStack
            aligned={aligned}
            corners={canonicalCorners}
            loading={sessionLoading || (anyTelemetryLoading && !aligned)}
            sessionName={activeSession}
            showStraightModeZones={showStraightModeZones}
            showCornerNumbers={showCornerNumbers}
            showDirtyAirChannel={showDirtyAirChannel}
            showElevationCheck={showElevationCheck}
            compact={viewMode === "story"}
          />
        </div>
      </div>

      {/* 4. Lap Telemetry Summary KPI Cards + Speed-Regime Pace DNA */}
      {viewMode === "pro" && (aligned?.drivers.length || anyTelemetryLoading) ? (
        <section className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-red-400" />
            <h2 className="font-display text-sm font-semibold text-zinc-200">
              Lap summary and best possible lap
            </h2>
          </div>
          <DriverTelemetryKpiCards
            drivers={aligned?.drivers ?? []}
            year={year}
            entrants={raceDetail?.entrants ?? []}
            entrantsBySlot={entrantsBySlot}
            theoreticalBestMap={theoreticalBestMap}
            theoreticalBestBySlot={theoreticalBestBySlot}
            speedRegimeDna={speedRegimeDna}
            straightModeZoneCount={straightModeZoneCount}
            loading={sessionLoading || anyTelemetryLoading}
          />
        </section>
      ) : null}

      {/* 5. Corner-by-Corner Apex Speed & Braking Comparison Table */}
      {viewMode === "pro" && <CornerAnalysisTable
        rows={cornerRows}
        drivers={aligned?.drivers ?? []}
        maxDistance={aligned?.maxDistance ?? 6000}
        onInspectCorner={handleInspectCorner}
        loading={sessionLoading || anyTelemetryLoading}
      />}
    </div>
  );
}

export default TelemetryLabPage;
