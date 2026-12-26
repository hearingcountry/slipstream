import { useMemo } from "react";
import { Link, useNavigate } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Info, Timer, Wrench } from "@/components/ui/icons";
import type {
  DhlPitStopRow,
  EntrantInfo,
  RaceSummary,
  SeasonOverviewResponse,
} from "@shared/types";
import { getConstructorColor } from "@shared/f1-constants";
import type { EChartsOption } from "@/lib/echarts";
import { useIsMobile } from "@/hooks/useViewport";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { formatNumber, t } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { EChartBox } from "@/components/charts/EChartBox";
import { cn } from "@/lib/utils";
import {
  buildDriverAssetMaps,
  computeBoxplotStats,
  computeMedian,
  escapeHtml,
  formatAxisTeamName,
  hexToRgba,
} from "./season-helpers";

interface DhlPitStopAnalyticsProps {
  year: number;
  races: RaceSummary[];
  entrants: EntrantInfo[];
  dhlTeamSummary: SeasonOverviewResponse["dhlTeamSummary"];
  dhlPitStops: DhlPitStopRow[];
  pitStopsLoading: boolean;
}

interface FastestStopTableRow extends DhlPitStopRow {
  rank: number;
  gpFullName: string;
}

interface AxisTooltipItem {
  dataIndex?: number;
}

