import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { RevealGate } from "@/components/ui/reveal-gate";
import { latestResultRound } from "@/lib/spoiler-free";
import { useRoundReveal } from "@/store/useRoundReveal";
import { api } from "@/lib/api";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { ConstructorHistoryResponse, SeasonOverviewResponse, SeasonSummary } from "@shared/types";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { getTeamPhoto } from "@/lib/team-photos";
import { FIRST_CONSTRUCTORS_SEASON, hasLapData } from "@shared/f1-constants";
import { ReuiSelect } from "@/components/ui/select";
import { formatCountryName, formatPointsValue } from "@/modules/compare";
import { formatNumber, t } from "@/lib/i18n";
import { AllTimeStrip } from "../components/AllTimeStrip";
import { ConstructorHero, NOTCH } from "../components/ConstructorHero";
import { PointsSplit } from "../components/PointsSplit";
import { TeamHistory } from "../components/TeamHistory";

export default function ConstructorPage() {
  const { constructorId } = useParams();
  const [params, setParams] = useSearchParams();
  const selectedSeason = useSlipstreamStore((state) => state.selectedSeason);
  const locale = useSlipstreamStore((state) => state.language);
  const year = Number(params.get("year")) || selectedSeason;
  const [seasons, setSeasons] = useState<SeasonSummary[]>([]);
  const [overview, setOverview] = useState<SeasonOverviewResponse | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    api.getSeasons().then((value) => setSeasons(value.seasons)).catch(() => {});
  }, []);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(false);
    setOverview(null);
    api.getSeasonOverview(year).then((value) => {
      if (current) setOverview(value);
    }).catch(() => {
      if (current) setError(true);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [year]);

  // undefined while loading; null when the team has no stored history (hides those parts).
  const [record, setRecord] = useState<ConstructorHistoryResponse | null | undefined>();
  useEffect(() => {
    if (!constructorId) return;
    let current = true;
    setRecord(undefined);
    api.getConstructorHistory(constructorId)
      .then((value) => { if (current) setRecord(value); })
      .catch(() => { if (current) setRecord(null); });
    return () => { current = false; };
  }, [constructorId]);

  const teams = useMemo(() => {
    if (!overview) return [];
    const entries = new Map(overview.entrants.map((entry) => [entry.constructorId, entry]));
    const position = new Map(overview.constructorStandingsFinal.map((row) => [row.constructorId, row.position]));
    // Best championship position first; teams without standings fall back to A-Z.
    return [...entries.values()].sort(
      (a, b) =>
        (position.get(a.constructorId) ?? 99) - (position.get(b.constructorId) ?? 99) ||
        a.teamName.localeCompare(b.teamName),
    );
  }, [overview]);
  const team = teams.find((entry) => entry.constructorId === constructorId);
  const standing = overview?.constructorStandingsFinal.find((entry) => entry.constructorId === constructorId);
  const drivers = [...new Map((overview?.entrants ?? [])
    .filter((entry) => entry.constructorId === constructorId)
    .map((entry) => [entry.driverId, entry])).values()];
  const reliability = overview?.reliability.find((entry) => entry.constructorId === constructorId);
  const pit = overview?.dhlTeamSummary.find((entry) => entry.constructorId === constructorId);
  const wins = overview?.races.filter((race) => race.winnerConstructorId === constructorId) ?? [];

  const standings = useMemo(
    () => (overview?.constructorStandingsFinal ?? []).slice().sort((x, y) => x.position - y.position),
    [overview],
  );
  const summary = useMemo(() => {
    if (!overview) return null;
    if (year < FIRST_CONSTRUCTORS_SEASON) return t("ctor.summary.before", locale, { first: FIRST_CONSTRUCTORS_SEASON, year });
    if (!constructorId) {
      const [first, second] = standings;
      if (!first) return null;
      return second
        ? t("ctor.summary.won", locale, {
          name: first.teamName,
          year,
          points: formatPointsValue(first.points, locale),
          gap: formatPointsValue(first.points - second.points, locale),
          second: second.teamName,
        })
        : t("ctor.summary.leads", locale, { name: first.teamName, year, points: formatPointsValue(first.points, locale) });
    }
    if (!standing) return null;
    const name = team?.teamName ?? standing.teamName;
    const winText = t(standing.wins === 1 ? "ctor.wins.one" : "ctor.wins.other", locale, { n: standing.wins });
    const finish = reliability ? t("ctor.summary.finish", locale, { pct: formatNumber(reliability.completionRate, 0, locale) }) : "";
    return t("ctor.summary.team", locale, {
      name,
      year,
      pos: standing.position,
      points: formatPointsValue(standing.points, locale),
      wins: winText,
      finish,
    });
  }, [overview, constructorId, standings, standing, team, reliability, year, locale]);

  const seasonOptions = useMemo(() => {
    const options = seasons.map((season) => ({
      value: String(season.year),
      label: t("ctor.seasonOption", locale, { year: season.year }),
      sublabel: `${season.totalRounds}R`,
    }));
    if (!seasons.some((season) => season.year === year)) {
      options.unshift({ value: String(year), label: t("ctor.seasonOption", locale, { year }), sublabel: "" });
    }
    return options;
  }, [seasons, year, locale]);

  const visible = teams.filter((entry) => entry.teamName.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const heroTeam = constructorId ? team : teams[0];
  const heroPhoto = heroTeam ? getTeamPhoto(year, heroTeam.constructorId) : null;
  const teamName = team?.teamName ?? standing?.teamName ?? t("ctor.unknown", locale);
  const leaderPoints = standings[0]?.points || 1;
  // Standings, points, wins and victories include the season's latest round, so spoiler-free mode holds them back (P06).
  const latestRound = overview ? latestResultRound(overview.races) : null;
  const { visible: latestVisible } = useRoundReveal(year, latestRound ?? 0);
  const masked = latestRound != null && !latestVisible;

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link to={`/constructors?year=${year}`} className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-white">{constructorId ? t("ctor.back", locale) : t("ctor.title", locale)}</Link>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="hidden sm:inline">{t("ctor.season", locale)}</span>
        <ReuiSelect
          ariaLabel={t("ctor.selectSeason", locale)}
          align="end"
          value={String(year)}
          onValueChange={(value) => setParams({ year: value })}
          options={seasonOptions}
          className="min-w-[104px] sm:min-w-[116px]"
        />
      </div>
    </div>
    <ConstructorHero
      photo={heroPhoto}
      color={heroTeam?.teamColor ?? "#e10600"}
      car={heroTeam && <TeamCarRender year={year} teamName={heroTeam.teamName} carImagePath={heroTeam.carImagePath} width={1280} />}
      backdrop={constructorId && !masked ? (standing ? `P${standing.position}` : String(year)) : String(year)}
      eyebrow={constructorId
        ? [t("ctor.eyebrow", locale, { year }), formatCountryName(record?.countryId, locale)].filter(Boolean).join(" · ")
        : t("ctor.eyebrow", locale, { year })}
      title={constructorId ? teamName : t("ctor.title", locale)}
      summary={masked ? null : summary}
      footer={constructorId
        ? (record === undefined || record?.history) && <AllTimeStrip name={teamName} history={record?.history ?? undefined} />
        : !masked && standings.some((row) => row.points > 0) && <PointsSplit year={year} standings={standings} colorOf={(id) => teams.find((entry) => entry.constructorId === id)?.teamColor ?? "#71717a"} />}
    />
    {loading && (
      <div role="status" aria-label={t("ctor.loading", locale)} className="space-y-4">
        <div className="h-11 max-w-md animate-pulse rounded-lg border border-border bg-card" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="aspect-video animate-pulse bg-white/[0.04]" />
              <div className="space-y-2.5 p-4 pb-6">
                <div className="h-6 w-2/3 animate-pulse rounded bg-white/[0.06]" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-white/[0.04]" />
                <div className="h-1.5 w-full animate-pulse rounded-full bg-white/[0.04]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    )}
    {error && <p role="alert" className="text-red-300">{t("ctor.loadError", locale)}</p>}
    {!loading && !error && !constructorId && <RevealGate year={year} round={latestRound}>
      <label className="block max-w-md">
        <span className="sr-only">{t("ctor.search", locale)}</span>
        <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)}
          placeholder={t("ctor.search", locale)} className="min-h-11 w-full rounded-lg border border-input bg-popover px-3 text-base text-foreground placeholder:text-zinc-400 sm:text-sm" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {visible.map((entry) => {
        const rank = overview?.constructorStandingsFinal.find((item) => item.constructorId === entry.constructorId);
        const photo = getTeamPhoto(year, entry.constructorId);
        const lineup = [...new Set((overview?.entrants ?? []).filter((item) => item.constructorId === entry.constructorId).map((item) => item.driverCode))];
        return <Link key={entry.constructorId} to={`/constructors/${encodeURIComponent(entry.constructorId)}?year=${year}`}
          className={`group overflow-hidden rounded-2xl border border-border bg-card hover:border-white/30 ${NOTCH}`}>
          <div className={`relative flex items-center justify-center overflow-hidden border-b-4 ${photo || hasLapData(year) ? "aspect-video" : "h-14"}`}
            style={{ borderColor: entry.teamColor, backgroundImage: `linear-gradient(135deg, ${entry.teamColor}55, transparent)` }}>
            {photo
              ? <img src={photo.small} alt="" loading="lazy" className="size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
              : hasLapData(year) && <div className="w-4/5"><TeamCarRender year={year} teamName={entry.teamName} carImagePath={entry.carImagePath} mark={false} /></div>}
            {rank && <span className="absolute left-3 top-2 text-4xl font-bold italic text-white [text-shadow:0_2px_8px_#000]">P{rank.position}</span>}
          </div>
          <div className="space-y-2 p-4 pb-6">
            <h2 className="text-xl font-bold text-white">{entry.teamName}</h2>
            <p className="text-sm text-muted-foreground">{rank
              ? t("ctor.card.points", locale, { points: formatPointsValue(rank.points, locale), wins: rank.wins })
              : year < FIRST_CONSTRUCTORS_SEASON
                ? t("ctor.card.noTitle", locale, { year: FIRST_CONSTRUCTORS_SEASON })
                : t("ctor.card.notInStandings", locale)}</p>
            {rank && <div className="h-1.5 rounded-full bg-white/10" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${(rank.points / leaderPoints) * 100}%`, backgroundColor: entry.teamColor }} />
            </div>}
            <p className="text-xs text-zinc-400">{lineup.join(" · ")}</p>
          </div>
        </Link>;
      })}
      </div>
      {teams.length === 0 && <p className="text-muted-foreground">{t("ctor.none", locale)}</p>}
      {teams.length > 0 && visible.length === 0 && <p className="text-muted-foreground">{t("ctor.noMatch", locale)}</p>}
      {teams.some((entry) => getTeamPhoto(year, entry.constructorId)) && <p className="text-xs text-zinc-400">{t("ctor.photo.before", locale)}<a className="underline" href="https://github.com/hearingcountry/slipstream/blob/main/NOTICE.md" target="_blank" rel="noreferrer">NOTICE.md</a>{t("ctor.photo.after", locale)}</p>}
    </RevealGate>}
    {!loading && !error && constructorId && !team && !standing && <p className="text-muted-foreground">{t("ctor.noData", locale, { year })}</p>}
    {!loading && !error && constructorId && (team || standing) && <RevealGate year={year} round={latestRound}>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold text-white">{t("ctor.drivers", locale)}</h2>
          <div className="mt-3 divide-y divide-border">
            {drivers.length ? drivers.map((driver) => <Link key={driver.driverId} to={`/drivers/${encodeURIComponent(driver.driverId)}`} className="flex items-center gap-3 py-3 hover:text-white">
              <DriverAvatar year={year} code={driver.driverCode} name={driver.fullName} teamColor={driver.teamColor} driverImagePath={driver.driverImagePath} headshotUrl={driver.headshotUrl} size="lg" />
              <span>{driver.fullName}</span><span className="ml-auto text-xs text-muted-foreground">{driver.driverCode}</span>
            </Link>) : <p className="py-3 text-sm text-muted-foreground">{t("ctor.driversNone", locale)}</p>}
          </div>
        </section>
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold text-white">{t("ctor.details", locale)}</h2>
          <dl className="mt-3 divide-y divide-border text-sm">
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">{t("ctor.finishRate", locale)}</dt><dd>{reliability ? t("ctor.finishRate.value", locale, { pct: formatNumber(reliability.completionRate, 1, locale) }) : t("ctor.unavailable", locale)}</dd></div>
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">{t("ctor.powerUnit", locale)}</dt><dd>{team?.engineManufacturer ?? t("ctor.unavailable", locale)}</dd></div>
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">{t("ctor.chassis", locale)}</dt><dd>{team?.chassisName ?? t("ctor.unavailable", locale)}</dd></div>
            {hasLapData(year) && <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">{t("ctor.pitStop", locale)}</dt><dd>{pit ? `${formatNumber(pit.fastestSec, 2, locale)}s` : t("ctor.unavailable", locale)}</dd></div>}
          </dl>
          {standing?.note && <p className="mt-2 text-sm text-muted-foreground">{standing.note}</p>}
        </section>
      </div>
      {record?.history && <TeamHistory history={record.history} teamName={teamName} color={team?.teamColor ?? "#a1a1aa"} />}
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold text-white">{t("ctor.victories", locale)}</h2>
        {wins.length ? <ul className="mt-3 divide-y divide-border">{wins.map((race) => <li key={race.round}><Link to={`/${year}/race/${race.round}`} className="flex justify-between gap-3 py-3 text-sm hover:text-white"><span>{race.shortName}</span><span className="text-muted-foreground">{race.winnerDriverName}</span></Link></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">{t("ctor.victories.none", locale)}</p>}
      </section>
    </RevealGate>}
  </div>;
}
