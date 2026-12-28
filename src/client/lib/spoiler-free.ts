/**
 * Spoiler-free rules (P06), all pure so scripts/check-spoiler.ts can test them.
 * One shared set of revealed rounds ("year:round", kept in the store): revealing a round anywhere reveals it everywhere.
 * A replay also reveals its round once it reaches the final lap (P06.1), see isFinalLapReached.
 */

/** Cap on stored reveals, so the local preference cannot grow forever. The oldest drop first. */
export const MAX_REVEALED = 300;

export const roundKey = (year: number, round: number): string => `${year}:${round}`;

/** Whether a race result (winner, podium, finishing positions, points it added) may show. */
export function isResultVisible({
  spoilerFree,
  revealed,
  year,
  round,
}: {
  spoilerFree: boolean;
  revealed: readonly string[];
  year: number;
  round: number;
}): boolean {
  return !spoilerFree || revealed.includes(roundKey(year, round));
}

/** A replay that reaches its final lap reveals the round. Lap 1 never does, so a replay opened at the start stays hidden. */
export function isFinalLapReached(leaderLap: number, totalLaps: number): boolean {
  return totalLaps > 1 && leaderLap >= totalLaps;
}

/** The revealed set after revealing one round. Same array when it was already in. */
export function withRevealed(revealed: readonly string[], year: number, round: number): readonly string[] {
  const key = roundKey(year, round);
  return revealed.includes(key) ? revealed : [...revealed, key].slice(-MAX_REVEALED);
}

/** Stored text can be old or hand-edited: keep only "year:round" strings. */
export function sanitizeRevealed(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && /^\d{4}:\d{1,3}$/.test(v)).slice(-MAX_REVEALED) : [];
}

/**
 * The round whose result is "recent" for season-level totals: the latest round with a winner.
 * Standings, banners and calendars of a season all include it, so they hide together until it is revealed.
 */
export function latestResultRound(races: ReadonlyArray<{ round: number; winnerDriverId: string | null }>): number | null {
  let latest: number | null = null;
  for (const race of races) if (race.winnerDriverId != null && (latest == null || race.round > latest)) latest = race.round;
  return latest;
}

/** The last round in a list of per-round rows (a driver's season progression), or null when there are none. */
export function lastRound(rows: ReadonlyArray<{ round: number }>): number | null {
  return rows.reduce<number | null>((max, row) => (max == null || row.round > max ? row.round : max), null);
}

/** A calendar entry with the race outcome removed (winner, pole, fastest lap). */
export function withoutResult<T extends { winnerDriverId: string | null; winnerDriverCode: string | null; winnerDriverName: string | null; winnerConstructorId: string | null; winnerTeamColor: string | null; poleDriverId: string | null; poleDriverCode: string | null; fastestLapDriverId: string | null; fastestLapDriverCode: string | null; fastestLapTime: string | null }>(race: T): T {
  return {
    ...race,
    winnerDriverId: null, winnerDriverCode: null, winnerDriverName: null, winnerConstructorId: null, winnerTeamColor: null,
    poleDriverId: null, poleDriverCode: null, fastestLapDriverId: null, fastestLapDriverCode: null, fastestLapTime: null,
  };
}
