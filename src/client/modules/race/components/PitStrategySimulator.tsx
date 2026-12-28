import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "@/lib/echarts";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flame,
  Gauge,
  GitCompareArrows,
  Info,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Timer,
  TrendingDown,
  TrendingUp,
  Wind,
  Zap,
} from "@/components/ui/icons";
import type {
  PirelliAllocationInfo,
  TiCornersRaw,
  TiSessionInfo,
} from "@shared/types";
import { COMPOUND_COLORS } from "@shared/f1-constants";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { ReuiSelect, type SelectOption } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { EChartBox } from "@/components/charts/EChartBox";
import { useIsMobile } from "@/hooks/useViewport";
import { cn } from "@/lib/utils";
import { compoundName, formatNumber, sessionTitle, t, type Locale, type MessageKey } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { useRoundReveal } from "@/store/useRoundReveal";
import { RevealButton } from "@/components/ui/reveal-gate";
import {
  buildCategoryMarkAreaData,
  isRaceLikeSession,
  type DriverMeta,
  type ParsedLap,
  type TrackStatusBand,
} from "./race-utils";
import {
  buildNormalizedStints,
  computeOptimalStrategies,
  DRY_COMPOUNDS,
  evalTyrePenalty,
  extractDriverActualStints,
  fitCircuitPaceModel,
  getPitLossForCondition,
  simulatePitStrategy,
  type DryCompound,
  type SimulatedScEvent,
  type StrategyStint,
  type TrackCondition,
} from "@/modules/race/lib/pit-strategy-sim";
import { StrategistCard } from "./StrategistCard";

// ============================================================
// Props & Small Formatting Helpers
// ============================================================

export interface PitStrategySimulatorProps {
  laps: ParsedLap[];
  orderedDrivers: string[];
  driverMap: Map<string, DriverMeta>;
  corners: TiCornersRaw | null;
  sessionInfo: TiSessionInfo | null;
  trackStatusBands: TrackStatusBand[];
  totalLaps: number;
  activeSession: string;
  year: number;
  round: number;
  pirelliAllocation?: PirelliAllocationInfo | null;
  loading?: boolean;
  hasRaceSession?: boolean;
  onJumpToRace?: () => void;
}

const MIN_STINT_LAPS = 3;
const DEG_CHART_MAX_AGE = 45;

function fmtSignedSec(sec: number, digits: number, locale: Locale): string {
  if (!Number.isFinite(sec)) return "—";
  if (Math.abs(sec) < 0.005) return `${formatNumber(0, digits, locale)}s`;
  const sign = sec > 0 ? "+" : "-";
  return `${sign}${formatNumber(Math.abs(sec), digits, locale)}s`;
}

const condName = (cond: string, locale: Locale) => t(`sim.cond.${cond}` as MessageKey, locale);

function formatStintSummary(stints: StrategyStint[], locale: Locale): string {
  if (stints.length === 0) return "—";
  const stops = Math.max(0, stints.length - 1);
  const seq = stints.map((s) => COMPOUND_COLORS[s.compound]?.short ?? "?").join("→");
  const pits = stints
    .slice(0, -1)
    .map((s) => `L${s.endLap}`)
    .join(", ");
  return stops === 0
    ? t("sim.zeroStopSummary", locale, { seq })
    : t("sim.stopsSummary", locale, { n: stops, seq, pits });
}

function getAllocationTag(
  compound: DryCompound,
  alloc?: PirelliAllocationInfo | null,
): string | null {
  if (!alloc) return null;
  if (compound === "HARD") return alloc.hard;
  if (compound === "MEDIUM") return alloc.medium;
  return alloc.soft;
}

function getConditionPillStyle(cond: TrackCondition): string {
  if (cond === "SC") {
    return "border-orange-500/45 bg-orange-500/18 text-orange-300";
  }
  if (cond === "VSC") {
    return "border-amber-500/45 bg-amber-500/18 text-amber-300";
  }
  if (cond === "RED") {
    return "border-red-500/45 bg-red-500/20 text-red-300";
  }
  return "border-emerald-500/30 bg-emerald-500/12 text-emerald-300";
}

function buildPresetCompounds(
  stopCount: number,
  startComp: DryCompound,
): DryCompound[] {
  if (stopCount === 1) {
    return startComp === "HARD" ? ["HARD", "MEDIUM"] : [startComp, "HARD"];
  }
  if (stopCount === 2) {
    if (startComp === "SOFT") return ["SOFT", "MEDIUM", "HARD"];
    if (startComp === "HARD") return ["HARD", "MEDIUM", "MEDIUM"];
    return ["MEDIUM", "HARD", "MEDIUM"];
  }
  // 3-stop
  if (startComp === "SOFT") return ["SOFT", "MEDIUM", "HARD", "SOFT"];
  if (startComp === "HARD") return ["HARD", "MEDIUM", "MEDIUM", "SOFT"];
  return ["MEDIUM", "HARD", "MEDIUM", "SOFT"];
}

// ============================================================
// Main Component
// ============================================================

