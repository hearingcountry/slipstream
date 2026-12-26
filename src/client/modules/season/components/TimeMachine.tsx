import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { SeasonOverviewResponse, SeasonSummary } from "@shared/types";
import { api } from "@/lib/api";
import { t, type MessageKey } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { History } from "@/components/ui/icons";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { ReuiSelect, type SelectOption } from "@/components/ui/select";
import { standingsDelta, describeDelta, type StandingDelta } from "../lib/standings-delta";
import { POINTS_SYSTEMS, eraSystem, officialAt, rescore, sprintMax, titleRace } from "../lib/time-machine";
import { formatShortGpName } from "./season-helpers";

const ERA = "era";
const TOP = 10;

interface Row {
  id: string;
  code: string;
  name: string;
  color: string;
  position: number;
  points: number;
  wins: number;
}

const list = (rounds: readonly number[]) => rounds.join(", ");
const buttonClass =
  "inline-flex min-h-10 items-center rounded-lg border border-white/15 bg-surface-raised px-3 text-xs font-semibold text-zinc-100 transition-colors hover:border-white/30 hover:text-white focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none";

/**
 * Time Machine (E02): standings, title race and race winners as they stood after a chosen round,
 * optionally re-scored under another points system. Everything comes from the season overview.
 */
