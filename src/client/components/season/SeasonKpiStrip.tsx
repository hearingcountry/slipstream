import type { ReactNode } from "react";
import { Link } from "react-router";
import { AlertTriangle, ArrowUpRight, Award, Flame, GitCompareArrows, Trophy, Zap } from "@/components/ui/icons";
import { Badge } from "@/components/ui/badge";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { cn } from "@/lib/utils";
import type { SeasonOverviewResponse } from "@shared/types";
import { buildConstructorAssetMap, buildDriverAssetMaps, formatShortGpName } from "./season-helpers";

const formatInteger = new Intl.NumberFormat("en-US");
const formatPoints = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

interface MetricCardProps {
  label: string;
  icon: ReactNode;
  tone: string;
  value: string;
  unit?: string;
  children?: ReactNode;
  className?: string;
}

function MetricCard({ label, icon, tone, value, unit, children, className }: MetricCardProps) {
  return (
    <div className={cn("relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card px-4 py-4 sm:px-5", className)}>
      <div className="flex items-center gap-2.5">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg border", tone)}>{icon}</span>
        <h2 className="text-sm font-medium text-zinc-200">{label}</h2>
      </div>
      <div className="relative mt-4 flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl font-semibold tracking-tight tabular-nums text-white">{value}</span>
        {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
      </div>
      <div className="relative mt-2 flex flex-1 flex-col justify-end text-xs leading-relaxed text-muted-foreground">
        {children}
      </div>
    </div>
  );
}

export function SeasonKpiStrip({
  overview,
  onSelectTab,
}: {
  overview: SeasonOverviewResponse;
  onSelectTab: (tab: "teams") => void;
}) {
  const { season, kpis, races, entrants, reliability } = overview;
  const drivers = buildDriverAssetMaps(entrants);
  const constructors = buildConstructorAssetMap(entrants);
  const completed = races.filter((race) => race.winnerDriverId != null);
  const latest = completed.at(-1);
  const isComplete = season.totalRounds > 0 && completed.length >= season.totalRounds;
  const leader = kpis.wdcLeader;
  const team = kpis.wccLeader;
  const pit = kpis.fastestPitStop;
  const poles = kpis.mostPoles;
  const driverAsset = leader ? drivers.byId.get(leader.driverId) : undefined;
  const teamAsset = team ? constructors.get(team.constructorId) : undefined;
  const tracked = races.filter((race) => race.overtakesCount != null);
  const maxOvertakes = Math.max(1, ...tracked.map((race) => race.overtakesCount ?? 0));
  const totalFinishes = reliability.reduce((sum, row) => sum + row.finished, 0);
  const totalStarts = reliability.reduce((sum, row) => sum + row.finished + row.dnf + row.dsq + row.dns, 0);
  const finishRate = totalStarts > 0 ? (100 * totalFinishes) / totalStarts : null;

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{season.year} Season Overview</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {new Set(entrants.map((entry) => entry.driverId)).size} drivers · {constructors.size} teams · {season.totalRounds} rounds
          </p>
        </div>
        <Badge variant={isComplete ? "success" : "outline"}>
          {isComplete ? "Season complete" : `${completed.length} of ${season.totalRounds} rounds complete`}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MetricCard
          label={isComplete ? "Drivers’ champion" : "Drivers’ championship leader"}
          icon={<Trophy className="size-4" />}
          tone="border-amber-400/25 bg-amber-400/10 text-amber-300"
          value={leader ? formatPoints.format(leader.points) : "—"}
          unit={leader ? "points" : undefined}
        >
          {leader ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link to={`/drivers/${leader.driverId}`} className="inline-flex items-center gap-2 rounded-md font-medium text-white hover:underline">
                <DriverAvatar year={season.year} code={leader.code} name={leader.name} teamColor={leader.teamColor}
                  driverImagePath={driverAsset?.driverImagePath} headshotUrl={driverAsset?.headshotUrl} size="sm" />
                <span>{leader.name}</span>
                <ArrowUpRight className="size-3" />
              </Link>
              <span>{leader.teamName} · {leader.wins} wins</span>
            </div>
          ) : <span>Standings pending</span>}
        </MetricCard>
        <MetricCard
          label={isComplete ? "Constructors’ champion" : "Constructors’ championship leader"}
          icon={<Award className="size-4" />}
          tone="border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
          value={team ? formatPoints.format(team.points) : "—"}
          unit={team ? "points" : undefined}
        >
          {team ? (
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
              <div>
                <button type="button" onClick={() => onSelectTab("teams")} className="inline-flex items-center gap-1 rounded-md font-medium text-white hover:underline">
                  <span>{team.name}</span><ArrowUpRight className="size-3" />
                </button>
                <p>{team.wins} wins{teamAsset?.engineManufacturer ? ` · ${teamAsset.engineManufacturer}` : ""}</p>
              </div>
              {teamAsset?.carImagePath && (
                <TeamCarRender year={season.year} teamName={team.name} carImagePath={teamAsset.carImagePath} className="h-8 w-28 object-contain" />
              )}
            </div>
          ) : <span>Standings pending</span>}
        </MetricCard>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard label="Most poles" icon={<Zap className="size-4" />} tone="border-violet-400/25 bg-violet-400/10 text-violet-300"
          value={poles ? formatInteger.format(poles.poles) : "—"}>
          {poles ? <Link className="w-fit rounded-md hover:text-white hover:underline" to={`/drivers/${poles.driverId}`}>{poles.name}</Link> : "No qualifying data"}
        </MetricCard>
        <MetricCard label="Fastest DHL stop" icon={<Flame className="size-4" />} tone="border-orange-400/25 bg-orange-400/10 text-orange-300"
          value={pit ? `${pit.durationSec.toFixed(2)}s` : "—"}>
          {pit ? <Link className="w-fit rounded-md hover:text-white hover:underline" to={`/${season.year}/race/${pit.round}`}>{pit.driverSurname} · {pit.teamName}</Link> : "No DHL timing"}
        </MetricCard>
        <MetricCard label="Overtakes" icon={<GitCompareArrows className="size-4" />} tone="border-sky-400/25 bg-sky-400/10 text-sky-300"
          value={tracked.length ? formatInteger.format(kpis.totalOvertakes) : "—"}>
          <span>{tracked.length ? `${tracked.length} tracked rounds` : "No overtake data"}</span>
          {tracked.length > 0 && (
            <div className="mt-2 flex h-6 items-end gap-0.5" aria-hidden="true">
              {races.map((race) => {
                const count = race.overtakesCount;
                return <div key={race.round} title={`Round ${race.round}: ${count ?? "untracked"}`}
                  className={cn("flex-1 rounded-t-sm", count == null ? "bg-white/10" : "bg-sky-400/70")}
                  style={{ height: `${Math.max(8, ((count ?? 0) / maxOvertakes) * 100)}%` }} />;
              })}
            </div>
          )}
        </MetricCard>
        <MetricCard label="Retirements" icon={<AlertTriangle className="size-4" />} tone="border-red-400/25 bg-red-400/10 text-red-300"
          value={completed.length ? formatInteger.format(kpis.totalDnfs) : "—"}>
          <span>{finishRate == null ? "No finish data" : `${finishRate.toFixed(1)}% classified finishes`}</span>
          {finishRate != null && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <div className="h-full rounded-full bg-emerald-400/75" style={{ width: `${finishRate}%` }} />
            </div>
          )}
        </MetricCard>
      </div>

      {latest && (
        <Link to={`/${season.year}/race/${latest.round}`}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm hover:border-white/25">
          <span><span className="mr-2 text-muted-foreground">Latest result</span>{formatShortGpName(latest.shortName)}</span>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">Round {latest.round}<ArrowUpRight className="size-4" /></span>
        </Link>
      )}
    </section>
  );
}
