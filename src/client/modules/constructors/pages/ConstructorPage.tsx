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
import { formatCountryName } from "@/modules/compare";
import { AllTimeStrip } from "../components/AllTimeStrip";
import { ConstructorHero, NOTCH } from "../components/ConstructorHero";
import { PointsSplit } from "../components/PointsSplit";
import { TeamHistory } from "../components/TeamHistory";

export default function ConstructorPage() {
  const { constructorId } = useParams();
  const [params, setParams] = useSearchParams();
  const selectedSeason = useSlipstreamStore((state) => state.selectedSeason);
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
    if (year < FIRST_CONSTRUCTORS_SEASON) return `The constructors’ championship started in ${FIRST_CONSTRUCTORS_SEASON}. In ${year} only drivers could win a title.`;
    if (!constructorId) {
      const [first, second] = standings;
      if (!first) return null;
      return second
        ? `${first.teamName} won the ${year} constructors’ championship with ${first.points} points, ${first.points - second.points} ahead of ${second.teamName}.`
        : `${first.teamName} leads the ${year} constructors’ championship with ${first.points} points.`;
    }
    if (!standing) return null;
    const name = team?.teamName ?? standing.teamName;
    const winText = standing.wins === 1 ? "1 win" : `${standing.wins} wins`;
    const finish = reliability ? `, and its cars finished ${reliability.completionRate.toFixed(0)}% of the races they started` : "";
    return `${name} finished ${year} in position ${standing.position} with ${standing.points} points and ${winText}${finish}.`;
  }, [overview, constructorId, standings, standing, team, reliability, year]);

  const seasonOptions = useMemo(() => {
    const options = seasons.map((season) => ({
      value: String(season.year),
      label: `${season.year} Season`,
      sublabel: `${season.totalRounds}R`,
    }));
    if (!seasons.some((season) => season.year === year)) {
      options.unshift({ value: String(year), label: `${year} Season`, sublabel: "" });
    }
    return options;
  }, [seasons, year]);

  const visible = teams.filter((entry) => entry.teamName.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const heroTeam = constructorId ? team : teams[0];
  const heroPhoto = heroTeam ? getTeamPhoto(year, heroTeam.constructorId) : null;
  const teamName = team?.teamName ?? standing?.teamName ?? "Constructor";
  const leaderPoints = standings[0]?.points || 1;
  // Standings, points, wins and victories include the season's latest round, so spoiler-free mode holds them back (P06).
  const latestRound = overview ? latestResultRound(overview.races) : null;
  const { visible: latestVisible } = useRoundReveal(year, latestRound ?? 0);
  const masked = latestRound != null && !latestVisible;

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link to={`/constructors?year=${year}`} className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-white">{constructorId ? "← All constructors" : "Constructors"}</Link>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="hidden sm:inline">Season</span>
        <ReuiSelect
          ariaLabel="Select season"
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
        ? [`${year} championship`, formatCountryName(record?.countryId)].filter(Boolean).join(" · ")
        : `${year} championship`}
      title={constructorId ? teamName : "Constructors"}
      summary={masked ? null : summary}
      footer={constructorId
        ? (record === undefined || record?.history) && <AllTimeStrip name={teamName} history={record?.history ?? undefined} />
        : !masked && standings.some((row) => row.points > 0) && <PointsSplit year={year} standings={standings} colorOf={(id) => teams.find((entry) => entry.constructorId === id)?.teamColor ?? "#71717a"} />}
    />
    {loading && <p role="status" className="text-muted-foreground">Loading constructors…</p>}
    {error && <p role="alert" className="text-red-300">Could not load this season. Reload the page to try again.</p>}
    {!loading && !error && !constructorId && <RevealGate year={year} round={latestRound}>
      <label className="block max-w-md">
        <span className="sr-only">Search constructors</span>
        <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)}
          placeholder="Search constructors" className="min-h-11 w-full rounded-lg border border-input bg-popover px-3 text-sm text-foreground placeholder:text-zinc-400" />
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
            <p className="text-sm text-muted-foreground">{rank ? `${rank.points} points · ${rank.wins} wins` : year < FIRST_CONSTRUCTORS_SEASON ? `No constructors’ title before ${FIRST_CONSTRUCTORS_SEASON}` : "Not in the final standings"}</p>
            {rank && <div className="h-1.5 rounded-full bg-white/10" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${(rank.points / leaderPoints) * 100}%`, backgroundColor: entry.teamColor }} />
            </div>}
            <p className="text-xs text-zinc-400">{lineup.join(" · ")}</p>
          </div>
        </Link>;
      })}
      </div>
      {teams.length === 0 && <p className="text-muted-foreground">No constructors available for this season.</p>}
      {teams.length > 0 && visible.length === 0 && <p className="text-muted-foreground">No constructors match your search.</p>}
      {teams.some((entry) => getTeamPhoto(year, entry.constructorId)) && <p className="text-xs text-zinc-400">Team photos from Wikimedia Commons, cropped. Credits are on each team page and in <a className="underline" href="https://github.com/hearingcountry/slipstream/blob/main/NOTICE.md" target="_blank" rel="noreferrer">NOTICE.md</a>.</p>}
    </RevealGate>}
    {!loading && !error && constructorId && !team && !standing && <p className="text-muted-foreground">This constructor has no data for {year}. Choose another season.</p>}
    {!loading && !error && constructorId && (team || standing) && <RevealGate year={year} round={latestRound}>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold text-white">Drivers</h2>
          <div className="mt-3 divide-y divide-border">
            {drivers.length ? drivers.map((driver) => <Link key={driver.driverId} to={`/drivers/${encodeURIComponent(driver.driverId)}`} className="flex items-center gap-3 py-3 hover:text-white">
              <DriverAvatar year={year} code={driver.driverCode} name={driver.fullName} teamColor={driver.teamColor} driverImagePath={driver.driverImagePath} headshotUrl={driver.headshotUrl} size="lg" />
              <span>{driver.fullName}</span><span className="ml-auto text-xs text-muted-foreground">{driver.driverCode}</span>
            </Link>) : <p className="py-3 text-sm text-muted-foreground">Driver data unavailable.</p>}
          </div>
        </section>
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold text-white">Season details</h2>
          <dl className="mt-3 divide-y divide-border text-sm">
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">Finish rate</dt><dd>{reliability ? `${reliability.completionRate.toFixed(1)}% of races started` : "Unavailable"}</dd></div>
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">Power unit</dt><dd>{team?.engineManufacturer ?? "Unavailable"}</dd></div>
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">Chassis</dt><dd>{team?.chassisName ?? "Unavailable"}</dd></div>
            {hasLapData(year) && <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">Fastest DHL pit stop</dt><dd>{pit ? `${pit.fastestSec.toFixed(2)}s` : "Unavailable"}</dd></div>}
          </dl>
          {standing?.note && <p className="mt-2 text-sm text-muted-foreground">{standing.note}</p>}
        </section>
      </div>
      {record?.history && <TeamHistory history={record.history} teamName={teamName} color={team?.teamColor ?? "#a1a1aa"} />}
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold text-white">Grand Prix victories</h2>
        {wins.length ? <ul className="mt-3 divide-y divide-border">{wins.map((race) => <li key={race.round}><Link to={`/${year}/race/${race.round}`} className="flex justify-between gap-3 py-3 text-sm hover:text-white"><span>{race.shortName}</span><span className="text-muted-foreground">{race.winnerDriverName}</span></Link></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">No Grand Prix victories recorded this season.</p>}
      </section>
    </RevealGate>}
  </div>;
}
