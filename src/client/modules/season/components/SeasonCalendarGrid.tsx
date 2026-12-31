import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  Activity,
  Calendar,
  Gauge,
  GitCompareArrows,
  Trophy,
  Zap,
} from "@/components/ui/icons";
import type { EntrantInfo, RaceSummary } from "@shared/types";
import { RaceDataCoverage } from "@/modules/race";
import { getConstructorColor, hasLapData } from "@shared/f1-constants";
import { prepareCircuitSvg } from "@/lib/svg-utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { t } from "@/lib/i18n";
import { latestResultRound, withoutResult } from "@/lib/spoiler-free";
import { RevealButton } from "@/components/ui/reveal-gate";
import { useRoundReveal } from "@/store/useRoundReveal";
import { Badge } from "@/components/ui/badge";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { cn, formatDateShort } from "@/lib/utils";
import {
  buildDriverAssetMaps,
  formatCircuitType,
  getRoundShortCode,
  getSurname,
  hexToRgba,
} from "./season-helpers";

interface SeasonCalendarGridProps {
  year: number;
  races: RaceSummary[];
  entrants: EntrantInfo[];
}

type CalendarFilter = "all" | "sprint" | "completed";

export function SeasonCalendarGrid({ year, races, entrants }: SeasonCalendarGridProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const setRound = useSlipstreamStore((s) => s.setRound);
  const [filter, setFilter] = useState<CalendarFilter>("all");
  // The latest round's winner, pole and fastest lap wait for a reveal (P06).
  const latestRound = latestResultRound(races);
  const { visible: latestVisible, reveal } = useRoundReveal(year, latestRound ?? 0);
  const hiddenRound = latestRound != null && !latestVisible ? latestRound : null;

  const driverAssets = useMemo(() => buildDriverAssetMaps(entrants), [entrants]);

  const sortedRaces = useMemo(
    () =>
      [...races]
        .sort((a, b) => a.round - b.round)
        .map((race) => ({
          race: hiddenRound === race.round ? withoutResult(race) : race,
          shortCode: getRoundShortCode(race),
          svgMarkup: prepareCircuitSvg(race.circuitSvg, 14),
        })),
    [races, hiddenRound],
  );

  const sprintCount = useMemo(() => races.filter((r) => r.hasSprint).length, [races]);
  const completedCount = useMemo(
    () => races.filter((r) => r.winnerDriverId != null).length,
    [races],
  );

  const visibleRaces = useMemo(() => {
    if (filter === "sprint") return sortedRaces.filter((item) => item.race.hasSprint);
    if (filter === "completed") {
      return sortedRaces.filter((item) => item.race.winnerDriverId != null);
    }
    return sortedRaces;
  }, [sortedRaces, filter]);

  return (
    <section id="season-calendar" className="space-y-4">
      {/* Crisp Editorial Section Header Directly on Canvas (No Outer Card!) */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-red-400" />
            <h2 className="font-display text-base font-bold tracking-tight text-white">
              {t("season.cal.title", locale)}
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            {t("season.cal.desc", locale, { n: races.length, rest: hasLapData(year) ? t("season.cal.descLap", locale) : t("season.cal.descNoLap", locale) })}
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-raised p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
              filter === "all"
                ? "bg-surface-elevated text-zinc-100 ring-1 ring-white/10"
                : "text-zinc-400 hover:text-zinc-200",
            )}
          >
            {t("season.cal.all", locale, { n: races.length })}
          </button>
          {sprintCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter("sprint")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                filter === "sprint"
                  ? "bg-surface-elevated text-amber-300 ring-1 ring-amber-500/25"
                  : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              <Zap className="h-3 w-3 text-amber-400" />
              {t("season.cal.sprintCount", locale, { n: sprintCount })}
            </button>
          )}
          {completedCount > 0 && completedCount < races.length && (
            <button
              type="button"
              onClick={() => setFilter("completed")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                filter === "completed"
                  ? "bg-surface-elevated text-emerald-300 ring-1 ring-emerald-500/25"
                  : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              {t("season.cal.completedCount", locale, { n: completedCount })}
            </button>
          )}
        </div>
      </div>

      {hiddenRound != null && (
        <p role="status" className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm text-zinc-300">
          {t("spoiler.gate", locale, { round: hiddenRound })}
          <RevealButton onClick={reveal} />
        </p>
      )}

      {visibleRaces.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 py-10 text-center text-xs text-zinc-500">
          {t("season.cal.noMatch", locale)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {visibleRaces.map(({ race, shortCode, svgMarkup }) => {
            const hasWinner = Boolean(race.winnerDriverCode || race.winnerDriverName);
            const winnerColor =
              race.winnerConstructorId || race.winnerTeamColor
                ? getConstructorColor(race.winnerConstructorId, race.winnerTeamColor)
                : "#3f3f46";
            const winnerAsset =
              (race.winnerDriverId ? driverAssets.byId.get(race.winnerDriverId) : undefined) ??
              (race.winnerDriverCode
                ? driverAssets.byCode.get(race.winnerDriverCode.toUpperCase())
                : undefined);

            // Coverage is only worth a line when a finished race lacks a dataset; unknown (null) is not a gap.
            const hasGap =
              hasLapData(year) &&
              hasWinner &&
              [race.tiRaceData?.lapTiming, race.tiRaceData?.telemetry, race.tiRaceData?.teamRadio, race.hasPitStops].some(
                (v) => v === false,
              );
            const circuitTypeLabel = formatCircuitType(race.circuitType, locale);
            const circuitMetaParts = [
              race.turns != null ? `${race.turns}T` : null,
              race.courseLengthKm != null ? `${race.courseLengthKm.toFixed(2)} km` : null,
              race.laps ?? race.scheduledLaps ? `${race.laps ?? race.scheduledLaps}L` : null,
            ].filter(Boolean);

            return (
              <article
                key={race.round}
                className="group/card relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 transition-all duration-200 hover:border-white/[0.17] hover:bg-surface-raised"
              >
                {/* Crisp Top Hairline Accent */}
                <div
                  className="h-[2px] w-full shrink-0"
                  style={{
                    backgroundColor: hasWinner ? winnerColor : "rgba(255,255,255,0.1)",
                  }}
                />

                {/* Compact Horizontal 2-Zone Interior */}
                <div className="flex flex-1 gap-3 p-3 sm:gap-3.5 sm:p-3.5">
                  {/* Left Zone: Square Track Blueprint Box */}
                  <div className="relative flex h-20 w-20 sm:h-24 sm:w-24 shrink-0 items-center justify-center self-center overflow-hidden rounded-lg border border-white/[0.06] bg-surface-sunken p-2 sm:p-2.5">
                    <div
                      className="pointer-events-none absolute inset-0 opacity-45"
                      style={{
                        backgroundImage:
                          "linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
                        backgroundSize: "12px 12px",
                      }}
                    />
                    {hasWinner && (
                      <div
                        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 sm:group-hover/card:opacity-100"
                        style={{
                          background: `radial-gradient(circle at 50% 50%, ${hexToRgba(winnerColor, 0.22)}, transparent 72%)`,
                        }}
                      />
                    )}

                    {svgMarkup ? (
                      <div
                        className="relative z-10 flex h-full w-full items-center justify-center text-zinc-300/80 transition-all duration-300 sm:group-hover/card:scale-[1.06] group-hover/card:text-white sm:group-hover/card:drop-shadow-[0_0_8px_rgba(255,255,255,0.3)] [&_svg]:h-full [&_svg]:max-h-full [&_svg]:w-full [&_svg]:max-w-full"
                        aria-label={`${race.circuitName} track layout`}
                        dangerouslySetInnerHTML={{ __html: svgMarkup }}
                      />
                    ) : (
                      <div className="relative z-10 flex flex-col items-center gap-1 text-zinc-600">
                        <Gauge className="h-5 w-5" />
                        <span className="text-xs">{shortCode}</span>
                      </div>
                    )}
                  </div>

                  {/* Right Zone: Compact Telemetry Stack */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                    {/* Meta Row: Round + Date + Sprint/CircuitType */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-zinc-200">
                          R{String(race.round).padStart(2, "0")}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-zinc-400">
                          {formatDateShort(race.date, locale)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {race.hasSprint && (
                          <Badge variant="warning" className="px-1.5 py-0 text-xs">
                            <Zap className="h-2.5 w-2.5" />
                            Sprint
                          </Badge>
                        )}
                        {circuitTypeLabel && (
                          <span className="rounded bg-white/[0.04] px-1.5 py-0.5 font-mono text-xs text-zinc-500">
                            {circuitTypeLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* GP Name + Circuit / Turns / Length */}
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-bold leading-snug tracking-tight text-white">
                        {/* Stretched link: the pseudo-element makes the whole card one target; driver links sit above it. */}
                        <Link
                          to={`/${year}/race/${race.round}`}
                          onClick={() => setRound(race.round)}
                          className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-white/70"
                        >
                          {race.shortName}
                        </Link>
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-zinc-400">
                        {race.circuitName}
                        {circuitMetaParts.length > 0 && (
                          <span className="ml-1.5 font-mono text-xs text-zinc-500">
                            · {circuitMetaParts.join(" · ")}
                          </span>
                        )}
                      </p>
                    </div>

                    {/* Winner Pill with Official Driver Avatar */}
                    <div className="flex items-center justify-between gap-2">
                      {hasWinner ? (
                        race.winnerDriverId ? (
                          <Link
                            to={`/drivers/${race.winnerDriverId}`}
                            title={t("season.dossier", locale, { name: race.winnerDriverName ?? race.winnerDriverCode ?? "" })}
                            className="group/win relative z-10 inline-flex max-w-full items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 transition hover:brightness-125"
                            style={{
                              borderColor: hexToRgba(winnerColor, 0.38),
                              backgroundColor: hexToRgba(winnerColor, 0.13),
                            }}
                          >
                            <DriverAvatar
                              key={`${year}-cal-win-${race.round}-${race.winnerDriverCode ?? "W"}`}
                              year={year}
                              code={race.winnerDriverCode ?? "WIN"}
                              name={race.winnerDriverName ?? undefined}
                              teamColor={winnerColor}
                              driverImagePath={winnerAsset?.driverImagePath}
                              headshotUrl={winnerAsset?.headshotUrl}
                              size="xs"
                            />
                            <Trophy className="h-2.5 w-2.5 shrink-0 text-amber-400" />
                            <span className="font-mono text-xs font-bold text-white group-hover/win:underline underline-offset-2">
                              {race.winnerDriverCode ?? "—"}
                            </span>
                            {race.winnerDriverName && (
                              <span className="truncate text-xs text-zinc-300 group-hover/win:text-white">
                                {race.winnerDriverName.includes(" / ") ? race.winnerDriverName : (winnerAsset?.lastName ?? getSurname(race.winnerDriverName))}
                              </span>
                            )}
                          </Link>
                        ) : (
                          <div
                            className="inline-flex max-w-full items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5"
                            style={{
                              borderColor: hexToRgba(winnerColor, 0.38),
                              backgroundColor: hexToRgba(winnerColor, 0.13),
                            }}
                          >
                            <DriverAvatar
                              key={`${year}-cal-win-${race.round}-${race.winnerDriverCode ?? "W"}`}
                              year={year}
                              code={race.winnerDriverCode ?? "WIN"}
                              name={race.winnerDriverName ?? undefined}
                              teamColor={winnerColor}
                              driverImagePath={winnerAsset?.driverImagePath}
                              headshotUrl={winnerAsset?.headshotUrl}
                              size="xs"
                            />
                            <Trophy className="h-2.5 w-2.5 shrink-0 text-amber-400" />
                            <span className="font-mono text-xs font-bold text-white">
                              {race.winnerDriverCode ?? "—"}
                            </span>
                            {race.winnerDriverName && (
                              <span className="truncate text-xs text-zinc-300">
                                {race.winnerDriverName.includes(" / ") ? race.winnerDriverName : (winnerAsset?.lastName ?? getSurname(race.winnerDriverName))}
                              </span>
                            )}
                          </div>
                        )
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-xs text-zinc-500">
                          {t("season.cal.scheduled", locale)}
                        </span>
                      )}
                      {hasWinner && hasLapData(year) && (
                        <Link
                          to={`/${year}/race/${race.round}/telemetry`}
                          onClick={() => setRound(race.round)}
                          className="relative z-10 inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
                        >
                          <Activity className="h-3 w-3 text-red-400" />
                          {t("season.cal.telemetry", locale)}
                        </Link>
                      )}
                    </div>

                    {/* Compact Pole / FL / Overtakes Mini-Row */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs tabular-nums text-zinc-400">
                      <span>
                        <span className="text-zinc-500">POLE </span>
                        {race.poleDriverId && race.poleDriverCode ? (
                          <Link
                            to={`/drivers/${race.poleDriverId}`}
                            className="relative z-10 inline-flex min-h-6 items-center font-bold text-zinc-200 underline-offset-2 transition hover:text-white hover:underline"
                          >
                            {race.poleDriverCode}
                          </Link>
                        ) : (
                          <strong className="text-zinc-200">
                            {race.poleDriverCode ?? "—"}
                          </strong>
                        )}
                      </span>
                      <span>
                        <span className="text-zinc-500">FL </span>
                        {race.fastestLapDriverId && race.fastestLapDriverCode ? (
                          <Link
                            to={`/drivers/${race.fastestLapDriverId}`}
                            className="relative z-10 inline-flex min-h-6 items-center font-bold text-purple-300 underline-offset-2 transition hover:text-purple-200 hover:underline"
                          >
                            {race.fastestLapDriverCode}
                          </Link>
                        ) : (
                          <strong className="text-purple-300">
                            {race.fastestLapDriverCode ?? "—"}
                          </strong>
                        )}
                      </span>
                      {race.overtakesCount != null && (
                        <span className="inline-flex items-center gap-1">
                          <GitCompareArrows className="h-2.5 w-2.5 text-sky-400" />
                          <strong className="text-zinc-200">{race.overtakesCount}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {hasGap && (
                  <div className="px-2.5 pb-2.5 sm:px-3">
                    <RaceDataCoverage race={race} compact />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
