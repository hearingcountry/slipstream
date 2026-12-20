import { Link } from "react-router";
import { Activity, ArrowRight, Flag } from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";
import { getTextSafeConstructorColor } from "@shared/f1-constants";
import { cn } from "@/lib/utils";
import type { SeasonOverviewResponse } from "@shared/types";
import { formatShortGpName } from "./season-helpers";

interface PodiumEntry {
  position: number;
  driverId: string;
  code: string;
  name: string;
  teamName: string;
  color: string;
  grid: number | null;
}

/**
 * "Latest race in 60 seconds": a beginner entry point. Every sentence is built
 * from numbers already present on the season overview, so nothing is invented.
 */
export function LatestRaceInSixty({ overview }: { overview: SeasonOverviewResponse }) {
  const { season, races, resultsMatrix, driverStandingsFinal, kpis } = overview;
  const completed = races.filter((race) => race.winnerDriverId != null);
  const race = completed.at(-1);
  if (!race) return null;

  const teamByDriver = new Map(driverStandingsFinal.map((row) => [row.driverId, row.teamName]));
  const podium: PodiumEntry[] = resultsMatrix
    .map((driver) => ({ driver, result: driver.rounds[race.round] }))
    .filter((row) => row.result?.positionNumber != null && (row.result.positionNumber as number) <= 3)
    .sort((a, b) => (a.result.positionNumber as number) - (b.result.positionNumber as number))
    .map(({ driver, result }) => ({
      position: result.positionNumber as number,
      driverId: driver.driverId,
      code: driver.driverCode,
      name: driver.driverName,
      teamName: teamByDriver.get(driver.driverId) ?? "",
      color: driver.teamColor,
      grid: result.gridPosition,
    }));

  const winner = podium[0];
  const gpName = formatShortGpName(race.shortName);
  const poleName = race.poleDriverCode
    ? resultsMatrix.find((driver) => driver.driverCode === race.poleDriverCode)?.driverName ?? race.poleDriverCode
    : null;
  const flName = race.fastestLapDriverCode
    ? resultsMatrix.find((driver) => driver.driverCode === race.fastestLapDriverCode)?.driverName ?? race.fastestLapDriverCode
    : null;

  const sentences: string[] = [];
  const winnerName = winner?.name ?? race.winnerDriverName;
  if (winnerName) {
    const grid = winner?.grid;
    const team = winner?.teamName ? ` for ${winner.teamName}` : "";
    sentences.push(
      `${winnerName} won the ${gpName}${team}${grid != null && grid > 0 ? `, starting from P${grid}` : ""}.`,
    );
  }
  if (poleName && poleName !== winnerName) sentences.push(`${poleName} took pole position.`);
  else if (poleName && poleName === winnerName) sentences.push("They also took pole, so it was a lights-to-flag weekend.");
  if (flName) sentences.push(`${flName} set the fastest lap${race.fastestLapTime ? ` (${race.fastestLapTime})` : ""}.`);

  const stats: Array<{ label: string; value: string }> = [];
  if (race.overtakesCount != null) stats.push({ label: "Overtakes", value: String(race.overtakesCount) });
  if (race.laps != null) stats.push({ label: "Laps", value: String(race.laps) });
  if (kpis.fastestPitStop && kpis.fastestPitStop.round === race.round) {
    stats.push({ label: "Fastest pit stop", value: `${kpis.fastestPitStop.durationSec.toFixed(2)}s` });
  }

  const medal = ["bg-amber-400", "bg-slate-300", "bg-orange-400"];

  return (
    <section aria-labelledby="latest-60-title" className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="latest-60-title" className="text-lg font-semibold text-white">
          Latest race in 60 seconds
        </h2>
        <p className="text-sm text-zinc-400">
          Round {race.round} · {gpName}
        </p>
      </div>

      {podium.length > 0 && (
        <ol className="mt-4 grid gap-2 sm:grid-cols-3" aria-label="Podium">
          {podium.map((entry) => (
            <li key={entry.driverId}>
              <Link
                to={`/drivers/${entry.driverId}`}
                className="flex min-h-14 items-center gap-3 rounded-lg border border-border bg-surface-sunken px-3 py-2 transition-colors hover:border-white/25"
              >
                <span
                  className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold text-black", medal[entry.position - 1])}
                  aria-label={`Position ${entry.position}`}
                >
                  {entry.position}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold" style={{ color: getTextSafeConstructorColor(entry.color) }}>
                    {entry.name}
                  </span>
                  <span className="block truncate text-sm text-zinc-400">{entry.teamName}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      {sentences.length > 0 && <p className="mt-4 max-w-3xl text-base leading-snug text-zinc-200">{sentences.join(" ")}</p>}

      {stats.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt className="text-sm text-zinc-400">{stat.label}</dt>
              <dd className="text-xl font-semibold tabular-nums text-white">{stat.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-4 flex flex-wrap gap-2.5">
        <Link
          to={`/${season.year}/race/${race.round}/telemetry?session=Race`}
          className={cn(buttonVariants({ variant: "default" }), "min-h-11 gap-2")}
        >
          <Activity aria-hidden="true" className="size-4" />
          See how the race was won
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
        <Link
          to={`/${season.year}/race/${race.round}?session=Race`}
          className={cn(buttonVariants({ variant: "secondary" }), "min-h-11 gap-2")}
        >
          <Flag aria-hidden="true" className="size-4" />
          Full race weekend
        </Link>
      </div>
    </section>
  );
}
