// Self-check: the podium guess is scored from real results only, and nothing of the result shows before a valid guess.
import assert from "node:assert/strict";
import { actualPodium, guessEvents, guessOptions, guessView, isValidGuess, scoreGuess } from "../src/client/modules/race/lib/race-guess";
import type { DhlPitStopRow, EntrantInfo, RaceResultRow } from "../src/shared/types";

const entrant = (driverId: string, lastName: string): EntrantInfo =>
  ({ driverId, driverCode: driverId.slice(0, 3).toUpperCase(), fullName: `A ${lastName}`, teamColor: "#123456" }) as EntrantInfo;
const row = (driverId: string, positionNumber: number | null, timeText: string): RaceResultRow =>
  ({ driverId, driverCode: driverId.slice(0, 3).toUpperCase(), positionNumber, timeText, teamColor: "#123456" }) as RaceResultRow;

const entrants = ["zed", "bob", "kim", "amy", "lee"].map((id) => entrant(id, id));
const results = [row("kim", 1, "1:30:11.111"), row("amy", 2, "+3.333"), row("bob", 3, "+9.999"), row("zed", 4, "+20.0"), row("lee", null, "")];

// Options come from entrants only, sorted by name (not by finishing order), without duplicates.
assert.deepEqual(guessOptions([...entrants, entrants[0]]).map((o) => o.driverId), ["amy", "bob", "kim", "lee", "zed"]);

// Podium: needs a finisher in each of P1..P3, otherwise there is nothing to guess at.
assert.deepEqual(actualPodium(results)!.map((r) => r.driverId), ["kim", "amy", "bob"]);
assert.equal(actualPodium(results.filter((r) => r.positionNumber !== 2)), null);
assert.equal(actualPodium([]), null);
assert.equal(guessView(undefined, entrants, []), null, "no result yet: no guess card");
assert.equal(guessView(undefined, entrants.slice(0, 2), results), null, "fewer than 3 drivers to choose from");

// Validity: three different known drivers.
const options = guessOptions(entrants);
assert.equal(isValidGuess(["kim", "amy", "bob"], options), true);
assert.equal(isValidGuess(["kim", "kim", "bob"], options), false, "duplicate");
assert.equal(isValidGuess(["kim", "amy"], options), false, "too short");
assert.equal(isValidGuess(["kim", "amy", "ghost"], options), false, "unknown driver");

// Scoring.
const actual = ["kim", "amy", "bob"];
assert.deepEqual(scoreGuess(["kim", "amy", "bob"], actual), { slots: actual.map((a) => ({ picked: a, actual: a, verdict: "exact" })), exact: 3, onPodium: 3 });
const mixed = scoreGuess(["kim", "bob", "zed"], actual);
assert.deepEqual(mixed.slots.map((s) => s.verdict), ["exact", "podium", "miss"]);
assert.equal(mixed.exact, 1);
assert.equal(mixed.onPodium, 2);
assert.equal(scoreGuess(["zed", "lee", "bob"], actual).onPodium, 1);

// No leak: before a valid guess the view is built from entrants alone. Other results give the identical view, and no result text appears.
const reordered = [row("zed", 1, "SECRET-A"), row("lee", 2, "SECRET-B"), row("amy", 3, "SECRET-C")];
for (const saved of [undefined, ["kim", "kim", "bob"], ["kim", "amy"], ["ghost", "amy", "bob"]]) {
  const view = guessView(saved, entrants, results);
  assert.equal(view?.stage, "guess", `stage for ${JSON.stringify(saved)}`);
  assert.deepEqual(view, guessView(saved, entrants, reordered), "view does not depend on the results");
  for (const secret of ["1:30:11.111", "+3.333", "SECRET", "positionNumber", "podium\""]) {
    assert.ok(!JSON.stringify(view).includes(secret), `no ${secret} before the guess`);
  }
}
// Skipped: the replay opens and the result is still not part of the view.
assert.deepEqual(guessView([], entrants, results), { stage: "skipped" });
// A valid guess reveals the real podium and the score.
const revealed = guessView(["kim", "bob", "zed"], entrants, results);
assert.equal(revealed?.stage, "revealed");
if (revealed?.stage === "revealed") {
  assert.deepEqual(revealed.podium.map((r) => r.driverId), actual);
  assert.equal(revealed.score.exact, 1);
}

// Events per lap: story lines with a lap, plus podium pit stops only, in lap order.
const stop = (driverId: string | null, lap: number, durationSec: number): DhlPitStopRow =>
  ({ driverId, lap, durationSec, driverSurname: driverId ?? "" }) as DhlPitStopRow;
const events = guessEvents(
  [
    { key: "neutral", text: "Safety car", lap: 30 },
    { key: "wet", text: "Wet race", lap: null },
  ],
  [stop("amy", 12, 2.4), stop("zed", 14, 2.1), stop(null, 15, 2.2), stop("bob", 45, 0)],
  actualPodium(results)!,
  "en",
);
assert.deepEqual(events.map((e) => [e.lap, e.key]), [[12, "pit-amy-12"], [30, "neutral"]], "no lapless lines, no non-podium or zero-time stops");
assert.match(events[0].text, /amy.*2\.40/);

console.log("check-race-guess: all assertions passed");
