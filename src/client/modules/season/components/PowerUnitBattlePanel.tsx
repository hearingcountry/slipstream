import { useMemo } from "react";
import { Cpu } from "@/components/ui/icons";
import type { PowerUnitSummary, SeasonOverviewResponse } from "@shared/types";
import { getConstructorColor, getPowerUnitColor } from "@shared/f1-constants";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  formatAxisTeamName,
  formatPoints,
  hexToRgba,
} from "./season-helpers";

interface PowerUnitBattlePanelProps {
  overview: SeasonOverviewResponse;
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
        <Badge variant="mono" className="text-xs">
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
              className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 p-4 transition-colors hover:border-white/[0.16]"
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
                    <span className="text-xs font-semibold text-zinc-500">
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
                    <div className="mt-0.5 text-xs text-zinc-500">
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
                        className="inline-flex items-center gap-1 rounded bg-white/[0.05] px-1.5 py-0.5 text-xs font-medium text-zinc-300"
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
                    <div className="font-sans text-xs font-semibold text-zinc-500">
                      Wins
                    </div>
                    <div className="font-bold text-zinc-100">{pu.wins}</div>
                  </div>
                  <div>
                    <div className="font-sans text-xs font-semibold text-zinc-500">
                      Poles
                    </div>
                    <div className="font-bold text-zinc-100">{pu.poles}</div>
                  </div>
                  <div>
                    <div className="font-sans text-xs font-semibold text-zinc-500">
                      Podiums
                    </div>
                    <div className="font-bold text-zinc-100">{pu.podiums}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/[0.05] pt-2 font-mono text-xs tabular-nums">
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
    </section>
  );
}
