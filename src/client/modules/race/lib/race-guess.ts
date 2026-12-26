/** E07 "guess before the replay": pure logic (no React). Results are only read once a valid guess exists. */
import type { DhlPitStopRow, EntrantInfo, RaceResultRow } from "@shared/types";
import { formatNumber, t, type Locale } from "@/lib/i18n";
import type { StoryLine } from "@/modules/race/lib/race-story";

export const PODIUM_SIZE = 3;

export interface GuessOption {
  driverId: string;
  code: string;
  name: string;
  teamColor: string;
}

export type SlotVerdict = "exact" | "podium" | "miss";

export interface GuessScore {
  slots: { picked: string; actual: string; verdict: SlotVerdict }[];
  exact: number;
  /** Picks that finished on the podium, in any place (includes the exact ones). */
  onPodium: number;
}

export type GuessView =
  | { stage: "guess"; options: GuessOption[] }
  | { stage: "skipped" }
  | { stage: "revealed"; score: GuessScore; podium: RaceResultRow[] };

/** Drivers to choose from. Built from the entry list only and sorted by name, so the order says nothing about the race. */
export function guessOptions(entrants: EntrantInfo[]): GuessOption[] {
  const seen = new Set<string>();
  return entrants
    .filter((e) => !seen.has(e.driverId) && seen.add(e.driverId))
    .map((e) => ({ driverId: e.driverId, code: e.driverCode, name: e.fullName, teamColor: e.teamColor }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** P1..P3 rows of the classification, or null unless each of the three places has a finisher. */
export function actualPodium(results: RaceResultRow[]): RaceResultRow[] | null {
  const podium = [1, 2, 3].map((place) => results.find((r) => r.positionNumber === place));
  return podium.every(Boolean) ? (podium as RaceResultRow[]) : null;
}

/** A guess is three different drivers from the option list. Anything else (old or edited storage) is ignored. */
export function isValidGuess(picks: readonly string[], options: GuessOption[]): boolean {
  const known = new Set(options.map((o) => o.driverId));
  return picks.length === PODIUM_SIZE && new Set(picks).size === PODIUM_SIZE && picks.every((p) => known.has(p));
}

export function scoreGuess(picks: readonly string[], actual: readonly string[]): GuessScore {
  const slots = picks.map((picked, i) => ({
    picked,
    actual: actual[i],
    verdict: (picked === actual[i] ? "exact" : actual.includes(picked) ? "podium" : "miss") as SlotVerdict,
  }));
  return {
    slots,
    exact: slots.filter((s) => s.verdict === "exact").length,
    onPodium: slots.filter((s) => s.verdict !== "miss").length,
  };
}

/**
 * What the guess card may show. `saved` is the stored record: undefined = not guessed yet,
 * [] = skipped on purpose, three driver ids = a guess. Null when the race has no podium to guess at all.
 * Without a valid guess the view is built from `entrants` alone: it cannot depend on `results`.
 */
export function guessView(saved: readonly string[] | undefined, entrants: EntrantInfo[], results: RaceResultRow[]): GuessView | null {
  const podium = actualPodium(results);
  const options = guessOptions(entrants);
  if (!podium || options.length < PODIUM_SIZE) return null;
  if (saved && saved.length === 0) return { stage: "skipped" };
  if (saved && isValidGuess(saved, options)) {
    return { stage: "revealed", score: scoreGuess(saved, podium.map((r) => r.driverId)), podium };
  }
  return { stage: "guess", options };
}

export interface GuessEvent {
  key: string;
  lap: number;
  text: string;
}

/** Events with a lap, in lap order: the story lines that point at a lap plus each podium driver's pit stops. */
export function guessEvents(story: StoryLine[], pitStops: DhlPitStopRow[], podium: RaceResultRow[], locale: Locale): GuessEvent[] {
  const ids = new Set(podium.map((r) => r.driverId));
  const events: GuessEvent[] = [
    ...story.flatMap((l) => (l.lap != null ? [{ key: l.key, lap: l.lap, text: l.text }] : [])),
    ...pitStops
      .filter((s) => s.driverId != null && ids.has(s.driverId) && s.durationSec > 0)
      .map((s) => ({
        key: `pit-${s.driverId}-${s.lap}`,
        lap: s.lap,
        text: t("guess.podiumPit", locale, { name: s.driverSurname, time: formatNumber(s.durationSec, 2, locale) }),
      })),
  ];
  return events.sort((a, b) => a.lap - b.lap || a.key.localeCompare(b.key));
}
