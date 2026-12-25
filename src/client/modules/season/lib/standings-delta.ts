import { count, DEFAULT_LOCALE, t, type Locale } from "@/lib/i18n";

/** Standings change between two round snapshots (pure; no React). */

export interface RankedRow {
  position: number;
  points: number;
  wins: number;
  round: number;
}

export interface StandingDelta {
  /** Places gained (+) or lost (-) versus the previous round; null when the entrant was not ranked then. */
  places: number | null;
  /** Points scored in the active round (also what a new entrant scored). */
  pointsGained: number;
}

/**
 * Rank a carried-forward snapshot (keyed by entrant id). If every row was set in `round` the API
 * positions are official (countback included); otherwise some rows are carried from earlier
 * rounds, so rank by points, then wins.
 */
export function rankSnapshot<T extends RankedRow>(
  snapshot: ReadonlyMap<string, T> | undefined,
  round: number,
): Map<string, T> {
  const entries = [...(snapshot ?? [])];
  if (entries.every(([, r]) => r.round === round)) {
    return new Map(entries.sort(([, a], [, b]) => a.position - b.position));
  }
  entries.sort(([, a], [, b]) => b.points - a.points || b.wins - a.wins || a.position - b.position);
  return new Map(entries.map(([id, r], i) => [id, { ...r, position: i + 1 }]));
}

/** `current` and `previous` are keyed by entrant id and already ranked; no previous round => empty map. */
export function standingsDelta(
  current: ReadonlyMap<string, RankedRow>,
  previous: ReadonlyMap<string, RankedRow> | undefined,
): Map<string, StandingDelta> {
  const out = new Map<string, StandingDelta>();
  if (!previous) return out;
  for (const [id, row] of current) {
    const before = previous.get(id);
    out.set(id, {
      places: before ? before.position - row.position : null,
      pointsGained: Math.round((row.points - (before?.points ?? 0)) * 1000) / 1000,
    });
  }
  return out;
}

/** Screen-reader sentence for a delta cell. */
export function describeDelta(d: StandingDelta | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!d) return "";
  if (d.places === null) return t("season.delta.entry", locale);
  if (d.places > 0) return t("season.delta.up", locale, { places: count("place", d.places, locale) });
  if (d.places < 0) return t("season.delta.down", locale, { places: count("place", -d.places, locale) });
  return t("season.delta.same", locale);
}
