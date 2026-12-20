import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { api } from "@/lib/api";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { SeasonOverviewResponse, SeasonSummary } from "@shared/types";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { ReuiSelect } from "@/components/ui/select";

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

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <Link to={`/constructors?year=${year}`} className="text-sm text-muted-foreground hover:text-white">Constructors</Link>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">{constructorId ? (team?.teamName ?? standing?.teamName ?? "Constructor") : "Constructors"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{year} championship</p>
        {summary && <p className="mt-3 max-w-2xl text-base leading-snug text-zinc-200">{summary}</p>}
      </div>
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
    {loading && <p role="status" className="text-muted-foreground">Loading constructors…</p>}
    {error && <p role="alert" className="text-red-300">Could not load this season. Reload the page to try again.</p>}
    {!loading && !error && !constructorId && <>
      <label className="block max-w-md">
        <span className="sr-only">Search constructors</span>
        <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)}
          placeholder="Search constructors" className="min-h-11 w-full rounded-lg border border-input bg-popover px-3 text-sm text-foreground placeholder:text-zinc-400" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {teams.filter((entry) => entry.teamName.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())).map((entry) => {
        const rank = overview?.constructorStandingsFinal.find((item) => item.constructorId === entry.constructorId);
        return <Link key={entry.constructorId} to={`/constructors/${encodeURIComponent(entry.constructorId)}?year=${year}`}
          className="rounded-xl border border-border bg-card p-4 hover:border-white/30">
          <span className="mb-3 block h-1 w-10 rounded-full" style={{ backgroundColor: entry.teamColor }} />
          <h2 className="font-semibold text-white">{entry.teamName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{rank ? `P${rank.position} · ${rank.points} points · ${rank.wins} wins` : "Standings unavailable"}</p>
        </Link>;
      })}
      </div>
      {teams.length === 0 && <p className="text-muted-foreground">No constructors available for this season.</p>}
      {teams.length > 0 && !teams.some((entry) => entry.teamName.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())) && <p className="text-muted-foreground">No constructors match your search.</p>}
    </>}
    {!loading && !error && constructorId && !team && !standing && <p className="text-muted-foreground">This constructor has no data for {year}. Choose another season.</p>}
    {!loading && !error && constructorId && (team || standing) && <>
      <section aria-label="Championship statistics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Position", standing ? `P${standing.position}` : "—"], ["Points", standing?.points ?? "—"], ["Wins", standing?.wins ?? "—"], ["Finish rate", reliability ? `${reliability.completionRate.toFixed(1)}%` : "—"]].map(([label,value]) =>
          <div key={label} className="rounded-xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold text-white">{value}</p></div>)}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold text-white">Drivers</h2>
          <div className="mt-3 divide-y divide-border">
            {drivers.length ? drivers.map((driver) => <Link key={driver.driverId} to={`/drivers/${encodeURIComponent(driver.driverId)}`} className="flex items-center gap-3 py-3 hover:text-white">
              <DriverAvatar year={year} code={driver.driverCode} name={driver.fullName} teamColor={driver.teamColor} driverImagePath={driver.driverImagePath} headshotUrl={driver.headshotUrl} size="sm" />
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
