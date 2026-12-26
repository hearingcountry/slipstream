/**
 * Time Machine (E02): a season as it stood after round N, optionally re-scored under another points
 * system. Pure; every value comes from the season overview. Data the overview does not have is named
 * in the result and never filled in (no zero for an unknown cell).
 */
import type { DriverStandingRound, RaceSummary, SeasonMatrixDriver } from "@shared/types";
import { rankSnapshot, type RankedRow } from "./standings-delta";

export interface PointsSystem {
  id: string;
  /** Points for P1, P2, ... Positions past the end score nothing. */
  table: readonly number[];
  fastestLap?: { points: number; /** Only drivers up to this finish get it. */ maxPosition?: number };
  /** Inclusive year ranges in which F1 used this system. */
  years: readonly (readonly [number, number])[];
}

const MODERN = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const POINTS_SYSTEMS: readonly PointsSystem[] = [
  { id: "s1950", table: [8, 6, 4, 3, 2], fastestLap: { points: 1 }, years: [[1950, 1958]] },
  { id: "s1959", table: [8, 6, 4, 3, 2], years: [[1959, 1959]] },
  { id: "s1960", table: [8, 6, 4, 3, 2, 1], years: [[1960, 1960]] },
  { id: "s1961", table: [9, 6, 4, 3, 2, 1], years: [[1961, 1990]] },
  { id: "s1991", table: [10, 6, 4, 3, 2, 1], years: [[1991, 2002]] },
  { id: "s2003", table: [10, 8, 6, 5, 4, 3, 2, 1], years: [[2003, 2009]] },
  { id: "s2010", table: MODERN, years: [[2010, 2018], [2025, 2100]] },
  { id: "s2019", table: MODERN, fastestLap: { points: 1, maxPosition: 10 }, years: [[2019, 2024]] },
];

/** The system F1 used in `year`. */
export function eraSystem(year: number): PointsSystem | undefined {
  return POINTS_SYSTEMS.find((s) => s.years.some(([from, to]) => year >= from && year <= to));
}

type Cell = SeasonMatrixDriver["rounds"][number];

/** Winner's published points as a share of the era's winner points. 2 = double points (2014 finale). */
const SCALES = [1, 0.75, 0.5, 0.25, 2] as const;
const EPS = 1e-6;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export interface RescoredRow {
  driverId: string;
  driverCode: string;
  driverName: string;
  teamColor: string;
  position: number;
  points: number;
  wins: number;
  /** Rounds where this driver has a result that could not be scored (shared car, unreadable finish). */
  unscored: number[];
}

export interface Rescore {
  rows: RescoredRow[];
  /** Calendar rounds up to the chosen round that have no results at all. */
  noResults: number[];
  /** Rounds with results but no usable winner points to read the scale from (shared win, unknown). Not scored. */
  unscaled: number[];
  /** Rounds where a result could not be scored: shared car or unreadable finish. */
  unscoredRounds: number[];
  /** Rounds where this system has a fastest-lap point but the data names no single holder. The point is not given. */
  fastestLapUnknown: number[];
  /** Rounds scored at a share of the table (half points, double points), read from the published winner's points. */
  scaled: { round: number; scale: number }[];
}

/**
 * Re-score races 1..`through` with `system`. `era` is the system the season really used; it is only
 * needed to read half or double points races from the published winner's points.
 */
