import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { api } from "@/lib/api";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { SeasonOverviewResponse, SeasonSummary } from "@shared/types";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { getTeamPhoto } from "@/lib/team-photos";
import { ReuiSelect } from "@/components/ui/select";

// Cut bottom-right corner; dropped on keyboard focus so the outline stays visible.
const NOTCH = "[clip-path:polygon(0_0,100%_0,100%_calc(100%-28px),calc(100%-28px)_100%,0_100%)] focus-visible:[clip-path:none]";

type TeamPhoto = NonNullable<ReturnType<typeof getTeamPhoto>>;

function PhotoCredit({ photo }: { photo: TeamPhoto }) {
  return (
    <p className="text-[11px] text-zinc-400">
      Photo: <a href={photo.source} target="_blank" rel="noreferrer" className="underline">{photo.author}, {photo.license}</a>, cropped
    </p>
  );
}

function Hero({ photo, color, car, children }: { photo: TeamPhoto | null; color: string; car: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`relative flex flex-col overflow-hidden rounded-2xl bg-surface-raised sm:min-h-[420px] sm:justify-end ${NOTCH}`}
      style={{ backgroundImage: `linear-gradient(120deg, ${color}55, transparent 60%)` }}>
      {photo
        ? <img src={photo.large} srcSet={`${photo.small} 640w, ${photo.large} 1280w`} sizes="100vw" alt="" className="aspect-video w-full object-cover sm:absolute sm:inset-0 sm:aspect-auto sm:h-full" />
        : <div className="px-5 pt-5 sm:absolute sm:right-4 sm:top-6 sm:w-2/3 sm:max-w-xl sm:p-0">{car}</div>}
      <div className="absolute inset-0 hidden bg-gradient-to-t from-black via-black/60 to-transparent sm:block" />
      <div className="relative w-full border-b-4 p-5 sm:p-8" style={{ borderColor: color }}>{children}</div>
    </section>
  );
}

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
  const team = teams.find((entry) => entry.constructorId === constructorId);  const standing = overview?.constructorStandingsFinal.find((entry) => entry.constructorId === constructorId);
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
  const leaderPoints = standings[0]?.points || 1;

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
    <Hero photo={heroPhoto} color={heroTeam?.teamColor ?? "#e10600"}
      car={heroTeam && <TeamCarRender year={year} teamName={heroTeam.teamName} carImagePath={heroTeam.carImagePath} />}>
      <p className="text-sm font-medium text-zinc-300">{year} championship</p>
      <h1 className="mt-1 text-4xl font-bold tracking-tight text-white sm:text-6xl">{constructorId ? (team?.teamName ?? standing?.teamName ?? "Constructor") : "Constructors"}</h1>
      {summary && <p className="mt-3 max-w-2xl text-base leading-snug text-zinc-100 sm:text-lg">{summary}</p>}
      {heroPhoto && <div className="mt-3"><PhotoCredit photo={heroPhoto} /></div>}
    </Hero>
    {loading && <p role="status" className="text-muted-foreground">Loading constructors…</p>}
    {error && <p role="alert" className="text-red-300">Could not load this season. Reload the page to try again.</p>}
    {!loading && !error && !constructorId && <>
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
          <div className="relative flex aspect-video items-center justify-center overflow-hidden border-b-4"
            style={{ borderColor: entry.teamColor, backgroundImage: `linear-gradient(135deg, ${entry.teamColor}55, transparent)` }}>
            {photo
              ? <img src={photo.small} alt="" loading="lazy" className="size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
              : <div className="w-4/5"><TeamCarRender year={year} teamName={entry.teamName} carImagePath={entry.carImagePath} mark={false} /></div>}
            {rank && <span className="absolute left-3 top-2 text-4xl font-bold italic text-white [text-shadow:0_2px_8px_#000]">P{rank.position}</span>}
          </div>
          <div className="space-y-2 p-4 pb-6">
            <h2 className="text-xl font-bold text-white">{entry.teamName}</h2>
            <p className="text-sm text-muted-foreground">{rank ? `${rank.points} points · ${rank.wins} wins` : "Standings unavailable"}</p>
            <div className="h-1.5 rounded-full bg-white/10" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${((rank?.points ?? 0) / leaderPoints) * 100}%`, backgroundColor: entry.teamColor }} />
            </div>
            <p className="text-xs text-zinc-400">{lineup.join(" · ")}</p>
          </div>
        </Link>;
      })}
      </div>
      {teams.length === 0 && <p className="text-muted-foreground">No constructors available for this season.</p>}
      {teams.length > 0 && visible.length === 0 && <p className="text-muted-foreground">No constructors match your search.</p>}
      {year === 2026 && <p className="text-[11px] text-zinc-400">Team photos from Wikimedia Commons, cropped. Credits are on each team page and in <a className="underline" href="https://github.com/hearingcountry/slipstream/blob/main/NOTICE.md" target="_blank" rel="noreferrer">NOTICE.md</a>.</p>}
    </>}
    {!loading && !error && constructorId && !team && !standing && <p className="text-muted-foreground">This constructor has no data for {year}. Choose another season.</p>}
    {!loading && !error && constructorId && (team || standing) && <>
      <section aria-label="Championship statistics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Position", standing ? `P${standing.position}` : "—"], ["Points", standing?.points ?? "—"], ["Wins", standing?.wins ?? "—"], ["Finish rate", reliability ? `${reliability.completionRate.toFixed(1)}%` : "—"]].map(([label,value]) =>
          <div key={label} className="rounded-xl border border-border border-t-4 bg-card p-4" style={{ borderTopColor: team?.teamColor }}><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-4xl font-bold text-white">{value}</p></div>)}
      </section>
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
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">Power unit</dt><dd>{team?.engineManufacturer ?? "Unavailable"}</dd></div>
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">Chassis</dt><dd>{team?.chassisName ?? "Unavailable"}</dd></div>
            <div className="flex justify-between gap-3 py-3"><dt className="text-muted-foreground">Fastest DHL pit stop</dt><dd>{pit ? `${pit.fastestSec.toFixed(2)}s` : "Unavailable"}</dd></div>
          </dl>
        </section>
      </div>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold text-white">Grand Prix victories</h2>
        {wins.length ? <ul className="mt-3 divide-y divide-border">{wins.map((race) => <li key={race.round}><Link to={`/${year}/race/${race.round}`} className="flex justify-between gap-3 py-3 text-sm hover:text-white"><span>{race.shortName}</span><span className="text-muted-foreground">{race.winnerDriverName}</span></Link></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">No Grand Prix victories recorded this season.</p>}
      </section>
    </>}
  </div>;
}
