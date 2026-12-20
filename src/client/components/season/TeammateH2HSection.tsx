import { useMemo } from "react";
import { Link } from "react-router";
import { AlertTriangle, ShieldCheck, Swords } from "@/components/ui/icons";
import type { EntrantInfo, SeasonOverviewResponse, TeammateH2H } from "@shared/types";
import { getConstructorColor } from "@shared/f1-constants";
import type { EChartsOption } from "@/lib/echarts";
import { useIsMobile } from "@/hooks/useViewport";
import { Badge } from "@/components/ui/badge";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { EChartBox } from "@/components/charts/EChartBox";
import { cn } from "@/lib/utils";
import {
  buildConstructorAssetMap,
  buildDriverAssetMaps,
  escapeHtml,
  formatAxisTeamName,
  formatPoints,
  getSurname,
  hexToRgba,
} from "./season-helpers";

interface TeammateH2HSectionProps {
  year: number;
  teammateH2H: TeammateH2H[];
  reliability: SeasonOverviewResponse["reliability"];
  entrants: EntrantInfo[];
}

interface SplitBarProps {
  label: string;
  leftVal: number;
  rightVal: number;
  teamColor: string;
}

function SplitBar({ label, leftVal, rightVal, teamColor }: SplitBarProps) {
  const total = leftVal + rightVal;
  const leftPct = total > 0 ? (leftVal / total) * 100 : 50;
  const rightPct = total > 0 ? (rightVal / total) * 100 : 50;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span
          className={cn(
            "font-mono tabular-nums",
            leftVal > rightVal
              ? "font-bold text-white"
              : leftVal === rightVal
                ? "font-medium text-zinc-300"
                : "text-zinc-500",
          )}
        >
          {leftVal}
        </span>
        <span className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
          {label}
        </span>
        <span
          className={cn(
            "font-mono tabular-nums",
            rightVal > leftVal
              ? "font-bold text-white"
              : rightVal === leftVal
                ? "font-medium text-zinc-300"
                : "text-zinc-500",
          )}
        >
          {rightVal}
        </span>
      </div>

      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
        {total === 0 ? (
          <div className="h-full w-full bg-zinc-800" />
        ) : (
          <>
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${leftPct}%`,
                backgroundColor: teamColor,
              }}
            />
            {leftPct > 0 && rightPct > 0 && (
              <div className="h-full w-[2px] shrink-0 bg-[#0e1016]" />
            )}
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${rightPct}%`,
                backgroundColor: hexToRgba(teamColor, 0.34),
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

interface ReliabilityTooltipItem {
  dataIndex?: number;
}

export function TeammateH2HSection({
  year,
  teammateH2H,
  reliability,
  entrants,
}: TeammateH2HSectionProps) {
  const isMobile = useIsMobile();
  const driverAssets = useMemo(() => buildDriverAssetMaps(entrants), [entrants]);
  const constructorAssets = useMemo(() => buildConstructorAssetMap(entrants), [entrants]);

  // Sorted best completion rate -> worst for the 100% normalized chart
  const sortedReliability = useMemo(
    () =>
      [...reliability].sort((a, b) => {
        if (b.completionRate !== a.completionRate) return b.completionRate - a.completionRate;
        return b.finished - a.finished;
      }),
    [reliability],
  );

  // Sorted highest attrition (non-finishes) first for the right-hand Attrition Leaders panel
  const attritionRanked = useMemo(
    () =>
      [...reliability]
        .map((r) => {
          const nonFinishes = r.dnf + r.dsq + r.dns;
          const totalStarts = r.finished + nonFinishes;
          return { ...r, nonFinishes, totalStarts };
        })
        .sort((a, b) => {
          if (b.nonFinishes !== a.nonFinishes) return b.nonFinishes - a.nonFinishes;
          if (a.completionRate !== b.completionRate) return a.completionRate - b.completionRate;
          return a.teamName.localeCompare(b.teamName);
        }),
    [reliability],
  );

  const overallFinishRate = useMemo(() => {
    let totalFin = 0;
    let totalAll = 0;
    for (const r of reliability) {
      totalFin += r.finished;
      totalAll += r.finished + r.dnf + r.dsq + r.dns;
    }
    return totalAll > 0 ? (totalFin / totalAll) * 100 : null;
  }, [reliability]);

  // 100% Normalized Completion Rate Horizontal Stacked Bar Chart
  const reliabilityOption = useMemo<EChartsOption>(() => {
    if (sortedReliability.length === 0) return {};

    const teamRich: Record<string, Record<string, unknown>> = {
      name: {
        color: "#e4e4e7",
        fontSize: isMobile ? 10 : 11,
        fontFamily: '"Chakra Petch", sans-serif',
        padding: isMobile ? [0, 0, 0, 4] : [0, 0, 0, 5],
      },
    };
    const yCategories = sortedReliability.map((r, idx) => {
      const color = getConstructorColor(r.constructorId, r.teamColor);
      teamRich[`dot${idx}`] = {
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: color,
      };
      return `${idx}`;
    });

    const pctCategories = sortedReliability.map((r) => {
      const tier = r.completionRate >= 90 ? "hi" : r.completionRate >= 80 ? "mid" : "lo";
      return `{${tier}|${r.completionRate.toFixed(1)}%}`;
    });

    const normalizedRows = sortedReliability.map((r) => {
      const total = Math.max(1, r.finished + r.dnf + r.dsq + r.dns);
      const finishedPct = Number(((r.finished / total) * 100).toFixed(2));
      const dnfPct = Number(((r.dnf / total) * 100).toFixed(2));
      const otherPct = Number(Math.max(0, 100 - finishedPct - dnfPct).toFixed(2));
      return { r, total, finishedPct, dnfPct, otherPct };
    });

    return {
      backgroundColor: "transparent",
      animationDuration: 420,
      grid: isMobile
        ? {
            top: 28,
            left: 86,
            right: 44,
            bottom: 22,
          }
        : {
            top: 32,
            left: 124,
            right: 58,
            bottom: 24,
          },
      legend: {
        top: 0,
        right: 4,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 8,
        itemGap: isMobile ? 10 : 14,
        textStyle: { color: "#94a3b8", fontSize: isMobile ? 10 : 10.5 },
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
          const list = (Array.isArray(rawParams) ? rawParams : [rawParams]) as ReliabilityTooltipItem[];
          const idx = list[0]?.dataIndex ?? 0;
          const row = sortedReliability[idx];
          if (!row) return "";
          const color = getConstructorColor(row.constructorId, row.teamColor);
          const totalStarts = row.finished + row.dnf + row.dsq + row.dns;
          const rateColor =
            row.completionRate >= 90
              ? "#34d399"
              : row.completionRate >= 80
                ? "#fbbf24"
                : "#f87171";

          return `<div style="min-width:198px;font-size:11px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);font-weight:600;">
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${color};"></span>
                <span>${escapeHtml(row.teamName)}</span>
              </span>
              <span style="font-family:'Chakra Petch',sans-serif;color:#94a3b8;font-size:10px;">${row.finished}/${totalStarts}</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#34d399;">Finished</span>
              <strong>${row.finished}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#f87171;">DNF / Retired</span>
              <strong>${row.dnf}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#fbbf24;">DSQ / DNS</span>
              <strong>${row.dsq + row.dns} <span style="color:#71717a;font-weight:400;">(${row.dsq} DSQ · ${row.dns} DNS)</span></strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.08);font-family:'Chakra Petch',sans-serif;">
              <span style="color:#a1a1aa;">Completion Rate</span>
              <strong style="color:${rateColor};">${row.completionRate.toFixed(1)}%</strong>
            </div>
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        min: 0,
        max: 100,
        interval: isMobile ? 50 : 25,
        splitLine: {
          lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
        },
        axisLabel: {
          color: "#71717a",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (val: number) => `${val}%`,
        },
      },
      yAxis: [
        {
          type: "category",
          inverse: true,
          data: yCategories,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            margin: isMobile ? 6 : 10,
            formatter: (val: string) => {
              const idx = Number(val);
              const row = sortedReliability[idx];
              if (!row) return "";
              const label = formatAxisTeamName(row.teamName);
              const display =
                isMobile && label.length > 10 ? `${label.slice(0, 9).trimEnd()}…` : label;
              return `{dot${idx}|}{name|${display}}`;
            },
            rich: teamRich,
          },
        },
        {
          type: "category",
          inverse: true,
          position: "right",
          data: pctCategories,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            margin: isMobile ? 6 : 8,
            rich: {
              hi: {
                color: "#34d399",
                fontSize: isMobile ? 10 : 11,
                fontWeight: 600,
                fontFamily: '"Chakra Petch", sans-serif',
              },
              mid: {
                color: "#fbbf24",
                fontSize: isMobile ? 10 : 11,
                fontWeight: 600,
                fontFamily: '"Chakra Petch", sans-serif',
              },
              lo: {
                color: "#f87171",
                fontSize: isMobile ? 10 : 11,
                fontWeight: 600,
                fontFamily: '"Chakra Petch", sans-serif',
              },
            },
          },
        },
      ],
      series: [
        {
          name: "Finished",
          type: "bar",
          stack: "total",
          barWidth: 16,
          itemStyle: { color: "#10b981" },
          data: normalizedRows.map(({ r, finishedPct }) => ({
            value: finishedPct,
            itemStyle: {
              color: "#10b981",
              borderRadius:
                r.dnf === 0 && r.dsq + r.dns === 0 ? [3, 3, 3, 3] : [3, 0, 0, 3],
            },
          })),
        },
        {
          name: "DNF",
          type: "bar",
          stack: "total",
          barWidth: 16,
          itemStyle: { color: "#ef4444" },
          data: normalizedRows.map(({ r, dnfPct }) => ({
            value: dnfPct,
            itemStyle: {
              color: "#ef4444",
              borderRadius: r.dsq + r.dns === 0 ? [0, 3, 3, 0] : [0, 0, 0, 0],
            },
          })),
        },
        {
          name: "DSQ / DNS",
          type: "bar",
          stack: "total",
          barWidth: 16,
          itemStyle: { color: "#f59e0b", borderRadius: [0, 3, 3, 0] },
          data: normalizedRows.map(({ otherPct }) => otherPct),
        },
      ],
    };
  }, [sortedReliability, isMobile]);

  const reliabilityChartHeight = Math.max(300, sortedReliability.length * 32 + 56);

  return (
    <section id="teammate-h2h" className="space-y-8">
      {/* Part 1: Teammate Head-to-Head Battles (No Outer Card!) */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-red-400" />
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Teammate Head-to-Head Battles
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Intra-team Qualifying, Race Finish, Points, and Average Finish splits across all constructors
            </p>
          </div>
          <Badge variant="mono" className="text-[11px]">
            {teammateH2H.length} Constructors
          </Badge>
        </div>

        {teammateH2H.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#0e1016]/95 py-10 text-center text-xs text-zinc-500">
            No teammate head-to-head matchups available for {year}.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {teammateH2H.map((team) => {
              const color = getConstructorColor(team.constructorId, team.teamColor);
              const teamAsset = constructorAssets.get(team.constructorId);
              const { driverA, driverB } = team;
              const assetA =
                driverAssets.byId.get(driverA.driverId) ??
                driverAssets.byCode.get(driverA.driverCode.toUpperCase());
              const assetB =
                driverAssets.byId.get(driverB.driverId) ??
                driverAssets.byCode.get(driverB.driverCode.toUpperCase());

              const totalTeamPts = driverA.points + driverB.points;
              const aPtsShare =
                totalTeamPts > 0 ? Math.round((driverA.points / totalTeamPts) * 100) : 50;
              const bPtsShare = totalTeamPts > 0 ? 100 - aPtsShare : 50;

              const aBetterAvg =
                driverA.avgFinish != null &&
                (driverB.avgFinish == null || driverA.avgFinish < driverB.avgFinish);
              const bBetterAvg =
                driverB.avgFinish != null &&
                (driverA.avgFinish == null || driverB.avgFinish < driverA.avgFinish);

              return (
                <article
                  key={team.constructorId}
                  className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e1016]/95 p-4 transition-colors hover:border-white/[0.15]"
                >
                  <div
                    className="absolute inset-x-0 top-0 h-[2px]"
                    style={{ backgroundColor: color }}
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-16 opacity-50"
                    style={{
                      background: `radial-gradient(ellipse 80% 90% at 50% 0%, ${hexToRgba(color, 0.14)}, transparent 75%)`,
                    }}
                  />

                  <div>
                    {/* Team Header + Side-View Car Livery Silhouette */}
                    <div className="relative flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="truncate font-display text-xs font-bold tracking-tight text-zinc-100">
                          {team.teamName}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {teamAsset?.carImagePath && (
                          <div className="hidden w-20 sm:block opacity-90">
                            <TeamCarRender
                              key={`${year}-h2h-car-${team.constructorId}`}
                              year={year}
                              teamName={team.teamName}
                              carImagePath={teamAsset.carImagePath}
                              className="max-h-5 w-full object-contain"
                            />
                          </div>
                        )}
                        <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                          {team.sharedQualiRounds}Q · {team.sharedRaceRounds}R
                        </span>
                      </div>
                    </div>

                    {/* Drivers Matchup Row with Flanking Portraits */}
                    <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <Link
                        to={`/drivers/${driverA.driverId}`}
                        title={`Open ${driverA.driverName} Career Dossier`}
                        className="group/drvA -m-1 flex min-w-0 items-center gap-2.5 rounded-lg p-1 transition hover:bg-white/[0.04]"
                      >
                        <DriverAvatar
                          key={`${year}-h2h-${driverA.driverId}`}
                          year={year}
                          code={driverA.driverCode}
                          name={driverA.driverName}
                          teamColor={color}
                          driverImagePath={assetA?.driverImagePath}
                          headshotUrl={assetA?.headshotUrl}
                          size="md"
                          className="transition-transform group-hover/drvA:scale-105"
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold leading-tight text-white transition-colors group-hover/drvA:text-red-300">
                            {driverA.driverCode}
                          </div>
                          <p className="truncate text-[11px] text-zinc-400 underline-offset-2 group-hover/drvA:text-zinc-200 group-hover/drvA:underline">
                            {getSurname(driverA.driverName)}
                          </p>
                        </div>
                      </Link>

                      <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider text-zinc-500">
                        VS
                      </span>

                      <Link
                        to={`/drivers/${driverB.driverId}`}
                        title={`Open ${driverB.driverName} Career Dossier`}
                        className="group/drvB -m-1 flex min-w-0 items-center justify-end gap-2.5 rounded-lg p-1 text-right transition hover:bg-white/[0.04]"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold leading-tight text-white transition-colors group-hover/drvB:text-red-300">
                            {driverB.driverCode}
                          </div>
                          <p className="truncate text-[11px] text-zinc-400 underline-offset-2 group-hover/drvB:text-zinc-200 group-hover/drvB:underline">
                            {getSurname(driverB.driverName)}
                          </p>
                        </div>
                        <DriverAvatar
                          key={`${year}-h2h-${driverB.driverId}`}
                          year={year}
                          code={driverB.driverCode}
                          name={driverB.driverName}
                          teamColor={hexToRgba(color, 0.72)}
                          driverImagePath={assetB?.driverImagePath}
                          headshotUrl={assetB?.headshotUrl}
                          size="md"
                          className="transition-transform group-hover/drvB:scale-105"
                        />
                      </Link>
                    </div>

                    {/* Split Bars */}
                    <div className="mt-3.5 space-y-2.5">
                      <SplitBar
                        label="Qualifying"
                        leftVal={driverA.qualiWins}
                        rightVal={driverB.qualiWins}
                        teamColor={color}
                      />
                      <SplitBar
                        label="Race Finish"
                        leftVal={driverA.raceWins}
                        rightVal={driverB.raceWins}
                        teamColor={color}
                      />
                    </div>
                  </div>

                  {/* Borderless Top-Hairline Footer (Zero Nested Boxes) */}
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-4 border-t border-white/[0.06] pt-3">
                    <div>
                      <div className="text-[9.5px] font-semibold tracking-wider text-zinc-500 uppercase">
                        Points Split
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between font-mono text-[11px] sm:text-xs tabular-nums">
                        <span
                          className={cn(
                            driverA.points >= driverB.points
                              ? "font-bold text-white"
                              : "text-zinc-400",
                          )}
                        >
                          {formatPoints(driverA.points)}
                        </span>
                        <span className="text-[10px] text-zinc-600">
                          {aPtsShare}/{bPtsShare}%
                        </span>
                        <span
                          className={cn(
                            driverB.points >= driverA.points
                              ? "font-bold text-white"
                              : "text-zinc-400",
                          )}
                        >
                          {formatPoints(driverB.points)}
                        </span>
                      </div>
                    </div>

                    <div className="border-l border-white/[0.06] pl-2.5 sm:pl-4">
                      <div className="text-[9.5px] font-semibold tracking-wider text-zinc-500 uppercase">
                        Avg Finish
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between font-mono text-[11px] sm:text-xs tabular-nums">
                        <span
                          className={cn(
                            aBetterAvg ? "font-bold text-emerald-300" : "text-zinc-400",
                          )}
                        >
                          {driverA.avgFinish != null ? `P${driverA.avgFinish.toFixed(1)}` : "—"}
                        </span>
                        <span className="text-[10px] text-zinc-600">vs</span>
                        <span
                          className={cn(
                            bBetterAvg ? "font-bold text-emerald-300" : "text-zinc-400",
                          )}
                        >
                          {driverB.avgFinish != null ? `P${driverB.avgFinish.toFixed(1)}` : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Part 2: Reliability v2 — 2-Column Balanced Split (100% Normalized + Attrition Leaders) */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Constructor Reliability & Attrition
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              100% normalized race completion rates alongside exact non-finish attrition counts per team
            </p>
          </div>
          {overallFinishRate != null && (
            <Badge variant="success" className="font-mono text-[11px] tabular-nums">
              Grid Finish Rate: {overallFinishRate.toFixed(1)}%
            </Badge>
          )}
        </div>

        {sortedReliability.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#0e1016]/95 py-10 text-center text-xs text-zinc-500">
            No reliability statistics available for {year}.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left 7 Cols: 100% Normalized Completion Rate Horizontal Bar */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0e1016]/95 p-4 lg:col-span-7">
              <div className="mb-1 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">
                    100% Normalized Completion Rate
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    Hover any constructor for raw finished / total starts ratio
                  </p>
                </div>
                <span className="font-mono text-[10px] text-zinc-500">0% – 100%</span>
              </div>
              <EChartBox
                option={reliabilityOption}
                height={reliabilityChartHeight}
                exportName={`slipstream-${year}-constructor-reliability`}
              />
            </div>

            {/* Right 5 Cols: Attrition Leaders / DNF Breakdown */}
            <div className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0e1016]/95 p-4 lg:col-span-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                  <h3 className="font-display text-xs font-semibold text-zinc-100">
                    Attrition Leaders & DNF Breakdown
                  </h3>
                </div>
                <span className="font-mono text-[10px] text-zinc-500">FIN · DNF · EX</span>
              </div>

              <div className="flex-1 divide-y divide-white/[0.05]">
                {attritionRanked.map((row) => {
                  const color = getConstructorColor(row.constructorId, row.teamColor);
                  const rateColor =
                    row.completionRate >= 90
                      ? "text-emerald-400"
                      : row.completionRate >= 80
                        ? "text-amber-300"
                        : "text-red-400";

                  return (
                    <div
                      key={row.constructorId}
                      className="flex items-center justify-between gap-1.5 sm:gap-2.5 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="truncate font-medium text-zinc-200">
                          {formatAxisTeamName(row.teamName)}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5 font-mono text-[10.5px] sm:text-[11px] tabular-nums">
                        <span
                          title="Classified finishes / Total starts"
                          className="text-zinc-400"
                        >
                          <strong className="text-emerald-300">{row.finished}</strong>
                          <span className="text-zinc-600">/{row.totalStarts}</span>
                        </span>

                        <span
                          title="DNF / Retired"
                          className={cn(
                            "min-w-[40px] sm:min-w-[44px] rounded px-1.5 py-0.5 text-center text-[10px] font-semibold",
                            row.dnf > 0
                              ? "bg-red-500/14 text-red-400"
                              : "bg-white/[0.04] text-zinc-600",
                          )}
                        >
                          {row.dnf} DNF
                        </span>

                        {row.dsq + row.dns > 0 ? (
                          <span
                            title={`${row.dsq} DSQ · ${row.dns} DNS`}
                            className="min-w-[40px] sm:min-w-[42px] whitespace-nowrap rounded bg-amber-500/14 px-1.5 py-0.5 text-center text-[10px] font-semibold text-amber-300"
                          >
                            {row.dsq > 0 && row.dns > 0
                              ? `${row.dsq} DSQ · ${row.dns} DNS`
                              : row.dsq > 0
                                ? `${row.dsq} DSQ`
                                : `${row.dns} DNS`}
                          </span>
                        ) : (
                          <span className="min-w-[40px] sm:min-w-[42px] text-center text-[10px] text-zinc-700">
                            —
                          </span>
                        )}

                        <span className={cn("w-9 sm:w-11 text-right font-semibold", rateColor)}>
                          {row.completionRate.toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
