import { intlLocale, t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { useMemo } from "react";
import { Cpu } from "@/components/ui/icons";
import type { PowerUnitSummary, SeasonOverviewResponse } from "@shared/types";
import { getConstructorColor, getPowerUnitColor, hasLapData } from "@shared/f1-constants";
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

export function PowerUnitBattlePanel({ overview }: PowerUnitBattlePanelProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const { season, powerUnitSummary } = overview;

  const suppliers = useMemo<PowerUnitSummary[]>(() => {
    return [...(powerUnitSummary ?? [])]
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
  }, [powerUnitSummary]);

  if (suppliers.length === 0) {
    return hasLapData(season.year) ? null : (
      <p className="text-sm text-zinc-400">
        Some teams used more than one make of engine in {season.year}, so there are no engine totals.
      </p>
    );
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
              {hasLapData(season.year) ? t("season.pu.title", locale) : t("season.pu.enginesTitle", locale)}
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            {t("season.pu.desc", locale)}
          </p>
        </div>
        <Badge variant="mono" className="text-xs">
          {suppliers.length} {hasLapData(season.year) ? t("season.pu.puSuppliers", locale) : t("season.pu.engineMakes", locale)} · {season.year}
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
                      {t("season.pu.rank", locale, { n: idx + 1 })}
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
                      {t("season.pu.pts", locale)}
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
                      {t("season.pu.wins", locale)}
                    </div>
                    <div className="font-bold text-zinc-100">{pu.wins}</div>
                  </div>
                  <div>
                    <div className="font-sans text-xs font-semibold text-zinc-500">
                      {t("season.pu.poles", locale)}
                    </div>
                    <div className="font-bold text-zinc-100">{pu.poles}</div>
                  </div>
                  <div>
                    <div className="font-sans text-xs font-semibold text-zinc-500">
                      {t("season.pu.podiums", locale)}
                    </div>
                    <div className="font-bold text-zinc-100">{pu.podiums}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/[0.05] pt-2 font-mono text-xs tabular-nums">
                  <span className="text-zinc-400">
                    {t("season.pu.rel", locale)}{" "}
                    <strong className={rateColor}>{pu.completionRate.toFixed(1)}%</strong>
                  </span>
                  <span className="text-zinc-400">
                    {pu.totalLaps > 0 ? t("season.pu.laps", locale, { n: pu.totalLaps.toLocaleString(intlLocale(locale)) }) : t("season.pu.fin", locale, { done: pu.finishedStarts, total: pu.totalStarts })}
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
