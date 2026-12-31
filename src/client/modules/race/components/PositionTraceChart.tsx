import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { sessionTitle, t, type Locale } from "@/lib/i18n";
import { useCallback, useMemo, useRef, useState } from "react";
import type { ECharts, EChartsOption } from "@/lib/echarts";
import { AlertTriangle, RotateCcw, TrendingUp } from "@/components/ui/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { MobileFold } from "@/components/ui/mobile-fold";
import { EChartBox } from "@/components/charts/EChartBox";
import { useIsMobile } from "@/hooks/useViewport";
import { cn } from "@/lib/utils";
import {
  buildCategoryMarkAreaData,
  isRaceLikeSession,
  type DriverMeta,
  type ParsedLap,
  type TrackStatusBand,
} from "./race-utils";

export type StrategyScope = "top8" | "top10" | "midfield" | "all" | "custom";

interface PositionTraceChartProps {
  laps: ParsedLap[];
  orderedDrivers: string[];
  driverMap: Map<string, DriverMeta>;
  trackStatusBands: TrackStatusBand[];
  totalLaps: number;
  activeSession: string;
  loading?: boolean;
  onJumpToRace?: () => void;
  hasRaceSession?: boolean;
  scope: StrategyScope;
  onScopeChange: (scope: StrategyScope) => void;
  customDrivers: string[];
  onToggleCustomDriver: (code: string) => void;
  onResetHighlight: () => void;
  highlightedSet: Set<string> | null;
}

