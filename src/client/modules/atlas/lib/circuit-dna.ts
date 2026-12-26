import type { CircuitEraPolePoint } from "@shared/types";
import type { LapSample, LapSampleRace } from "./circuit-dna-lap";

/**
 * Circuit DNA: a summary across the seasons a venue has hosted. Database rows (pole laps, overtakes,
 * FIA pit stops, venue altitude) cover every season; lap rows (speed trap, braking, corner map, lap
 * height, weather) come from the latest qualifying sessions, see circuit-dna-lap. A category without
 * values is listed in `gaps` with the reason and is never filled with zero.
 */

export type CircuitDnaId =
  | "pole"
  | "topSpeed"
  | "braking"
  | "corners"
  | "lapElevation"
  | "elevation"
  | "overtakes"
  | "pitLane"
  | "weather";

/** Display order. */
export const CIRCUIT_DNA_ORDER: readonly CircuitDnaId[] = [
  "pole",
  "topSpeed",
  "braking",
  "corners",
  "lapElevation",
  "elevation",
  "overtakes",
  "pitLane",
  "weather",
];

export interface CircuitDnaRow {
  id: CircuitDnaId;
  /**
   * pole: median pole lap (s); topSpeed: median of each race's top reading (km/h); braking: median heavy zones per lap;
   * corners: corner sections on the map; lapElevation: median height range of one lap (m); elevation: venue altitude (m);
   * overtakes: median per race; pitLane: median of race means (s); weather: median track temperature (°C).
   */
  headline: number;
  /**
   * topSpeed: highest in one race (km/h); braking: most speed shed in one zone (km/h); corners: share of the lap on straights (%);
   * lapElevation: largest range (m); overtakes: most in one race; pitLane: total stops; weather: sessions with rain; pole and elevation: null.
   */
  detail: number | null;
  /** corners only: low, medium and high speed sections. */
  parts: [number, number, number] | null;
  /** First and last season with data. Null for the fixed venue altitude. */
  firstSeason: number | null;
  lastSeason: number | null;
  /** Races behind the row. Elevation counts the one venue record; corners count the one track map. */
  sample: number;
}

/** why: static = no record in the database; the others name the lap file or channel that was empty. */
export type CircuitDnaGapReason = "static" | "noSessions" | "readFailed" | "noTrap" | "noBrake" | "noMap" | "noHeight" | "noWeather";

export interface CircuitDnaGap {
  id: CircuitDnaId;
  /** none: checked and nothing is recorded. unchecked: the files could not be read, so it is unknown. */
  status: "none" | "unchecked";
  reason: CircuitDnaGapReason;
}

