import { useMemo } from "react";
import { Cpu } from "@/components/ui/icons";
import type { PowerUnitSummary, SeasonOverviewResponse } from "@shared/types";
import { getConstructorColor, getPowerUnitColor } from "@shared/f1-constants";
import type { EChartsOption } from "@/lib/echarts";
import { useIsMobile } from "@/hooks/useViewport";
import { Badge } from "@/components/ui/badge";
import { EChartBox } from "@/components/charts/EChartBox";
import { cn } from "@/lib/utils";
import {
  escapeHtml,
  formatAxisTeamName,
  formatPoints,
  hexToRgba,
} from "./season-helpers";

interface PowerUnitBattlePanelProps {
  overview: SeasonOverviewResponse;
}

interface TooltipDatum {
  dataIndex?: number;
}

/**
 * Fallback derivation from overview entrants + standings + reliability + races
 * when the API response does not yet carry a precomputed `powerUnitSummary`.
 */
function deriveFallbackPowerUnits(overview: SeasonOverviewResponse): PowerUnitSummary[] {
  const engineByConstructor = new Map<string, string>();
  const teamMetaByConstructor = new Map<string, { teamName: string; teamColor: string }>();
  const constructorByDriver = new Map<string, string>();

  for (const e of overview.entrants) {
    if (e.engineManufacturer?.trim()) {
      engineByConstructor.set(e.constructorId, e.engineManufacturer.trim());
    }
    if (!teamMetaByConstructor.has(e.constructorId)) {
      teamMetaByConstructor.set(e.constructorId, {
        teamName: e.teamName,
        teamColor: getConstructorColor(e.constructorId, e.teamColor),
      });
    }
    if (!constructorByDriver.has(e.driverId)) {
      constructorByDriver.set(e.driverId, e.constructorId);
    }
  }

  if (engineByConstructor.size === 0) return [];

  const standingsByConstructor = new Map(
    overview.constructorStandingsFinal.map((c) => [c.constructorId, c]),
  );
  const relByConstructor = new Map(
    overview.reliability.map((r) => [r.constructorId, r]),
  );

  // Poles per constructor from races
  const polesByConstructor = new Map<string, number>();
  for (const race of overview.races) {
    if (!race.poleDriverId) continue;
    const cid = constructorByDriver.get(race.poleDriverId);
    if (cid) {
      polesByConstructor.set(cid, (polesByConstructor.get(cid) ?? 0) + 1);
    }
  }

  // Podiums per constructor from resultsMatrix
  const podiumsByConstructor = new Map<string, number>();
  for (const drv of overview.resultsMatrix) {
    for (const cell of Object.values(drv.rounds)) {
      if (cell.positionNumber != null && cell.positionNumber >= 1 && cell.positionNumber <= 3) {
        podiumsByConstructor.set(
          drv.constructorId,
          (podiumsByConstructor.get(drv.constructorId) ?? 0) + 1,
        );
      }
    }
  }

  // Approximate race laps per constructor (finished starts * avg race laps)
  const avgRaceLaps = (() => {
    const lapVals = overview.races
      .map((r) => r.laps ?? r.scheduledLaps)
      .filter((v): v is number => v != null && v > 0);
    if (lapVals.length === 0) return 0;
    return Math.round(lapVals.reduce((s, v) => s + v, 0) / lapVals.length);
  })();

  const buckets = new Map<string, PowerUnitSummary>();

  for (const [constructorId, engineName] of engineByConstructor.entries()) {
    const meta = teamMetaByConstructor.get(constructorId);
    const standing = standingsByConstructor.get(constructorId);
    const rel = relByConstructor.get(constructorId);

    const teamName = standing?.teamName ?? meta?.teamName ?? constructorId;
    const teamColor = getConstructorColor(
      constructorId,
      standing?.teamColor ?? meta?.teamColor,
    );

    let bucket = buckets.get(engineName);
    if (!bucket) {
      bucket = {
        engineManufacturer: engineName,
        color: getPowerUnitColor(engineName),
        teams: [],
        points: 0,
        wins: 0,
        poles: 0,
        podiums: 0,
        totalLaps: 0,
        finishedStarts: 0,
        totalStarts: 0,
        completionRate: 0,
      };
      buckets.set(engineName, bucket);
    }

    bucket.teams.push({ constructorId, teamName, teamColor });
    bucket.points += standing?.points ?? 0;
    bucket.wins += standing?.wins ?? 0;
    bucket.poles += polesByConstructor.get(constructorId) ?? 0;
    bucket.podiums += podiumsByConstructor.get(constructorId) ?? 0;

    if (rel) {
      const starts = rel.finished + rel.dnf + rel.dsq + rel.dns;
      bucket.finishedStarts += rel.finished;
      bucket.totalStarts += starts;
      bucket.totalLaps += rel.finished * avgRaceLaps;
    }
  }

  return Array.from(buckets.values())
    .map((pu) => ({
      ...pu,
      completionRate:
        pu.totalStarts > 0
          ? Math.round((pu.finishedStarts / pu.totalStarts) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.completionRate - a.completionRate;
    });
}

export function PowerUnitBattlePanel({ overview }: PowerUnitBattlePanelProps) {
  const { season, powerUnitSummary } = overview;
  const isMobile = useIsMobile();

  const suppliers = useMemo<PowerUnitSummary[]>(() => {
    const source =
      powerUnitSummary && powerUnitSummary.length > 0
        ? powerUnitSummary
        : deriveFallbackPowerUnits(overview);

    return [...source]
      .map((pu) => ({
        ...pu,
        color:
          pu.color && pu.color !== "#71717a"
            ? pu.color
            : getPowerUnitColor(pu.engineManufacturer),
      }))
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.completionRate - a.completionRate;
      });
  }, [powerUnitSummary, overview]);

  const chartOption = useMemo<EChartsOption>(() => {
    if (suppliers.length === 0) return {};

    const maxPts = Math.max(10, ...suppliers.map((s) => s.points));
    const yPtsMax = Math.ceil((maxPts * 1.15) / 50) * 50;

    return {
      backgroundColor: "transparent",
      animationDuration: 450,
      grid: isMobile
        ? {
            top: 34,
            left: 38,
            right: 40,
            bottom: 44,
          }
        : {
            top: 38,
            left: 52,
            right: 52,
            bottom: 30,
          },
      legend: {
        top: 0,
        right: 8,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { color: "#94a3b8", fontSize: 10.5 },
        data: ["Total Points", "Reliability %"],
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
          const list = (Array.isArray(rawParams) ? rawParams : [rawParams]) as TooltipDatum[];
          const idx = list[0]?.dataIndex ?? 0;
          const pu = suppliers[idx];
          if (!pu) return "";
          const rateColor =
            pu.completionRate >= 90
              ? "#34d399"
              : pu.completionRate >= 80
                ? "#fbbf24"
                : "#f87171";
          const teamNames = pu.teams.map((t) => formatAxisTeamName(t.teamName)).join(" · ");

          return `<div style="min-width:220px;font-size:11px;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;font-weight:700;color:#ffffff;">
              <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${pu.color};"></span>
              <span>${escapeHtml(pu.engineManufacturer)} Power Unit</span>
            </div>
            <div style="margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(255,255,255,0.08);font-size:10px;color:#94a3b8;">
              ${escapeHtml(teamNames)}
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#a1a1aa;">Points</span>
              <strong style="color:#ffffff;">${formatPoints(pu.points)} pts</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#a1a1aa;">Wins / Poles / Podiums</span>
              <span><strong>${pu.wins}</strong> / <strong>${pu.poles}</strong> / <strong>${pu.podiums}</strong></span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
              <span style="color:#a1a1aa;">Reliability</span>
              <strong style="color:${rateColor};">${pu.completionRate.toFixed(1)}% <span style="color:#71717a;font-weight:400;">(${pu.finishedStarts}/${pu.totalStarts})</span></strong>
            </div>
            ${
              pu.totalLaps > 0
                ? `<div style="display:flex;justify-content:space-between;gap:14px;font-family:'Chakra Petch',sans-serif;line-height:1.6;">
                    <span style="color:#a1a1aa;">Race Laps</span>
                    <span>${pu.totalLaps.toLocaleString()}</span>
                  </div>`
                : ""
            }
          </div>`;
        },
      },
      xAxis: {
        type: "category",
        data: suppliers.map((s) => s.engineManufacturer),
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: isMobile
          ? {
              color: "#e4e4e7",
              fontSize: 9.5,
              fontWeight: 600,
              margin: 8,
              interval: 0,
              rotate: 20,
              width: 64,
              overflow: "truncate",
            }
          : {
              color: "#e4e4e7",
              fontSize: 11,
              fontWeight: 600,
              margin: 10,
            },
      },
      yAxis: [
        {
          type: "value",
          name: "PTS",
          min: 0,
          max: yPtsMax,
          nameTextStyle: {
            color: "#71717a",
            fontSize: 10,
            fontFamily: '"Chakra Petch", sans-serif',
            padding: isMobile ? [0, 12, 0, 0] : [0, 20, 0, 0],
          },
          splitLine: {
            lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
          },
          axisLabel: {
            color: "#8b93a7",
            fontSize: isMobile ? 9.5 : 10.5,
            fontFamily: '"Chakra Petch", sans-serif',
          },
        },
        {
          type: "value",
          name: "REL %",
          min: 0,
          max: 100,
          interval: 25,
          nameTextStyle: {
            color: "#34d399",
            fontSize: 10,
            fontFamily: '"Chakra Petch", sans-serif',
            padding: isMobile ? [0, 0, 0, 10] : [0, 0, 0, 18],
          },
          splitLine: { show: false },
          axisLabel: {
            color: "#34d399",
            fontSize: isMobile ? 9.5 : 10,
            fontFamily: '"Chakra Petch", sans-serif',
            formatter: (val: number) => `${val}%`,
          },
        },
      ],
      series: [
        {
          name: "Total Points",
          type: "bar",
          yAxisIndex: 0,
          barMaxWidth: 42,
          itemStyle: {
            color: "#94a3b8",
            borderRadius: [5, 5, 0, 0],
          },
          label: {
            show: true,
            position: "top",
            color: "#e4e4e7",
            fontSize: 11,
            fontWeight: 700,
            fontFamily: '"Chakra Petch", sans-serif',
            formatter: (p: { value?: number }) => formatPoints(p.value),
          },
          data: suppliers.map((pu) => ({
            value: pu.points,
            itemStyle: {
              color: {
                type: "linear",
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  { offset: 0, color: pu.color },
                  { offset: 1, color: hexToRgba(pu.color, 0.45) },
                ],
              },
              borderRadius: [5, 5, 0, 0],
            },
          })),
        },
        {
          name: "Reliability %",
          type: "line",
          yAxisIndex: 1,
          smooth: false,
          symbol: "diamond",
          symbolSize: 9,
          itemStyle: {
            color: "#34d399",
            borderColor: "#08090c",
            borderWidth: 1.5,
          },
          lineStyle: {
            color: "#34d399",
            width: 2,
            type: "dashed",
          },
          label: {
            show: true,
            position: "top",
            distance: 6,
            color: "#34d399",
            fontSize: 10,
            fontWeight: 600,
            fontFamily: '"Chakra Petch", sans-serif',
            formatter: (p: { value?: number }) =>
              typeof p.value === "number" ? `${p.value.toFixed(1)}%` : "",
          },
          data: suppliers.map((pu) => pu.completionRate),
        },
      ],
    };
  }, [suppliers, isMobile]);

  if (suppliers.length === 0) {
    return null;
  }

  const gridColsClass =
    suppliers.length >= 5
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      : suppliers.length === 4
        ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
        : "grid-cols-1 md:grid-cols-3";

  return (
    <section id="power-units" className="space-y-4">
      {/* Crisp Editorial Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-base font-bold tracking-tight text-white">
              Power Unit Manufacturer Battle
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            Combined championship points, wins, poles, podiums, race mileage, and reliability by engine supplier
          </p>
        </div>
        <Badge variant="mono" className="text-[11px]">
          {suppliers.length} PU Suppliers · {season.year}
        </Badge>
      </div>

      {/* KPI Summary Cards per Power Unit Supplier */}
      <div className={cn("grid gap-3", gridColsClass)}>
        {suppliers.map((pu, idx) => {
          const rateColor =
            pu.completionRate >= 90
              ? "text-emerald-400"
              : pu.completionRate >= 80
                ? "text-amber-300"
                : "text-red-400";

          return (
            <article
              key={pu.engineManufacturer}
              className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e1016]/95 p-4 transition-colors hover:border-white/[0.16]"
            >
              <div
                className="absolute inset-x-0 top-0 h-[2.5px]"
                style={{ backgroundColor: pu.color }}
              />
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-16 opacity-60"
                style={{
                  background: `radial-gradient(ellipse 80% 90% at 50% 0%, ${hexToRgba(pu.color, 0.16)}, transparent 75%)`,
                }}
              />

              <div className="relative">
                {/* Supplier Header + Rank */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      P{idx + 1} Supplier
                    </span>
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {pu.engineManufacturer}
                    </h3>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-xl font-bold leading-none tabular-nums text-white">
                      {formatPoints(pu.points)}
                    </div>
                    <div className="mt-0.5 font-mono text-[9.5px] uppercase text-zinc-500">
                      pts
                    </div>
                  </div>
                </div>

                {/* Supplied Team Badges */}
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {pu.teams.map((team) => {
                    const tc = getConstructorColor(team.constructorId, team.teamColor);
                    return (
                      <span
                        key={team.constructorId}
                        className="inline-flex items-center gap-1 rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300"
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: tc }}
                        />
                        {formatAxisTeamName(team.teamName)}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Compact Telemetry Stat Footer */}
              <div className="relative mt-3.5 space-y-2 border-t border-white/[0.06] pt-3">
                <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  <div>
                    <div className="font-sans text-[9.5px] font-semibold tracking-wider text-zinc-500 uppercase">
                      Wins
                    </div>
                    <div className="font-bold text-zinc-100">{pu.wins}</div>
                  </div>
                  <div>
                    <div className="font-sans text-[9.5px] font-semibold tracking-wider text-zinc-500 uppercase">
                      Poles
                    </div>
                    <div className="font-bold text-zinc-100">{pu.poles}</div>
                  </div>
                  <div>
                    <div className="font-sans text-[9.5px] font-semibold tracking-wider text-zinc-500 uppercase">
                      Podiums
                    </div>
                    <div className="font-bold text-zinc-100">{pu.podiums}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/[0.05] pt-2 font-mono text-[11px] tabular-nums">
                  <span className="text-zinc-400">
                    Rel{" "}
                    <strong className={rateColor}>{pu.completionRate.toFixed(1)}%</strong>
                  </span>
                  <span className="text-zinc-400">
                    {pu.totalLaps > 0 ? `${pu.totalLaps.toLocaleString()} laps` : `${pu.finishedStarts}/${pu.totalStarts} fin`}
                  </span>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Clean ECharts Comparison Chart (Points Bars + Reliability % Line) */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0e1016]/95 p-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xs font-semibold text-zinc-100">
              Supplier Points vs Reliability Comparison
            </h3>
            <p className="text-[11px] text-zinc-500">
              Combined constructor championship points (bars) paired with classified finish reliability (dashed line)
            </p>
          </div>
          <span className="font-mono text-[10px] text-zinc-500">
            Hover any supplier for full mileage & podium breakdown
          </span>
        </div>

        <EChartBox
          option={chartOption}
          height={290}
          exportName={`slipstream-${season.year}-power-unit-battle`}
        />
      </div>
    </section>
  );
}
