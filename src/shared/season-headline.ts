import type { SeasonOverviewResponse } from "./types";

const formatPoints = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** Heading text shared by the React header and the Worker's static first paint, so both match. */
export function seasonHeadline({ season, races, entrants, kpis, driverStandingsFinal }: SeasonOverviewResponse) {
  const completed = races.filter((race) => race.winnerDriverId != null);
  const isComplete = season.totalRounds > 0 && completed.length >= season.totalRounds;
  const leader = kpis.wdcLeader;
  const team = kpis.wccLeader;
  const runnerUp = driverStandingsFinal.slice().sort((x, y) => x.position - y.position)[1];
  return {
    completed,
    isComplete,
    title: `${season.year} Season Overview`,
    meta: `${new Set(entrants.map((e) => e.driverId)).size} drivers · ${new Set(entrants.map((e) => e.constructorId)).size} teams · ${season.totalRounds} rounds`,
    summary:
      leader && runnerUp
        ? `${leader.name} ${isComplete ? "won" : "leads"} the ${season.year} title with ${formatPoints.format(leader.points)} points, ${formatPoints.format(leader.points - runnerUp.points)} clear of ${runnerUp.driverName}.${team ? ` ${team.name} ${isComplete ? "took" : "lead"} the constructors’ championship.` : ""}`
        : null,
  };
}
