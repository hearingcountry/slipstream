import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
} from "@/components/ui/icons";
import type { EntrantInfo, QualifyingResultRow } from "@shared/types";
import {
  COMPOUND_COLORS,
  MINI_SECTOR_COLORS,
  getConstructorColor,
} from "@shared/f1-constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { ReuiSelect, type SelectOption } from "@/components/ui/select";
import { useIsMobile, usePrefersReducedMotion } from "@/hooks/useViewport";
import { cn, formatLapTime } from "@/lib/utils";
import { formatNumber, intlLocale, t, type Locale } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { DriverMeta, ParsedLap } from "./race-utils";

// ============================================================
// Constants & Types
// ============================================================

const SHOOTOUT_DURATION_MS = 3600;
const SECTOR_EPSILON_SEC = 0.0015;

const GATE_A_S1 = 1 << 0;
const GATE_A_S2 = 1 << 1;
const GATE_A_FIN = 1 << 2;
const GATE_B_S1 = 1 << 3;
const GATE_B_S2 = 1 << 4;
const GATE_B_FIN = 1 << 5;
const ALL_GATES_MASK =
  GATE_A_S1 | GATE_A_S2 | GATE_A_FIN | GATE_B_S1 | GATE_B_S2 | GATE_B_FIN;

type SectorStatus = "purple" | "green" | "yellow";
type PlaybackStatus = "completed" | "playing" | "paused";

interface ShootoutDriver {
  code: string;
  driverName: string;
  teamName: string;
  teamColor: string;
  driverImagePath: string | null;
  headshotUrl: string | null;
  positionNumber: number | null;
  positionText: string;
  positionOrder: number;
  lapNumber: number;
  qualiSegment: string | null;
  compound: string;
  tyreLife: number | null;
  s1: number;
  s2: number;
  s3: number;
  sumSec: number;
  displayLapSec: number;
  s1Status: SectorStatus;
  s2Status: SectorStatus;
  s3Status: SectorStatus;
  ms1: string[];
  ms2: string[];
  ms3: string[];
  purpleSectorCount: number;
  purpleMiniCount: number;
}

export interface QualiSectorShootoutProps {
  year: number;
  round: number;
  qualiSessionName: string;
  qualiSegmentFilter: string;
  qualifyingResults: QualifyingResultRow[];
  parsedLaps: ParsedLap[];
  driverMap: Map<string, DriverMeta>;
  entrantByCode: Map<string, EntrantInfo>;
}

// ============================================================
// Pure Helpers
// ============================================================

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function splitLapParts(seconds: number): { mins: number; rem: number } {
  const roundedMs = Math.max(0, Math.round(seconds * 1000));
  const mins = Math.floor(roundedMs / 60000);
  const rem = (roundedMs % 60000) / 1000;
  return { mins, rem };
}

function classifySectorStatus(
  sectorTime: number,
  sessionBest: number | null,
  personalBest: number | null,
): SectorStatus {
  if (sessionBest != null && sectorTime <= sessionBest + SECTOR_EPSILON_SEC) {
    return "purple";
  }
  if (personalBest != null && sectorTime <= personalBest + SECTOR_EPSILON_SEC) {
    return "green";
  }
  return "yellow";
}

function getSectorStatusColor(status: SectorStatus, locale: Locale): {
  text: string;
  dot: string;
  bar: string;
  label: string;
} {
  if (status === "purple") {
    return {
      text: "text-purple-300",
      dot: "#A855F7",
      bar: "#A855F7",
      label: t("qss.overall", locale),
    };
  }
  if (status === "green") {
    return {
      text: "text-emerald-300",
      dot: "#22C55E",
      bar: "#22C55E",
      label: t("qss.pb", locale),
    };
  }
  return {
    text: "text-amber-300",
    dot: "#EAB308",
    bar: "#EAB308",
    label: t("qss.slower", locale),
  };
}

function formatCompactDelta(delta: number, locale: Locale): string {
  if (Math.abs(delta) < 0.0005) return `${formatNumber(0, 3, locale)}s`;
  const sign = delta > 0 ? "+" : "-";
  return `${sign}${formatNumber(Math.abs(delta), 3, locale)}s`;
}

// ============================================================
// NumberFlow Sub-components
// ============================================================

function LapTimeDisplay({
  seconds,
  className,
}: {
  seconds: number;
  className?: string;
}) {
  const locale = useSlipstreamStore((s) => s.language);
  const { mins, rem } = splitLapParts(seconds);
  return (
    <NumberFlowGroup>
      <span className={cn("inline-flex items-baseline font-mono tabular-nums", className)}>
        {mins > 0 && (
          <>
            <NumberFlow value={mins} locales={intlLocale(locale)} respectMotionPreference />
            <span>:</span>
          </>
        )}
        <NumberFlow
          value={rem}
          format={{
            minimumIntegerDigits: mins > 0 ? 2 : 1,
            minimumFractionDigits: 3,
            maximumFractionDigits: 3,
          }}
          suffix={mins > 0 ? undefined : "s"}
          locales={intlLocale(locale)}
          respectMotionPreference
        />
      </span>
    </NumberFlowGroup>
  );
}

function DeltaFlowBadge({
  delta,
  compact = false,
  className,
}: {
  delta: number;
  compact?: boolean;
  className?: string;
}) {
  const locale = useSlipstreamStore((s) => s.language);
  const isTied = Math.abs(delta) < 0.0005;
  const isAhead = delta <= -0.0005;
  const normalizedVal = isTied ? 0 : delta;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded font-mono font-semibold tabular-nums",
        compact ? "px-1 py-0 text-xs leading-tight" : "px-1.5 py-0.5 text-xs",
        isTied
          ? "bg-white/[0.05] text-zinc-300"
          : isAhead
            ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
            : "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30",
        className,
      )}
    >
      <NumberFlow
        value={normalizedVal}
        format={{
          signDisplay: isTied ? "auto" : "always",
          minimumFractionDigits: 3,
          maximumFractionDigits: 3,
        }}
        suffix="s"
        locales={intlLocale(locale)}
        respectMotionPreference
      />
    </span>
  );
}

// ============================================================
// Scoped Keyframe Styles (Purple Radial Burst + Gate Stamp)
// ============================================================