export function PositionTraceChart({
  laps,
  orderedDrivers,
  driverMap,
  trackStatusBands,
  totalLaps,
  activeSession,
  loading = false,
  onJumpToRace,
  hasRaceSession = false,
  scope,
  onScopeChange,
  customDrivers,
  onToggleCustomDriver,
  onResetHighlight,
  highlightedSet,
}: PositionTraceChartProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const [showAllChips, setShowAllChips] = useState(false);
  const isMobile = useIsMobile();
  const toggleDriverRef = useRef<(code: string) => void>(onToggleCustomDriver);
  toggleDriverRef.current = onToggleCustomDriver;

  const isRaceLike = isRaceLikeSession(activeSession);

  // Build per-driver position trace, handling Pit-Lane starts & DNF detection
  const {
    hasPositionData,
    maxPos,
    xCategories,
    driverSeriesData,
    hasGridColumn,
    gridRowLookup,
  } = useMemo(() => {
    const byDriver = new Map<string, Map<number, number>>();
    let maxPositionFound = 0;
    let totalPosPoints = 0;

    for (const l of laps) {
      if (l.position != null && l.position >= 1 && l.position <= 30) {
        let drvMap = byDriver.get(l.driverCode);
        if (!drvMap) {
          drvMap = new Map<number, number>();
          byDriver.set(l.driverCode, drvMap);
        }
        const rounded = Math.round(l.position);
        drvMap.set(l.lap, rounded);
        if (rounded > maxPositionFound) maxPositionFound = rounded;
        totalPosPoints += 1;
      }
    }

    const activeDrivers = orderedDrivers.filter((code) => (byDriver.get(code)?.size ?? 0) > 0);
    const hasGrid =
      isRaceLike &&
      activeDrivers.some((code) => {
        const meta = driverMap.get(code);
        const g = meta?.gridPosition;
        return (
          (g != null && g >= 1 && g <= 30) ||
          meta?.gridPositionText?.toUpperCase() === "PL"
        );
      });

    // Determine normal grid max and count Pit-Lane starters
    let maxNormalGrid = 0;
    const plStarters: string[] = [];
    if (hasGrid) {
      for (const code of activeDrivers) {
        const meta = driverMap.get(code);
        const isPl = meta?.gridPositionText?.toUpperCase() === "PL";
        if (isPl) {
          plStarters.push(code);
        } else if (
          meta?.gridPosition != null &&
          meta.gridPosition > 0 &&
          meta.gridPosition > maxNormalGrid
        ) {
          maxNormalGrid = meta.gridPosition;
        }
      }
    }

    const computedMaxPos = Math.max(
      20,
      maxPositionFound,
      activeDrivers.length,
      maxNormalGrid + plStarters.length,
    );

    // Assign each Pit-Lane starter a distinct slot at bottom (up to computedMaxPos)
    const plAssignedPos = new Map<string, number>();
    if (plStarters.length > 0) {
      // Place PL starters at computedMaxPos (or descending from computedMaxPos if multiple)
      const startSlot = Math.max(
        maxNormalGrid + 1,
        computedMaxPos - plStarters.length + 1,
      );
      plStarters.forEach((code, idx) => {
        plAssignedPos.set(code, Math.min(computedMaxPos, startSlot + idx));
      });
    }

    const cats: string[] = [];
    if (hasGrid) cats.push("Grid");
    for (let lap = 1; lap <= totalLaps; lap++) {
      cats.push(String(lap));
    }

    // Build grid row -> driver lookup for crisp left Y-axis labels
    const rowLookup = new Map<number, { code: string; isPl: boolean; color: string }>();

    const seriesData = activeDrivers.map((code) => {
      const posMap = byDriver.get(code)!;
      const meta = driverMap.get(code);
      const isPl = hasGrid && meta?.gridPositionText?.toUpperCase() === "PL";
      const validGridPos =
        meta?.gridPosition != null && meta.gridPosition > 0 ? meta.gridPosition : null;
      const effectiveGridPos = hasGrid
        ? isPl
          ? (plAssignedPos.get(code) ?? computedMaxPos)
          : validGridPos
        : null;

      if (hasGrid && effectiveGridPos != null && !rowLookup.has(effectiveGridPos)) {
        rowLookup.set(effectiveGridPos, {
          code,
          isPl,
          color: meta?.teamColor ?? "#9ca3af",
        });
      }

      const values: Array<number | null> = [];
      if (hasGrid) {
        values.push(effectiveGridPos);
      }

      let lastLap = 0;
      let lastPos: number | null = null;
      for (let lap = 1; lap <= totalLaps; lap++) {
        const p = posMap.get(lap) ?? null;
        values.push(p);
        if (p != null) {
          lastLap = lap;
          lastPos = p;
        }
      }

      const isRetiredEarly =
        isRaceLike &&
        totalLaps > 2 &&
        lastLap > 0 &&
        (lastLap < totalLaps - 1 ||
          (Boolean(meta?.reasonRetired) && lastLap < totalLaps));

      return {
        code,
        meta,
        isPl,
        effectiveGridPos,
        lastLap,
        lastPos,
        isRetiredEarly,
        values,
      };
    });

    return {
      hasPositionData: totalPosPoints > 0 && activeDrivers.length > 0,
      maxPos: computedMaxPos,
      xCategories: cats,
      driverSeriesData: seriesData,
      hasGridColumn: hasGrid,
      gridRowLookup: rowLookup,
    };
  }, [laps, orderedDrivers, driverMap, totalLaps, isRaceLike]);

  const chartHeight = Math.max(480, maxPos * 23 + 64);

  const option = useMemo<EChartsOption>(() => {
    if (!hasPositionData) return {};

    const markAreaData = buildCategoryMarkAreaData(
      trackStatusBands,
      totalLaps,
      9,
      hasGridColumn,
    );

    const plCodeSet = new Set(driverSeriesData.filter((d) => d.isPl).map((d) => d.code));

    // Build rich style keys for left Grid labels so highlighted drivers stand out
    const yRich: Record<string, Record<string, string | number>> = {
      pos: {
        color: "#71717a",
        fontSize: isMobile ? 9 : 10,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 19 : 24,
        align: "right",
      },
      pl: {
        color: "#fbbf24",
        fontSize: isMobile ? 8 : 9,
        fontWeight: 700,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 19 : 24,
        align: "right",
      },
      drv: {
        color: "#e4e4e7",
        fontSize: isMobile ? 9 : 10,
        fontWeight: 700,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 24 : 30,
        align: "left",
      },
      drvDim: {
        color: "rgba(161,161,170,0.34)",
        fontSize: isMobile ? 9 : 10,
        fontWeight: 500,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 24 : 30,
        align: "left",
      },
    };

    const series = driverSeriesData.map((entry, idx) => {
      const color = entry.meta?.teamColor ?? "#9ca3af";
      const isSecond = entry.meta?.isTeammateSecond ?? false;
      const isHighlighted =
        highlightedSet === null || highlightedSet.has(entry.code);
      const isCustomSelected =
        scope === "custom" && customDrivers.includes(entry.code);

      // Hide colliding mid-chart endLabel for DNF cars unless explicitly custom-selected
      const showEndLabel = !entry.isRetiredEarly || isCustomSelected;

      const dnfMarkPoint =
        entry.isRetiredEarly && entry.lastLap > 0 && entry.lastPos != null
          ? {
              symbol: "path://M-4,-4 L4,4 M4,-4 L-4,4",
              symbolSize: isHighlighted ? 10 : 7,
              silent: true,
              data: [
                {
                  coord: [String(entry.lastLap), entry.lastPos],
                  itemStyle: {
                    color: isHighlighted ? "#ef4444" : "rgba(239,68,68,0.45)",
                    borderColor: isHighlighted ? "#ef4444" : "rgba(239,68,68,0.45)",
                    borderWidth: 2,
                  },
                  label: {
                    show: isCustomSelected,
                    position: "right" as const,
                    distance: 5,
                    formatter: `${entry.code} DNF`,
                    color: "#f87171",
                    fontSize: 9,
                    fontWeight: 700,
                    fontFamily: '"Chakra Petch", sans-serif',
                  },
                },
              ],
            }
          : undefined;

      return {
        name: entry.code,
        type: "line" as const,
        data: entry.values,
        smooth: false,
        connectNulls: false,
        showSymbol: false,
        symbol: "circle",
        symbolSize: isCustomSelected ? 6 : 4,
        emphasis: {
          focus: "series" as const,
          lineStyle: { width: 3, opacity: 1 },
        },
        labelLayout: {
          moveOverlap: "shiftY" as const,
        },
        endLabel: {
          show: showEndLabel,
          formatter: () =>
            entry.isPl && entry.lastLap === 0
              ? `${entry.code} (PL)`
              : entry.code,
          distance: isMobile ? 4 : 7,
          color: isHighlighted ? color : "rgba(161,161,170,0.28)",
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: isMobile ? 9 : isCustomSelected ? 11 : 10,
          fontWeight: isHighlighted ? 700 : 500,
        },
        itemStyle: {
          color,
          opacity: isHighlighted ? 1 : 0.22,
        },
        lineStyle: {
          color,
          width: isCustomSelected ? 3 : isHighlighted ? 2.2 : 1.1,
          type: isSecond ? ("dashed" as const) : ("solid" as const),
          opacity: isHighlighted ? 0.95 : 0.22,
        },
        z: isCustomSelected ? 24 : isHighlighted ? 12 : 2,
        ...(dnfMarkPoint ? { markPoint: dnfMarkPoint } : {}),
        ...(idx === 0 && markAreaData.length > 0
          ? {
              markArea: {
                silent: true,
                data: markAreaData,
              },
            }
          : {}),
      };
    });

    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.96)",
        borderColor: "rgba(255,255,255,0.12)",
        borderWidth: 1,
        padding: [8, 10],
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        axisPointer: {
          type: "line",
          lineStyle: { color: "rgba(255,255,255,0.22)", type: "dashed" },
        },
        formatter: (params: unknown) => {
          const list = Array.isArray(params)
            ? (params as Array<{
                axisValueLabel?: string;
                seriesName?: string;
                value?: number | null;
                color?: string;
              }>)
            : [];
          if (list.length === 0) return "";
          const lapLabel = list[0].axisValueLabel ?? "";
          const isGridCol = lapLabel === "Grid";
          const heading = isGridCol ? t("pos.startGrid", locale) : `Lap ${lapLabel}`;
          const valid = list
            .filter((p) => typeof p.value === "number")
            .sort((a, b) => (a.value as number) - (b.value as number));

          const rows = valid.map((p) => {
            const code = p.seriesName ?? "";
            const isSel = highlightedSet === null || highlightedSet.has(code);
            const isPl = isGridCol && plCodeSet.has(code);
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:1px 0;${
              isSel ? "color:#f4f4f6;" : "color:#71717a;"
            }">
              <span style="display:inline-flex;align-items:center;gap:5px;">
                <span style="width:6px;height:6px;border-radius:999px;background:${p.color ?? "#999"};display:inline-block;opacity:${isSel ? 1 : 0.45};"></span>
                <span style="font-family:'Chakra Petch',sans-serif;width:24px;color:${isPl ? "#fbbf24" : "#94a3b8"};">${isPl ? "PL" : `P${p.value}`}</span>
                <span style="font-family:'Chakra Petch',sans-serif;font-weight:${isSel ? 700 : 500};">${code}</span>
                ${isPl ? `<span style="font-size:9px;color:#fbbf24;">(PL)</span>` : ""}
              </span>
            </div>`;
          });

          const mid = Math.ceil(rows.length / 2);
          const colA = rows.slice(0, mid).join("");
          const colB = rows.slice(mid).join("");

          return `<div style="min-width:196px;">
            <div style="font-weight:600;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.1);color:#e4e4e7;font-family:'Chakra Petch',sans-serif;font-size:11px;">${heading}</div>
            <div style="display:grid;grid-template-columns:${colB ? "1fr 1fr" : "1fr"};gap:0 14px;">
              <div>${colA}</div>
              ${colB ? `<div>${colB}</div>` : ""}
            </div>
          </div>`;
        },
      },
      grid: isMobile
        ? {
            left: hasGridColumn ? 62 : 34,
            right: 42,
            top: 20,
            bottom: 26,
          }
        : {
            left: hasGridColumn ? 84 : 42,
            right: 64,
            top: 26,
            bottom: 34,
          },
      xAxis: {
        type: "category",
        data: xCategories,
        boundaryGap: false,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          fontFamily: '"Chakra Petch", sans-serif',
          hideOverlap: true,
        },
        name: t("race.lapAxis", locale),
        nameLocation: "middle",
        nameGap: isMobile ? 16 : 22,
        nameTextStyle: { color: "#71717a", fontSize: isMobile ? 9 : 10 },
      },
      yAxis: {
        type: "value",
        inverse: true,
        min: 1,
        max: maxPos,
        interval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.045)" } },
        axisLabel: {
          margin: isMobile ? 4 : 8,
          formatter: (val: number) => {
            if (!hasGridColumn) return `P${val}`;
            const gridEntry = gridRowLookup.get(val);
            if (!gridEntry) return `{pos|P${val}} {drvDim|—}`;
            const isHi =
              highlightedSet === null || highlightedSet.has(gridEntry.code);
            const drvTag = isHi ? "drv" : "drvDim";
            if (gridEntry.isPl) {
              return `{pl|PL} {${drvTag}|${gridEntry.code}}`;
            }
            return `{pos|P${val}} {${drvTag}|${gridEntry.code}}`;
          },
          rich: yRich,
        },
      },
      series,
    };
  }, [locale, 
    hasPositionData,
    driverSeriesData,
    trackStatusBands,
    totalLaps,
    xCategories,
    maxPos,
    hasGridColumn,
    gridRowLookup,
    highlightedSet,
    scope,
    customDrivers,
    isMobile,
  ]);

  const handleChartReady = useCallback((instance: ECharts) => {
    instance.off("click");
    instance.on("click", (params: { seriesName?: string }) => {
      if (params.seriesName) {
        toggleDriverRef.current(params.seriesName);
      }
    });
  }, []);

  const scopeButtons: Array<{ id: Exclude<StrategyScope, "custom">; label: string }> = [
    { id: "top8", label: t("race.top8", locale) },
    { id: "top10", label: t("race.top10", locale) },
    { id: "midfield", label: t("race.midfield", locale) },
    { id: "all", label: t("race.allN", locale, { n: driverSeriesData.length || 22 }) },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <TrendingUp className="h-4 w-4 text-red-400" />
            <CardTitle>{t("race.posTitle", locale)}</CardTitle>
            {hasGridColumn && (
              <Badge variant="mono" className="text-xs">
                {t("pos.gridToLap", locale, { n: totalLaps })}
              </Badge>
            )}
            {trackStatusBands.some((b) => b.status === "4") && (
              <Badge
                variant="warning"
                className="border-orange-500/35 bg-orange-500/15 py-0 text-xs text-orange-300"
              >
                SC
              </Badge>
            )}
            {trackStatusBands.some((b) => b.status === "6") && (
              <Badge
                variant="warning"
                className="border-amber-500/35 bg-amber-500/15 py-0 text-xs text-amber-300"
              >
                <GlossaryTerm term="VSC" />
              </Badge>
            )}
            {trackStatusBands.some((b) => b.status === "5") && (
              <Badge variant="primary" className="py-0 text-xs">
                RED
              </Badge>
            )}
          </div>
          <CardDescription>
            {t("race.posDesc", locale)}
          </CardDescription>
        </div>

        {/* 1-Click Scope Pills + Custom Reset */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs">
            {scopeButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => onScopeChange(btn.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                  scope === btn.id
                    ? "bg-surface-elevated text-white ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {scope === "custom" && customDrivers.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={onResetHighlight}
              className="h-7 px-2.5 text-xs"
            >
              <RotateCcw className="h-3 w-3" />
              {t("pos.reset", locale, { n: customDrivers.length })}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3.5">
        {!loading && !hasPositionData ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/10 bg-surface-sunken px-6 py-12 text-center">
            <AlertTriangle className="h-6 w-6 text-zinc-500" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-zinc-200">
                {t("pos.none", locale, { session: sessionTitle(activeSession, locale) })}
              </p>
              <p className="max-w-md text-xs text-zinc-500">
                {t("pos.noneBody", locale)}
              </p>
            </div>
            {hasRaceSession && onJumpToRace && (
              <Button size="sm" variant="secondary" onClick={onJumpToRace}>
                {t("rp.needRace.button", locale)}
              </Button>
            )}
          </div>
        ) : (
          <>
            <EChartBox
              option={option}
              height={chartHeight}
              group={isRaceLike && hasGridColumn ? "race-laps" : undefined}
              loading={loading}
              exportName={`position-trace-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
              onChartReady={handleChartReady}
              summary={
                locale === "id"
                  ? `Jejak posisi pembalap dari grid start sampai finis (${totalLaps} lap).`
                  : `Driver positions from starting grid to finish (${totalLaps} laps).`
              }
              explain={{
                summary:
                  locale === "id"
                    ? `Jejak posisi pembalap dari grid start sampai finis (${totalLaps} lap).`
                    : `Driver positions from starting grid to finish (${totalLaps} laps).`,
                measures:
                  locale === "id"
                    ? "Posisi tiap mobil (P1 di paling atas) pada setiap lap dari garis start hingga finis."
                    : "Each car's running position (P1 at the top) on every lap from grid to chequered flag.",
                howToRead:
                  locale === "id"
                    ? "Garis yang naik ke atas berarti menyalip; garis turun berarti kehilangan posisi (misalnya masuk pit). Tanda ✕ menandai gagal finis."
                    : "Lines moving up show overtakes; drops often mark pit stops. An ✕ marks a retirement.",
                finding:
                  driverSeriesData.length > 0
                    ? locale === "id"
                      ? `Menampilkan ${driverSeriesData.length} pembalap sepanjang ${totalLaps} lap.`
                      : `Tracking ${driverSeriesData.length} drivers across ${totalLaps} laps.`
                    : null,
                emptyNote:
                  locale === "id"
                    ? "Data posisi per lap belum tersedia."
                    : "Lap-by-lap position data is unavailable.",
              }}
            />

            {/* Multi-Driver Interactive Selection Strip */}
            <MobileFold label={t("race.pickDrivers", locale)}>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
              {(showAllChips ? driverSeriesData : driverSeriesData.filter((entry) => highlightedSet === null || highlightedSet.has(entry.code))).map((entry) => {
                const color = entry.meta?.teamColor ?? "#9ca3af";
                const isSecond = entry.meta?.isTeammateSecond ?? false;
                const isActive =
                  highlightedSet === null || highlightedSet.has(entry.code);
                const isPinned =
                  scope === "custom" && customDrivers.includes(entry.code);
                return (
                  <button
                    key={entry.code}
                    type="button"
                    onClick={() => onToggleCustomDriver(entry.code)}
                    title={t("pos.toggle", locale, { name: `${entry.meta?.fullName ?? entry.code}${entry.isPl ? t("pos.plSuffix", locale) : ""}` })}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition cursor-pointer",
                      isPinned
                        ? "border-white/35 bg-white/[0.12] text-white"
                        : isActive
                          ? "border-white/[0.12] bg-surface-raised text-zinc-200 hover:border-white/25 hover:text-white"
                          : "border-white/[0.05] bg-surface-sunken text-zinc-500 hover:border-white/15 hover:text-zinc-200",
                    )}
                  >
                    <span
                      className="inline-block h-0.5 w-3 rounded-full"
                      style={{
                        backgroundColor: isSecond ? "transparent" : color,
                        borderTop: isSecond ? `2px dashed ${color}` : undefined,
                        opacity: isActive ? 1 : 0.4,
                      }}
                    />
                    <span>{entry.code}</span>
                    {entry.isPl && (
                      <span className="text-xs text-amber-400">PL</span>
                    )}
                    {entry.isRetiredEarly && (
                      <span className="text-xs text-red-400">✕</span>
                    )}
                  </button>
                );
              })}
              {driverSeriesData.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllChips((value) => !value)}
                  aria-expanded={showAllChips}
                  className="inline-flex min-h-8 items-center rounded-md px-2.5 text-xs font-medium text-zinc-300 underline decoration-white/25 underline-offset-4 hover:text-white"
                >
                  {showAllChips ? t("race.showFewer", locale) : t("race.showAllDrivers", locale, { n: driverSeriesData.length })}
                </button>
              )}
            </div>
            </MobileFold>
          </>
        )}
      </CardContent>
    </Card>
  );
}
