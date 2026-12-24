import type { ConstructorHistory } from "../../src/shared/types.ts";
import type { F1dbConstructor } from "./f1db.ts";

export interface F1dbSeasonConstructor {
  year: number;
  constructorId: string;
  positionNumber: number | null;
  totalPoints: number;
  totalRaceWins: number;
}

export interface F1dbConstructorChronology {
  parentConstructorId: string;
  positionDisplayOrder: number;
  constructorId: string;
  yearFrom: number;
  yearTo: number | null;
}

/**
 * Totals count only the team under this name, as F1DB does. Seasons follow the whole lineage,
 * so Alpine's chart starts with Toleman in 1981.
 */
export function buildConstructorHistory(
  team: F1dbConstructor,
  allSeasons: readonly F1dbSeasonConstructor[],
  chronology: readonly F1dbConstructorChronology[],
  nameById: ReadonlyMap<string, string>,
): ConstructorHistory {
  const nameOf = (id: string) => nameById.get(id) ?? id;
  const lineage = chronology
    .filter((entry) => entry.parentConstructorId === team.id)
    .sort((a, b) => a.positionDisplayOrder - b.positionDisplayOrder)
    .map(({ constructorId, yearFrom, yearTo }) => ({ constructorId, name: nameOf(constructorId), yearFrom, yearTo }));

  const own = allSeasons.filter((season) => season.constructorId === team.id);
  const seasons = (lineage.length === 0
    ? own
    : allSeasons.filter((season) =>
        lineage.some((entry) =>
          entry.constructorId === season.constructorId &&
          season.year >= entry.yearFrom &&
          season.year <= (entry.yearTo ?? Number.POSITIVE_INFINITY)))
  )
    .map((season) => ({
      year: season.year,
      constructorId: season.constructorId,
      name: nameOf(season.constructorId),
      position: season.positionNumber,
      points: season.totalPoints,
      wins: season.totalRaceWins,
    }))
    .sort((a, b) => a.year - b.year);

  return {
    totals: {
      championships: team.totalChampionshipWins,
      wins: team.totalRaceWins,
      podiums: team.totalPodiums,
      poles: team.totalPolePositions,
      starts: team.totalRaceStarts,
    },
    firstYear: own.length > 0 ? Math.min(...own.map((season) => season.year)) : null,
    lineage,
    seasons,
  };
}
