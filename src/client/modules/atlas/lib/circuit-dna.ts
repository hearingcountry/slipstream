import type { CircuitEraPolePoint } from "@shared/types";

/**
 * Circuit DNA: a summary across every season a venue has hosted. It only reads
 * the atlas payload (pole laps, overtakes, FIA pit stops, venue altitude). A
 * category without rows is left out and listed in `missing`. Missing values
 * are never filled with zero.
 */

/** Not stored per race, so the atlas payload cannot answer these yet. */
export const CIRCUIT_DNA_MISSING = [
  "Top speed",
  "Braking",
  "Corner types",
  "Elevation change along the lap",
  "Weather",
] as const;

export type CircuitDnaId = "pole" | "overtakes" | "pitLane" | "elevation";

export interface CircuitDnaRow {
  id: CircuitDnaId;
  /** pole: median pole lap (s); overtakes: median per race; pitLane: median of race means (s); elevation: metres. */
  headline: number;
  /** overtakes: most in one race; pitLane: total stops; pole and elevation: null. */
  detail: number | null;
  /** First and last season with data. Null for the fixed venue altitude. */
  firstSeason: number | null;
  lastSeason: number | null;
  /** Races behind the row. Elevation counts the one venue record. */
  sample: number;
}

export interface CircuitDna {
  rows: CircuitDnaRow[];
  missing: readonly string[];
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const positive = (n: number | null | undefined): n is number =>
  n != null && Number.isFinite(n) && n > 0;

function seasonRange(points: CircuitEraPolePoint[]) {
  const years = points.map((p) => p.year);
  return { firstSeason: Math.min(...years), lastSeason: Math.max(...years) };
}

export function buildCircuitDna(
  points: CircuitEraPolePoint[],
  altitudeM: number | null,
): CircuitDna {
  const rows: CircuitDnaRow[] = [];

  // Median, not fastest: alternate layouts (e.g. Sakhir outer track 2020, 53.377 s) would set the minimum.
  const poles = points.filter((p) => positive(p.poleMillis));
  if (poles.length > 0) {
    rows.push({
      id: "pole",
      headline: median(poles.map((p) => p.poleMillis! / 1000))!,
      detail: null,
      ...seasonRange(poles),
      sample: poles.length,
    });
  }

  const overtakes = points.filter((p) => p.overtakesCount != null && Number.isFinite(p.overtakesCount));
  if (overtakes.length > 0) {
    const counts = overtakes.map((p) => p.overtakesCount!);
    rows.push({
      id: "overtakes",
      headline: median(counts)!,
      detail: Math.max(...counts),
      ...seasonRange(overtakes),
      sample: overtakes.length,
    });
  }

  const pitRaces = points.filter((p) => positive(p.pitStopCount) && positive(p.pitLaneAvgSec));
  if (pitRaces.length > 0) {
    rows.push({
      id: "pitLane",
      headline: median(pitRaces.map((p) => p.pitLaneAvgSec!))!,
      detail: pitRaces.reduce((sum, p) => sum + p.pitStopCount!, 0),
      ...seasonRange(pitRaces),
      sample: pitRaces.length,
    });
  }

  if (altitudeM != null && Number.isFinite(altitudeM)) {
    rows.push({
      id: "elevation",
      headline: altitudeM,
      detail: null,
      firstSeason: null,
      lastSeason: null,
      sample: 1,
    });
  }

  return { rows, missing: CIRCUIT_DNA_MISSING };
}
