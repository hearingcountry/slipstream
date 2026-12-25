/** The followed driver's latest race and the card values (pure; no React). Every value comes from the season overview. */
import type { SeasonOverviewResponse } from "@shared/types";

export type FollowedMissingItem = "radio" | "laps" | "teammate" | "standing";

export interface FollowedDriverCard {
  round: number;
  raceName: string;
  driverCode: string;
  driverName: string;
  teamColor: string;
  /** Classified position, or null when the car did not finish (positionText then says why, e.g. "R"). */
  finishPosition: number | null;
  finishText: string;
  /** Null for pit-lane starts (grid 0) and missing grids. */
  gridPosition: number | null;
  pointsGained: number;
  pointsTotal: number | null;
  /** Places gained (+) or lost (-) in the championship versus the round before; null when not known. */
  championship: { position: number; placesGained: number | null } | null;
  teammate: { code: string; name: string; finishPosition: number | null; finishText: string; points: number } | null;
  hasRadio: boolean;
  hasLaps: boolean;
  /** Items the data does not have for this race. Shown as "not in the data", never invented. */
  missing: FollowedMissingItem[];
}

type Overview = Pick<SeasonOverviewResponse, "races" | "resultsMatrix" | "driverProgression">;

/**
 * Card for `driverId` at their latest race in the season. Null when the driver has no race result
 * in that season (the card then says so). Teammate = the other entry of the same constructor.
 */
export function buildFollowedDriverCard(overview: Overview, driverId: string): FollowedDriverCard | null {
  const driver = overview.resultsMatrix.find((d) => d.driverId === driverId);
  if (!driver) return null;
  const races = new Map(overview.races.map((r) => [r.round, r]));
  const round = Object.keys(driver.rounds)
    .map(Number)
    .filter((r) => races.has(r))
    .sort((a, b) => b - a)[0];
  if (round === undefined) return null;
  const race = races.get(round)!;
  const result = driver.rounds[round]!;

  const standingAt = (r: number) => overview.driverProgression.find((p) => p.driverId === driverId && p.round === r) ?? null;
  const now = standingAt(round);
  const before = standingAt(round - 1);

  const mate = overview.resultsMatrix.find(
    (d) => d.constructorId === driver.constructorId && d.driverId !== driverId && d.rounds[round] != null,
  );
  const mateResult = mate?.rounds[round];
  const teammate = mate && mateResult
    ? {
        code: mate.driverCode,
        name: mate.driverName,
        finishPosition: mateResult.positionNumber,
        finishText: mateResult.positionText,
        points: mateResult.points,
      }
    : null;

  const hasRadio = race.tiRaceData?.teamRadio === true;
  const hasLaps = race.tiRaceData?.lapTiming === true;
  const missing: FollowedMissingItem[] = [];
  if (!hasRadio) missing.push("radio");
  if (!hasLaps) missing.push("laps");
  if (!teammate) missing.push("teammate");
  if (!now) missing.push("standing");

  return {
    round,
    raceName: race.shortName,
    driverCode: driver.driverCode,
    driverName: driver.driverName,
    teamColor: driver.teamColor,
    finishPosition: result.positionNumber,
    finishText: result.positionText,
    gridPosition: result.gridPosition != null && result.gridPosition > 0 ? result.gridPosition : null,
    pointsGained: result.points,
    pointsTotal: now?.points ?? null,
    championship: now
      ? { position: now.position, placesGained: before ? before.position - now.position : null }
      : null,
    teammate,
    hasRadio,
    hasLaps,
    missing,
  };
}