export function DhlPitStopAnalytics({
  year,
  races,
  entrants,
  dhlTeamSummary,
  dhlPitStops,
  pitStopsLoading,
}: DhlPitStopAnalyticsProps) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const setRound = useSlipstreamStore((s) => s.setRound);
  const locale = useSlipstreamStore((s) => s.language);

  const driverAssets = useMemo(() => buildDriverAssetMaps(entrants), [entrants]);

  const raceByRound = useMemo(() => {
    const map = new Map<number, RaceSummary>();
    for (const r of races) map.set(r.round, r);
    return map;
  }, [races]);

  // Teams ordered by fastest median stop time
  const teamsByMedian = useMemo(() => {
    return [...dhlTeamSummary]
      .filter((t) => t.stopCount > 0 && Number.isFinite(t.medianSec))
      .sort((a, b) => a.medianSec - b.medianSec)
      .map((team) => ({
        ...team,
        resolvedColor: getConstructorColor(team.constructorId, team.teamColor),
        stats: computeBoxplotStats(team.durations, team.fastestSec, team.medianSec),
      }));
  }, [dhlTeamSummary]);

  // Overall Grid Median across all clean team stop durations
  const gridMedianSec = useMemo(() => {
    const allClean: number[] = [];
    for (const team of teamsByMedian) {
      if (team.durations.length > 0) {
        for (const d of team.durations) {
          if (Number.isFinite(d) && d > 0 && d < 10) allClean.push(d);
        }
      } else if (Number.isFinite(team.medianSec) && team.medianSec > 0) {
        allClean.push(team.medianSec);
      }
    }
    return computeMedian(allClean);
  }, [teamsByMedian]);

  // Teams ordered by DHL championship points
  const teamsByPoints = useMemo(() => {
    return [...dhlTeamSummary]
      .sort((a, b) => {
        if (b.dhlPoints !== a.dhlPoints) return b.dhlPoints - a.dhlPoints;
        return a.fastestSec - b.fastestSec;
      })
      .map((team) => ({
        ...team,
        resolvedColor: getConstructorColor(team.constructorId, team.teamColor),
      }));
  }, [dhlTeamSummary]);

  // Horizontal Boxplot + Median Diamond + Season Best Dot + Grid Median vertical markLine
  const boxplotOption = useMemo<EChartsOption>(() => {
    if (teamsByMedian.length === 0) return {};

    const minVal = Math.min(
      ...teamsByMedian.map((t) => Math.min(t.fastestSec, t.stats.whiskerLow)),
    );
    const maxVal = Math.max(
      ...teamsByMedian.map((t) => Math.max(t.stats.whiskerHigh, t.medianSec)),
    );
    const xMin = Math.max(1.5, Math.min(1.8, Math.floor((minVal - 0.15) * 10) / 10));
    const xMax = Math.min(
      6.0,
      Math.max(3.6, Math.ceil((Math.min(maxVal, 4.6) + 0.15) * 10) / 10),
    );

    const teamRich: Record<string, Record<string, unknown>> = {
      name: {
        color: "#e4e4e7",
        fontSize: isMobile ? 10 : 11,
        fontFamily: '"Chakra Petch", sans-serif',
        padding: isMobile ? [0, 0, 0, 4] : [0, 0, 0, 5],
      },
    };
    const yCategories = teamsByMedian.map((t, idx) => {
      teamRich[`dot${idx}`] = {
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: t.resolvedColor,
      };
      return `${idx}`;
    });

    return {
      backgroundColor: "transparent",
      animationDuration: 420,
      grid: isMobile
        ? {
            top: 44,
            left: 86,
            right: 14,
            bottom: 24,
          }
        : {
            top: 44,
            left: 118,
            right: 22,
            bottom: 30,
          },
      legend: {
        top: 0,
        left: 0,
        itemGap: isMobile ? 10 : 14,
        textStyle: { color: "#94a3b8", fontSize: isMobile ? 10 : 10.5 },
        data: [t("season.dhl.iqr", locale), t("season.dhl.median", locale), t("season.dhl.seasonBest", locale)],
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(12, 15, 22, 0.96)",
        borderColor: "rgba(255, 255, 255, 0.14)",
        borderWidth: 1,
        padding: [10, 12],
        textStyle: { color: "#f4f4f6", fontSize: 12 },
        formatter: (rawParams: unknown) => {
          const list = (Array.isArray(rawParams) ? rawParams : [rawParams]) as AxisTooltipItem[];
          const idx = list[0]?.dataIndex ?? 0;
          const team = teamsByMedian[idx];
          if (!team) return "";
          return `<div style="min-width:210px;font-size:11px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);">
              <span style="display:inline-flex;align-items:center;gap:6px;font-weight:600;">
                <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${team.resolvedColor};"></span>
                ${escapeHtml(team.teamName)}
              </span>
              <span style="color:#71717a;font-family:'Chakra Petch',sans-serif;font-size:10px;">${team.stopCount} stops</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#34d399;">{t("season.dhl.seasonBest", locale)}</span>
              <strong style="color:#34d399;">${team.fastestSec.toFixed(2)}s</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#a1a1aa;">{t("season.dhl.q1", locale)}</span>
              <span>${team.stats.q1.toFixed(2)}s</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#ffffff;">{t("season.dhl.median", locale)}</span>
              <strong>${team.medianSec.toFixed(2)}s</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#a1a1aa;">{t("season.dhl.mean", locale)}</span>
              <span>${team.avgSec.toFixed(2)}s</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#a1a1aa;">{t("season.dhl.q3", locale)}</span>
              <span>${team.stats.q3.toFixed(2)}s</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#71717a;">{t("season.dhl.slowest", locale)}</span>
              <span style="color:#a1a1aa;">${team.stats.max.toFixed(2)}s</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.08);font-family:'Chakra Petch',sans-serif;">
              <span style="color:#fbbf24;">{t("season.dhl.dhlPoints", locale)}</span>
              <strong style="color:#fbbf24;">${team.dhlPoints} pts</strong>
            </div>
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        min: xMin,
        max: xMax,
        splitLine: {
          lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
        },
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.09)" } },
        axisLabel: {
          color: "#8b93a7",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (val: number) => `${val.toFixed(1)}s`,
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: yCategories,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          rotate: 0,
          margin: isMobile ? 6 : 10,
          formatter: (val: string) => {
            const idx = Number(val);
            const team = teamsByMedian[idx];
            if (!team) return "";
            const label = formatAxisTeamName(team.teamName);
            const display =
              isMobile && label.length > 10 ? `${label.slice(0, 9).trimEnd()}…` : label;
            return `{dot${idx}|}{name|${display}}`;
          },
          rich: teamRich,
        },
      },
      series: [
        {
          name: t("season.dhl.iqr", locale),
          type: "boxplot",
          boxWidth: [10, 18],
          // Explicit neutral series-level itemStyle prevents ECharts' default #5470c6 legend swatch
          itemStyle: {
            color: "rgba(148, 163, 184, 0.22)",
            borderColor: "#94a3b8",
            borderWidth: 1.5,
          },
          markLine:
            gridMedianSec != null
              ? {
                  silent: true,
                  symbol: ["none", "none"],
                  lineStyle: {
                    color: "rgba(250, 204, 21, 0.55)",
                    type: "dashed",
                    width: 1.2,
                  },
                  label: {
                    show: true,
                    position: "end",
                    distance: 4,
                    formatter: t("season.dhl.gridMedianChart", locale, { v: formatNumber(gridMedianSec, 2, locale) }),
                    color: "#facc15",
                    fontSize: 9.5,
                    fontFamily: '"Chakra Petch", sans-serif',
                    backgroundColor: "rgba(14, 16, 22, 0.85)",
                    padding: [2, 5],
                    borderRadius: 3,
                  },
                  data: [{ xAxis: Number(gridMedianSec.toFixed(3)) }],
                }
              : undefined,
          data: teamsByMedian.map((t) => ({
            value: [
              Number(t.stats.whiskerLow.toFixed(3)),
              Number(t.stats.q1.toFixed(3)),
              Number(t.stats.median.toFixed(3)),
              Number(t.stats.q3.toFixed(3)),
              Number(t.stats.whiskerHigh.toFixed(3)),
            ],
            itemStyle: {
              color: hexToRgba(t.resolvedColor, 0.24),
              borderColor: t.resolvedColor,
              borderWidth: 1.7,
            },
          })),
        },
        {
          name: t("season.dhl.median", locale),
          type: "scatter",
          symbol: "diamond",
          symbolSize: 8,
          z: 5,
          itemStyle: { color: "#ffffff", borderColor: "#94a3b8", borderWidth: 1.5 },
          data: teamsByMedian.map((t, idx) => ({
            value: [Number(t.medianSec.toFixed(3)), idx],
            itemStyle: {
              color: "#ffffff",
              borderColor: t.resolvedColor,
              borderWidth: 2,
            },
          })),
        },
        {
          name: t("season.dhl.seasonBest", locale),
          type: "scatter",
          symbol: "circle",
          symbolSize: 7.5,
          z: 6,
          itemStyle: { color: "#34d399", borderColor: "#08090c", borderWidth: 1.5 },
          data: teamsByMedian.map((t, idx) => ({
            value: [Number(t.fastestSec.toFixed(3)), idx],
            itemStyle: {
              color: "#34d399",
              borderColor: "#08090c",
              borderWidth: 1.5,
            },
          })),
        },
      ],
    };
  }, [teamsByMedian, gridMedianSec, isMobile, locale]);

  // DHL Points Horizontal Bar Chart (Matched Height, Hidden X-Axis, Subtle Tracks, Direct Labels)
  const dhlPointsOption = useMemo<EChartsOption>(() => {
    if (teamsByPoints.length === 0) return {};

    const teamRich: Record<string, Record<string, unknown>> = {
      name: {
        color: "#e4e4e7",
        fontSize: isMobile ? 10 : 11,
        fontFamily: '"Chakra Petch", sans-serif',
        padding: isMobile ? [0, 0, 0, 4] : [0, 0, 0, 5],
      },
    };
    const yCategories = teamsByPoints.map((t, idx) => {
      teamRich[`dot${idx}`] = {
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: t.resolvedColor,
      };
      return `${idx}`;
    });

    return {
      backgroundColor: "transparent",
      animationDuration: 420,
      grid: isMobile
        ? {
            top: 10,
            left: 86,
            right: 38,
            bottom: 10,
          }
        : {
            top: 12,
            left: 118,
            right: 48,
            bottom: 12,
          },
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(12, 15, 22, 0.96)",
        borderColor: "rgba(255, 255, 255, 0.14)",
        borderWidth: 1,
        padding: [8, 11],
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (rawParams: unknown) => {
          const list = (Array.isArray(rawParams) ? rawParams : [rawParams]) as AxisTooltipItem[];
          const idx = list[0]?.dataIndex ?? 0;
          const team = teamsByPoints[idx];
          if (!team) return "";
          return `<div style="font-size:11px;">
            <div style="display:flex;align-items:center;gap:6px;font-weight:600;margin-bottom:4px;">
              <span style="display:inline-block;width:7px;height:7px;border-radius:999px;background:${team.resolvedColor};"></span>
              ${escapeHtml(team.teamName)}
            </div>
            <div style="font-family:'Chakra Petch',sans-serif;">{t("season.dhl.dhlPoints", locale)}: <strong style="color:#fbbf24;">${team.dhlPoints}</strong></div>
            <div style="font-family:'Chakra Petch',sans-serif;color:#a1a1aa;">Best: ${team.fastestSec.toFixed(2)}s · Median: ${team.medianSec.toFixed(2)}s</div>
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        show: false,
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: yCategories,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          rotate: 0,
          margin: isMobile ? 6 : 10,
          formatter: (val: string) => {
            const idx = Number(val);
            const team = teamsByPoints[idx];
            if (!team) return "";
            const label = formatAxisTeamName(team.teamName);
            const display =
              isMobile && label.length > 10 ? `${label.slice(0, 9).trimEnd()}…` : label;
            return `{dot${idx}|}{name|${display}}`;
          },
          rich: teamRich,
        },
      },
      series: [
        {
          name: t("season.dhl.dhlPoints", locale),
          type: "bar",
          barWidth: 16,
          showBackground: true,
          backgroundStyle: {
            color: "rgba(255, 255, 255, 0.035)",
            borderRadius: [0, 4, 4, 0],
          },
          label: {
            show: true,
            position: "right",
            distance: isMobile ? 6 : 8,
            color: "#e4e4e7",
            fontSize: isMobile ? 10.5 : 11,
            fontWeight: 600,
            fontFamily: '"Chakra Petch", sans-serif',
          },
          data: teamsByPoints.map((t) => ({
            value: t.dhlPoints,
            itemStyle: {
              color: t.resolvedColor,
              borderRadius: [0, 4, 4, 0],
            },
          })),
        },
      ],
    };
  }, [teamsByPoints, isMobile, locale]);

  // Top 15 fastest individual pit stops (full-width clean DataTable)
  const top15Stops = useMemo<FastestStopTableRow[]>(() => {
    return [...dhlPitStops]
      .filter((s) => Number.isFinite(s.durationSec) && s.durationSec > 0)
      .sort((a, b) => {
        if (a.durationSec !== b.durationSec) return a.durationSec - b.durationSec;
        if (a.round !== b.round) return a.round - b.round;
        return a.lap - b.lap;
      })
      .slice(0, 15)
      .map((stop, idx) => {
        const race = raceByRound.get(stop.round);
        const gpFullName =
          race?.shortName ?? stop.raceShortName ?? `Round ${stop.round}`;
        return {
          ...stop,
          rank: idx + 1,
          gpFullName,
        };
      });
  }, [dhlPitStops, raceByRound, locale]);

  const topStopsColumns = useMemo<ColumnDef<FastestStopTableRow, unknown>[]>(
    () => [
      {
        accessorKey: "rank",
        header: "#",
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              row.original.rank === 1
                ? "font-bold text-amber-300"
                : row.original.rank === 2
                  ? "font-bold text-slate-200"
                  : row.original.rank === 3
                    ? "font-bold text-orange-300"
                    : "text-zinc-500",
            )}
          >
            {row.original.rank}
          </span>
        ),
      },
      {
        accessorKey: "driverSurname",
        header: t("season.table.driver", locale),
        cell: ({ row }) => {
          const color = getConstructorColor(row.original.constructorId, row.original.teamColor);
          const asset =
            (row.original.driverId ? driverAssets.byId.get(row.original.driverId) : undefined) ??
            (row.original.driverCode
              ? driverAssets.byCode.get(row.original.driverCode.toUpperCase())
              : undefined) ??
            driverAssets.bySurname.get(row.original.driverSurname.trim().toLowerCase());

          const displayCode =
            row.original.driverCode ??
            asset?.driverCode ??
            row.original.driverSurname.slice(0, 3).toUpperCase();
          const displayName = asset?.fullName ?? row.original.driverSurname;
          const resolvedDriverId = row.original.driverId ?? asset?.driverId ?? null;

          const inner = (
            <>
              <DriverAvatar
                key={`${year}-pit-${row.original.rank}-${displayCode}`}
                year={year}
                code={displayCode}
                name={displayName}
                teamColor={color}
                driverImagePath={asset?.driverImagePath}
                headshotUrl={asset?.headshotUrl}
                size="xs"
                className={resolvedDriverId ? "transition-transform group-hover/drv:scale-105" : undefined}
              />
              <span className="font-mono text-xs font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
                {displayCode}
              </span>
              <span className="text-xs text-zinc-300 underline-offset-2 group-hover/drv:text-white group-hover/drv:underline">
                {displayName}
              </span>
            </>
          );

          return resolvedDriverId ? (
            <Link
              to={`/drivers/${resolvedDriverId}`}
              onClick={(e) => e.stopPropagation()}
              title={t("season.dossier", locale, { name: displayName })}
              className="group/drv inline-flex items-center gap-2"
            >
              {inner}
            </Link>
          ) : (
            <div className="flex items-center gap-2">{inner}</div>
          );
        },
      },
      {
        accessorKey: "teamName",
        header: t("season.table.constructor", locale),
        cell: ({ row }) => {
          const color = getConstructorColor(row.original.constructorId, row.original.teamColor);
          return (
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
              />
              <span className="text-xs font-medium text-zinc-200">
                {row.original.teamName}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "round",
        header: "Grand Prix",
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-zinc-300">
              R{String(row.original.round).padStart(2, "0")}
            </span>
            <span className="text-xs text-zinc-300">{row.original.gpFullName}</span>
          </div>
        ),
      },
      {
        accessorKey: "lap",
        header: "Lap",
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-zinc-400">
            Lap {row.original.lap}
          </span>
        ),
      },
      {
        accessorKey: "durationSec",
        header: () => <span className="block w-full text-right">{t("season.dhl.duration", locale)}</span>,
        cell: ({ row }) => (
          <div className="text-right">
            <span
              className={cn(
                "font-mono text-xs font-bold tabular-nums",
                row.original.rank === 1
                  ? "text-emerald-300"
                  : row.original.durationSec < 2.2
                    ? "text-emerald-400"
                    : "text-white",
              )}
            >
              {row.original.durationSec.toFixed(2)}s
            </span>
          </div>
        ),
      },
      {
        accessorKey: "dhlPoints",
        header: () => <span className="block w-full text-right">{t("season.dhl.dhlPts", locale)}</span>,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums">
            {row.original.dhlPoints > 0 ? (
              <span className="font-semibold text-amber-300">
                +{row.original.dhlPoints}
              </span>
            ) : (
              <span className="text-zinc-600">—</span>
            )}
          </div>
        ),
      },
    ],
    [driverAssets, year, locale],
  );

  return (
    <section id="dhl-pit-stops" className="space-y-4">
      {/* Editorial Section Header Directly on Canvas (No Outer Card!) */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Wrench className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-base font-bold tracking-tight text-white">
              {t("season.dhl.title", locale)}
            </h2>
            <Badge variant="warning" className="font-mono text-xs">
              <Timer className="h-3 w-3" />
              {t("season.dhl.stationary", locale)}
            </Badge>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Info className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <span>
              {t("season.dhl.measures", locale)}
            </span>
          </p>
        </div>

        {gridMedianSec != null && (
          <Badge variant="mono" className="text-xs tabular-nums">
            {t("season.dhl.gridMedian", locale, { v: formatNumber(gridMedianSec, 2, locale) })}
          </Badge>
        )}
      </div>

      {/* Row 1: Balanced 7 + 5 Split — BOTH Charts Matched to height={380} */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 7 Cols: Horizontal Boxplot + Season Best Dot + Grid Median Reference */}
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-4 xl:col-span-7">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xs font-semibold text-zinc-100">
                {t("season.dhl.distribution", locale)}
              </h3>
              <p className="text-xs text-zinc-500">
                {t("season.dhl.orderNote", locale)}
              </p>
            </div>
            <span className="font-mono text-xs text-zinc-500">{t("season.dhl.faster", locale)}</span>
          </div>

          {teamsByMedian.length > 0 ? (
            <EChartBox
              option={boxplotOption}
              height={380}
              exportName={`slipstream-${year}-dhl-pitstop-distribution`}
            />
          ) : (
            <div className="flex h-[380px] items-center justify-center text-xs text-zinc-500">
              No DHL pit stop distribution data available for {year}.
            </div>
          )}
        </div>

        {/* Right 5 Cols: DHL Pit Stop Points Horizontal Bars (Matched height={380}) */}
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-4 xl:col-span-5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xs font-semibold text-zinc-100">
                {t("season.dhl.standings", locale)}
              </h3>
              <p className="text-xs text-zinc-500">
                {t("season.dhl.pointsNote", locale)}
              </p>
            </div>
            <span className="font-mono text-xs text-amber-300/90">{t("season.dhl.ptsTag", locale)}</span>
          </div>

          {teamsByPoints.length > 0 ? (
            <EChartBox
              option={dhlPointsOption}
              height={380}
              exportName={`slipstream-${year}-dhl-points`}
            />
          ) : (
            <div className="flex h-[380px] items-center justify-center text-xs text-zinc-500">
              {t("season.dhl.noPoints", locale)}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Full-Width 12-Col Top 15 Fastest Stationary Pit Stops Table */}
      <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
          <div>
            <h3 className="font-display text-xs font-semibold text-zinc-100">
              {t("season.dhl.top15", locale)}
            </h3>
            <p className="text-xs text-zinc-500">
              {t("season.dhl.clickStop", locale)}
            </p>
          </div>
          <Badge variant="mono" className="text-xs">
            {t("season.dhl.topOf", locale, { top: top15Stops.length, total: dhlPitStops.length })}
          </Badge>
        </div>

        {pitStopsLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : (
          <DataTable
            data={top15Stops}
            columns={topStopsColumns}
            initialSorting={[{ id: "durationSec", desc: false }]}
            compact
            borderless
            emptyMessage={t("season.dhl.noRecords", locale)}
            onRowClick={(row) => {
              setRound(row.round);
              navigate(`/${year}/race/${row.round}`);
            }}
          />
        )}
      </div>
    </section>
  );
}
