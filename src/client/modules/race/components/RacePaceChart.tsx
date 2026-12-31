import { useMemo, useState } from "react";
import type { EChartsOption } from "@/lib/echarts";
import {
  Flame,
  Gauge,
  GitCompareArrows,
  Info,
  SlidersHorizontal,
  Timer,
  Wrench,
} from "@/components/ui/icons";
import type { TiCornersRaw } from "@shared/types";
import { COMPOUND_COLORS } from "@shared/f1-constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MobileFold } from "@/components/ui/mobile-fold";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { Switch } from "@/components/ui/switch";
import { ReuiSelect } from "@/components/ui/select";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { EChartBox } from "@/components/charts/EChartBox";
import { useIsMobile } from "@/hooks/useViewport";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { MAX_FOCUS_DRIVERS, useDriverFocus } from "@/hooks/useDriverFocus";
import { cn, formatDelta, formatLapTime } from "@/lib/utils";
import { compoundName, count, formatNumber, sessionTitle, t, type Locale } from "@/lib/i18n";
import {
  buildCategoryMarkAreaData,
  computeBoxplotStats,
  computeMedian,
  computeSessionMedianLap,
  getFuelCorrectedTime,
  isCleanLap,
  isRaceLikeSession,
  toNum,
  type DriverMeta,
  type ParsedLap,
  type TrackStatusBand,
} from "./race-utils";

interface RacePaceChartProps {
  laps: ParsedLap[];
  orderedDrivers: string[];
  driverMap: Map<string, DriverMeta>;
  trackStatusBands: TrackStatusBand[];
  totalLaps: number;
  activeSession: string;
  corners: TiCornersRaw | null;
  loading?: boolean;
}

const MAX_COMPARE_DRIVERS = MAX_FOCUS_DRIVERS;

interface ProcessedLap extends ParsedLap {
  effectiveTime: number;
}

function formatLapTimeShort(seconds: number, locale: Locale): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  const totalSec = Math.round(seconds * 10) / 10;
  const mins = Math.floor(totalSec / 60);
  const rem = formatNumber(totalSec - mins * 60, 1, locale);
  return mins > 0 ? `${mins}:${rem.padStart(4, "0")}` : `${rem}s`;
}

function linearRegressionSlope(points: Array<{ x: number; y: number }>): number | null {
  if (points.length < 4) return null;
  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (const pt of points) {
    sumX += pt.x;
    sumY += pt.y;
    sumXY += pt.x * pt.y;
    sumXX += pt.x * pt.x;
  }
  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-9) return null;
  return (n * sumXY - sumX * sumY) / denom;
}

