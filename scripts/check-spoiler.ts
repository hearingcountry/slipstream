// Self-check for spoiler-free mode (P06): one shared reveal state, the "recent round" rules of each surface, and the Worker's first paint.
import assert from "node:assert/strict";
import {
  MAX_REVEALED,
  isFinalLapReached,
  isResultVisible,
  lastRound,
  latestResultRound,
  roundKey,
  sanitizeRevealed,
  withRevealed,
  withoutResult,
} from "../src/client/lib/spoiler-free";
import { renderFirstPaint } from "../src/worker/modules/seasons/first-paint";
import { seasonHeadline } from "../src/shared/season-headline";
import type { SeasonOverviewResponse } from "../src/shared/types";

// The store persists to localStorage; a memory stand-in keeps the run quiet and also proves the reveals are written.
const memory = new Map<string, string>();
const localStorage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) };
Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage } });
const { useSlipstreamStore } = await import("../src/client/store/useSlipstreamStore");

const visible = (spoilerFree: boolean, revealed: readonly string[], year: number, round: number) => isResultVisible({ spoilerFree, revealed, year, round });

// Visibility: off shows everything; on hides until that exact year and round is revealed.
assert.equal(visible(false, [], 2026, 23), true, "spoiler-free off shows results");
assert.equal(visible(true, [], 2026, 23), false, "spoiler-free on hides results");
assert.equal(visible(true, ["2026:23"], 2026, 23), true, "a revealed round shows");
assert.equal(visible(true, ["2026:22"], 2026, 23), false, "a reveal covers one round only");
assert.equal(visible(true, ["2025:23"], 2026, 23), false, "the same round of another season stays hidden");
assert.equal(roundKey(2026, 5), "2026:5");

// Replay (P06.1): the final lap reveals the round; lap 1 at load and a missing replay never do.
assert.equal(isFinalLapReached(1, 57), false, "the start of a replay does not reveal");
assert.equal(isFinalLapReached(56, 57), false, "one lap short of the end stays hidden");
assert.equal(isFinalLapReached(57, 57), true, "reaching the final lap reveals");
assert.equal(isFinalLapReached(1, 1), false, "a one-lap model still waits for Reveal");
assert.equal(isFinalLapReached(1, 0), false, "no replay model, no reveal");

// Reveal state: adding is idempotent and capped; stored text is cleaned.
const once = withRevealed([], 2026, 23);
assert.deepEqual(once, ["2026:23"]);
assert.equal(withRevealed(once, 2026, 23), once, "revealing twice changes nothing");
let many: readonly string[] = [];
for (let i = 1; i <= MAX_REVEALED + 20; i++) many = withRevealed(many, 2000 + (i % 25), i % 100);
assert.ok(many.length <= MAX_REVEALED, "the set is capped");
assert.deepEqual(sanitizeRevealed(["2026:23", "x", 5, "2026:99999", null, "2025:7"]), ["2026:23", "2025:7"]);
assert.deepEqual(sanitizeRevealed("2026:23"), []);
assert.deepEqual(sanitizeRevealed(undefined), []);

// Store: Reveal in one place is seen by every surface that reads the same set. Switching spoiler-free on again hides them again.
const store = useSlipstreamStore;
store.getState().setSpoilerFree(true);
const seen = () => visible(store.getState().spoilerFree, store.getState().revealedRounds, 2026, 23);
assert.equal(seen(), false);
store.getState().revealRound(2026, 23);
assert.equal(seen(), true, "reveal anywhere reveals everywhere");
assert.equal(visible(store.getState().spoilerFree, store.getState().revealedRounds, 2026, 22), false, "other rounds stay hidden");
store.getState().setSpoilerFree(true);
assert.equal(seen(), true, "setting it on while already on keeps the reveals");
assert.deepEqual((JSON.parse(memory.get("slipstream-preferences-v2")!) as { state: { revealedRounds: string[] } }).state.revealedRounds, ["2026:23"], "reveals are saved on this device");
store.getState().setSpoilerFree(false);
assert.equal(seen(), true, "off shows everything");
store.getState().setSpoilerFree(true);
assert.equal(seen(), false, "switching it on again hides the revealed rounds again");