export function PitStrategySimulator({
  laps,
  orderedDrivers,
  driverMap,
  corners,
  sessionInfo,
  trackStatusBands,
  totalLaps,
  activeSession,
  year,
  round,
  pirelliAllocation,
  loading = false,
  hasRaceSession = false,
  onJumpToRace,
}: PitStrategySimulatorProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const isMobile = useIsMobile();
  const isRaceLike = isRaceLikeSession(activeSession);
  // Finishing order is a result (P06): the driver list drops it, and the predicted finish waits for a reveal.
  const { visible: finishVisible, reveal: revealFinish } = useRoundReveal(year, round);
  const hideFinish = isRaceLike && !finishVisible;

  // Count completed laps per driver to pick an exciting non-DNF contender by default
  const driverMaxLapMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of laps) {
      const prev = m.get(l.driverCode) ?? 0;
      if (l.lap > prev) m.set(l.driverCode, l.lap);
    }
    return m;
  }, [laps]);

  // Eligible drivers (at least 6 laps recorded)
  const eligibleDrivers = useMemo(() => {
    const eligible = orderedDrivers.filter((code) => (driverMaxLapMap.get(code) ?? 0) >= 6);
    // orderedDrivers follows the finishing order, so a hidden result sorts by code instead.
    return hideFinish ? eligible.sort() : eligible;
  }, [orderedDrivers, driverMaxLapMap, hideFinish]);

  // Default to P2 or P3 finisher who completed >= 75% of race distance
  const defaultDriver = useMemo(() => {
    if (eligibleDrivers.length === 0) return "";
    const minDist = Math.max(6, Math.floor(totalLaps * 0.75));
    const contenders = eligibleDrivers.filter(
      (c) => (driverMaxLapMap.get(c) ?? 0) >= minDist,
    );
    const pool = contenders.length > 0 ? contenders : eligibleDrivers;
    // Prefer P2 (index 1), then P3 (index 2), else P1 (index 0)
    return (hideFinish ? pool[0] : pool[1] ?? pool[2] ?? pool[0]) ?? "";
  }, [eligibleDrivers, driverMaxLapMap, totalLaps, hideFinish]);

  const [selectedDriver, setSelectedDriver] = useState<string>("");
  const [customStints, setCustomStints] = useState<StrategyStint[] | null>(null);
  const [simScEnabled, setSimScEnabled] = useState(false);
  const [simScType, setSimScType] = useState<"SC" | "VSC">("SC");
  const [simScLap, setSimScLap] = useState<number>(20);
  const [applyTrafficPenalty, setApplyTrafficPenalty] = useState(true);

  const effectiveDriver =
    selectedDriver && eligibleDrivers.includes(selectedDriver)
      ? selectedDriver
      : defaultDriver;

  // Reset sandbox cleanly when switching Grand Prix / Session
  useEffect(() => {
    setSelectedDriver(defaultDriver);
    setCustomStints(null);
    setSimScEnabled(false);
    setSimScType("SC");
    setSimScLap(Math.max(4, Math.min(Math.max(5, totalLaps - 4), Math.round(totalLaps * 0.35))));
  }, [defaultDriver, totalLaps, activeSession, year]);

  // STAGE 1: Fit Circuit Pace & Degradation Model once per session
  const paceModel = useMemo(() => {
    if (!isRaceLike || laps.length === 0) return null;
    return fitCircuitPaceModel(laps, corners, sessionInfo, totalLaps, activeSession);
  }, [isRaceLike, laps, corners, sessionInfo, totalLaps, activeSession]);

  // STAGE 2: Actual stints for selected driver
  const actualStints = useMemo(() => {
    if (!effectiveDriver || laps.length === 0) return [];
    return extractDriverActualStints(laps, effectiveDriver);
  }, [laps, effectiveDriver]);

  const driverMaxLap = useMemo(() => {
    if (!effectiveDriver) return totalLaps;
    return driverMaxLapMap.get(effectiveDriver) ?? totalLaps;
  }, [effectiveDriver, driverMaxLapMap, totalLaps]);

  // Clamp simulated SC lap to driver's active race distance
  const clampedScLap = Math.max(
    3,
    Math.min(Math.max(4, driverMaxLap - 3), simScLap),
  );

  const activeSimScEvent: SimulatedScEvent | null = useMemo(() => {
    if (!simScEnabled || driverMaxLap < 8) return null;
    return {
      type: simScType,
      lap: clampedScLap,
      durationLaps: 2,
    };
  }, [simScEnabled, simScType, clampedScLap, driverMaxLap]);

  // Active simulated stints (falls back cleanly to driver's actual stints)
  const simStints = useMemo(() => {
    if (customStints && customStints.length > 0) {
      return customStints;
    }
    return actualStints;
  }, [customStints, actualStints]);

  // STAGE 3: Live Differential Counterfactual Simulation
  const simResult = useMemo(() => {
    if (!paceModel || !effectiveDriver || simStints.length === 0) return null;
    return simulatePitStrategy(paceModel, laps, {
      driverCode: effectiveDriver,
      stints: simStints,
      simulatedScEvent: activeSimScEvent,
      applyTrafficPenalty,
    });
  }, [
    paceModel,
    laps,
    effectiveDriver,
    simStints,
    activeSimScEvent,
    applyTrafficPenalty,
  ]);

  // STAGE 4: O(1) Optimal 1-Stop & 2-Stop Search (< 2ms!)
  const optimalStrategies = useMemo(() => {
    if (!paceModel || !effectiveDriver) return null;
    return computeOptimalStrategies(
      paceModel,
      laps,
      effectiveDriver,
      activeSimScEvent,
      applyTrafficPenalty,
    );
  }, [paceModel, laps, effectiveDriver, activeSimScEvent, applyTrafficPenalty]);

  // Driver dropdown options with finish position & team colors
  const driverSelectOptions = useMemo<SelectOption[]>(() => {
    return eligibleDrivers.map((code, idx) => {
      const meta = driverMap.get(code);
      const posLabel = hideFinish ? "" :
        meta?.finishPositionText && /^\d+$/.test(meta.finishPositionText)
          ? `P${meta.finishPositionText}`
          : meta?.finishPositionNumber != null
            ? `P${meta.finishPositionNumber}`
            : `P${idx + 1}`;
      return {
        value: code,
        label: `${posLabel ? `${posLabel} · ` : ""}${code} — ${meta?.shortName ?? code}`,
        sublabel: meta?.teamName,
        dotColor: meta?.teamColor ?? "#71717a",
      };
    });
  }, [eligibleDrivers, driverMap, hideFinish]);

  const selectedDriverMeta = effectiveDriver
    ? driverMap.get(effectiveDriver)
    : undefined;

  // ---- Interactive Handlers ----

  const handleSelectDriver = (nextCode: string) => {
    setSelectedDriver(nextCode);
    setCustomStints(null);
  };

  const handleResetToActual = () => {
    setCustomStints(null);
    setSimScEnabled(false);
  };

  const handleApplyOptimalOneStop = () => {
    if (optimalStrategies?.optimalOneStop) {
      setCustomStints(
        optimalStrategies.optimalOneStop.simStints.map((s) => ({ ...s })),
      );
    }
  };

  const handleApplyOptimalTwoStop = () => {
    if (optimalStrategies?.optimalTwoStop) {
      setCustomStints(
        optimalStrategies.optimalTwoStop.simStints.map((s) => ({ ...s })),
      );
    }
  };

  const handleSetStopCount = (stopCount: 1 | 2 | 3) => {
    if (driverMaxLap < (stopCount + 1) * MIN_STINT_LAPS) return;
    const startComp = simStints[0]?.compound ?? actualStints[0]?.compound ?? "MEDIUM";
    const pitLaps: number[] = [];
    for (let i = 1; i <= stopCount; i++) {
      pitLaps.push(Math.round((driverMaxLap * i) / (stopCount + 1)));
    }
    const compounds = buildPresetCompounds(stopCount, startComp);
    const next = buildNormalizedStints(
      compounds,
      pitLaps,
      driverMaxLap,
      actualStints[0],
    );
    setCustomStints(next);
  };

  const handleChangeStintCompound = (stintIdx: number, compound: DryCompound) => {
    const base = simStints.map((s) => ({ ...s }));
    if (!base[stintIdx]) return;
    base[stintIdx].compound = compound;
    if (stintIdx === 0) {
      base[0].startAge =
        actualStints[0] && actualStints[0].compound === compound
          ? (actualStints[0].startAge ?? 1)
          : 1;
    }
    setCustomStints(base);
  };

  const handleChangePitLap = (stopIdx: number, nextPitLap: number) => {
    const base = simStints.map((s) => ({ ...s }));
    if (stopIdx < 0 || stopIdx >= base.length - 1) return;
    const minAllowed =
      stopIdx === 0 ? MIN_STINT_LAPS : base[stopIdx - 1].endLap + MIN_STINT_LAPS;
    const maxAllowed =
      stopIdx === base.length - 2
        ? driverMaxLap - MIN_STINT_LAPS
        : base[stopIdx + 1].endLap - MIN_STINT_LAPS;
    if (minAllowed > maxAllowed) return;
    const clamped = Math.max(minAllowed, Math.min(maxAllowed, Math.round(nextPitLap)));
    base[stopIdx].endLap = clamped;
    base[stopIdx + 1].startLap = clamped + 1;
    setCustomStints(base);
  };

  // Check if current stints match Optimal 1-stop / Optimal 2-stop
  const matchesStints = (a: StrategyStint[], b?: StrategyStint[] | null) => {
    if (!b || a.length !== b.length) return false;
    return a.every(
      (s, i) =>
        s.compound === b[i].compound &&
        s.startLap === b[i].startLap &&
        s.endLap === b[i].endLap,
    );
  };

  const isActualActive = Boolean(simResult?.isIdentityMatch);
  const isOpt1Active = matchesStints(
    simStints,
    optimalStrategies?.optimalOneStop?.simStints,
  );
  const isOpt2Active = matchesStints(
    simStints,
    optimalStrategies?.optimalTwoStop?.simStints,
  );

  // ============================================================
  // Chart 1: Simulated vs Actual Cumulative Delta & Position
  // ============================================================

  const deltaChartOption = useMemo<EChartsOption>(() => {
    if (!simResult || simResult.lapPoints.length === 0) return {};

    const pts = simResult.lapPoints;
    const xLaps = pts.map((p) => String(p.lap));
    const cumDeltas = pts.map((p) => Number(p.cumDeltaSec.toFixed(3)));
    const simPositions = pts.map((p) => p.simPosition);

    const finalDelta = simResult.totalDeltaSec;
    // Fix the tick step ourselves, so label decimals follow the step and ticks never repeat ("-20.8 -20.8").
    const deltaLo = Math.min(0, ...cumDeltas);
    const deltaHi = Math.max(0, ...cumDeltas);
    const roughStep = Math.max(deltaHi - deltaLo, 0.01) / 5;
    const stepMag = 10 ** Math.floor(Math.log10(roughStep));
    const deltaStep = [1, 2, 5, 10].map((m) => m * stepMag).find((st) => st >= roughStep) ?? roughStep;
    const deltaDecimals = deltaStep < 1 ? 2 : deltaStep < 5 ? 1 : 0;
    const primaryLineColor =
      Math.abs(finalDelta) < 0.05
        ? "#94a3b8"
        : finalDelta < 0
          ? "#10b981"
          : "#f43f5e";

    const maxPos = Math.max(
      20,
      ...pts.map((p) => Math.max(p.actualPosition ?? 0, p.simPosition ?? 0)),
    );

    // Combine real trackStatusBands + optional simulated SC/VSC band
    const realMarkAreas = buildCategoryMarkAreaData(
      trackStatusBands.filter((b) => b.startLap <= simResult.driverMaxLap),
      simResult.driverMaxLap,
      isMobile ? 8 : 9,
      false,
    );

    const simScMarkArea = activeSimScEvent
      ? [
          [
            {
              name: `SIM ${activeSimScEvent.type}`,
              xAxis: String(Math.max(1, activeSimScEvent.lap - 1)),
              itemStyle: {
                color:
                  activeSimScEvent.type === "SC"
                    ? "rgba(249, 115, 22, 0.24)"
                    : "rgba(245, 158, 11, 0.22)",
                borderColor:
                  activeSimScEvent.type === "SC" ? "#fb923c" : "#fbbf24",
                borderWidth: 1.5,
                borderType: "solid" as const,
              },
              label: {
                show: true,
                position: "insideTop" as const,
                color: activeSimScEvent.type === "SC" ? "#fdba74" : "#fde68a",
                fontSize: isMobile ? 8 : 9,
                fontWeight: 700,
                fontFamily: '"Chakra Petch", sans-serif',
                distance: 6,
              },
            },
            {
              xAxis: String(
                Math.min(
                  simResult.driverMaxLap,
                  activeSimScEvent.lap + activeSimScEvent.durationLaps - 1,
                ),
              ),
            },
          ],
        ]
      : [];

    // Pit Stop vertical markLines (Actual vs Simulated)
    const markLines: Array<Record<string, unknown>> = [
      {
        yAxis: 0,
        lineStyle: { color: "rgba(255,255,255,0.22)", type: "dashed", width: 1 },
        label: {
          show: true,
          position: "insideEndTop",
          formatter: t("sim.actualBaseline", locale),
          color: "#71717a",
          fontSize: 9,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
    ];

    for (let i = 0; i < simResult.actualStints.length - 1; i++) {
      const pitLap = simResult.actualStints[i].endLap;
      markLines.push({
        xAxis: String(pitLap),
        lineStyle: { color: "rgba(161,161,170,0.45)", type: "dashed", width: 1.2 },
        label: {
          show: true,
          position: "insideEndBottom",
          formatter: t("sim.actShort", locale, { lap: pitLap }),
          color: "#a1a1aa",
          fontSize: 9,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      });
    }

    for (let i = 0; i < simResult.simStints.length - 1; i++) {
      const pitLap = simResult.simStints[i].endLap;
      markLines.push({
        xAxis: String(pitLap),
        lineStyle: { color: "#e10600", type: "solid", width: 1.6 },
        label: {
          show: true,
          position: "insideEndTop",
          formatter: t("sim.simShort", locale, { lap: pitLap }),
          color: "#fca5a5",
          fontSize: 9,
          fontWeight: 700,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      });
    }

    const teamColor = selectedDriverMeta?.teamColor ?? "#38bdf8";

    return {
      animationDuration: 280,
      grid: {
        top: 56,
        left: isMobile ? 42 : 52,
        right: isMobile ? 36 : 46,
        bottom: 34,
      },
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "line",
          lineStyle: { color: "rgba(255,255,255,0.2)", type: "dashed" },
        },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [];
          const idx = (arr[0] as { dataIndex?: number } | undefined)?.dataIndex;
          if (idx == null || !pts[idx]) return "";
          const p = pts[idx];
          const deltaColor =
            Math.abs(p.cumDeltaSec) < 0.05
              ? "#cbd5e1"
              : p.cumDeltaSec < 0
                ? "#34d399"
                : "#fb7185";
          const actCompCol = COMPOUND_COLORS[p.actualCompound]?.bg ?? "#71717a";
          const simCompCol = COMPOUND_COLORS[p.simCompound]?.bg ?? "#71717a";
          const actShort = COMPOUND_COLORS[p.actualCompound]?.short ?? "?";
          const simShort = COMPOUND_COLORS[p.simCompound]?.short ?? "?";
          const condTag =
            p.condition !== "GREEN"
              ? `<span style="margin-left:6px;padding:1px 4px;border-radius:3px;font-size:9px;font-weight:700;background:rgba(249,115,22,0.2);color:#fdba74;">${condName(p.condition, locale)}</span>`
              : "";
          return `
            <div style="font-family:'Chakra Petch',sans-serif;min-width:190px;line-height:1.5;">
              <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:4px;margin-bottom:5px;">
                <span style="font-weight:700;color:#fff;">${t("sim.tip.lap", locale, { lap: p.lap })}${condTag}</span>
                <span style="font-weight:700;color:${deltaColor};">${fmtSignedSec(p.cumDeltaSec, 2, locale)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;">
                <span>${t("sim.tip.simTyre", locale)}</span>
                <span style="color:#e2e8f0;"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${simCompCol};margin-right:4px;"></span>${t("sim.tip.age", locale, { short: simShort, age: p.simTyreAge, box: p.isSimPitIn ? t("sim.tip.box", locale) : "" })}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;">
                <span>${t("sim.tip.actTyre", locale)}</span>
                <span style="color:#cbd5e1;"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${actCompCol};margin-right:4px;"></span>${t("sim.tip.age", locale, { short: actShort, age: p.actualTyreAge, box: p.isActualPitIn ? t("sim.tip.box", locale) : "" })}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;margin-top:3px;">
                <span>${t("sim.tip.lapDelta", locale)}</span>
                <span style="color:#e2e8f0;">${fmtSignedSec(p.lapDeltaSec, 3, locale)}</span>
              </div>
              ${
                p.simPosition != null && p.actualPosition != null
                  ? `<div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;margin-top:2px;">
                       <span>${t("sim.tip.position", locale)}</span>
                       <span style="color:#fff;">P${p.actualPosition} → <strong>P${p.simPosition}</strong></span>
                     </div>`
                  : ""
              }
            </div>
          `;
        },
      },
      legend: {
        top: 2,
        left: 0,
        itemWidth: 14,
        itemHeight: 8,
        textStyle: { color: "#94a3b8", fontSize: 10 },
        data: [t("sim.series.cum", locale), t("sim.series.pos", locale)],
      },
      xAxis: {
        type: "category",
        data: xLaps,
        name: "Lap",
        nameLocation: "middle",
        nameGap: 20,
        nameTextStyle: { color: "#64748b", fontSize: 10 },
        boundaryGap: false,
      },
      yAxis: [
        {
          type: "value",
          name: t("sim.axis.delta", locale),
          nameTextStyle: { color: "#8b93a7", fontSize: 10, padding: [0, 0, 0, 12] },
          interval: deltaStep,
          min: Math.floor(deltaLo / deltaStep + 1e-9) * deltaStep,
          max: Math.ceil(deltaHi / deltaStep - 1e-9) * deltaStep,
          axisLabel: {
            formatter: (v: number) => `${v > 0 ? "+" : ""}${formatNumber(v, deltaDecimals, locale)}s`,
          },
        },
        {
          type: "value",
          name: t("sim.axis.pos", locale),
          inverse: true,
          min: 1,
          max: maxPos,
          interval: 5,
          nameTextStyle: { color: "#8b93a7", fontSize: 10 },
          splitLine: { show: false },
          axisLabel: {
            formatter: (v: number) => `P${Math.round(v)}`,
          },
        },
      ],
      series: [
        {
          name: t("sim.series.cum", locale),
          type: "line",
          yAxisIndex: 0,
          data: cumDeltas,
          smooth: 0.15,
          showSymbol: false,
          symbolSize: 5,
          lineStyle: { width: 2.3, color: primaryLineColor },
          itemStyle: { color: primaryLineColor },
          areaStyle: {
            color:
              finalDelta <= 0
                ? "rgba(16, 185, 129, 0.12)"
                : "rgba(244, 63, 94, 0.12)",
            origin: 0,
          },
          markLine: {
            symbol: "none",
            silent: true,
            animation: false,
            data: markLines,
          },
          markArea: {
            silent: true,
            data: [...realMarkAreas, ...simScMarkArea],
          },
        },
        {
          name: t("sim.series.pos", locale),
          type: "line",
          yAxisIndex: 1,
          step: "end",
          data: simPositions,
          showSymbol: false,
          lineStyle: {
            width: 1.5,
            type: "dashed",
            color: teamColor,
            opacity: 0.72,
          },
          itemStyle: { color: teamColor },
        },
      ],
    };
  }, [simResult, trackStatusBands, activeSimScEvent, isMobile, selectedDriverMeta, locale]);

  // ============================================================
  // Chart 2: How the tyres wear down Curves (L1..L45)
  // ============================================================

  const degChartOption = useMemo<EChartsOption>(() => {
    if (!paceModel) return {};

    const ages = Array.from({ length: DEG_CHART_MAX_AGE }, (_, i) => i + 1);
    const xLabels = ages.map((a) => `L${a}`);

    const buildCompoundSeries = (compound: DryCompound, color: string) => {
      const cp = paceModel.compounds[compound];
      const allocTag = getAllocationTag(compound, pirelliAllocation);
      const displayName = allocTag
        ? `${compound[0]} (${allocTag})`
        : compoundName(compound, locale).replace(/^./, (c) => c.toUpperCase());

      const data = ages.map((a) =>
        Number(evalTyrePenalty(paceModel, compound, a).toFixed(3)),
      );

      const showCliffMarker = cp.cliffAge <= DEG_CHART_MAX_AGE;
      const cliffY = Number(
        evalTyrePenalty(paceModel, compound, cp.cliffAge).toFixed(3),
      );

      return {
        name: displayName,
        type: "line" as const,
        data,
        smooth: false,
        showSymbol: false,
        lineStyle: { width: 2.2, color },
        itemStyle: { color },
        markPoint: showCliffMarker
          ? {
              symbol: "diamond",
              symbolSize: 8,
              itemStyle: {
                color,
                borderColor: "#08090c",
                borderWidth: 1.5,
              },
              label: {
                show: true,
                position: "top" as const,
                formatter: t("sim.cliff", locale, { n: cp.cliffAge }),
                color,
                fontSize: 9,
                fontWeight: 700,
                fontFamily: '"Chakra Petch", sans-serif',
                distance: 4,
              },
              data: [{ coord: [`L${cp.cliffAge}`, cliffY] }],
            }
          : undefined,
      };
    };

    return {
      animationDuration: 260,
      grid: {
        top: 56,
        left: isMobile ? 42 : 48,
        right: 18,
        bottom: 34,
      },
      tooltip: {
        trigger: "axis",
        formatter: (params: unknown) => {
          const arr = Array.isArray(params)
            ? (params as Array<{
                axisValueLabel?: string;
                seriesName?: string;
                value?: number;
                color?: string;
              }>)
            : [];
          if (arr.length === 0) return "";
          const ageLabel = arr[0].axisValueLabel ?? "";
          const rows = arr
            .map((item) => {
              const v = typeof item.value === "number" ? item.value : 0;
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;font-size:10px;">
                  <span style="display:inline-flex;align-items:center;gap:5px;color:#cbd5e1;">
                    <span style="width:7px;height:7px;border-radius:50%;background:${item.color ?? "#fff"};"></span>
                    ${item.seriesName ?? ""}
                  </span>
                  <span style="font-weight:700;color:#fff;">${t("sim.perLap", locale, { v: fmtSignedSec(v, 2, locale) })}</span>
                </div>
              `;
            })
            .join("");
          return `
            <div style="font-family:'Chakra Petch',sans-serif;min-width:165px;line-height:1.5;">
              <div style="border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:3px;margin-bottom:4px;font-weight:700;color:#fff;">
                ${t("sim.tip.tyreAge", locale, { age: ageLabel })} <span style="color:#71717a;font-weight:400;">${t("sim.tip.vsFresh", locale)}</span>
              </div>
              ${rows}
            </div>
          `;
        },
      },
      legend: {
        top: 2,
        left: 0,
        itemWidth: 14,
        itemHeight: 8,
        textStyle: { color: "#94a3b8", fontSize: 10 },
      },
      xAxis: {
        type: "category",
        data: xLabels,
        name: t("sim.axis.tyreAge", locale),
        nameLocation: "middle",
        nameGap: 20,
        nameTextStyle: { color: "#64748b", fontSize: 10 },
        axisLabel: {
          interval: 4,
        },
      },
      yAxis: {
        type: "value",
        name: t("sim.axis.penalty", locale),
        nameTextStyle: { color: "#8b93a7", fontSize: 10, padding: [0, 0, 0, 14] },
        axisLabel: {
          formatter: (v: number) => `${v > 0 ? "+" : ""}${formatNumber(v, 1, locale)}s`,
        },
      },
      series: [
        buildCompoundSeries("SOFT", COMPOUND_COLORS.SOFT.bg),
        buildCompoundSeries("MEDIUM", COMPOUND_COLORS.MEDIUM.bg),
        buildCompoundSeries("HARD", COMPOUND_COLORS.HARD.bg),
      ],
    };
  }, [paceModel, pirelliAllocation, isMobile, locale]);

  // ============================================================
  // Loading / Non-Race / Empty States
  // ============================================================

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Skeleton className="h-[370px] w-full rounded-xl lg:col-span-7" />
          <Skeleton className="h-[370px] w-full rounded-xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (!isRaceLike) {
    return (
      <Card className="border-white/[0.08] bg-surface-raised/95">
        <CardContent className="flex flex-col items-center justify-center gap-4 px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h3 className="font-display text-base font-semibold text-white">
              {t("sim.needRace.title", locale)}
            </h3>
            <p className="text-xs leading-relaxed text-zinc-400">
              {t("sim.needRace.body", locale, { session: sessionTitle(activeSession, locale) })}
            </p>
          </div>
          {hasRaceSession && onJumpToRace && (
            <Button onClick={onJumpToRace} className="gap-2">
              <Zap className="h-3.5 w-3.5" />
              {t("sim.needRace.button", locale)}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  if (!paceModel || !simResult || eligibleDrivers.length === 0) {
    return (
      <Card className="border-white/[0.08] bg-surface-raised/95">
        <CardContent className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <AlertTriangle className="h-7 w-7 text-amber-400" />
          <p className="text-xs text-zinc-400">
            {t("sim.noData", locale)}
          </p>
        </CardContent>
      </Card>
    );
  }

  const currentStopCount = Math.max(0, simStints.length - 1);
  const opt1Delta = optimalStrategies?.optimalOneStop?.totalDeltaSec ?? null;
  const opt2Delta = optimalStrategies?.optimalTwoStop?.totalDeltaSec ?? null;
  const isDeltaFast = simResult.totalDeltaSec < -0.005;
  const isDeltaSlow = simResult.totalDeltaSec > 0.005;

  return (
    <div className="space-y-4">
      <StrategistCard
        key={`${year}-${activeSession}-${effectiveDriver}`}
        model={paceModel}
        laps={laps}
        driverCode={effectiveDriver}
        actualStints={actualStints}
        driverMaxLap={driverMaxLap}
        year={year}
        round={round}
      />
      {/* ============================================================
          1. TOP CONTROL DECK
         ============================================================ */}
      <Card className="overflow-hidden border-white/[0.08] bg-surface-raised/95">
        <div
          className="h-px w-full bg-gradient-to-r from-transparent via-amber-500/60 to-transparent"
          aria-hidden="true"
        />
        <CardContent className="space-y-3.5 p-3.5 sm:p-4">
          {/* Row A: Driver Selector + Quick Optimizers + Stop Count */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Driver Picker with Avatar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                {selectedDriverMeta && (
                  <DriverAvatar
                    year={year}
                    code={effectiveDriver}
                    name={selectedDriverMeta.fullName}
                    teamColor={selectedDriverMeta.teamColor}
                    driverImagePath={selectedDriverMeta.driverImagePath}
                    headshotUrl={selectedDriverMeta.headshotUrl}
                    size="md"
                  />
                )}
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-zinc-500">
                    {t("sim.contender", locale)}
                  </span>
                  <ReuiSelect
                    value={effectiveDriver}
                    onValueChange={handleSelectDriver}
                    options={driverSelectOptions}
                    ariaLabel={t("sim.selectAria", locale)}
                    className="mt-0.5 min-w-[205px] sm:min-w-[235px]"
                  />
                </div>
              </div>

              {simResult.hasWetLaps && (
                <Badge variant="warning" className="text-xs">
                  <Info className="h-3 w-3" />
                  {t("sim.wet", locale)}
                </Badge>
              )}
            </div>

            {/* Quick Action Pills: Reset + Optimal 1-Stop + Optimal 2-Stop */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant={isActualActive ? "secondary" : "outline"}
                size="sm"
                onClick={handleResetToActual}
                className={cn(
                  "h-8 gap-1.5 px-2.5 text-xs",
                  isActualActive && "border-white/25 bg-white/[0.09] text-white",
                )}
              >
                <RotateCcw className="h-3 w-3" />
                {t("sim.reset", locale)}
              </Button>

              {optimalStrategies?.optimalOneStop && (
                <button
                  type="button"
                  onClick={handleApplyOptimalOneStop}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition cursor-pointer",
                    isOpt1Active
                      ? "border-emerald-500/55 bg-emerald-500/18 text-emerald-100 shadow-sm shadow-emerald-950/50"
                      : "border-white/10 bg-surface-raised text-zinc-200 hover:border-emerald-500/40 hover:bg-emerald-500/10",
                  )}
                >
                  <Zap className="h-3 w-3 text-amber-400" />
                  <span>{t("sim.opt1", locale)}</span>
                  {opt1Delta != null && (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
                        opt1Delta < -0.05
                          ? "bg-emerald-500/20 text-emerald-300"
                          : opt1Delta > 0.05
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-white/10 text-zinc-300",
                      )}
                    >
                      {fmtSignedSec(opt1Delta, 2, locale)}
                    </span>
                  )}
                </button>
              )}

              {optimalStrategies?.optimalTwoStop && (
                <button
                  type="button"
                  onClick={handleApplyOptimalTwoStop}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition cursor-pointer",
                    isOpt2Active
                      ? "border-emerald-500/55 bg-emerald-500/18 text-emerald-100 shadow-sm shadow-emerald-950/50"
                      : "border-white/10 bg-surface-raised text-zinc-200 hover:border-emerald-500/40 hover:bg-emerald-500/10",
                  )}
                >
                  <Zap className="h-3 w-3 text-amber-400" />
                  <span>{t("sim.opt2", locale)}</span>
                  {opt2Delta != null && (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
                        opt2Delta < -0.05
                          ? "bg-emerald-500/20 text-emerald-300"
                          : opt2Delta > 0.05
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-white/10 text-zinc-300",
                      )}
                    >
                      {fmtSignedSec(opt2Delta, 2, locale)}
                    </span>
                  )}
                </button>
              )}

              {/* Stop Count Segmented Buttons */}
              <div className="ml-0.5 inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5">
                {([1, 2, 3] as const).map((cnt) => {
                  const disabled = driverMaxLap < (cnt + 1) * MIN_STINT_LAPS;
                  const active = currentStopCount === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSetStopCount(cnt)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed",
                        active
                          ? "bg-brand text-white shadow-sm"
                          : "text-zinc-400 hover:text-zinc-100",
                      )}
                    >
                      {t("sim.nStop", locale, { n: cnt })}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row B: What-If Modifiers (Inject Simulated SC/VSC + Dirty-Air Traffic Penalty) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
              {/* Inject Simulated SC/VSC Switch + Controls */}
              <div className="flex flex-wrap items-center gap-2.5">
                <Switch
                  checked={simScEnabled}
                  onCheckedChange={setSimScEnabled}
                  label={t("sim.injectSc", locale)}
                />

                {simScEnabled && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-orange-500/30 bg-orange-500/[0.07] px-2.5 py-1">
                    <div className="inline-flex items-center rounded border border-white/10 bg-surface-sunken p-0.5">
                      {(["SC", "VSC"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSimScType(t)}
                          className={cn(
                            "rounded px-2 py-0.5 font-mono text-xs font-bold transition cursor-pointer",
                            simScType === t
                              ? t === "SC"
                                ? "bg-orange-500 text-zinc-950"
                                : "bg-amber-400 text-zinc-950"
                              : "text-zinc-400 hover:text-zinc-100",
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-orange-200 tabular-nums">
                        L{clampedScLap}–L{Math.min(driverMaxLap, clampedScLap + 1)}
                      </span>
                      <input
                        type="range"
                        min={3}
                        max={Math.max(4, driverMaxLap - 3)}
                        value={clampedScLap}
                        onChange={(e) => setSimScLap(Number(e.target.value))}
                        aria-label={t("sim.scAria", locale)}
                        className="h-1.5 w-24 sm:w-32 cursor-pointer accent-orange-500"
                      />
                      <span className="hidden font-mono text-xs text-zinc-400 sm:inline tabular-nums">
                        {t("sim.pitSeconds", locale, { v: formatNumber(simScType === "SC" ? paceModel.pitLossSC : paceModel.pitLossVSC, 1, locale) })}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Dirty-Air Traffic Penalty Switch */}
              <div className="flex items-center gap-1.5">
                <Switch
                  checked={applyTrafficPenalty}
                  onCheckedChange={setApplyTrafficPenalty}
                  label={t("sim.traffic", locale)}
                />
                <SimpleTooltip content={t("sim.trafficTip", locale)}>
                  <span className="inline-flex text-zinc-500 hover:text-zinc-300 cursor-help">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </SimpleTooltip>
              </div>
            </div>

            {optimalStrategies && (
              <span className="font-mono text-xs text-zinc-500 tabular-nums">
                {t("sim.basedOn", locale, { n: paceModel.cleanLapCount, strategies: formatNumber(optimalStrategies.evaluatedCount, 0, locale), ms: formatNumber(Math.max(0.1, optimalStrategies.computeMs), 1, locale) })}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ============================================================
          2. INTERACTIVE STINT & PIT-LAP EDITOR
         ============================================================ */}
      <Card className="border-white/[0.08] bg-surface-raised/95">
        <CardHeader className="pb-3">
          <div className="space-y-0.5">
            <CardTitle className="flex items-center gap-2">
              <GitCompareArrows className="h-4 w-4 text-red-400" />
              {t("sim.editor", locale)}
            </CardTitle>
            <CardDescription className="font-mono text-xs tabular-nums">
              {t("sim.actualSimulated", locale, { actual: formatStintSummary(actualStints, locale) })}
              <span className="text-zinc-200">{formatStintSummary(simStints, locale)}</span>
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* FIA 2-Compound Compliance Pill */}
            {activeSession === "Sprint" ? (
              <Badge variant="outline" className="text-xs text-zinc-300">
                {t("sim.sprintFree", locale)}
              </Badge>
            ) : simResult.fiaTwoCompoundValid ? (
              <Badge variant="success" className="gap-1.5 text-xs">
                <CheckCircle2 className="h-3 w-3" />
                {t("sim.fiaLegal", locale, { list: simResult.distinctCompoundsUsed.map((c) => COMPOUND_COLORS[c].short).join(" + ") })}
              </Badge>
            ) : (
              <Badge
                variant="primary"
                className="gap-1.5 border-rose-500/45 bg-rose-500/20 text-xs text-rose-200"
              >
                <ShieldAlert className="h-3 w-3" />
                {t("sim.fiaViolation", locale)}
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Visual Comparison Stint Bars: ACTUAL on top, SIMULATED directly below */}
          <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-surface-sunken p-3">
            {/* Actual Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-400">
                  {t("sim.actualStrategy", locale, { code: effectiveDriver })}
                </span>
                <span className="font-mono text-zinc-500 tabular-nums">
                  {t("sim.lapsCount", locale, { n: driverMaxLap })}
                </span>
              </div>
              <div className="relative flex h-7 w-full overflow-hidden rounded-lg border border-white/[0.08] bg-surface-raised">
                {actualStints.map((st, idx) => {
                  const len = Math.max(1, st.endLap - st.startLap + 1);
                  const pct = (len / Math.max(1, driverMaxLap)) * 100;
                  const cStyle = COMPOUND_COLORS[st.compound];
                  return (
                    <div
                      key={`act-${idx}`}
                      style={{
                        width: `${pct}%`,
                        backgroundColor: `${cStyle.bg}cc`,
                        color: cStyle.text,
                      }}
                      className={cn(
                        "relative flex h-full items-center justify-center gap-1 overflow-hidden px-1 font-mono text-xs font-bold tabular-nums transition-all",
                        idx > 0 && "border-l-2 border-surface-sunken",
                      )}
                      title={t("sim.actualStint", locale, { n: idx + 1, compound: compoundName(st.compound, locale).toUpperCase(), a: st.startLap, b: st.endLap, len })}
                    >
                      <span className="truncate">
                        {cStyle.short} · {len}L
                      </span>
                    </div>
                  );
                })}
                {/* Real SC/VSC subtle overlay ticks */}
                {trackStatusBands
                  .filter((b) => b.startLap <= driverMaxLap)
                  .map((b, i) => {
                    const leftPct =
                      ((Math.max(1, b.startLap) - 1) / Math.max(1, driverMaxLap)) *
                      100;
                    const widthPct =
                      ((Math.min(driverMaxLap, b.endLap) -
                        Math.max(1, b.startLap) +
                        1) /
                        Math.max(1, driverMaxLap)) *
                      100;
                    return (
                      <div
                        key={`sc-act-${i}`}
                        style={{
                          left: `${leftPct}%`,
                          width: `${Math.max(1.2, widthPct)}%`,
                          borderColor: b.color,
                        }}
                        className="pointer-events-none absolute inset-y-0 border-x border-dashed bg-black/25"
                        title={`${b.label}: L${b.startLap}–L${b.endLap}`}
                      />
                    );
                  })}
              </div>
            </div>

            {/* Simulated Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-100">
                  {t("sim.yourStrategy", locale)}
                </span>
                <span
                  className={cn(
                    "font-mono font-bold tabular-nums",
                    isDeltaFast
                      ? "text-emerald-400"
                      : isDeltaSlow
                        ? "text-rose-400"
                        : "text-zinc-400",
                  )}
                >
                  {isActualActive
                    ? t("sim.exactMatch", locale, { v: formatNumber(0, 2, locale) })
                    : t("sim.vsActual", locale, { v: fmtSignedSec(simResult.totalDeltaSec, 2, locale) })}
                </span>
              </div>
              <div className="relative flex h-8 w-full overflow-hidden rounded-lg border border-white/15 bg-surface-raised shadow-inner">
                {simStints.map((st, idx) => {
                  const len = Math.max(1, st.endLap - st.startLap + 1);
                  const pct = (len / Math.max(1, driverMaxLap)) * 100;
                  const cStyle = COMPOUND_COLORS[st.compound];
                  const allocTag = getAllocationTag(st.compound, pirelliAllocation);
                  const endAge = (st.startAge ?? 1) + len - 1;
                  const overCliff = endAge > paceModel.compounds[st.compound].cliffAge;
                  return (
                    <div
                      key={`sim-${idx}`}
                      style={{
                        width: `${pct}%`,
                        backgroundColor: cStyle.bg,
                        color: cStyle.text,
                      }}
                      className={cn(
                        "relative flex h-full items-center justify-center gap-1 overflow-hidden px-1 font-mono text-xs font-bold tabular-nums transition-all duration-150",
                        idx > 0 && "border-l-2 border-surface-sunken",
                      )}
                      title={t("sim.simStint", locale, { n: idx + 1, compound: compoundName(st.compound, locale).toUpperCase(), alloc: allocTag ? ` (${allocTag})` : "", a: st.startLap, b: st.endLap, len })}
                    >
                      <span className="truncate">
                        {cStyle.short}
                        {allocTag && pct >= 18 ? `(${allocTag})` : ""} · {len}L
                      </span>
                      {overCliff && pct >= 14 && (
                        <Flame className="h-3 w-3 shrink-0 opacity-85" />
                      )}
                    </div>
                  );
                })}
                {/* Simulated SC/VSC highlighted window */}
                {activeSimScEvent && (
                  <div
                    style={{
                      left: `${((activeSimScEvent.lap - 1) / Math.max(1, driverMaxLap)) * 100}%`,
                      width: `${Math.max(2.2, (activeSimScEvent.durationLaps / Math.max(1, driverMaxLap)) * 100)}%`,
                    }}
                    className="pointer-events-none absolute inset-y-0 border-x-2 border-orange-300 bg-orange-500/35"
                    title={t("sim.simEvent", locale, { type: activeSimScEvent.type, a: activeSimScEvent.lap, b: activeSimScEvent.lap + activeSimScEvent.durationLaps - 1 })}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Per-Stint Compound Pickers + Pit Lap Sliders */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {simStints.map((st, idx) => {
              const stintLen = Math.max(1, st.endLap - st.startLap + 1);
              const endAge = (st.startAge ?? 1) + stintLen - 1;
              const cliffAge = paceModel.compounds[st.compound].cliffAge;
              const exceedsCliff = endAge > cliffAge;
              const hasStopAfter = idx < simStints.length - 1;
              const stopRejoin = simResult.rejoins[idx];

              const sliderMin =
                idx === 0
                  ? MIN_STINT_LAPS
                  : simStints[idx - 1].endLap + MIN_STINT_LAPS;
              const sliderMax =
                idx === simStints.length - 2
                  ? driverMaxLap - MIN_STINT_LAPS
                  : (simStints[idx + 1]?.endLap ?? driverMaxLap) - MIN_STINT_LAPS;

              return (
                <div
                  key={`stint-card-${idx}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-surface-raised p-3"
                >
                  {/* Stint Header */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-xs font-semibold text-white">
                          <GlossaryTerm term="Stint">{t("sim.stint", locale, { n: idx + 1 })}</GlossaryTerm>
                        </span>
                        <span className="font-mono text-xs text-zinc-400 tabular-nums">
                          L{st.startLap}–L{st.endLap} ({stintLen}L)
                        </span>
                      </div>
                      {exceedsCliff && (
                        <SimpleTooltip
                          content={t("sim.cliffTip", locale, { age: endAge, cliff: cliffAge, v: formatNumber(paceModel.compounds[st.compound].cliffExtraSlope, 2, locale) })}
                        >
                          <span className="inline-flex items-center gap-0.5 rounded border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 font-mono text-xs font-bold text-rose-300 cursor-help">
                            <Flame className="h-2.5 w-2.5" />
                            {t("sim.cliffBadge", locale)}
                          </span>
                        </SimpleTooltip>
                      )}
                    </div>

                    {/* Compound Picker Buttons (S | M | H) */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {DRY_COMPOUNDS.map((comp) => {
                        const cStyle = COMPOUND_COLORS[comp];
                        const isSelected = st.compound === comp;
                        const allocTag = getAllocationTag(comp, pirelliAllocation);
                        return (
                          <button
                            key={comp}
                            type="button"
                            onClick={() => handleChangeStintCompound(idx, comp)}
                            className={cn(
                              "flex flex-col items-center justify-center rounded-lg border py-1.5 transition cursor-pointer",
                              isSelected
                                ? "border-white/40 bg-[#1a1f2e] shadow-sm"
                                : "border-white/[0.07] bg-surface-sunken opacity-65 hover:opacity-100 hover:border-white/20",
                            )}
                          >
                            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold">
                              <span
                                className="h-2.5 w-2.5 rounded-full border"
                                style={{
                                  backgroundColor: isSelected
                                    ? cStyle.bg
                                    : "transparent",
                                  borderColor: cStyle.bg,
                                }}
                              />
                              <span
                                style={{
                                  color: isSelected ? "#ffffff" : "#a1a1aa",
                                }}
                              >
                                {cStyle.short}
                              </span>
                            </span>
                            {allocTag && (
                              <span className="font-mono text-xs text-zinc-500">
                                {allocTag}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pit Lap Slider for Stops 1..K-1 */}
                  {hasStopAfter ? (
                    <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-zinc-400">
                          {t("sim.boxStop", locale, { n: idx + 1 })}
                        </span>
                        <div className="flex items-center gap-1">
                          {stopRejoin && (
                            <span
                              className={cn(
                                "rounded border px-1.5 py-0.5 text-xs font-bold tabular-nums",
                                getConditionPillStyle(stopRejoin.condition),
                              )}
                            >
                              {condName(stopRejoin.condition, locale)}{" "}
                              {formatNumber(getPitLossForCondition(paceModel, stopRejoin.condition), 1, locale)}
                              s
                            </span>
                          )}
                          <span className="rounded bg-brand/20 px-1.5 py-0.5 font-mono text-xs font-bold text-red-200 tabular-nums">
                            L{st.endLap}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleChangePitLap(idx, st.endLap - 1)}
                          disabled={st.endLap <= sliderMin}
                          aria-label={`Pit 1 lap earlier on stop ${idx + 1}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/10 bg-surface-sunken text-zinc-300 hover:border-white/25 hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="range"
                          min={sliderMin}
                          max={Math.max(sliderMin, sliderMax)}
                          value={st.endLap}
                          onChange={(e) =>
                            handleChangePitLap(idx, Number(e.target.value))
                          }
                          aria-label={`Pit lap for stop ${idx + 1}`}
                          className="h-1.5 w-full cursor-pointer accent-[#e10600]"
                        />
                        <button
                          type="button"
                          onClick={() => handleChangePitLap(idx, st.endLap + 1)}
                          disabled={st.endLap >= sliderMax}
                          aria-label={`Pit 1 lap later on stop ${idx + 1}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/10 bg-surface-sunken text-zinc-300 hover:border-white/25 hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="border-t border-white/[0.06] pt-2.5 font-mono text-xs text-zinc-500 tabular-nums">
                      {t("sim.runsToEnd", locale, { n: driverMaxLap })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* ============================================================
          3. HERO OUTCOME STRIP (grid-cols-2 lg:grid-cols-4)
         ============================================================ */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Race Time Delta */}
        <Card className="border-white/[0.08] bg-surface-raised/95">
          <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-500">
                {t("sim.kpi.time", locale)}
              </span>
              {isDeltaFast ? (
                <Badge variant="success" className="font-mono text-xs">
                  <TrendingDown className="h-3 w-3" />
                  {t("sim.faster", locale)}
                </Badge>
              ) : isDeltaSlow ? (
                <Badge
                  variant="primary"
                  className="border-rose-500/35 bg-rose-500/15 font-mono text-xs text-rose-300"
                >
                  <TrendingUp className="h-3 w-3" />
                  {t("sim.slower", locale)}
                </Badge>
              ) : (
                <Badge variant="mono" className="text-xs text-zinc-400">
                  {t("sim.baseline", locale)}
                </Badge>
              )}
            </div>

            <div
              className={cn(
                "font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl",
                isDeltaFast
                  ? "text-emerald-400"
                  : isDeltaSlow
                    ? "text-rose-400"
                    : "text-zinc-100",
              )}
            >
              {fmtSignedSec(simResult.totalDeltaSec, 2, locale)}
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-xs text-zinc-400 tabular-nums">
              <span>{t("sim.kpi.tyre", locale, { v: fmtSignedSec(simResult.tyrePaceDeltaSec, 2, locale) })}</span>
              <span className="text-zinc-600">·</span>
              <span>{t("sim.kpi.pit", locale, { v: fmtSignedSec(simResult.pitLossDeltaSec, 2, locale) })}</span>
              {simResult.trafficPenaltySec > 0 && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-amber-300">
                    {t("sim.kpi.air", locale, { v: formatNumber(simResult.trafficPenaltySec, 2, locale) })}
                  </span>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        {/* KPI 2: Predicted Finish */}
        <Card className="border-white/[0.08] bg-surface-raised/95">
          <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-500">
                {t("sim.kpi.finish", locale)}
              </span>
              {hideFinish ? null : simResult.positionsDelta > 0 ? (
                <Badge variant="success" className="font-mono text-xs tabular-nums">
                  {t("sim.pos", locale, { v: `+${simResult.positionsDelta}` })}
                </Badge>
              ) : simResult.positionsDelta < 0 ? (
                <Badge
                  variant="primary"
                  className="border-rose-500/35 bg-rose-500/15 font-mono text-xs text-rose-300 tabular-nums"
                >
                  {t("sim.pos", locale, { v: simResult.positionsDelta })}
                </Badge>
              ) : (
                <Badge variant="mono" className="text-xs text-zinc-400">
                  {t("sim.hold", locale)}
                </Badge>
              )}
            </div>

            {hideFinish ? (
              <div className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-300">
                {t("race.resultHidden", locale)} ·
                <RevealButton onClick={revealFinish} />
              </div>
            ) : (
            <div className="flex items-baseline gap-2 font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
              <span className="text-zinc-400">
                P{simResult.actualFinishPosition ?? "—"}
              </span>
              <ArrowRight className="h-4 w-4 text-zinc-600" />
              <span
                className={cn(
                  simResult.positionsDelta > 0
                    ? "text-emerald-400"
                    : simResult.positionsDelta < 0
                      ? "text-rose-400"
                      : "text-white",
                )}
              >
                P{simResult.predictedFinishPosition ?? "—"}
              </span>
            </div>
            )}

            {simResult.hasPostStopRealSC ? (
              <p className="inline-flex items-start gap-1 text-xs leading-snug text-amber-300/90">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>
                  {t("sim.lateSc", locale)}
                </span>
              </p>
            ) : (
              <p className="font-mono text-xs text-zinc-400 tabular-nums">
                {t("sim.rivals", locale)}
              </p>
            )}
          </CardContent>
        </Card>

        {/* KPI 3: Pit Window Loss */}
        <Card className="border-white/[0.08] bg-surface-raised/95">
          <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-500">
                {t("sim.kpi.pitLoss", locale)}
              </span>
              <Badge variant="mono" className="text-xs text-zinc-300">
                <Gauge className="h-2.5 w-2.5 text-zinc-400" />
                {t("sim.abr", locale, { v: formatNumber(paceModel.abrasionScale, 2, locale) })}
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-2 py-1.5 text-center">
                <div className="text-xs font-semibold text-emerald-400/90">
                  {t("sim.green", locale)}
                </div>
                <div className="font-mono text-sm font-bold text-white tabular-nums">
                  {formatNumber(paceModel.pitLossNormal, 1, locale)}s
                </div>
              </div>
              <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-2 py-1.5 text-center">
                <div className="text-xs font-semibold text-amber-300">
                  <GlossaryTerm term="VSC" />
                </div>
                <div className="font-mono text-sm font-bold text-white tabular-nums">
                  {formatNumber(paceModel.pitLossVSC, 1, locale)}s
                </div>
              </div>
              <div className="rounded-lg border border-orange-500/20 bg-orange-500/[0.06] px-2 py-1.5 text-center">
                <div className="text-xs font-semibold text-orange-300">
                  SC
                </div>
                <div className="font-mono text-sm font-bold text-white tabular-nums">
                  {formatNumber(paceModel.pitLossSC, 1, locale)}s
                </div>
              </div>
            </div>

            <div className="font-mono text-xs text-zinc-400 tabular-nums">
              {t("sim.split", locale, { a: Math.round(paceModel.pitInShare * 100), b: Math.round((1 - paceModel.pitInShare) * 100), v: formatNumber(paceModel.medianGreenLapSec, 1, locale) })}
            </div>
          </CardContent>
        </Card>

        {/* KPI 4: Rejoin Traffic Cards */}
        <Card className="border-white/[0.08] bg-surface-raised/95">
          <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-500">
                {t("sim.kpi.rejoin", locale, { n: simResult.rejoins.length, unit: t(simResult.rejoins.length === 1 ? "sim.stop1" : "sim.stopN", locale) })}
              </span>
              <Wind className="h-3.5 w-3.5 text-sky-400" />
            </div>

            {simResult.rejoins.length === 0 ? (
              <p className="font-mono text-xs text-zinc-400">
                {t("sim.noRejoin", locale)}
              </p>
            ) : (
              <div className="space-y-1.5">
                {simResult.rejoins.map((r) => (
                  <div
                    key={`rej-${r.stopNumber}`}
                    className={cn(
                      "rounded-lg border px-2 py-1.5 text-xs leading-snug",
                      r.inDirtyAirTraffic
                        ? "border-amber-500/40 bg-amber-500/10"
                        : "border-white/[0.07] bg-surface-raised",
                    )}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono">
                      <span className="font-semibold text-zinc-100 tabular-nums">
                        S{r.stopNumber} @ L{r.pitLap}{" "}
                        <span
                          className={cn(
                            "text-xs",
                            r.condition === "SC"
                              ? "text-orange-300"
                              : r.condition === "VSC"
                                ? "text-amber-300"
                                : "text-zinc-400",
                          )}
                        >
                          ({condName(r.condition, locale)})
                        </span>
                      </span>
                      <span className="font-bold text-white tabular-nums">
                        P{r.rejoinPosition ?? "—"}
                      </span>
                    </div>

                    <div className="mt-0.5 font-mono text-xs tabular-nums">
                      {r.inDirtyAirTraffic && r.carAheadCode && r.gapAheadSec != null ? (
                        <span className="text-amber-300">
                          {t("sim.dirty", locale, { v: formatNumber(r.gapAheadSec, 2, locale) })}
                          <strong>{r.carAheadCode}</strong>
                        </span>
                      ) : r.carBehindCode && r.gapBehindSec != null ? (
                        <span className="text-emerald-300/95">
                          {t("sim.aheadOf", locale, { v: formatNumber(r.gapBehindSec, 2, locale) })}
                          <strong>{r.carBehindCode}</strong>
                          {r.carAheadCode && r.gapAheadSec != null
                            ? ` · -${formatNumber(r.gapAheadSec, 1, locale)}s ${r.carAheadCode}`
                            : ""}
                        </span>
                      ) : r.carAheadCode && r.gapAheadSec != null ? (
                        <span className="text-zinc-300">
                          {t("sim.behind", locale, { v: formatNumber(r.gapAheadSec, 2, locale) })}
                          <strong>{r.carAheadCode}</strong>
                        </span>
                      ) : (
                        <span className="text-emerald-300">{t("sim.clean", locale)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ============================================================
          4. 2-CHART ANALYTICS SECTION (lg:grid-cols-12)
         ============================================================ */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left (lg:col-span-7): Cumulative Delta & Simulated Position Curve */}
        <Card className="border-white/[0.08] bg-surface-raised/95 lg:col-span-7">
          <CardHeader className="pb-2">
            <div className="space-y-0.5">
              <CardTitle className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-emerald-400" />
                {t("sim.chart1", locale)}
              </CardTitle>
              <CardDescription>
                {t("sim.chart1Desc", locale, { code: effectiveDriver })}
              </CardDescription>
            </div>
            <Badge variant="mono" className="text-xs">
              {t("sim.lapsCount", locale, { n: simResult.driverMaxLap })}
            </Badge>
          </CardHeader>
          <CardContent className="pt-2">
            {!isDeltaFast && !isDeltaSlow ? (
              <div
                className="flex flex-col items-center justify-center gap-3 text-center"
                style={{ height: isMobile ? 290 : 340 }}
              >
                <p className="max-w-xs text-sm text-zinc-400">
                  {t("sim.moveHint", locale)}
                </p>
                {optimalStrategies?.optimalOneStop && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleApplyOptimalOneStop}
                  >
                    <Zap className="h-3 w-3 text-amber-400" />
                    {t("sim.tryOpt", locale)}
                  </Button>
                )}
              </div>
            ) : (
              <EChartBox
                option={deltaChartOption}
                height={isMobile ? 290 : 340}
                exportName={`slipstream-pit-sim-${effectiveDriver}`}
              />
            )}
          </CardContent>
        </Card>

        {/* Right (lg:col-span-5): How the tyres wear down Curves */}
        <Card className="border-white/[0.08] bg-surface-raised/95 lg:col-span-5">
          <CardHeader className="pb-2">
            <div className="space-y-0.5">
              <CardTitle className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-400" />
                {t("sim.chart2", locale)}
              </CardTitle>
              <CardDescription>
                <DataOriginBadge origin="estimated" className="mr-1.5" />
                {t("sim.chart2Desc", locale)}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 pt-2">
            <EChartBox
              option={degChartOption}
              height={isMobile ? 245 : 272}
              exportName="slipstream-tyre-deg-model"
            />

            {/* Observed s/lap Slope Badges */}
            <div className="grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2.5">
              {DRY_COMPOUNDS.map((comp) => {
                const cp = paceModel.compounds[comp];
                const cStyle = COMPOUND_COLORS[comp];
                const allocTag = getAllocationTag(comp, pirelliAllocation);
                return (
                  <div
                    key={`slope-${comp}`}
                    className="rounded-lg border border-white/[0.07] bg-surface-raised px-2 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-white">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: cStyle.bg }}
                        />
                        {cStyle.short}
                        {allocTag ? `·${allocTag}` : ""}
                      </span>
                      <span className="font-mono text-xs text-zinc-500 tabular-nums">
                        {fmtSignedSec(cp.offsetSec, 2, locale)}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-xs font-bold text-zinc-100 tabular-nums">
                      +{formatNumber(cp.degSlopeSecPerLap, 3, locale)}
                      <span className="text-xs font-normal text-zinc-400">
                        {" "}
                        {t("sim.slope", locale)}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-zinc-500 tabular-nums">
                      {t("sim.cliffSample", locale, { a: cp.cliffAge, n: cp.sampleCount })}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