export function RacePaceChart({
  laps,
  orderedDrivers,
  driverMap,
  trackStatusBands,
  totalLaps,
  activeSession,
  corners,
  loading = false,
}: RacePaceChartProps) {
  const [showAllDrivers, setShowAllDrivers] = useState(false);
  const isMobile = useIsMobile();

  const {
    language: locale,
    fuelCorrected,
    cleanLapsOnly,
    setFuelCorrected,
    setCleanLapsOnly,
  } = useSlipstreamStore();
  // The picked drivers live in ?drivers= so every race tab shares them.
  const { focus: selectedRaceDrivers, setFocus: setSelectedRaceDrivers } = useDriverFocus();

  const [boxplotScope, setBoxplotScope] = useState<"all" | "selected">("all");
  const [showLapDots, setShowLapDots] = useState(true);
  const [traceView, setTraceView] = useState<"pace" | "gap">("pace");
  const [showPitWindow, setShowPitWindow] = useState(true);
  const [rawGapReference, setGapReference] = useState<string>("__LEADER__");

  const gapReference =
    rawGapReference === "__LEADER__" || orderedDrivers.includes(rawGapReference)
      ? rawGapReference
      : "__LEADER__";

  const isRaceLike = isRaceLikeSession(activeSession);
  // Fuel-correction ONLY applies in Race / Sprint sessions
  const effectiveFuelCorrected = isRaceLike && fuelCorrected;

  const pitLossNormal = useMemo(() => {
    const v = toNum(corners?.PitLossNormal);
    return v != null && v > 2 && v < 80 ? v : null;
  }, [corners]);

  const pitLossSc = useMemo(() => {
    const v = toNum(corners?.PitLossSC);
    return v != null && v > 2 && v < 80 ? v : null;
  }, [corners]);

  const pitLossVsc = useMemo(() => {
    const v = toNum(corners?.PitLossVSC);
    return v != null && v > 2 && v < 80 ? v : null;
  }, [corners]);

  const hasPitWindowData = isRaceLike && (pitLossNormal != null || pitLossSc != null);

  // Effective selected drivers (defaults to top 6 finishers while ?drivers= is empty or matches nobody)
  const effectiveSelected = useMemo(() => {
    const valid = selectedRaceDrivers.filter((c) => orderedDrivers.includes(c));
    if (valid.length > 0) return valid.slice(0, MAX_COMPARE_DRIVERS);
    return orderedDrivers.slice(0, Math.min(6, orderedDrivers.length));
  }, [selectedRaceDrivers, orderedDrivers]);

  const handleToggleDriver = (code: string) => {
    const current = effectiveSelected;
    if (current.includes(code)) {
      if (current.length <= 1) return;
      setSelectedRaceDrivers(current.filter((d) => d !== code));
    } else if (current.length >= MAX_COMPARE_DRIVERS) {
      setSelectedRaceDrivers([...current.slice(1), code]);
    } else {
      setSelectedRaceDrivers([...current, code]);
    }
  };

  // Session median & filtered/fuel-corrected laps
  const { processedLaps, sessionMedian, usedCompounds } = useMemo(() => {
    const med = computeSessionMedianLap(laps);
    const list: ProcessedLap[] = [];
    const compSet = new Set<string>();

    for (const l of laps) {
      if (l.timeSec == null || l.timeSec <= 0) continue;
      if (cleanLapsOnly && !isCleanLap(l, med, isRaceLike)) continue;
      if (!cleanLapsOnly && med != null && l.timeSec > med * 1.45) continue;

      const effectiveTime = effectiveFuelCorrected
        ? getFuelCorrectedTime(l.timeSec, l.lap, totalLaps, activeSession)
        : l.timeSec;

      compSet.add(l.compound);
      list.push({ ...l, effectiveTime });
    }

    const orderedComps = ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"].filter((c) =>
      compSet.has(c),
    );

    return { processedLaps: list, sessionMedian: med, usedCompounds: orderedComps };
  }, [laps, cleanLapsOnly, effectiveFuelCorrected, totalLaps, activeSession, isRaceLike]);

  // ============================================================
  // 1. Boxplot + Optional Background Lap Scatter (Whisker-Clamped)
  // ============================================================
  const boxplotData = useMemo(() => {
    const grouped = new Map<string, ProcessedLap[]>();
    for (const l of processedLaps) {
      const arr = grouped.get(l.driverCode) ?? [];
      arr.push(l);
      grouped.set(l.driverCode, arr);
    }

    const entries: Array<{
      code: string;
      meta: DriverMeta | undefined;
      laps: ProcessedLap[];
      stats: [number, number, number, number, number];
      median: number;
      mean: number;
      best: number;
    }> = [];

    for (const [code, drvLaps] of grouped.entries()) {
      if (boxplotScope === "selected" && !effectiveSelected.includes(code)) continue;
      const times = drvLaps.map((l) => l.effectiveTime);
      const stats = computeBoxplotStats(times);
      const median = computeMedian(times);
      if (!stats || median == null) continue;
      const mean = times.reduce((s, x) => s + x, 0) / times.length;
      const best = Math.min(...times);
      entries.push({
        code,
        meta: driverMap.get(code),
        laps: drvLaps,
        stats,
        median,
        mean,
        best,
      });
    }

    entries.sort((a, b) => a.median - b.median);
    return entries;
  }, [processedLaps, boxplotScope, effectiveSelected, driverMap]);

  const boxplotOption = useMemo<EChartsOption>(() => {
    if (boxplotData.length === 0) return {};

    const categories = boxplotData.map((d) => d.code);
    const boxSeriesData = boxplotData.map((d) => {
      const teamColor = d.meta?.teamColor ?? "#9ca3af";
      const isSelected = effectiveSelected.includes(d.code);
      return {
        value: d.stats,
        itemStyle: {
          color: `${teamColor}${isSelected ? "48" : "28"}`,
          borderColor: teamColor,
          borderWidth: isSelected ? 2 : 1.4,
        },
      };
    });

    // Clamp Y-axis tightly to whisker bounds so stray outliers don't flatten the 22 boxes
    const whiskerLows = boxplotData.map((d) => d.stats[0]);
    const whiskerHighs = boxplotData.map((d) => d.stats[4]);
    const minWhisker = Math.min(...whiskerLows);
    const maxWhisker = Math.max(...whiskerHighs);
    const whiskerSpan = Math.max(0.5, maxWhisker - minWhisker);
    const pad = Math.max(0.25, whiskerSpan * 0.12);
    const clampedMin = Number((minWhisker - pad).toFixed(2));
    const clampedMax = Number((maxWhisker + pad).toFixed(2));

    const scatterPoints: Array<{
      value: [number, number];
      driverCode: string;
      lap: number;
      compound: string;
      tyreLife: number | null;
      itemStyle: { color: string; borderColor: string; borderWidth: number; opacity: number };
    }> = [];

    if (showLapDots) {
      boxplotData.forEach((d, idx) => {
        const n = d.laps.length;
        d.laps.forEach((l, lapIdx) => {
          // Only render dots inside the whisker-clamped window so boxes remain crisp
          if (l.effectiveTime < clampedMin || l.effectiveTime > clampedMax) return;
          const jitter = n > 1 ? (((lapIdx * 7) % 11) / 10 - 0.5) * 0.4 : 0;
          const palette = COMPOUND_COLORS[l.compound] ?? COMPOUND_COLORS.UNKNOWN;
          scatterPoints.push({
            value: [idx + jitter, l.effectiveTime],
            driverCode: d.code,
            lap: l.lap,
            compound: l.compound,
            tyreLife: l.tyreLife,
            itemStyle: {
              color: palette.bg,
              borderColor: "#08090c",
              borderWidth: 0.6,
              opacity: 0.62,
            },
          });
        });
      });
    }

    const seriesList: Array<Record<string, unknown>> = [
      {
        name: t("pace.series.dist", locale),
        type: "boxplot",
        xAxisIndex: 0,
        boxWidth: ["32%", "60%"],
        data: boxSeriesData,
        z: 5,
      },
    ];

    if (showLapDots) {
      seriesList.push({
        name: t("pace.series.laps", locale),
        type: "scatter",
        xAxisIndex: 1,
        symbolSize: 4.5,
        clip: true,
        data: scatterPoints,
        z: 2,
      });
    }

    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const p = params as {
            seriesType?: string;
            dataIndex?: number;
            data?: (typeof scatterPoints)[number];
          };
          if (p.seriesType === "boxplot" && p.dataIndex != null) {
            const entry = boxplotData[p.dataIndex];
            if (!entry) return "";
            const [, q1, med, q3] = entry.stats;
            const spread = q3 - q1;
            return `<div style="min-width:205px;line-height:1.6;">
              <div style="display:flex;align-items:center;gap:6px;font-weight:700;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.1);">
                <span style="width:8px;height:8px;border-radius:999px;background:${entry.meta?.teamColor ?? "#999"};"></span>
                <span>${entry.code}</span>
                <span style="font-weight:400;color:#a1a1aa;">${entry.meta?.fullName ?? ""}</span>
              </div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.median", locale)}${effectiveFuelCorrected ? t("pace.tip.fuelAdj", locale) : ""}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:700;">${formatLapTime(med, locale)}</span></div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.mean", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${formatLapTime(entry.mean, locale)}</span></div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.best", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;color:#c084fc;">${formatLapTime(entry.best, locale)}</span></div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.iqr", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${formatNumber(spread, 3, locale)}s</span></div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.sample", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${count("lap", entry.laps.length, locale)}</span></div>
            </div>`;
          }
          if (p.seriesType === "scatter" && p.data) {
            const d = p.data;
            const palette = COMPOUND_COLORS[d.compound] ?? COMPOUND_COLORS.UNKNOWN;
            return `<div style="min-width:170px;line-height:1.55;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
                <span style="font-weight:700;">${d.driverCode} · ${t("pace.tip.lap", locale, { lap: d.lap })}</span>
                <span style="padding:1px 5px;border-radius:4px;background:${palette.bg};color:${palette.text};font-family:'Chakra Petch',sans-serif;font-size:10px;font-weight:700;">${palette.short}</span>
              </div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.time", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:700;">${formatLapTime(d.value[1], locale)}</span></div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.compound", locale)}</span><span>${compoundName(d.compound, locale)}</span></div>
              ${d.tyreLife != null ? `<div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("pace.tip.tyreAge", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${d.tyreLife}L</span></div>` : ""}
            </div>`;
          }
          return "";
        },
      },
      grid: isMobile
        ? {
            left: 46,
            right: 10,
            top: 26,
            bottom: 48,
          }
        : {
            left: 64,
            right: 20,
            top: 18,
            bottom: 32,
          },
      xAxis: [
        {
          type: "category",
          data: categories,
          axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
          axisTick: { show: false },
          axisLabel: {
            color: "#d4d4d8",
            fontSize: isMobile ? 9 : 10,
            fontWeight: 600,
            fontFamily: '"Chakra Petch", sans-serif',
            interval: 0,
            rotate: isMobile ? 55 : 0,
          },
        },
        {
          type: "value",
          min: -0.5,
          max: categories.length - 0.5,
          show: false,
        },
      ],
      yAxis: {
        type: "value",
        min: clampedMin,
        max: clampedMax,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          margin: isMobile ? 5 : 8,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (v: number) =>
            isMobile ? formatLapTimeShort(v, locale) : formatLapTime(v, locale),
        },
      },
      series: seriesList,
    };
  }, [boxplotData, effectiveSelected, effectiveFuelCorrected, showLapDots, isMobile, locale]);

  // ============================================================
  // 2. Full-Width Lap-by-Lap Pace & Stint Degradation
  // ============================================================
  const { paceLineOption, degradationChips } = useMemo(() => {
    if (effectiveSelected.length === 0 || processedLaps.length === 0) {
      return {
        paceLineOption: {} as EChartsOption,
        degradationChips: [] as Array<{
          code: string;
          color: string;
          compound: string;
          slope: number;
          stintLaps: number;
        }>,
      };
    }

    const selectedSet = new Set(effectiveSelected);
    const byDriver = new Map<string, ProcessedLap[]>();
    for (const l of processedLaps) {
      if (!selectedSet.has(l.driverCode)) continue;
      const arr = byDriver.get(l.driverCode) ?? [];
      arr.push(l);
      byDriver.set(l.driverCode, arr);
    }

    const lapCategories = Array.from(
      { length: Math.max(1, totalLaps) },
      (_, i) => String(i + 1),
    );
    const showDots = lapCategories.length <= 25;
    const markAreaData = buildCategoryMarkAreaData(trackStatusBands, totalLaps, 9);

    const degChips: Array<{
      code: string;
      color: string;
      compound: string;
      slope: number;
      stintLaps: number;
    }> = [];

    const allPlottedTimes: number[] = [];

    const series = effectiveSelected.map((code, idx) => {
      const meta = driverMap.get(code);
      const color = meta?.teamColor ?? "#9ca3af";
      const isSecond = meta?.isTeammateSecond ?? false;
      const drvLaps = (byDriver.get(code) ?? []).sort((a, b) => a.lap - b.lap);
      const lapMap = new Map<number, ProcessedLap>();
      drvLaps.forEach((l) => lapMap.set(l.lap, l));

      // Compute primary stint degradation slope regressed against actual l.lap (NEVER array index i!)
      const byStint = new Map<string, ProcessedLap[]>();
      for (const l of drvLaps) {
        const key = `${l.stint ?? 1}-${l.compound}`;
        const arr = byStint.get(key) ?? [];
        arr.push(l);
        byStint.set(key, arr);
      }
      let bestStint: ProcessedLap[] = [];
      for (const st of byStint.values()) {
        if (st.length > bestStint.length) bestStint = st;
      }
      if (bestStint.length >= 5) {
        const slope = linearRegressionSlope(
          bestStint.map((l) => ({ x: l.lap, y: l.effectiveTime })),
        );
        if (slope != null) {
          degChips.push({
            code,
            color,
            compound: bestStint[0].compound,
            slope,
            stintLaps: bestStint.length,
          });
        }
      }

      const data = lapCategories.map((lapStr) => {
        const l = lapMap.get(Number(lapStr));
        if (!l) return null;
        allPlottedTimes.push(l.effectiveTime);
        const palette = COMPOUND_COLORS[l.compound] ?? COMPOUND_COLORS.UNKNOWN;
        return {
          value: l.effectiveTime,
          compound: l.compound,
          tyreLife: l.tyreLife,
          stint: l.stint,
          itemStyle: {
            color: palette.bg,
            borderColor: color,
            borderWidth: 1.5,
          },
        };
      });

      return {
        name: code,
        type: "line" as const,
        data,
        connectNulls: false,
        smooth: 0.14,
        showSymbol: showDots,
        symbol: "circle",
        symbolSize: 5,
        labelLayout: {
          moveOverlap: "shiftY" as const,
        },
        endLabel: {
          show: true,
          formatter: "{a}",
          distance: isMobile ? 4 : 7,
          color,
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: isMobile ? 9 : 10,
          fontWeight: 700,
        },
        emphasis: {
          focus: "series" as const,
          lineStyle: { width: 3 },
        },
        itemStyle: { color },
        lineStyle: {
          color,
          width: 2.1,
          type: isSecond ? ("dashed" as const) : ("solid" as const),
        },
        ...(idx === 0 && markAreaData.length > 0
          ? { markArea: { silent: true, data: markAreaData } }
          : {}),
      };
    });

    const minY = allPlottedTimes.length ? Math.min(...allPlottedTimes) : 70;
    const maxY = allPlottedTimes.length ? Math.max(...allPlottedTimes) : 100;
    const pad = Math.max(0.35, (maxY - minY) * 0.1);

    const opt: EChartsOption = {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const list = Array.isArray(params)
            ? (params as Array<{
                axisValueLabel?: string;
                seriesName?: string;
                value?: number | null;
                data?: { compound?: string; tyreLife?: number | null; value?: number } | null;
              }>)
            : [];
          const valid = list
            .filter((p) => typeof p.value === "number")
            .sort((a, b) => (a.value as number) - (b.value as number));
          if (valid.length === 0) return "";
          const fastest = valid[0].value as number;
          const rows = valid
            .map((p) => {
              const val = p.value as number;
              const delta = val - fastest;
              const comp = p.data?.compound ?? "UNKNOWN";
              const palette = COMPOUND_COLORS[comp] ?? COMPOUND_COLORS.UNKNOWN;
              const drvColor = driverMap.get(p.seriesName ?? "")?.teamColor ?? "#999";
              return `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:1.5px 0;">
                <span style="display:inline-flex;align-items:center;gap:6px;">
                  <span style="width:7px;height:7px;border-radius:999px;background:${drvColor};"></span>
                  <span style="font-family:'Chakra Petch',sans-serif;font-weight:700;">${p.seriesName}</span>
                  <span style="padding:0 4px;border-radius:3px;background:${palette.bg};color:${palette.text};font-family:'Chakra Petch',sans-serif;font-size:9px;font-weight:700;">${palette.short}</span>
                </span>
                <span style="font-family:'Chakra Petch',sans-serif;">
                  ${formatLapTime(val, locale)}
                  <span style="color:${delta === 0 ? "#22c55e" : "#8b92a5"};margin-left:5px;font-size:10px;">
                    ${delta === 0 ? t("pace.tip.best2", locale) : formatDelta(delta, 3, locale)}
                  </span>
                </span>
              </div>`;
            })
            .join("");

          return `<div style="min-width:225px;">
            <div style="font-weight:600;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.1);font-family:'Chakra Petch',sans-serif;">
              ${effectiveFuelCorrected ? t("pace.tip.lapFuel", locale, { lap: valid[0].axisValueLabel ?? "" }) : t("pace.tip.lap", locale, { lap: valid[0].axisValueLabel ?? "" })}
            </div>
            ${rows}
          </div>`;
        },
      },
      grid: isMobile
        ? { left: 46, right: 40, top: 24, bottom: 26 }
        : { left: 64, right: 64, top: 26, bottom: 34 },
      xAxis: {
        type: "category",
        data: lapCategories,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          fontFamily: '"Chakra Petch", sans-serif',
          hideOverlap: true,
        },
        name: "Lap",
        nameLocation: "middle",
        nameGap: isMobile ? 16 : 22,
        nameTextStyle: { color: "#71717a", fontSize: isMobile ? 9 : 10 },
      },
      yAxis: {
        type: "value",
        min: Number((minY - pad).toFixed(2)),
        max: Number((maxY + pad).toFixed(2)),
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          margin: isMobile ? 5 : 8,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (v: number) =>
            isMobile ? formatLapTimeShort(v, locale) : formatLapTime(v, locale),
        },
      },
      series,
    };

    return { paceLineOption: opt, degradationChips: degChips };
  }, [
    effectiveSelected,
    processedLaps,
    totalLaps,
    trackStatusBands,
    driverMap,
    effectiveFuelCorrected,
    isMobile,
    locale,
  ]);

  // ============================================================
  // 3. Full-Width Gap to Reference & Wave 2 Pit-Window Ghost Line
  // ============================================================
  const { gapOption, gapPlottedCodes } = useMemo(() => {
    if (effectiveSelected.length === 0 || laps.length === 0) {
      return { gapOption: {} as EChartsOption, gapPlottedCodes: [] as string[] };
    }

    const sesTByDriver = new Map<string, Map<number, number>>();
    const leaderTimeByLap = new Map<number, number>();
    const rawTimeByDriver = new Map<string, Map<number, number>>();

    for (const l of laps) {
      if (l.sessionTimeSec != null) {
        let m = sesTByDriver.get(l.driverCode);
        if (!m) {
          m = new Map<number, number>();
          sesTByDriver.set(l.driverCode, m);
        }
        m.set(l.lap, l.sessionTimeSec);

        const curMin = leaderTimeByLap.get(l.lap);
        if (curMin === undefined || l.sessionTimeSec < curMin) {
          leaderTimeByLap.set(l.lap, l.sessionTimeSec);
        }
      }
      if (l.timeSec != null && l.timeSec > 0) {
        let rm = rawTimeByDriver.get(l.driverCode);
        if (!rm) {
          rm = new Map<number, number>();
          rawTimeByDriver.set(l.driverCode, rm);
        }
        rm.set(l.lap, l.timeSec);
      }
    }

    const useRaceCumulative = isRaceLike && leaderTimeByLap.size > 0;
    const lapCategories = Array.from(
      { length: Math.max(1, totalLaps) },
      (_, i) => String(i + 1),
    );
    const showDots = lapCategories.length <= 25;

    const refMap = new Map<number, number>();
    if (useRaceCumulative) {
      if (gapReference === "__LEADER__") {
        for (const [lap, t] of leaderTimeByLap.entries()) {
          refMap.set(lap, t);
        }
      } else {
        const drvSes = sesTByDriver.get(gapReference);
        if (drvSes) {
          for (const [lap, t] of drvSes.entries()) {
            refMap.set(lap, t);
          }
        }
      }
    } else {
      const refDrvTimes =
        gapReference !== "__LEADER__"
          ? [...(rawTimeByDriver.get(gapReference)?.values() ?? [])]
          : [];
      const baseline =
        refDrvTimes.length > 0 ? Math.min(...refDrvTimes) : (sessionMedian ?? 90);
      for (let lap = 1; lap <= totalLaps; lap++) {
        refMap.set(lap, baseline);
      }
    }

    if (refMap.size === 0) {
      return { gapOption: {} as EChartsOption, gapPlottedCodes: [] as string[] };
    }

    const markAreaData = buildCategoryMarkAreaData(trackStatusBands, totalLaps, 9);

    const plottedCodes =
      gapReference !== "__LEADER__" && !effectiveSelected.includes(gapReference)
        ? [gapReference, ...effectiveSelected]
        : effectiveSelected;

    // Track min/max gap for smart Y-axis decimal formatting & Pit-Window visibility
    let minGap = 0;
    let maxGap = 0;
    let hasAnyVal = false;

    const computedValues = plottedCodes.map((code) => {
      const data = lapCategories.map((lapStr) => {
        const lapNum = Number(lapStr);
        const refT = refMap.get(lapNum);
        if (refT == null) return null;

        if (useRaceCumulative) {
          const t = sesTByDriver.get(code)?.get(lapNum);
          if (t == null) return null;
          // Positive = ahead of reference; Negative = behind reference (matches -PitLossNormal & -PitLossSC!)
          const gap = Number((refT - t).toFixed(3));
          if (Math.abs(gap) > 180) return null;
          if (!hasAnyVal) {
            minGap = gap;
            maxGap = gap;
            hasAnyVal = true;
          } else {
            if (gap < minGap) minGap = gap;
            if (gap > maxGap) maxGap = gap;
          }
          return gap;
        } else {
          const t = rawTimeByDriver.get(code)?.get(lapNum);
          if (t == null) return null;
          // In Practice/Quali: positive = faster than baseline, negative = slower
          const gap = Number((refT - t).toFixed(3));
          if (Math.abs(gap) > 15) return null;
          if (!hasAnyVal) {
            minGap = gap;
            maxGap = gap;
            hasAnyVal = true;
          } else {
            if (gap < minGap) minGap = gap;
            if (gap > maxGap) maxGap = gap;
          }
          return gap;
        }
      });
      return { code, data };
    });

    // Build Pit-Window Ghost markLines & optional SC discount band
    const markLineItems: Array<Record<string, unknown>> = [
      {
        yAxis: 0,
        lineStyle: { color: "rgba(255,255,255,0.28)", type: "dashed", width: 1 },
        label: {
          show: true,
          position: "insideEndTop",
          formatter:
            gapReference === "__LEADER__"
              ? useRaceCumulative
                ? t("pace.zeroLeader", locale)
                : t("pace.zeroBaseline", locale)
              : t("pace.zeroRef", locale, { ref: gapReference }),
          color: "#a1a1aa",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
    ];

    const pitBandArea: Array<Record<string, unknown>> = [];

    if (useRaceCumulative && showPitWindow) {
      if (pitLossNormal != null) {
        const yNormal = Number((-pitLossNormal).toFixed(2));
        if (yNormal < minGap) minGap = yNormal - 2;
        markLineItems.push({
          yAxis: yNormal,
          lineStyle: { color: "#22c55e", type: "dashed", width: 1.5, opacity: 0.85 },
          label: {
            show: true,
            position: "insideEndTop",
            formatter: isMobile
              ? t("pace.greenShort", locale, { v: formatNumber(pitLossNormal, 1, locale) })
              : t("pace.greenLong", locale, { v: formatNumber(pitLossNormal, 1, locale) }),
            color: "#4ade80",
            fontSize: isMobile ? 9 : 10,
            fontWeight: 700,
            fontFamily: '"Chakra Petch", sans-serif',
            backgroundColor: "rgba(8,9,12,0.78)",
            padding: [2, 5],
            borderRadius: 3,
          },
        });
      }
      if (pitLossSc != null) {
        const ySc = Number((-pitLossSc).toFixed(2));
        if (ySc < minGap) minGap = ySc - 2;
        markLineItems.push({
          yAxis: ySc,
          lineStyle: { color: "#f59e0b", type: "dashed", width: 1.5, opacity: 0.85 },
          label: {
            show: true,
            position: "insideEndTop",
            formatter: isMobile
              ? t("pace.scShort", locale, { v: formatNumber(pitLossSc, 1, locale) })
              : t("pace.scLong", locale, { v: formatNumber(pitLossSc, 1, locale) }),
            color: "#fbbf24",
            fontSize: isMobile ? 9 : 10,
            fontWeight: 700,
            fontFamily: '"Chakra Petch", sans-serif',
            backgroundColor: "rgba(8,9,12,0.78)",
            padding: [2, 5],
            borderRadius: 3,
          },
        });
      }
      if (pitLossNormal != null && pitLossSc != null) {
        pitBandArea.push([
          {
            yAxis: Number((-pitLossNormal).toFixed(2)),
            itemStyle: { color: "rgba(34, 197, 94, 0.045)" },
          },
          {
            yAxis: Number((-pitLossSc).toFixed(2)),
          },
        ] as unknown as Record<string, unknown>);
      }
    }

    const ySpan = Math.max(1, maxGap - minGap);
    const yDecimals = ySpan <= 3 ? 2 : ySpan <= 16 ? 1 : 0;
    const yPad = Math.max(0.4, ySpan * 0.08);
    const yMin = Number((minGap - yPad).toFixed(2));
    const yMax = Number((maxGap + yPad).toFixed(2));

    const combinedMarkArea: unknown[] = [...markAreaData, ...pitBandArea];

    const series = computedValues.map(({ code, data }, idx) => {
      const meta = driverMap.get(code);
      const color = meta?.teamColor ?? "#9ca3af";
      const isSecond = meta?.isTeammateSecond ?? false;
      const isRef = code === gapReference;

      return {
        name: code,
        type: "line" as const,
        data,
        connectNulls: false,
        smooth: 0.12,
        showSymbol: showDots,
        symbol: "circle",
        symbolSize: 4,
        labelLayout: {
          moveOverlap: "shiftY" as const,
        },
        endLabel: {
          show: true,
          formatter: "{a}",
          distance: isMobile ? 4 : 7,
          color: isRef ? "#ffffff" : color,
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: isMobile ? 9 : 10,
          fontWeight: 700,
        },
        emphasis: {
          focus: "series" as const,
          lineStyle: { width: 3 },
        },
        itemStyle: { color: isRef ? "#ffffff" : color },
        lineStyle: {
          color: isRef ? "#ffffff" : color,
          width: isRef ? 1.6 : 2.1,
          type: isRef
            ? ("dotted" as const)
            : isSecond
              ? ("dashed" as const)
              : ("solid" as const),
        },
        ...(idx === 0
          ? {
              markLine: {
                silent: true,
                symbol: "none",
                data: markLineItems,
              },
              ...(combinedMarkArea.length > 0
                ? { markArea: { silent: true, data: combinedMarkArea } }
                : {}),
            }
          : {}),
      };
    });

    const opt: EChartsOption = {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const list = Array.isArray(params)
            ? (params as Array<{
                axisValueLabel?: string;
                seriesName?: string;
                value?: number | null;
                color?: string;
              }>)
            : [];
          const valid = list
            .filter((p) => typeof p.value === "number")
            .sort((a, b) => (b.value as number) - (a.value as number));
          if (valid.length === 0) return "";
          const refLabel =
            gapReference === "__LEADER__"
              ? useRaceCumulative
                ? t("pace.leader", locale)
                : t("pace.baseline", locale)
              : gapReference;
          const rows = valid
            .map((p) => {
              const v = p.value as number;
              const gapColor =
                v > 0.001 ? "#4ade80" : v < -0.001 ? "#f4f4f6" : "#a1a1aa";
              return `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:1.5px 0;">
                <span style="display:inline-flex;align-items:center;gap:6px;">
                  <span style="width:7px;height:7px;border-radius:999px;background:${p.color ?? "#999"};"></span>
                  <span style="font-family:'Chakra Petch',sans-serif;font-weight:700;">${p.seriesName}</span>
                </span>
                <span style="font-family:'Chakra Petch',sans-serif;color:${gapColor};">
                  ${Math.abs(v) < 0.001 ? `${formatNumber(0, 3, locale)}s` : formatDelta(v, 3, locale)}
                </span>
              </div>`;
            })
            .join("");

          return `<div style="min-width:196px;">
            <div style="font-weight:600;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.1);font-family:'Chakra Petch',sans-serif;">
              ${t("pace.tip.gapVs", locale, { lap: valid[0].axisValueLabel ?? "", ref: refLabel })}
            </div>
            ${rows}
          </div>`;
        },
      },
      grid: isMobile
        ? { left: 46, right: 40, top: 24, bottom: 26 }
        : { left: 58, right: 64, top: 26, bottom: 34 },
      xAxis: {
        type: "category",
        data: lapCategories,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          fontFamily: '"Chakra Petch", sans-serif',
          hideOverlap: true,
        },
        name: "Lap",
        nameLocation: "middle",
        nameGap: isMobile ? 16 : 22,
        nameTextStyle: { color: "#71717a", fontSize: isMobile ? 9 : 10 },
      },
      yAxis: {
        type: "value",
        min: yMin,
        max: yMax,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          margin: isMobile ? 5 : 8,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (v: number) =>
            Math.abs(v) < 0.005
              ? "0s"
              : `${v > 0 ? "+" : ""}${formatNumber(v, yDecimals, locale)}s`,
        },
      },
      series,
    };

    return { gapOption: opt, gapPlottedCodes: plottedCodes };
  }, [
    effectiveSelected,
    laps,
    isRaceLike,
    totalLaps,
    gapReference,
    sessionMedian,
    trackStatusBands,
    driverMap,
    showPitWindow,
    pitLossNormal,
    pitLossSc,
    isMobile,
    locale,
  ]);

  const refOptions = useMemo(
    () => [
      {
        value: "__LEADER__",
        label: isRaceLike ? t("pace.ref.leader", locale) : t("pace.ref.best", locale),
      },
      ...orderedDrivers.map((code) => {
        const meta = driverMap.get(code);
        return {
          value: code,
          label: `${code} · ${meta?.shortName ?? code}`,
          dotColor: meta?.teamColor,
        };
      }),
    ],
    [orderedDrivers, driverMap, isRaceLike, locale],
  );

  const activeLegendCodes = traceView === "gap" ? gapPlottedCodes : effectiveSelected;

  return (
    <div className="space-y-5">
      {/* Compact Interactive Pace Control Bar */}
      <MobileFold label={t("pace.mobileFold", locale)}>
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <SlidersHorizontal className="h-3.5 w-3.5 text-red-400" />
                {t("pace.controls", locale)}
              </div>

              <div className="inline-flex items-center gap-1.5">
                <Switch
                  checked={effectiveFuelCorrected}
                  onCheckedChange={setFuelCorrected}
                  disabled={!isRaceLike}
                  label={t("pace.fuelCorrected", locale)}
                />
                {!isRaceLike ? (
                  <span className="rounded border border-white/[0.08] bg-surface-raised px-1.5 py-0.5 font-mono text-xs text-zinc-500">
                    {t("pace.raceOnly", locale)}
                  </span>
                ) : (
                  <SimpleTooltip
                    content={t("pace.fuelTip", locale, { kg: activeSession === "Sprint" ? 30 : 100, laps: totalLaps })}
                  >
                    <button
                      type="button"
                      aria-label={t("pace.fuelAria", locale)}
                      className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                  </SimpleTooltip>
                )}
              </div>

              <div className="inline-flex items-center gap-1.5">
                <Switch
                  checked={cleanLapsOnly}
                  onCheckedChange={setCleanLapsOnly}
                  label={t("pace.clean", locale)}
                />
                <SimpleTooltip content={t("pace.cleanTip", locale)}>
                  <button
                    type="button"
                    aria-label={t("pace.cleanAria", locale)}
                    className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </SimpleTooltip>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="mono" className="text-xs">
                {t("pace.lapsCount", locale, { n: processedLaps.length })}
              </Badge>
              <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedRaceDrivers(orderedDrivers.slice(0, 3))}
                  className="rounded-md px-2 py-0.5 text-zinc-400 transition hover:bg-surface-elevated hover:text-white cursor-pointer"
                >
                  {t("pace.top3", locale)}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRaceDrivers(orderedDrivers.slice(0, 6))}
                  className="rounded-md px-2 py-0.5 text-zinc-400 transition hover:bg-surface-elevated hover:text-white cursor-pointer"
                >
                  {t("pace.top6", locale)}
                </button>
              </div>
            </div>
          </div>

          {/* Driver Filter Pills (up to 6 drivers) */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
            <span className="mr-1 text-xs text-zinc-500">
              {t("pace.drivers", locale, { n: effectiveSelected.length, max: MAX_COMPARE_DRIVERS })}
            </span>
            {orderedDrivers.filter((code) => showAllDrivers || effectiveSelected.includes(code)).map((code) => {
              const meta = driverMap.get(code);
              const color = meta?.teamColor ?? "#9ca3af";
              const active = effectiveSelected.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleToggleDriver(code)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium transition cursor-pointer",
                    active
                      ? "border-white/25 bg-surface-elevated text-white shadow-sm"
                      : "border-white/[0.07] bg-surface-sunken text-zinc-500 hover:border-white/15 hover:text-zinc-200",
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: color,
                      opacity: active ? 1 : 0.45,
                    }}
                  />
                  <span>{code}</span>
                </button>
              );
            })}
            {orderedDrivers.length > effectiveSelected.length && (
              <button
                type="button"
                onClick={() => setShowAllDrivers((value) => !value)}
                aria-expanded={showAllDrivers}
                className="inline-flex min-h-8 items-center rounded-md px-2.5 text-xs font-medium text-zinc-300 underline decoration-white/25 underline-offset-4 hover:text-white"
              >
                {showAllDrivers ? t("pace.hideOthers", locale) : t("pace.addRemove", locale, { n: orderedDrivers.length })}
              </button>
            )}
          </div>
        </CardContent>
      </Card>
      </MobileFold>

      {/* Chart 1: Full-Width Pace Distribution Boxplot */}
      <Card>
        <CardHeader>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Timer className="h-4 w-4 text-red-400" />
              <CardTitle>{t("pace.title", locale)}</CardTitle>
              {effectiveFuelCorrected && <Badge variant="primary">{t("pace.fuelCorrected", locale)}</Badge>}
              {cleanLapsOnly && <Badge variant="success">{t("pace.badgeClean", locale)}</Badge>}
            </div>
            <CardDescription>
              {t("pace.distDesc", locale)}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Pirelli Compound Legend */}
            {usedCompounds.length > 0 && (
              <div className="hidden items-center gap-1.5 sm:flex">
                {usedCompounds.map((comp) => {
                  const palette = COMPOUND_COLORS[comp] ?? COMPOUND_COLORS.UNKNOWN;
                  return (
                    <span
                      key={comp}
                      className="inline-flex items-center gap-1 rounded border border-white/[0.08] bg-surface-raised px-1.5 py-0.5 text-xs text-zinc-300"
                    >
                      <span
                        className="inline-flex h-3 w-3 items-center justify-center rounded-full font-mono text-xs font-bold"
                        style={{ backgroundColor: palette.bg, color: palette.text }}
                      >
                        {palette.short}
                      </span>
                      <span className="capitalize">{compoundName(comp, locale).toLowerCase()}</span>
                    </span>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowLapDots((v) => !v)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer",
                showLapDots
                  ? "border-white/20 bg-surface-elevated text-zinc-100"
                  : "border-white/[0.08] bg-surface-sunken text-zinc-400 hover:text-zinc-200",
              )}
            >
              {t("pace.showDots", locale)}
            </button>

            <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setBoxplotScope("all")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                  boxplotScope === "all"
                    ? "bg-surface-elevated text-white"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                {t("pace.fullGrid", locale)}
              </button>
              <button
                type="button"
                onClick={() => setBoxplotScope("selected")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                  boxplotScope === "selected"
                    ? "bg-surface-elevated text-white"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                {t("pace.selected", locale, { n: effectiveSelected.length })}
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {!loading && boxplotData.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center text-xs text-zinc-500">
              {t("pace.noValid", locale)}
            </div>
          ) : (
            <EChartBox
              option={boxplotOption}
              height={380}
              loading={loading}
              exportName={`pace-distribution-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
              summary={
                locale === "id"
                  ? "Sebaran kecepatan waktu lap bersih per pembalap."
                  : "Clean-lap pace distribution by driver."
              }
              explain={{
                summary:
                  locale === "id"
                    ? "Sebaran kecepatan waktu lap bersih per pembalap."
                    : "Clean-lap pace distribution by driver.",
                measures:
                  locale === "id"
                    ? "Waktu lap bersih tiap pembalap (tanpa lap pit/SC). Kotak menunjukkan 50% lap paling konsisten; garis tengah adalah median."
                    : "Each driver's clean lap times (excluding pit/SC laps). The box shows the middle 50% of laps; the centre line is the median.",
                howToRead:
                  locale === "id"
                    ? "Posisi lebih rendah berarti waktu lap lebih cepat; kotak yang lebih pendek berarti konsistensi lebih tinggi."
                    : "Lower on the chart means faster lap times; a shorter box means more consistent pace.",
                finding:
                  boxplotData.length > 0
                    ? locale === "id"
                      ? `Membandingkan sebaran ritme ${boxplotData.length} pembalap.`
                      : `Comparing pace distributions across ${boxplotData.length} drivers.`
                    : null,
                emptyNote:
                  locale === "id"
                    ? "Belum ada data lap bersih yang cukup."
                    : "Not enough clean lap data yet.",
              }}
            />
          )}
        </CardContent>
      </Card>

      {/* Chart 2: Full-Width Segmented Switcher (Lap Pace & Degradation | Gap to Reference & Pit Window) */}
      <Card>
        <CardHeader>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {traceView === "pace" ? (
                <Flame className="h-4 w-4 text-orange-400" />
              ) : (
                <GitCompareArrows className="h-4 w-4 text-emerald-400" />
              )}
              <CardTitle>
                {traceView === "pace"
                  ? t("pace.t2.pace", locale)
                  : isRaceLike
                    ? <>{t("pace.t2.gapRaceA", locale)}<GlossaryTerm term="Undercut">{t("pace.t2.undercutWord", locale)}</GlossaryTerm>{t("pace.t2.gapRaceB", locale)}</>
                    : t("pace.t2.gapOther", locale)}
              </CardTitle>
            </div>
            <CardDescription>
              {traceView === "pace"
                ? t("pace.d2.pace", locale)
                : isRaceLike
                  ? t("pace.d2.gapRace", locale)
                  : t("pace.d2.gapOther", locale)}
            </CardDescription>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Full-width Segmented Mode Switcher */}
            <div className="grid w-full grid-cols-2 items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs sm:inline-flex sm:w-auto">
              <button
                type="button"
                onClick={() => setTraceView("pace")}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition cursor-pointer sm:px-3",
                  traceView === "pace"
                    ? "bg-surface-elevated text-white ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                <Flame className="h-3.5 w-3.5 shrink-0 text-orange-400" />
                <span className="sm:hidden">{t("pace.tabPaceShort", locale)}</span>
                <span className="hidden sm:inline">{t("pace.tabPaceLong", locale)}</span>
              </button>
              <button
                type="button"
                onClick={() => setTraceView("gap")}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition cursor-pointer sm:px-3",
                  traceView === "gap"
                    ? "bg-surface-elevated text-white ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                <GitCompareArrows className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="sm:hidden">{t("pace.tabGapShort", locale)}</span>
                <span className="hidden sm:inline">{t("pace.tabGapLong", locale)}</span>
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Sub-bar: Solid vs Dashed Driver Legend + Gap/Pit-Window Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-surface-sunken px-3 py-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {activeLegendCodes.map((code) => {
                const meta = driverMap.get(code);
                const color =
                  traceView === "gap" && code === gapReference
                    ? "#ffffff"
                    : (meta?.teamColor ?? "#9ca3af");
                const isRef = traceView === "gap" && code === gapReference;
                const isSecond = !isRef && (meta?.isTeammateSecond ?? false);
                return (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-zinc-200"
                  >
                    <span
                      className="inline-block w-4"
                      style={{
                        borderTop: isRef
                          ? `2px dotted ${color}`
                          : isSecond
                            ? `2px dashed ${color}`
                            : `2px solid ${color}`,
                      }}
                    />
                    <span>{code}</span>
                    {isRef && (
                      <span className="text-xs font-normal text-zinc-400">(Ref)</span>
                    )}
                  </span>
                );
              })}
            </div>

            {traceView === "gap" && (
              <div className="flex flex-wrap items-center gap-2.5">
                {hasPitWindowData && (
                  <div className="inline-flex items-center gap-2">
                    <Switch
                      checked={showPitWindow}
                      onCheckedChange={setShowPitWindow}
                      label={t("pace.pitWindow", locale)}
                    />
                    {showPitWindow && (
                      <div className="hidden items-center gap-1.5 sm:flex">
                        {pitLossNormal != null && (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/35 bg-emerald-500/10 py-0 font-mono text-xs text-emerald-300"
                          >
                            <Wrench className="h-2.5 w-2.5" />
                            {t("pace.greenShort", locale, { v: formatNumber(pitLossNormal, 1, locale) })}
                          </Badge>
                        )}
                        {pitLossSc != null && (
                          <Badge
                            variant="outline"
                            className="border-amber-500/35 bg-amber-500/10 py-0 font-mono text-xs text-amber-300"
                          >
                            {t("pace.scShort", locale, { v: formatNumber(pitLossSc, 1, locale) })}
                          </Badge>
                        )}
                        {pitLossVsc != null && (
                          <Badge
                            variant="outline"
                            className="border-yellow-500/30 bg-yellow-500/10 py-0 font-mono text-xs text-yellow-200"
                          >
                            {t("pace.vscShort", locale, { v: formatNumber(pitLossVsc, 1, locale) })}
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <ReuiSelect
                  ariaLabel={t("pace.refAria", locale)}
                  value={gapReference}
                  onValueChange={setGapReference}
                  options={refOptions}
                  className="min-w-[175px]"
                />
              </div>
            )}
          </div>

          {traceView === "pace" ? (
            <>
              {!loading && Object.keys(paceLineOption).length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center text-xs text-zinc-500">
                  {t("pace.noPace", locale)}
                </div>
              ) : (
                <EChartBox
                  option={paceLineOption}
                  height={420}
                  loading={loading}
                  exportName={`lap-pace-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
                />
              )}

              {degradationChips.length > 0 && (
                <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500">
                    <Gauge className="h-3 w-3" />
                    {t("pace.slope", locale, { mode: effectiveFuelCorrected ? t("pace.slopeAdj", locale) : t("pace.slopeRaw", locale) })}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {degradationChips.map((chip) => {
                      const palette = COMPOUND_COLORS[chip.compound] ?? COMPOUND_COLORS.UNKNOWN;
                      const slopeColor =
                        chip.slope > 0.06
                          ? "text-red-300"
                          : chip.slope > 0
                            ? "text-amber-300"
                            : "text-emerald-300";
                      return (
                        <div
                          key={chip.code}
                          className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-surface-raised px-2 py-1 text-xs font-mono"
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: chip.color }}
                          />
                          <span className="font-semibold text-zinc-100">{chip.code}</span>
                          <span
                            className="rounded px-1 text-xs font-bold"
                            style={{ backgroundColor: palette.bg, color: palette.text }}
                          >
                            {palette.short}
                          </span>
                          <span className={cn("tabular-nums", slopeColor)}>
                            {chip.slope >= 0 ? "+" : ""}
                            {formatNumber(chip.slope, 3, locale)}s/L
                          </span>
                          <span className="text-xs text-zinc-500">({chip.stintLaps}L)</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : !loading && Object.keys(gapOption).length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center text-xs text-zinc-500">
              {t("pace.noGap", locale, { session: sessionTitle(activeSession, locale) })}
            </div>
          ) : (
            <EChartBox
              option={gapOption}
              height={420}
              loading={loading}
              exportName={`gap-trace-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