export function TimeMachine({ overview, year }: { overview: SeasonOverviewResponse; year: number }) {
  const locale = useSlipstreamStore((s) => s.language);
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [seasons, setSeasons] = useState<SeasonSummary[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [revealedRound, setRevealedRound] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getSeasons().then((res) => !cancelled && setSeasons(res.seasons)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const races = useMemo(() => [...overview.races].sort((a, b) => a.round - b.round), [overview.races]);
  const latest = useMemo(() => {
    const withResults = new Set(overview.resultsMatrix.flatMap((d) => Object.keys(d.rounds).map(Number)));
    return Math.max(...races.map((r) => r.round).filter((r) => withResults.has(r)), races[0]?.round ?? 1);
  }, [overview.resultsMatrix, races]);

  const askedRound = Number(params.get("tmr"));
  const round = races.some((r) => r.round === askedRound) ? askedRound : latest;
  const race = races.find((r) => r.round === round);
  const era = eraSystem(year);
  const askedSystem = params.get("tmp");
  const systemId = askedSystem && POINTS_SYSTEMS.some((s) => s.id === askedSystem) ? askedSystem : ERA;
  const rescored = systemId !== ERA;
  const system = (rescored ? POINTS_SYSTEMS.find((s) => s.id === systemId) : era) ?? POINTS_SYSTEMS[0]!;

  const setParam = (key: string, value: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value == null) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });

  const official = useMemo(() => officialAt(overview.driverProgression, round), [overview.driverProgression, round]);
  const scored = useMemo(() => rescore(overview, system, era, round), [overview, system, era, round]);

  const officialRows: Row[] = (official?.rows ?? []).map((r) => ({
    id: r.driverId, code: r.driverCode, name: r.driverName, color: r.teamColor, position: r.position, points: r.points, wins: r.wins,
  }));
  const rows: Row[] = rescored
    ? scored.rows.map((r) => ({ id: r.driverId, code: r.driverCode, name: r.driverName, color: r.teamColor, position: r.position, points: r.points, wins: r.wins }))
    : officialRows;

  const asRanked = (rs: Row[]) => new Map(rs.map((r) => [r.id, { position: r.position, points: r.points, wins: r.wins, round }]));
  const delta = rescored && officialRows.length ? standingsDelta(asRanked(rows), asRanked(officialRows)) : new Map<string, StandingDelta>();

  const title = titleRace(
    rows.map((r) => ({ id: r.id, points: r.points })),
    system,
    races,
    round,
    rescored ? 0 : sprintMax(year),
  );
  const codeOf = new Map(rows.map((r) => [r.id, r]));

  const hidden = spoilerFree && round === latest && revealedRound !== round;
  const yearOptions: SelectOption[] = (seasons.length ? seasons.map((s) => s.year) : [year])
    .sort((a, b) => b - a)
    .map((y) => ({ value: String(y), label: String(y) }));
  const roundOptions: SelectOption[] = races.map((r) => ({
    value: String(r.round),
    label: t("time.roundOption", locale, { round: r.round, name: formatShortGpName(r.shortName) }),
  }));
  const systemOptions: SelectOption[] = [
    { value: ERA, label: t("time.sys.era", locale, { system: era ? t(`time.sys.${era.id}` as MessageKey, locale) : "?" }) },
    ...POINTS_SYSTEMS.map((s) => ({ value: s.id, label: t(`time.sys.${s.id}` as MessageKey, locale) })),
  ];

  const shown = showAll ? rows : rows.slice(0, TOP);
  const sprintRounds = races.some((r) => r.round <= round && r.hasSprint);

  const missing: string[] = [];
  if (scored.noResults.length) missing.push(t("time.miss.noResults", locale, { rounds: list(scored.noResults) }));
  if (!official) missing.push(t("time.miss.official", locale));
  else if (official.round !== round) missing.push(t("time.miss.officialEarlier", locale, { round, shown: official.round }));
  if (rescored) {
    if (scored.unscaled.length) missing.push(t("time.miss.unscaled", locale, { rounds: list(scored.unscaled) }));
    if (scored.unscoredRounds.length) missing.push(t("time.miss.unscored", locale, { rounds: list(scored.unscoredRounds) }));
    if (scored.fastestLapUnknown.length) missing.push(t("time.miss.lap", locale, { rounds: list(scored.fastestLapUnknown) }));
  }
  const notes: string[] = [];
  if (rescored) {
    for (const scale of [...new Set(scored.scaled.map((s) => s.scale))]) {
      notes.push(t("time.note.scaled", locale, { rounds: list(scored.scaled.filter((s) => s.scale === scale).map((s) => s.round)), scale }));
    }
    if (sprintRounds) notes.push(t("time.note.sprint", locale));
    if (year < 1991) notes.push(t("time.note.drops", locale));
  }

  const names = title?.contenders.map((id) => codeOf.get(id)?.code ?? id) ?? [];
  const contenderText =
    names.length > 8 ? t("time.title.more", locale, { names: names.slice(0, 8).join(", "), n: names.length - 8 }) : names.join(", ");

  return (
    <section aria-labelledby="time-machine-title" className="space-y-4 rounded-xl border border-border bg-card p-4 text-sm">
      <header className="space-y-1">
        <h2 id="time-machine-title" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-white">
          <History aria-hidden="true" className="size-4 text-amber-400" />
          {t("time.title", locale)}
        </h2>
        <p className="text-xs text-zinc-400">{t("time.intro", locale)}</p>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="min-w-0 space-y-1 text-xs text-zinc-400">
          <span>{t("time.year", locale)}</span>
          <ReuiSelect
            className="w-full"
            ariaLabel={t("time.year", locale)}
            value={String(year)}
            options={yearOptions}
            onValueChange={(y) => navigate({ pathname: `/${y}`, search: params.get("tmp") ? `?tmp=${params.get("tmp")}` : "" })}
          />
        </label>
        <label className="min-w-0 space-y-1 text-xs text-zinc-400">
          <span>{t("time.round", locale)}</span>
          <ReuiSelect className="w-full" ariaLabel={t("time.round", locale)} value={String(round)} options={roundOptions} onValueChange={(r) => setParam("tmr", r)} />
        </label>
        <label className="min-w-0 space-y-1 text-xs text-zinc-400">
          <span>{t("time.points", locale)}</span>
          <ReuiSelect
            className="w-full"
            ariaLabel={t("time.points", locale)}
            value={systemId}
            options={systemOptions}
            onValueChange={(s) => setParam("tmp", s === ERA ? null : s)}
          />
        </label>
      </div>

      {hidden ? (
        <div className="flex min-h-10 flex-wrap items-center gap-x-2 text-zinc-300">
          <span>{t("race.resultHidden", locale)} ·</span>
          <button type="button" onClick={() => setRevealedRound(round)} className="min-h-10 rounded-md px-1 font-semibold text-white underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none">
            {t("race.reveal", locale)}
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-200">
                {t("time.after", locale, { round, race: race ? formatShortGpName(race.shortName) : "" })}
              </h3>
              <span className="inline-flex items-center gap-2 text-xs text-zinc-400">
                {t(rescored ? "time.src.rescored" : "time.src.official", locale)}
                <DataOriginBadge origin={rescored ? "calculated" : "official"} />
              </span>
            </div>
            {rows.length > 0 && (
              <table className="w-full table-fixed text-xs">
                <thead className="text-left text-zinc-400">
                  <tr>
                    <th scope="col" className="w-10 py-1 font-medium">{t("time.col.pos", locale)}</th>
                    <th scope="col" className="py-1 font-medium">{t("time.col.driver", locale)}</th>
                    <th scope="col" className="w-14 py-1 text-right font-medium">{t("time.col.points", locale)}</th>
                    <th scope="col" className="w-12 py-1 text-right font-medium">{t("time.col.wins", locale)}</th>
                    {rescored && <th scope="col" className="w-16 py-1 text-right font-medium">{t("time.col.change", locale)}</th>}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const d = delta.get(r.id);
                    return (
                      <tr key={r.id} className="border-t border-white/[0.06]">
                        <td className="py-2 font-mono tabular-nums text-zinc-300">{r.position}</td>
                        <td className="py-2">
                          <span className="flex min-w-0 items-center gap-2">
                            <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                            <span className="truncate text-zinc-100">{r.name}</span>
                          </span>
                        </td>
                        <td className="py-2 text-right font-mono font-semibold tabular-nums text-white">{r.points}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-zinc-300">{r.wins}</td>
                        {rescored && (
                          <td className="py-2 text-right font-mono tabular-nums text-zinc-300" aria-label={describeDelta(d, locale)} title={describeDelta(d, locale)}>
                            {d == null || d.places == null ? "—" : d.places > 0 ? `▲${d.places}` : d.places < 0 ? `▼${-d.places}` : "="}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {rows.length > TOP && (
              <button type="button" onClick={() => setShowAll((v) => !v)} className={buttonClass}>
                {showAll ? t("time.showTop", locale) : t("time.showAll", locale, { n: rows.length })}
              </button>
            )}
          </div>

          <div className="space-y-1 border-t border-white/[0.06] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-200">{t("time.titleRace", locale)}</h3>
              <DataOriginBadge origin="calculated" />
            </div>
            {title ? (
              <>
                <p className="text-zinc-100">
                  {title.decided
                    ? t("time.title.decided", locale, { name: codeOf.get(title.contenders[0]!)?.name ?? "" })
                    : t("time.title.open", locale, { n: title.contenders.length, names: contenderText })}
                </p>
                {title.remainingRounds > 0 && (
                  <p className="text-xs text-zinc-400">{t("time.title.left", locale, { rounds: title.remainingRounds, points: title.maxPointsLeft })}</p>
                )}
              </>
            ) : (
              <p className="text-zinc-300">{t("time.title.none", locale)}</p>
            )}
            <p className="text-xs text-zinc-400">{t("time.title.note", locale)}</p>
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-200">{t("time.winners", locale)}</h3>
              <DataOriginBadge origin="official" />
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {races.filter((r) => r.round <= round).map((r) => (
                <li key={r.round} className="rounded-md border border-white/10 px-2 py-1 font-mono text-xs text-zinc-200">
                  R{r.round} {r.winnerDriverCode ?? t("time.winner.none", locale)}
                </li>
              ))}
            </ul>
          </div>

          {missing.length > 0 && (
            <div role="note" className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3 text-xs text-amber-100">
              <p className="font-semibold">{t("time.miss.title", locale)}</p>
              <ul className="list-disc space-y-0.5 pl-4">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          {notes.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-xs text-zinc-400">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
          )}
        </>
      )}
    </section>
  );
}