export function rescore(
  overview: { races: readonly Pick<RaceSummary, "round">[]; resultsMatrix: readonly SeasonMatrixDriver[] },
  system: PointsSystem,
  era: PointsSystem | undefined,
  through: number,
): Rescore {
  const out: Rescore = { rows: [], noResults: [], unscaled: [], unscoredRounds: [], fastestLapUnknown: [], scaled: [] };
  const acc = new Map<string, RescoredRow>();
  const get = (d: SeasonMatrixDriver) => {
    let row = acc.get(d.driverId);
    if (!row) {
      row = { driverId: d.driverId, driverCode: d.driverCode, driverName: d.driverName, teamColor: d.teamColor, position: 0, points: 0, wins: 0, unscored: [] };
      acc.set(d.driverId, row);
    }
    return row;
  };

  const rounds = overview.races.map((r) => r.round).filter((r) => r <= through).sort((a, b) => a - b);
  for (const round of rounds) {
    const cells: { d: SeasonMatrixDriver; c: Cell }[] = [];
    for (const d of overview.resultsMatrix) {
      const c = d.rounds[round];
      if (c) cells.push({ d, c });
    }
    if (cells.length === 0) {
      out.noResults.push(round);
      continue;
    }
    for (const { d } of cells) get(d); // a starter with no points still shows

    const byPosition = new Map<number, number>();
    for (const { c } of cells) if (c.positionNumber != null) byPosition.set(c.positionNumber, (byPosition.get(c.positionNumber) ?? 0) + 1);
    const shared = (c: Cell) => c.positionNumber != null && (byPosition.get(c.positionNumber) ?? 0) > 1;

    // Scale: the published points of a clean winner against the era's winner points.
    const winner = cells.find(({ c }) => c.positionNumber === 1 && !shared(c));
    let scale: number | null = null;
    if (winner && era) {
      // The winner may also hold the fastest-lap point, so allow up to that much on top of the share.
      const slack = era.fastestLap?.points ?? 0;
      scale = SCALES.find((s) => winner.c.points - s * era.table[0] > -EPS && winner.c.points - s * era.table[0] <= slack + EPS) ?? null;
    }
    if (scale == null) {
      out.unscaled.push(round);
      continue;
    }
    if (scale !== 1) out.scaled.push({ round, scale });

    const fastest = cells.filter(({ c }) => c.fastestLap);
    if (system.fastestLap && fastest.length !== 1) out.fastestLapUnknown.push(round);

    let hadUnscored = false;
    for (const { d, c } of cells) {
      const row = get(d);
      if (shared(c) || (c.positionNumber == null && !c.positionText)) {
        row.unscored.push(round);
        hadUnscored = true;
        continue;
      }
      const place = c.positionNumber;
      if (place != null) row.points += (system.table[place - 1] ?? 0) * scale;
      if (place === 1) row.wins += 1;
      const fl = system.fastestLap;
      if (fl && fastest.length === 1 && c.fastestLap && (fl.maxPosition == null || (place != null && place <= fl.maxPosition))) row.points += fl.points;
    }
    if (hadUnscored) out.unscoredRounds.push(round);
  }

  out.rows = [...acc.values()]
    .map((r) => ({ ...r, points: round3(r.points) }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.driverCode.localeCompare(b.driverCode))
    .map((r, i) => ({ ...r, position: i + 1 }));
  return out;
}

export interface OfficialAt {
  /** Round whose standings are shown: the chosen round, or the latest one before it when that round has none. */
  round: number;
  rows: DriverStandingRound[];
}

/** Published standings after `round`. Null when the season has no standings up to then. */
export function officialAt(progression: readonly DriverStandingRound[], round: number): OfficialAt | null {
  const upTo = progression.filter((p) => p.round <= round);
  if (upTo.length === 0) return null;
  const at = Math.max(...upTo.map((p) => p.round));
  const latest = new Map<string, DriverStandingRound>();
  for (const p of upTo.sort((a, b) => a.round - b.round)) latest.set(p.driverId, p);
  const ranked = rankSnapshot(latest as ReadonlyMap<string, RankedRow & DriverStandingRound>, at);
  return { round: at, rows: [...ranked.values()] };
}

export interface TitleRace {
  remainingRounds: number;
  /** The most one driver can still score in those rounds. */
  maxPointsLeft: number;
  /** Driver ids that can still reach the leader's points, leader first. */
  contenders: string[];
  /** The leader cannot be caught any more. */
  decided: boolean;
}

/** Sprint points on offer in a sprint weekend, by year. Used for published standings only. */
export function sprintMax(year: number): number {
  return year >= 2022 ? 8 : year === 2021 ? 3 : 0;
}

/**
 * Who can still win the title on points, from standings (ranked, leader first) and the rounds left.
 * This is arithmetic, not a probability: it ignores form, ties on countback and cancelled races.
 */
export function titleRace(
  standings: readonly { id: string; points: number }[],
  system: PointsSystem,
  races: readonly Pick<RaceSummary, "round" | "hasSprint">[],
  through: number,
  sprintPoints: number,
): TitleRace | null {
  const leader = standings[0];
  if (!leader) return null;
  const left = races.filter((r) => r.round > through);
  const perRace = system.table[0] + (system.fastestLap?.points ?? 0);
  const maxPoints = left.reduce((sum, r) => sum + perRace + (r.hasSprint ? sprintPoints : 0), 0);
  const contenders = standings.filter((s) => s.points + maxPoints >= leader.points).map((s) => s.id);
  return { remainingRounds: left.length, maxPointsLeft: maxPoints, contenders, decided: contenders.length === 1 };
}