const SHOOTOUT_STYLES = `
.qss-mini-block {
  opacity: 0.14;
  transform: scaleY(0.55);
  transition: opacity 120ms ease-out, transform 170ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform, opacity;
}
.qss-mini-block[data-revealed="true"] {
  opacity: 1;
  transform: scaleY(1);
}
.qss-mini-block[data-purple-flash="true"] {
  animation: qss-purple-burst 560ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes qss-purple-burst {
  0% {
    transform: scaleY(1.48);
    box-shadow: 0 0 12px 2px rgba(168, 85, 247, 0.95), 0 0 4px 1px rgba(243, 232, 255, 0.9);
    filter: brightness(1.55);
  }
  45% {
    transform: scaleY(1.16);
    box-shadow: 0 0 8px 1px rgba(168, 85, 247, 0.65);
    filter: brightness(1.22);
  }
  100% {
    transform: scaleY(1);
    box-shadow: 0 0 4px 0 rgba(168, 85, 247, 0.3);
    filter: brightness(1);
  }
}
@keyframes qss-gate-purple-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(168, 85, 247, 0.72);
  }
  50% {
    box-shadow: 0 0 14px 2px rgba(168, 85, 247, 0.48);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(168, 85, 247, 0);
  }
}
.qss-purple-gate-stamp {
  animation: qss-gate-purple-pulse 640ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}
@media (prefers-reduced-motion: reduce) {
  .qss-mini-block {
    transition: none !important;
  }
  .qss-mini-block[data-purple-flash="true"],
  .qss-purple-gate-stamp {
    animation: none !important;
  }
}
`;

// ============================================================
// Main Component
// ============================================================