// Season-level surfaces (banners, progression, results matrix, calendar, constructors, dossier) hide the latest round with a result.
const races = [1, 2, 3, 4].map((round) => ({ round, winnerDriverId: round <= 3 ? `d${round}` : null }));
assert.equal(latestResultRound(races), 3, "round 4 has no winner yet, so round 3 is the one to hide");
assert.equal(latestResultRound([]), null, "no result, nothing to hide");
assert.equal(latestResultRound([{ round: 9, winnerDriverId: null }]), null);
assert.equal(lastRound([{ round: 2 }, { round: 7 }, { round: 5 }]), 7);
assert.equal(lastRound([]), null);

// A calendar entry loses winner, pole and fastest lap, and nothing else.
const race = {
  round: 3, shortName: "Spa", winnerDriverId: "ver", winnerDriverCode: "VER", winnerDriverName: "Max Verstappen", winnerConstructorId: "rb", winnerTeamColor: "#00f",
  poleDriverId: "pia", poleDriverCode: "PIA", fastestLapDriverId: "ant", fastestLapDriverCode: "ANT", fastestLapTime: "1:44.1",
};
const stripped = withoutResult(race);
assert.equal(stripped.shortName, "Spa");
assert.equal(stripped.round, 3);
assert.equal(JSON.stringify(stripped).match(/VER|Verstappen|PIA|ANT|1:44|#00f|rb/g), null, "no result text is left");

// The Worker's first paint cannot read the preference, so it carries no name, number or points. Only title and meta remain.
const overview = {
  season: { year: 2026, totalRounds: 3 },
  races: [{ round: 1, winnerDriverId: "ver" }, { round: 2, winnerDriverId: "pia" }, { round: 3, winnerDriverId: "ver" }],
  entrants: [{ driverId: "ver", firstName: "Max", lastName: "Verstappen", driverNumber: 1, driverImagePath: "VER.webp" }],
  kpis: {
    wdcLeader: { driverId: "ver", name: "Max Verstappen", points: 341, wins: 9, teamName: "Red Bull Racing", teamColor: "#3671C6" },
    wccLeader: { constructorId: "red-bull", name: "Red Bull Racing", points: 600, wins: 12, teamColor: "#3671C6" },
  },
  driverStandingsFinal: [{ position: 1, driverName: "Max Verstappen", points: 341 }, { position: 2, driverName: "Oscar Piastri", points: 240 }],
} as unknown as SeasonOverviewResponse;
const html = renderFirstPaint(2026, overview);
// The first paint cannot read the preference, so round 3 (its result) counts as hidden: 2 of 3 rounds, never "Final".
assert.ok(html.includes("2026 season") && html.includes("After 2 of 3 rounds"), "title and meta stay");
assert.equal(html.includes("Final"), false, "the first paint never says the season is final");
assert.equal(seasonHeadline(overview).meta, "Final after 3 rounds", "React shows Final once the latest round is revealed or spoiler-free is off");
assert.equal(seasonHeadline(overview, undefined, true).meta, "After 2 of 3 rounds", "hiding the latest round drops it from the count");
assert.equal(seasonHeadline(overview, undefined, true).completed.length, 2, "the hidden round is not counted as completed");
assert.equal(html.match(/Verstappen|Max|Piastri|Red Bull|341|240|600|VER|<img|1<\/span>/g), null, "no driver, team, points or portrait in the first paint");
assert.equal(renderFirstPaint(2026, { ...overview, kpis: { ...overview.kpis, wdcLeader: null } } as unknown as SeasonOverviewResponse), "", "no banner data, no first paint");

console.log("check-spoiler: all assertions passed");