export interface CircuitDna {
  rows: CircuitDnaRow[];
  gaps: CircuitDnaGap[];
  /** True while lap rows are still being read. */
  lapPending: boolean;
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

type RowFields = Omit<CircuitDnaRow, "id" | "parts"> & { parts?: CircuitDnaRow["parts"] };

function lapRow(
  races: LapSampleRace[],
  pick: (r: LapSampleRace) => number | null,
  detail: (values: number[]) => number | null,
): RowFields | null {
  const hits = races.map((r) => ({ r, v: pick(r) })).filter((h): h is { r: LapSampleRace; v: number } => h.v != null && Number.isFinite(h.v));
  if (hits.length === 0) return null;
  const values = hits.map((h) => h.v);
  const years = hits.map((h) => h.r.year);
  return {
    headline: median(values)!,
    detail: detail(values),
    firstSeason: Math.min(...years),
    lastSeason: Math.max(...years),
    sample: hits.length,
  };
}

/** `lap` is null until the lap files have been read; lap categories are then neither rows nor gaps. */
export function buildCircuitDna(
  points: CircuitEraPolePoint[],
  altitudeM: number | null,
  lap: LapSample | null = null,
): CircuitDna {
  const found = new Map<CircuitDnaId, RowFields>();

  // Median, not fastest: alternate layouts (e.g. Sakhir outer track 2020, 53.377 s) would set the minimum.
  const poles = points.filter((p) => positive(p.poleMillis));
  if (poles.length > 0) {
    found.set("pole", { headline: median(poles.map((p) => p.poleMillis! / 1000))!, detail: null, ...seasonRange(poles), sample: poles.length });
  }

  const overtakes = points.filter((p) => p.overtakesCount != null && Number.isFinite(p.overtakesCount));
  if (overtakes.length > 0) {
    const counts = overtakes.map((p) => p.overtakesCount!);
    found.set("overtakes", { headline: median(counts)!, detail: Math.max(...counts), ...seasonRange(overtakes), sample: overtakes.length });
  }

  const pitRaces = points.filter((p) => positive(p.pitStopCount) && positive(p.pitLaneAvgSec));
  if (pitRaces.length > 0) {
    found.set("pitLane", {
      headline: median(pitRaces.map((p) => p.pitLaneAvgSec!))!,
      detail: pitRaces.reduce((sum, p) => sum + p.pitStopCount!, 0),
      ...seasonRange(pitRaces),
      sample: pitRaces.length,
    });
  }

  if (altitudeM != null && Number.isFinite(altitudeM)) {
    found.set("elevation", { headline: altitudeM, detail: null, firstSeason: null, lastSeason: null, sample: 1 });
  }

  const gapReason = new Map<CircuitDnaId, Pick<CircuitDnaGap, "status" | "reason">>();
  if (lap) {
    const max = (v: number[]) => Math.max(...v);
    const set = (id: CircuitDnaId, row: RowFields | null, empty: CircuitDnaGapReason) => {
      if (row) found.set(id, row);
      else if (lap.candidates === 0) gapReason.set(id, { status: "none", reason: "noSessions" });
      else if (lap.races.length === 0) gapReason.set(id, { status: "unchecked", reason: "readFailed" });
      else gapReason.set(id, { status: "none", reason: empty });
    };
    set("topSpeed", lapRow(lap.races, (r) => r.topSpeedKph, max), "noTrap");
    set("braking", lapRow(lap.races, (r) => r.brakingZones, () => null), "noBrake");
    const drop = lapRow(lap.races, (r) => r.maxBrakeDropKph, max);
    const brakeRow = found.get("braking");
    if (brakeRow && drop) brakeRow.detail = drop.detail;
    set("lapElevation", lapRow(lap.races, (r) => r.elevationRangeM, max), "noHeight");
    const wet = lap.races.filter((r) => r.wet === true).length;
    set("weather", lapRow(lap.races, (r) => r.trackTempC, () => wet), "noWeather");

    if (lap.corners) {
      const { mix, year } = lap.corners;
      const season = mix.layoutYear ?? year;
      found.set("corners", {
        headline: mix.low + mix.medium + mix.high,
        detail: mix.straightPct,
        parts: [mix.low, mix.medium, mix.high],
        firstSeason: season,
        lastSeason: season,
        sample: 1,
      });
    } else if (lap.candidates === 0) gapReason.set("corners", { status: "none", reason: "noSessions" });
    else gapReason.set("corners", lap.cornersFailed ? { status: "unchecked", reason: "readFailed" } : { status: "none", reason: "noMap" });
  }

  const rows: CircuitDnaRow[] = [];
  const gaps: CircuitDnaGap[] = [];
  for (const id of CIRCUIT_DNA_ORDER) {
    const row = found.get(id);
    if (row) rows.push({ parts: null, ...row, id });
    else if (gapReason.has(id)) gaps.push({ id, ...gapReason.get(id)! });
    else if (!LAP_IDS.has(id)) gaps.push({ id, status: "none", reason: "static" });
  }
  return { rows, gaps, lapPending: lap == null };
}

const LAP_IDS = new Set<CircuitDnaId>(["topSpeed", "braking", "corners", "lapElevation", "weather"]);