export function QualiSectorShootout({
  year,
  round,
  qualiSessionName,
  qualiSegmentFilter,
  qualifyingResults,
  parsedLaps,
  driverMap,
  entrantByCode,
}: QualiSectorShootoutProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const zeroClock = `0:00${formatNumber(0, 3, locale).slice(1)}`;
  const prefersReducedMotion = usePrefersReducedMotion();
  const isMobile = useIsMobile();

  // Extract eligible drivers with valid flying laps (s1 + s2 + s3)
  const { drivers, activeSegmentLabel, hasAnyMiniSectors } = useMemo(() => {
    const validAll = parsedLaps.filter(
      (l) =>
        !l.isDeleted &&
        l.s1 != null &&
        l.s1 > 0 &&
        l.s2 != null &&
        l.s2 > 0 &&
        l.s3 != null &&
        l.s3 > 0,
    );

    if (validAll.length === 0) {
      return {
        drivers: [] as ShootoutDriver[],
        activeSegmentLabel: null as string | null,
        hasAnyMiniSectors: false,
      };
    }

    let pool = validAll;
    let segLabel: string | null = null;
    if (qualiSegmentFilter !== "ALL") {
      const segLaps = validAll.filter((l) => l.qualiSegment === qualiSegmentFilter);
      const distinctSegDrivers = new Set(segLaps.map((l) => l.driverCode));
      if (distinctSegDrivers.size >= 2) {
        pool = segLaps;
        segLabel = qualiSegmentFilter;
      }
    }

    // Session-best S1/S2/S3 across the active pool
    let sessionBestS1: number | null = null;
    let sessionBestS2: number | null = null;
    let sessionBestS3: number | null = null;
    const byDriver = new Map<string, ParsedLap[]>();

    for (const l of pool) {
      if (l.s1 != null && (sessionBestS1 == null || l.s1 < sessionBestS1)) {
        sessionBestS1 = l.s1;
      }
      if (l.s2 != null && (sessionBestS2 == null || l.s2 < sessionBestS2)) {
        sessionBestS2 = l.s2;
      }
      if (l.s3 != null && (sessionBestS3 == null || l.s3 < sessionBestS3)) {
        sessionBestS3 = l.s3;
      }
      const list = byDriver.get(l.driverCode);
      if (list) list.push(l);
      else byDriver.set(l.driverCode, [l]);
    }

    const qualiRowByCode = new Map<string, QualifyingResultRow>();
    for (const row of qualifyingResults) {
      qualiRowByCode.set(row.driverCode.toUpperCase(), row);
    }

    const extracted: ShootoutDriver[] = [];
    let anyMini = false;

    for (const [code, drvLaps] of byDriver.entries()) {
      let pbS1: number | null = null;
      let pbS2: number | null = null;
      let pbS3: number | null = null;
      let bestLap: ParsedLap | null = null;
      let bestSum = Number.POSITIVE_INFINITY;

      for (const l of drvLaps) {
        const s1 = l.s1!;
        const s2 = l.s2!;
        const s3 = l.s3!;
        if (pbS1 == null || s1 < pbS1) pbS1 = s1;
        if (pbS2 == null || s2 < pbS2) pbS2 = s2;
        if (pbS3 == null || s3 < pbS3) pbS3 = s3;

        const sum = s1 + s2 + s3;
        const isBetter =
          sum < bestSum - 0.0004 ||
          (Math.abs(sum - bestSum) <= 0.0004 &&
            bestLap != null &&
            l.miniSectors.length > bestLap.miniSectors.length);

        if (isBetter) {
          bestSum = sum;
          bestLap = l;
        }
      }

      if (!bestLap) continue;

      const s1 = bestLap.s1!;
      const s2 = bestLap.s2!;
      const s3 = bestLap.s3!;
      const sumSec = s1 + s2 + s3;
      const displayLapSec =
        bestLap.timeSec != null &&
        bestLap.timeSec > 0 &&
        Math.abs(bestLap.timeSec - sumSec) < 0.05
          ? bestLap.timeSec
          : sumSec;

      const s1Status = classifySectorStatus(s1, sessionBestS1, pbS1);
      const s2Status = classifySectorStatus(s2, sessionBestS2, pbS2);
      const s3Status = classifySectorStatus(s3, sessionBestS3, pbS3);

      const qRow = qualiRowByCode.get(code);
      const meta = driverMap.get(code);
      const ent = entrantByCode.get(code);

      const teamColor = qRow
        ? getConstructorColor(qRow.constructorId, qRow.teamColor)
        : meta?.teamColor ??
          (ent ? getConstructorColor(ent.constructorId, ent.teamColor) : "#71717a");

      const ms1 = bestLap.ms1;
      const ms2 = bestLap.ms2;
      const ms3 = bestLap.ms3;
      if (ms1.length > 0 || ms2.length > 0 || ms3.length > 0) {
        anyMini = true;
      }

      const purpleSectorCount =
        (s1Status === "purple" ? 1 : 0) +
        (s2Status === "purple" ? 1 : 0) +
        (s3Status === "purple" ? 1 : 0);

      let purpleMiniCount = 0;
      for (const c of ms1) if (c === "3") purpleMiniCount += 1;
      for (const c of ms2) if (c === "3") purpleMiniCount += 1;
      for (const c of ms3) if (c === "3") purpleMiniCount += 1;

      extracted.push({
        code,
        driverName: qRow?.driverName ?? meta?.fullName ?? ent?.fullName ?? code,
        teamName: qRow?.teamName ?? meta?.teamName ?? ent?.teamName ?? bestLap.teamName,
        teamColor,
        driverImagePath: meta?.driverImagePath ?? ent?.driverImagePath ?? null,
        headshotUrl: meta?.headshotUrl ?? ent?.headshotUrl ?? null,
        positionNumber: qRow?.positionNumber ?? null,
        positionText: qRow?.positionText ?? "",
        positionOrder: qRow?.positionDisplayOrder ?? 500,
        lapNumber: bestLap.lap,
        qualiSegment: bestLap.qualiSegment,
        compound: bestLap.compound,
        tyreLife: bestLap.tyreLife,
        s1,
        s2,
        s3,
        sumSec,
        displayLapSec,
        s1Status,
        s2Status,
        s3Status,
        ms1,
        ms2,
        ms3,
        purpleSectorCount,
        purpleMiniCount,
      });
    }

    // Order by official qualifying classification, fallback to fastest flying lap
    extracted.sort((a, b) => {
      if (a.positionOrder !== b.positionOrder) return a.positionOrder - b.positionOrder;
      return a.displayLapSec - b.displayLapSec;
    });

    // Populate fallback position labels if official qualifying rows were absent
    extracted.forEach((d, idx) => {
      if (!d.positionText) {
        d.positionNumber = idx + 1;
        d.positionText = String(idx + 1);
      }
    });

    return {
      drivers: extracted,
      activeSegmentLabel: segLabel,
      hasAnyMiniSectors: anyMini,
    };
  }, [parsedLaps, qualiSegmentFilter, qualifyingResults, driverMap, entrantByCode]);

  const driverByCode = useMemo(
    () => new Map(drivers.map((d) => [d.code, d])),
    [drivers],
  );

  // Selected driver codes (default: P1 vs P2)
  const [driverACode, setDriverACode] = useState<string>(() => drivers[0]?.code ?? "");
  const [driverBCode, setDriverBCode] = useState<string>(() => drivers[1]?.code ?? "");
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>("completed");
  const [gateMask, setGateMask] = useState<number>(ALL_GATES_MASK);
  const [playNonce, setPlayNonce] = useState<number>(0);

  const sessionContextKey = `${year}:${round}:${qualiSessionName}:${qualiSegmentFilter}`;
  const prevContextKeyRef = useRef<string>(sessionContextKey);

  // Sync defaults cleanly on session/round/segment changes -> show completed P1 vs P2 immediately
  useEffect(() => {
    const contextChanged = prevContextKeyRef.current !== sessionContextKey;
    prevContextKeyRef.current = sessionContextKey;

    if (drivers.length < 2) return;

    if (contextChanged) {
      lastHandledPlayNonceRef.current = 0;
      setDriverACode(drivers[0].code);
      setDriverBCode(drivers[1].code);
      setPlayNonce(0);
      setPlaybackStatus("completed");
      setGateMask(ALL_GATES_MASK);
      return;
    }

    const validA = driverByCode.has(driverACode) ? driverACode : drivers[0].code;
    const validB =
      driverByCode.has(driverBCode) && driverBCode !== validA
        ? driverBCode
        : (drivers.find((d) => d.code !== validA)?.code ?? drivers[1].code);

    if (validA !== driverACode) setDriverACode(validA);
    if (validB !== driverBCode) setDriverBCode(validB);
  }, [sessionContextKey, drivers, driverByCode, driverACode, driverBCode]);

  const driverA = driverByCode.get(driverACode) ?? drivers[0] ?? null;
  const driverB =
    (driverBCode !== driverA?.code ? driverByCode.get(driverBCode) : null) ??
    drivers.find((d) => d.code !== driverA?.code) ??
    null;

  // Imperative DOM refs for zero-60Hz-re-render GPU animations
  const barRefs = useRef<Array<Array<HTMLDivElement | null>>>([
    [null, null, null],
    [null, null, null],
  ]);
  const pipRefs = useRef<Array<Array<HTMLDivElement | null>>>([
    [null, null, null],
    [null, null, null],
  ]);
  const miniBlockRefs = useRef<Array<Array<Array<HTMLSpanElement | null>>>>([
    [[], [], []],
    [[], [], []],
  ]);
  const revealedFlagsRef = useRef<Array<Array<boolean[]>>>([
    [[], [], []],
    [[], [], []],
  ]);
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const elapsedMsRef = useRef<number>(SHOOTOUT_DURATION_MS);
  const gateMaskRef = useRef<number>(ALL_GATES_MASK);
  const rafIdRef = useRef<number | null>(null);
  const lastHandledPlayNonceRef = useRef<number>(0);

  const pairDrivers = useMemo(
    () => (driverA && driverB ? ([driverA, driverB] as const) : null),
    [driverA, driverB],
  );

  const maxTotalSec = useMemo(() => {
    if (!pairDrivers) return 1;
    return Math.max(pairDrivers[0].sumSec, pairDrivers[1].sumSec, 0.001);
  }, [pairDrivers]);

  const applyProgressToDom = useCallback(
    (simTime: number, isCompleted: boolean, allowPurpleFlash: boolean) => {
      if (!pairDrivers) return;

      if (clockRef.current) {
        const displayClockSec = isCompleted
          ? Math.min(pairDrivers[0].displayLapSec, pairDrivers[1].displayLapSec)
          : simTime;
        clockRef.current.textContent =
          displayClockSec <= 0.0005 ? zeroClock : formatLapTime(displayClockSec, locale);
      }

      for (let dIdx = 0; dIdx < 2; dIdx++) {
        const drv = pairDrivers[dIdx];
        const sectorTimes = [drv.s1, drv.s2, drv.s3];
        const sectorMini = [drv.ms1, drv.ms2, drv.ms3];

        const p0 = isCompleted ? 1 : clamp01(simTime / sectorTimes[0]);
        const p1 = isCompleted ? 1 : clamp01((simTime - sectorTimes[0]) / sectorTimes[1]);
        const p2 = isCompleted
          ? 1
          : clamp01((simTime - sectorTimes[0] - sectorTimes[1]) / sectorTimes[2]);
        const progresses = [p0, p1, p2];

        for (let sIdx = 0; sIdx < 3; sIdx++) {
          const p = progresses[sIdx];
          const barEl = barRefs.current[dIdx][sIdx];
          if (barEl) {
            barEl.style.transform = `scaleX(${p})`;
          }

          const pipEl = pipRefs.current[dIdx][sIdx];
          if (pipEl) {
            const isActiveCar = !isCompleted && p > 0.001 && p < 0.999;
            pipEl.style.opacity = isActiveCar ? "1" : "0";
            if (isActiveCar) {
              pipEl.style.transform = `translate3d(${(p - 1) * 100}%, 0, 0)`;
            }
          }

          const codes = sectorMini[sIdx];
          const blockNodes = miniBlockRefs.current[dIdx][sIdx];
          const flags = revealedFlagsRef.current[dIdx][sIdx];
          const count = codes.length;

          if (flags.length !== count) {
            revealedFlagsRef.current[dIdx][sIdx] = new Array<boolean>(count).fill(false);
          }
          const activeFlags = revealedFlagsRef.current[dIdx][sIdx];

          for (let k = 0; k < count; k++) {
            const blockEl = blockNodes[k];
            if (!blockEl) continue;

            const shouldReveal = isCompleted || p >= 1 || (p > 0 && p >= (k + 0.35) / count);

            if (shouldReveal) {
              if (!activeFlags[k]) {
                activeFlags[k] = true;
                blockEl.dataset.revealed = "true";
                if (allowPurpleFlash && codes[k] === "3") {
                  blockEl.dataset.purpleFlash = "true";
                }
              } else if (blockEl.dataset.revealed !== "true") {
                blockEl.dataset.revealed = "true";
              }
            } else {
              activeFlags[k] = false;
              if (blockEl.dataset.revealed !== "false") {
                blockEl.dataset.revealed = "false";
              }
              if (blockEl.dataset.purpleFlash === "true") {
                blockEl.dataset.purpleFlash = "false";
              }
            }
          }
        }
      }
    },
    [pairDrivers],
  );

  // Helper to reset all mini-sector reveal flags cleanly before a fresh replay
  const resetReplayDom = useCallback(() => {
    elapsedMsRef.current = 0;
    gateMaskRef.current = 0;
    for (let dIdx = 0; dIdx < 2; dIdx++) {
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        revealedFlagsRef.current[dIdx][sIdx] = [];
        const nodes = miniBlockRefs.current[dIdx][sIdx];
        for (let k = 0; k < nodes.length; k++) {
          const el = nodes[k];
          if (el) {
            el.dataset.revealed = "false";
            el.dataset.purpleFlash = "false";
          }
        }
      }
    }
    applyProgressToDom(0, false, false);
  }, [applyProgressToDom]);

  // Synchronize DOM refs cleanly before paint on mount, fresh replay, driver switch, expand, or completed state
  useLayoutEffect(() => {
    if (!pairDrivers) return;
    if (!isExpanded) {
      if (clockRef.current) {
        const displayClockSec =
          playbackStatus === "completed"
            ? Math.min(pairDrivers[0].displayLapSec, pairDrivers[1].displayLapSec)
            : (elapsedMsRef.current / SHOOTOUT_DURATION_MS) * maxTotalSec;
        clockRef.current.textContent =
          displayClockSec <= 0.0005 ? zeroClock : formatLapTime(displayClockSec, locale);
      }
      return;
    }

    if (playNonce > 0 && playNonce !== lastHandledPlayNonceRef.current) {
      lastHandledPlayNonceRef.current = playNonce;
      if (!prefersReducedMotion && playbackStatus === "playing") {
        resetReplayDom();
        return;
      }
    }

    if (playbackStatus === "completed") {
      elapsedMsRef.current = SHOOTOUT_DURATION_MS;
      gateMaskRef.current = ALL_GATES_MASK;
      applyProgressToDom(maxTotalSec, true, false);
    } else if (playbackStatus === "paused") {
      const simTime = (elapsedMsRef.current / SHOOTOUT_DURATION_MS) * maxTotalSec;
      applyProgressToDom(simTime, false, false);
    }
  }, [
    isExpanded,
    playbackStatus,
    playNonce,
    pairDrivers,
    maxTotalSec,
    prefersReducedMotion,
    applyProgressToDom,
    resetReplayDom,
  ]);

  // Main requestAnimationFrame loop (zero 60Hz React state updates — only stepped gate commits!)
  useEffect(() => {
    if (playbackStatus !== "playing" || !isExpanded || !pairDrivers) return;
    if (prefersReducedMotion) {
      elapsedMsRef.current = SHOOTOUT_DURATION_MS;
      gateMaskRef.current = ALL_GATES_MASK;
      setGateMask(ALL_GATES_MASK);
      setPlaybackStatus("completed");
      return;
    }

    const [a, b] = pairDrivers;
    let lastTs: number | null = null;
    let cancelled = false;

    const tick = (now: number) => {
      if (cancelled) return;
      if (lastTs === null) lastTs = now;
      const dt = Math.min(Math.max(0, now - lastTs), 100);
      lastTs = now;

      elapsedMsRef.current = Math.min(SHOOTOUT_DURATION_MS, elapsedMsRef.current + dt);
      const frac = elapsedMsRef.current / SHOOTOUT_DURATION_MS;
      const simTime = frac * maxTotalSec;
      const finished = elapsedMsRef.current >= SHOOTOUT_DURATION_MS;

      applyProgressToDom(simTime, finished, true);

      let nextMask = 0;
      if (simTime >= a.s1 || finished) nextMask |= GATE_A_S1;
      if (simTime >= a.s1 + a.s2 || finished) nextMask |= GATE_A_S2;
      if (simTime >= a.sumSec || finished) nextMask |= GATE_A_FIN;
      if (simTime >= b.s1 || finished) nextMask |= GATE_B_S1;
      if (simTime >= b.s1 + b.s2 || finished) nextMask |= GATE_B_S2;
      if (simTime >= b.sumSec || finished) nextMask |= GATE_B_FIN;

      if (nextMask !== gateMaskRef.current) {
        gateMaskRef.current = nextMask;
        setGateMask(nextMask);
      }

      if (finished) {
        rafIdRef.current = null;
        setPlaybackStatus("completed");
        return;
      }

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafIdRef.current != null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [
    playbackStatus,
    playNonce,
    isExpanded,
    pairDrivers,
    maxTotalSec,
    prefersReducedMotion,
    applyProgressToDom,
  ]);

  // Select options: colored dot + P# · CODE · 1:18.518
  const selectOptions = useMemo<SelectOption[]>(
    () =>
      drivers.map((d) => ({
        value: d.code,
        dotColor: d.teamColor,
        label: `P${d.positionText} · ${d.code} · ${formatLapTime(d.displayLapSec, locale)}`,
        sublabel: d.qualiSegment ? `L${d.lapNumber} · ${d.qualiSegment}` : `L${d.lapNumber}`,
      })),
    [drivers, locale],
  );

  // Handlers
  const triggerReplay = useCallback(() => {
    if (prefersReducedMotion) {
      setIsExpanded(true);
      elapsedMsRef.current = SHOOTOUT_DURATION_MS;
      gateMaskRef.current = ALL_GATES_MASK;
      setGateMask(ALL_GATES_MASK);
      setPlaybackStatus("completed");
      return;
    }
    setIsExpanded(true);
    setGateMask(0);
    setPlaybackStatus("playing");
    setPlayNonce((n) => n + 1);
  }, [prefersReducedMotion]);

  const handlePlayPauseClick = useCallback(() => {
    if (playbackStatus === "playing") {
      setPlaybackStatus("paused");
    } else if (playbackStatus === "paused") {
      if (prefersReducedMotion) {
        setPlaybackStatus("completed");
        setGateMask(ALL_GATES_MASK);
      } else {
        setPlaybackStatus("playing");
      }
    } else {
      triggerReplay();
    }
  }, [playbackStatus, prefersReducedMotion, triggerReplay]);

  const handleSelectDriverA = useCallback(
    (nextCode: string) => {
      if (!driverA || !driverB || nextCode === driverA.code) return;
      if (nextCode === driverB.code) {
        setDriverACode(driverB.code);
        setDriverBCode(driverA.code);
      } else {
        setDriverACode(nextCode);
      }
      if (!prefersReducedMotion) {
        setGateMask(0);
        setPlaybackStatus("playing");
        setPlayNonce((n) => n + 1);
      } else {
        setPlaybackStatus("completed");
        setGateMask(ALL_GATES_MASK);
      }
    },
    [driverA, driverB, prefersReducedMotion],
  );

  const handleSelectDriverB = useCallback(
    (nextCode: string) => {
      if (!driverA || !driverB || nextCode === driverB.code) return;
      if (nextCode === driverA.code) {
        setDriverBCode(driverA.code);
        setDriverACode(driverB.code);
      } else {
        setDriverBCode(nextCode);
      }
      if (!prefersReducedMotion) {
        setGateMask(0);
        setPlaybackStatus("playing");
        setPlayNonce((n) => n + 1);
      } else {
        setPlaybackStatus("completed");
        setGateMask(ALL_GATES_MASK);
      }
    },
    [driverA, driverB, prefersReducedMotion],
  );

  const handleSwapDrivers = useCallback(() => {
    if (!driverA || !driverB) return;
    setDriverACode(driverB.code);
    setDriverBCode(driverA.code);
    if (!prefersReducedMotion) {
      setGateMask(0);
      setPlaybackStatus("playing");
      setPlayNonce((n) => n + 1);
    } else {
      setPlaybackStatus("completed");
      setGateMask(ALL_GATES_MASK);
    }
  }, [driverA, driverB, prefersReducedMotion]);

  const handleToggleCollapse = useCallback(() => {
    setIsExpanded((prev) => {
      if (prev && playbackStatus === "playing") {
        setPlaybackStatus("paused");
      }
      return !prev;
    });
  }, [playbackStatus]);

  // Need at least 2 drivers with valid S1/S2/S3 flying laps
  if (!driverA || !driverB || drivers.length < 2) {
    return null;
  }

  // Proportional sector widths based on average sector split (keeps vertical gates aligned!)
  const avgS1 = (driverA.s1 + driverB.s1) / 2;
  const avgS2 = (driverA.s2 + driverB.s2) / 2;
  const avgS3 = (driverA.s3 + driverB.s3) / 2;
  const avgSum = Math.max(avgS1 + avgS2 + avgS3, 0.001);
  const sectorGridTemplate = `${(avgS1 / avgSum).toFixed(4)}fr ${(avgS2 / avgSum).toFixed(4)}fr ${(avgS3 / avgSum).toFixed(4)}fr`;

  // Exact sector & cumulative split deltas (Driver A minus Driver B; negative = A faster)
  const s1DeltaA = driverA.s1 - driverB.s1;
  const s2SectorDeltaA = driverA.s2 - driverB.s2;
  const s3SectorDeltaA = driverA.s3 - driverB.s3;
  const cumS2DeltaA = driverA.s1 + driverA.s2 - (driverB.s1 + driverB.s2);
  const finalDeltaA = driverA.displayLapSec - driverB.displayLapSec;

  const isSameTeamColor =
    driverA.teamColor.toLowerCase() === driverB.teamColor.toLowerCase();

  const aS1Done = (gateMask & GATE_A_S1) !== 0;
  const aS2Done = (gateMask & GATE_A_S2) !== 0;
  const aFinDone = (gateMask & GATE_A_FIN) !== 0;
  const bS1Done = (gateMask & GATE_B_S1) !== 0;
  const bS2Done = (gateMask & GATE_B_S2) !== 0;
  const bFinDone = (gateMask & GATE_B_FIN) !== 0;

  const bothS1Done = aS1Done && bS1Done;
  const bothS2Done = aS2Done && bS2Done;
  const bothFinDone = aFinDone && bFinDone;

  const winnerIsA = finalDeltaA < -0.0005;
  const winnerIsB = finalDeltaA > 0.0005;
  const absFinalGap = Math.abs(finalDeltaA);
  const isSprintQuali = qualiSessionName.toLowerCase().includes("sprint");

  const telemetryUrl = `/${year}/race/${round}/telemetry?session=${encodeURIComponent(
    qualiSessionName,
  )}&drivers=${driverA.code},${driverB.code}&laps=${driverA.lapNumber},${driverB.lapNumber}`;

  const sectorSummaries = [
    {
      label: "S1",
      done: bothS1Done,
      deltaA: s1DeltaA,
    },
    {
      label: "S2",
      done: bothS2Done,
      deltaA: s2SectorDeltaA,
    },
    {
      label: "S3",
      done: bothFinDone,
      deltaA: s3SectorDeltaA,
    },
  ];

  const laneConfigs = [
    {
      dIdx: 0 as const,
      driver: driverA,
      isTeammateSecondary: false,
      s1Done: aS1Done,
      s2Done: aS2Done,
      finDone: aFinDone,
      s1CumDelta: s1DeltaA,
      s2CumDelta: cumS2DeltaA,
      finCumDelta: finalDeltaA,
      isWinner: bothFinDone && winnerIsA,
    },
    {
      dIdx: 1 as const,
      driver: driverB,
      isTeammateSecondary: isSameTeamColor,
      s1Done: bS1Done,
      s2Done: bS2Done,
      finDone: bFinDone,
      s1CumDelta: -s1DeltaA,
      s2CumDelta: -cumS2DeltaA,
      finCumDelta: -finalDeltaA,
      isWinner: bothFinDone && winnerIsB,
    },
  ];

  return (
    <section
      aria-label={t("qss.title", locale)}
      className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-surface-sunken shadow-lg shadow-black/40"
    >
      <style>{SHOOTOUT_STYLES}</style>

      {/* Pit-Wall Top Telemetry Hairline Accent */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full bg-gradient-to-r from-purple-500/75 via-brand/65 to-transparent"
      />

      <div className="space-y-3 p-3 sm:p-4">
        {/* Top Title & Quick Links Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-purple-500/35 bg-purple-500/15 text-purple-300">
              <Flag className="h-3.5 w-3.5" />
            </span>
            <h3 className="font-display text-xs font-semibold tracking-tight text-zinc-100 sm:text-sm">
              {isSprintQuali ? t("qss.titleSprint", locale) : t("qss.title", locale)}
            </h3>
            {activeSegmentLabel ? (
              <Badge
                variant="outline"
                className="border-purple-500/40 bg-purple-500/15 py-0 font-mono text-xs text-purple-200"
              >
                {activeSegmentLabel}
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-white/10 bg-white/[0.03] py-0 font-mono text-xs text-zinc-400"
              >
                {t("qss.h2h", locale)}
              </Badge>
            )}

            {/* Live Lap Clock Pill */}
            <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-surface-raised px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-300">
              <Timer
                className={cn(
                  "h-3 w-3 shrink-0",
                  playbackStatus === "playing"
                    ? "animate-pulse text-brand"
                    : "text-purple-400",
                )}
              />
              <span ref={clockRef} className="min-w-[54px]" />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Link
              to={telemetryUrl}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/12 bg-surface-raised px-2.5 text-xs font-medium text-zinc-200 transition hover:border-purple-400/45 hover:bg-surface-raised hover:text-white"
            >
              <span>{t("qss.inspect", locale)}</span>
              <ArrowUpRight className="h-3 w-3 text-purple-300" />
            </Link>

            <button
              type="button"
              onClick={handleToggleCollapse}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? t("qss.collapse", locale) : t("qss.expand", locale)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-surface-raised text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
            >
              {isExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsed Compact Summary Strip */}
        {!isExpanded && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-surface-raised px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: driverA.teamColor }}
                />
                <span className="font-bold text-zinc-100">{driverA.code}</span>
                <span className="tabular-nums text-zinc-400">
                  {formatLapTime(driverA.displayLapSec, locale)}
                </span>
              </span>
              <span className="text-zinc-600">{t("qss.vs", locale)}</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: driverB.teamColor }}
                />
                <span className="font-bold text-zinc-100">{driverB.code}</span>
                <span className="tabular-nums text-zinc-400">
                  {formatLapTime(driverB.displayLapSec, locale)}
                </span>
              </span>
            </div>
            <DeltaFlowBadge delta={finalDeltaA} compact />
          </div>
        )}

        {/* Expanded Interactive Shootout Arena */}
        {isExpanded && (
          <div className="space-y-3">
            {/* Matchup Controls Bar (Stacks cleanly on 360px phones) */}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                <div className="flex items-center gap-1.5">
                  <ReuiSelect
                    value={driverA.code}
                    onValueChange={handleSelectDriverA}
                    options={selectOptions}
                    ariaLabel={t("qss.selectA", locale)}
                    className="min-w-0 flex-1 font-mono text-xs sm:w-[205px] sm:flex-none"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    onClick={handleSwapDrivers}
                    title={t("qss.swapTitle", locale)}
                    aria-label={t("qss.swapAria", locale)}
                    className="h-9 w-9 shrink-0 sm:h-8 sm:w-8"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 text-zinc-300" />
                  </Button>
                </div>

                <ReuiSelect
                  value={driverB.code}
                  onValueChange={handleSelectDriverB}
                  options={selectOptions}
                  ariaLabel={t("qss.selectB", locale)}
                  className="w-full min-w-0 font-mono text-xs sm:w-[205px]"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant={playbackStatus === "playing" ? "secondary" : "default"}
                  size="default"
                  onClick={handlePlayPauseClick}
                  className={cn(
                    "flex-1 sm:flex-none",
                    playbackStatus === "playing" &&
                      "border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25",
                  )}
                >
                  {playbackStatus === "playing" ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>{t("qss.pause", locale)}</span>
                    </>
                  ) : playbackStatus === "paused" ? (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{t("qss.resume", locale)}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{t("qss.replay", locale)}</span>
                    </>
                  )}
                </Button>

                {playbackStatus === "paused" && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    onClick={triggerReplay}
                    title={t("qss.restartTitle", locale)}
                    aria-label={t("qss.restartAria", locale)}
                    className="h-8 w-8 shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-zinc-300" />
                  </Button>
                )}
              </div>
            </div>

            {/* Proportional Sector Column Header Strip (Desktop aligned with tracks) */}
            <div className="hidden items-center gap-3 px-3 md:flex">
              <div className="w-[156px] shrink-0 text-xs text-zinc-500">
                {t("qss.driverLap", locale)}
              </div>
              <div
                className="grid min-w-0 flex-1 gap-2"
                style={{ gridTemplateColumns: sectorGridTemplate }}
              >
                {sectorSummaries.map((sec) => {
                  const aWins = sec.deltaA < -0.0005;
                  const bWins = sec.deltaA > 0.0005;
                  const winnerCode = aWins ? driverA.code : bWins ? driverB.code : null;
                  const winnerColor = aWins
                    ? driverA.teamColor
                    : bWins
                      ? driverB.teamColor
                      : "#a1a1aa";
                  return (
                    <div
                      key={sec.label}
                      className="flex items-center justify-between gap-1 border-b border-white/[0.06] pb-1 font-mono text-xs"
                    >
                      <span className="font-semibold tracking-wider text-zinc-400">
                        {t("qss.sector", locale, { n: sec.label.slice(1) })}
                      </span>
                      {sec.done ? (
                        winnerCode ? (
                          <span className="inline-flex items-center gap-1 truncate tabular-nums">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: winnerColor }}
                            />
                            <span className="font-bold text-zinc-200">{winnerCode}</span>
                            <span className="text-emerald-400">
                              -{formatNumber(Math.abs(sec.deltaA), 3, locale)}s
                            </span>
                          </span>
                        ) : (
                          <span className="text-zinc-400">{t("qss.even", locale)}</span>
                        )
                      ) : (
                        <span className="text-zinc-600">{t("qss.live", locale)}</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="w-[116px] shrink-0 text-right text-xs text-zinc-500">
                {t("qss.finishGap", locale)}
              </div>
            </div>

            {/* Parallel Racing Lanes (Driver A Top, Driver B Bottom) */}
            <div className="space-y-2">
              {laneConfigs.map((lane) => {
                const { driver, dIdx, s1Done, s2Done, finDone } = lane;
                const compoundSpec = COMPOUND_COLORS[driver.compound] ?? null;

                // Stepped cumulative lap time shown at Finish readout (rolls S1 -> S2 -> Finish!)
                const rolledTimeSec = finDone
                  ? driver.displayLapSec
                  : s2Done
                    ? driver.s1 + driver.s2
                    : s1Done
                      ? driver.s1
                      : 0;
                const activeGapDelta = finDone
                  ? lane.finCumDelta
                  : s2Done
                    ? lane.s2CumDelta
                    : s1Done
                      ? lane.s1CumDelta
                      : null;

                const sectors = [
                  {
                    sIdx: 0 as const,
                    label: "S1",
                    timeSec: driver.s1,
                    status: driver.s1Status,
                    miniCodes: driver.ms1,
                    stamped: s1Done,
                    cumDelta: lane.s1CumDelta,
                  },
                  {
                    sIdx: 1 as const,
                    label: "S2",
                    timeSec: driver.s2,
                    status: driver.s2Status,
                    miniCodes: driver.ms2,
                    stamped: s2Done,
                    cumDelta: lane.s2CumDelta,
                  },
                  {
                    sIdx: 2 as const,
                    label: "S3",
                    timeSec: driver.s3,
                    status: driver.s3Status,
                    miniCodes: driver.ms3,
                    stamped: finDone,
                    cumDelta: lane.finCumDelta,
                  },
                ];

                const barFillGradient = lane.isTeammateSecondary
                  ? `repeating-linear-gradient(-45deg, ${driver.teamColor}cc 0px, ${driver.teamColor}cc 5px, ${driver.teamColor}75 5px, ${driver.teamColor}75 10px)`
                  : `linear-gradient(90deg, ${driver.teamColor}75 0%, ${driver.teamColor} 100%)`;

                return (
                  <div
                    key={`${dIdx}-${driver.code}`}
                    className={cn(
                      "relative overflow-hidden rounded-lg border bg-surface-raised p-2.5 transition-colors sm:px-3 sm:py-2.5",
                      lane.isWinner
                        ? "border-purple-500/35 bg-surface-raised"
                        : "border-white/[0.07]",
                    )}
                    style={{
                      borderLeftWidth: "3px",
                      borderLeftColor: driver.teamColor,
                    }}
                  >
                    <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:gap-3">
                      {/* Driver Identity (+ Mobile Finish Readout) */}
                      <div className="flex items-center justify-between gap-2 md:w-[156px] md:shrink-0">
                        <div className="flex min-w-0 items-center gap-2">
                          <DriverAvatar
                            year={year}
                            code={driver.code}
                            name={driver.driverName}
                            teamColor={driver.teamColor}
                            driverImagePath={driver.driverImagePath}
                            headshotUrl={driver.headshotUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={cn(
                                  "font-mono text-xs font-bold tabular-nums",
                                  driver.positionNumber === 1
                                    ? "text-purple-300"
                                    : "text-zinc-500",
                                )}
                              >
                                P{driver.positionText}
                              </span>
                              <span className="font-mono text-xs font-bold tracking-tight text-zinc-100">
                                {driver.code}
                              </span>
                              <span className="rounded bg-white/[0.05] px-1 py-0 font-mono text-xs tabular-nums text-zinc-400">
                                L{driver.lapNumber}
                              </span>
                              {compoundSpec && driver.compound !== "UNKNOWN" && (
                                <span
                                  title={`${driver.compound}${driver.tyreLife != null ? ` (${driver.tyreLife}L)` : ""}`}
                                  className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold"
                                  style={{
                                    backgroundColor: compoundSpec.bg,
                                    color: compoundSpec.text,
                                  }}
                                >
                                  {compoundSpec.short}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 truncate text-xs text-zinc-500">
                              <span className="truncate">{driver.teamName}</span>
                              {lane.isTeammateSecondary && (
                                <span className="shrink-0 rounded border border-amber-400/35 bg-amber-400/10 px-1 font-mono text-xs font-semibold text-amber-300">
                                  {t("qss.teammate", locale)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Mobile Finish Time & Live Gap */}
                        <div className="flex flex-col items-end gap-0.5 md:hidden">
                          {rolledTimeSec > 0 ? (
                            <LapTimeDisplay
                              seconds={rolledTimeSec}
                              className={cn(
                                "text-xs font-bold",
                                finDone
                                  ? lane.isWinner
                                    ? "text-purple-200"
                                    : "text-zinc-100"
                                  : "text-zinc-400",
                              )}
                            />
                          ) : (
                            <span className="font-mono text-xs tabular-nums text-zinc-600">
                              {zeroClock}
                            </span>
                          )}
                          {activeGapDelta != null ? (
                            <DeltaFlowBadge delta={activeGapDelta} compact />
                          ) : (
                            <span className="font-mono text-xs text-zinc-600">—</span>
                          )}
                        </div>
                      </div>

                      {/* 3 Proportional Sector Tracks (S1 -> S2 -> S3) */}
                      <div
                        className="grid min-w-0 flex-1 gap-1.5 sm:gap-2"
                        style={{ gridTemplateColumns: sectorGridTemplate }}
                      >
                        {sectors.map((sec) => {
                          const statusStyle = getSectorStatusColor(sec.status, locale);
                          const isPurpleStamped = sec.stamped && sec.status === "purple";

                          return (
                            <div
                              key={sec.label}
                              className="flex min-w-0 flex-col justify-between gap-1"
                            >
                              {/* Sector Gate Stamp Row */}
                              <div className="flex flex-col gap-0.5 lg:flex-row lg:items-center lg:justify-between">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-zinc-500">
                                    <span>{sec.label}</span>
                                    {sec.stamped && (
                                      <span
                                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                                        style={{ backgroundColor: statusStyle.dot }}
                                        title={`${sec.label}: ${statusStyle.label}`}
                                      />
                                    )}
                                  </span>

                                  {/* Sector Time Stamp */}
                                  {sec.stamped ? (
                                    <span
                                      className={cn(
                                        "rounded px-1 font-mono text-xs font-bold tabular-nums sm:text-xs",
                                        statusStyle.text,
                                        isPurpleStamped &&
                                          "qss-purple-gate-stamp bg-purple-500/15 ring-1 ring-purple-500/35",
                                      )}
                                    >
                                      <NumberFlow
                                        value={sec.timeSec}
                                        format={{
                                          minimumFractionDigits: 3,
                                          maximumFractionDigits: 3,
                                        }}
                                        locales={intlLocale(locale)}
                                        respectMotionPreference
                                      />
                                    </span>
                                  ) : (
                                    <span className="font-mono text-xs tabular-nums text-zinc-700 sm:text-xs">
                                      --.---
                                    </span>
                                  )}
                                </div>

                                {/* Live Cumulative Split Delta at Gate */}
                                <div className="flex min-h-[16px] items-center justify-end">
                                  {sec.stamped ? (
                                    <DeltaFlowBadge delta={sec.cumDelta} compact />
                                  ) : (
                                    <span className="font-mono text-xs text-zinc-700">
                                      ···
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* GPU scaleX Proportional Progress Bar + Leading Laser */}
                              <div className="relative h-2.5 w-full overflow-hidden rounded-[3px] border border-white/[0.06] bg-[#161923]">
                                <div
                                  ref={(el) => {
                                    barRefs.current[dIdx][sec.sIdx] = el;
                                  }}
                                  className="h-full w-full origin-left will-change-transform"
                                  style={{
                                    background: barFillGradient,
                                    transformOrigin: "left center",
                                  }}
                                />
                                {/* Sharp 2px Leading Telemetry Edge (moves via translate3d) */}
                                <div
                                  ref={(el) => {
                                    pipRefs.current[dIdx][sec.sIdx] = el;
                                  }}
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0 opacity-0 will-change-transform"
                                  style={{
                                    borderRight: "2px solid #ffffff",
                                    background: `linear-gradient(90deg, transparent 78%, ${driver.teamColor}88 100%)`,
                                    boxShadow: `inset -3px 0 8px ${driver.teamColor}`,
                                  }}
                                />
                              </div>

                              {/* Sequential Mini-Sector Burst Strip (ms1 / ms2 / ms3) */}
                              {sec.miniCodes.length > 0 ? (
                                <div
                                  className="flex h-2.5 w-full items-center gap-[1.5px] sm:gap-[2px]"
                                  aria-label={t("qss.miniAria", locale, { code: driver.code, sector: sec.label })}
                                >
                                  {sec.miniCodes.map((code, blockIdx) => {
                                    const spec =
                                      MINI_SECTOR_COLORS[code] ?? MINI_SECTOR_COLORS["7"];
                                    return (
                                      <span
                                        key={`${sec.label}-${blockIdx}`}
                                        ref={(el) => {
                                          miniBlockRefs.current[dIdx][sec.sIdx][blockIdx] = el;
                                        }}
                                        className="qss-mini-block h-full min-w-[2px] flex-1 rounded-[1.5px]"
                                        style={{ backgroundColor: spec.color }}
                                        title={`${driver.code} · ${sec.label} Mini #${blockIdx + 1}: ${spec.label}`}
                                      />
                                    );
                                  })}
                                </div>
                              ) : (
                                /* Graceful fallback bar when historical seasons lack ms1/ms2/ms3 */
                                <div
                                  className="h-1.5 w-full overflow-hidden rounded-[2px] bg-white/[0.04]"
                                  title={`${driver.code} · ${sec.label}: ${statusStyle.label}`}
                                >
                                  <div
                                    className="h-full w-full transition-opacity duration-200"
                                    style={{
                                      backgroundColor: statusStyle.bar,
                                      opacity: sec.stamped ? 0.85 : 0.14,
                                    }}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Finish Column (Rolling Lap Time + Gap Pill) */}
                      <div className="hidden w-[116px] shrink-0 flex-col items-end justify-center gap-1 md:flex">
                        <div className="flex items-center gap-1">
                          {lane.isWinner && (
                            <span className="rounded border border-purple-500/40 bg-purple-500/15 px-1 py-0 font-mono text-xs font-bold text-purple-200">
                              {driver.positionNumber === 1 ? "POLE" : "WIN"}
                            </span>
                          )}
                          {rolledTimeSec > 0 ? (
                            <LapTimeDisplay
                              seconds={rolledTimeSec}
                              className={cn(
                                "text-sm font-bold tracking-tight",
                                finDone
                                  ? lane.isWinner
                                    ? "text-purple-200"
                                    : "text-zinc-100"
                                  : "text-zinc-400",
                              )}
                            />
                          ) : (
                            <span className="font-mono text-sm tabular-nums text-zinc-600">
                              {zeroClock}
                            </span>
                          )}
                        </div>
                        {activeGapDelta != null ? (
                          <DeltaFlowBadge delta={activeGapDelta} compact />
                        ) : (
                          <span className="font-mono text-xs text-zinc-600">{t("qss.awaiting", locale)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Broadcast Footer: Mini-Sector Legend + Sector Verdict */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-xs font-mono text-zinc-400">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-[2px] bg-[#A855F7] shadow-[0_0_6px_rgba(168,85,247,0.65)]" />
                  <span>{hasAnyMiniSectors ? t("qss.sessionBest", locale) : t("qss.purpleSector", locale)}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-[2px] bg-[#22C55E]" />
                  <span>{t("qss.pb", locale)}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-[2px] bg-[#EAB308]" />
                  <span>{t("qss.slower", locale)}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {bothFinDone ? (
                  <>
                    {(driverA.purpleSectorCount > 0 || driverB.purpleSectorCount > 0) &&
                      !isMobile && (
                        <span
                          title={t("qss.purpleTip", locale, { a: driverA.code, an: driverA.purpleMiniCount, b: driverB.code, bn: driverB.purpleMiniCount })}
                          className="inline-flex items-center gap-1 rounded border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 text-purple-200"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>
                            {driverA.purpleSectorCount >= driverB.purpleSectorCount
                              ? t("qss.purpleCount", locale, { code: driverA.code, n: driverA.purpleSectorCount })
                              : t("qss.purpleCount", locale, { code: driverB.code, n: driverB.purpleSectorCount })}
                          </span>
                        </span>
                      )}
                    <span className="inline-flex items-center gap-1.5 rounded border border-white/10 bg-surface-raised px-2 py-0.5 text-zinc-200">
                      <span className="text-zinc-500">{t("qss.margin", locale)}</span>
                      {absFinalGap < 0.0005 ? (
                        <span className="font-bold text-zinc-100">{t("qss.deadHeat", locale, { v: formatNumber(0, 3, locale) })}</span>
                      ) : (
                        <>
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor: winnerIsA
                                ? driverA.teamColor
                                : driverB.teamColor,
                            }}
                          />
                          <span className="font-bold text-white">
                            {winnerIsA ? driverA.code : driverB.code}
                          </span>
                          <span className="font-bold tabular-nums text-emerald-400">
                            {formatCompactDelta(-absFinalGap, locale)}
                          </span>
                        </>
                      )}
                    </span>
                  </>
                ) : (
                  <span className="text-zinc-500">
                    {playbackStatus === "paused"
                      ? t("qss.paused", locale)
                      : <><DataOriginBadge origin="simulated" className="mr-1.5" />{t("qss.simulating", locale)}</>}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
