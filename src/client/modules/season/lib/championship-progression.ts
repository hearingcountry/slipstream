import type { SeasonMatrixDriver } from "@shared/types";
import { rankSnapshot, standingsDelta, type RankedRow, type StandingDelta } from "./standings-delta";

/** Data shaping for the championship chart and table (pure; no React, no ECharts). */

export type LineDashKind = "solid" | "dashed" | "dotted";

export interface TooltipSeriesDatum {
  seriesName?: string;
  value?: number | null;
  color?: string;
  dataIndex?: number;
}

/** Rounds present in a progression, ascending; falls back to the calendar when there are no rows. */
export function progressionRounds(
  progression: readonly { round: number }[],
  races: readonly { round: number }[],
): number[] {
  const set = new Set<number>();
  for (const row of progression) set.add(row.round);
  if (set.size === 0) {
    for (const r of races) set.add(r.round);
  }
  return [...set].sort((a, b) => a - b);
}

/** Standings after each round: a driver or team with no row in a round keeps the last row it had. */
export function carriedSnapshots<T extends { round: number }>(
  progression: readonly T[],
  rounds: readonly number[],
  idOf: (row: T) => string,
): Map<number, Map<string, T>> {
  const rawByRound = new Map<number, Map<string, T>>();
  for (const row of progression) {
    let m = rawByRound.get(row.round);
    if (!m) {
      m = new Map<string, T>();
      rawByRound.set(row.round, m);
    }
    m.set(idOf(row), row);
  }

  const snapshots = new Map<number, Map<string, T>>();
  const carry = new Map<string, T>();
  for (const round of rounds) {
    const roundRows = rawByRound.get(round);
    if (roundRows) {
      for (const [id, row] of roundRows) carry.set(id, row);
    }
    snapshots.set(round, new Map(carry));
  }
  return snapshots;
}

/** Playback index clamped into the rounds; null means resting at the final round. */
export function clampPlaybackIdx(playbackIdx: number | null, maxIdx: number): number {
  return playbackIdx === null ? maxIdx : Math.min(Math.max(0, playbackIdx), maxIdx);
}

/** Index after one playback step; null once it reaches the final round (the resting state). */
export function nextPlaybackIdx(prev: number | null, maxIdx: number): number | null {
  const cur = prev === null ? maxIdx : prev;
  const next = cur + 1;
  return next >= maxIdx ? null : next;
}

/** Same-team drivers get solid, dashed, dotted lines in grid order, so teammates stay apart. */
export function teammateLineStyles(
  sortedDrivers: readonly { driverId: string; constructorId: string }[],
): Map<string, LineDashKind> {
  const seenByTeam = new Map<string, number>();
  const map = new Map<string, LineDashKind>();
  for (const drv of sortedDrivers) {
    const count = seenByTeam.get(drv.constructorId) ?? 0;
    seenByTeam.set(drv.constructorId, count + 1);
    map.set(drv.driverId, count === 0 ? "solid" : count === 1 ? "dashed" : "dotted");
  }
  return map;
}

/**
 * Old rules counted only the best results, and until 1978 only one car per team, so totals can be
 * below the sum of all races. `hasLaps` is false for those seasons: only then is the sum checked.
 */
export function droppedScoreFlags(
  hasLaps: boolean,
  resultsMatrix: readonly Pick<SeasonMatrixDriver, "driverId" | "constructorId" | "rounds">[],
  driverStandingsFinal: readonly { driverId: string; points: number }[],
  constructorStandingsFinal: readonly { constructorId: string; points: number }[],
): { drivers: boolean; teams: boolean } {
  const drivers = new Map<string, number>();
  const teams = new Map<string, number>();
  if (!hasLaps) {
    for (const row of resultsMatrix) {
      const sum = Object.values(row.rounds).reduce((total, cell) => total + cell.points, 0);
      drivers.set(row.driverId, sum);
      teams.set(row.constructorId, (teams.get(row.constructorId) ?? 0) + sum);
    }
  }
  return {
    drivers: driverStandingsFinal.some((row) => (drivers.get(row.driverId) ?? 0) > row.points + 0.01),
    teams: constructorStandingsFinal.some((row) => (teams.get(row.constructorId) ?? 0) > row.points + 0.01),
  };
}

/**
 * Rows of the standings table: the final order, or the ranked snapshot while playback is
 * mid-season. Falls back to the final order when the round has no snapshot.
 */
export function standingsTableSource<T extends RankedRow>(
  sortedFinal: readonly T[],
  snapshots: ReadonlyMap<number, ReadonlyMap<string, T>>,
  activeRound: number | null,
  isMidSeason: boolean,
): readonly T[] {
  if (!isMidSeason || activeRound == null) return sortedFinal;
  const snapshot = snapshots.get(activeRound);
  if (!snapshot || snapshot.size === 0) return sortedFinal;
  return [...rankSnapshot(snapshot, activeRound).values()];
}

/** Adds the points gap to the first row. */
export function withGapToLeader<T extends { points: number }>(rows: readonly T[]): Array<T & { gapToLeader: number }> {
  const leaderPts = rows[0]?.points ?? 0;
  return rows.map((row) => ({ ...row, gapToLeader: Math.max(0, leaderPts - row.points) }));
}

/** Points per entrant per round, for the in-between frames of playback. */
export function pointsByEntrantRound(
  rows: readonly { id: string; round: number; points: number }[],
): Map<string, Map<number, number>> {
  const map = new Map<string, Map<number, number>>();
  for (const { id, round, points } of rows) {
    const rounds = map.get(id) ?? new Map<number, number>();
    map.set(id, rounds.set(round, points));
  }
  return map;
}

/** Movement versus the round before `rounds[idx]`; empty when there is none (round 1). */
export function roundDelta<T extends RankedRow>(
  snapshots: ReadonlyMap<number, Map<string, T>>,
  rounds: readonly number[],
  idx: number,
): { prevRound: number | null; delta: Map<string, StandingDelta> } {
  const round = rounds[idx];
  const prevRound = rounds[idx - 1];
  if (round == null || prevRound == null) return { prevRound: null, delta: new Map() };
  return {
    prevRound,
    delta: standingsDelta(
      rankSnapshot(snapshots.get(round), round),
      rankSnapshot(snapshots.get(prevRound), prevRound),
    ),
  };
}

/** Round top of the points axis: hundreds today, tens for old seasons where the champion had about 30 points. */
export function pointsAxisMax(rows: readonly { points: number }[]): number {
  const top = Math.max(1, ...rows.map((row) => row.points));
  const step = top > 100 ? 100 : 10;
  return Math.ceil(top / step) * step;
}

/** Points on a value x-axis, so playback can sit between two rounds. */
export function toXY(values: Array<number | null>): Array<[number, number | null]> {
  return values.map((value, index) => [index, value]);
}

export function readTooltipRows(rawParams: unknown): TooltipSeriesDatum[] {
  const rows = (Array.isArray(rawParams) ? rawParams : [rawParams]) as Array<
    Omit<TooltipSeriesDatum, "value"> & { value?: [number, number | null] }
  >;
  return rows.map((row) => ({ ...row, value: row.value?.[1] ?? undefined }));
}
