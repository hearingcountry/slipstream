// Self-check: standings change versus the previous round (places moved, points gained).
import assert from "node:assert/strict";
import {
  describeDelta,
  rankSnapshot,
  standingsDelta,
  type RankedRow,
} from "../src/client/modules/season/lib/standings-delta";

const row = (position: number, points: number, round: number, wins = 0): RankedRow => ({
  position,
  points,
  wins,
  round,
});
const snap = (rows: Record<string, RankedRow>) => new Map(Object.entries(rows));

const before = snap({ a: row(1, 100, 4), b: row(2, 90, 4), c: row(3, 50, 4) });
const after = snap({ a: row(2, 118, 5), b: row(1, 115, 5), c: row(3, 50, 5), d: row(4, 2, 5) });
const d = standingsDelta(after, before);
assert.deepEqual(d.get("a"), { places: -1, pointsGained: 18 }, "a loses a place and scores 18");
assert.deepEqual(d.get("b"), { places: 1, pointsGained: 25 }, "b gains a place and scores 25");
assert.deepEqual(d.get("c"), { places: 0, pointsGained: 0 }, "c unchanged, no points");
assert.deepEqual(d.get("d"), { places: null, pointsGained: 2 }, "new entrant has no place delta");
assert.equal(standingsDelta(after, undefined).size, 0, "no previous round shows nothing");
assert.equal(standingsDelta(snap({ a: row(1, 10.5, 2) }), snap({ a: row(1, 4.5, 1) })).get("a")?.pointsGained, 6, "half points stay exact");

// carried rows (not set in the active round) are re-ranked by points, then wins
const carried = rankSnapshot(snap({ x: row(1, 20, 3), y: row(2, 20, 5, 1), z: row(3, 30, 5) }), 5);
assert.deepEqual([...carried].map(([id, r]) => [id, r.position]), [["z", 1], ["y", 2], ["x", 3]]);
// exact-round rows keep official API order, even against points order (countback)
const official = rankSnapshot(snap({ p: row(2, 10, 5), q: row(1, 10, 5) }), 5);
assert.deepEqual([...official].map(([id, r]) => [id, r.position]), [["q", 1], ["p", 2]]);
assert.equal(rankSnapshot(undefined, 5).size, 0);

assert.equal(describeDelta({ places: 2, pointsGained: 0 }), "Up 2 places");
assert.equal(describeDelta({ places: -1, pointsGained: 0 }), "Down 1 place");
assert.equal(describeDelta({ places: 0, pointsGained: 0 }), "No change in position");
assert.equal(describeDelta({ places: null, pointsGained: 0 }), "New in standings");
assert.equal(describeDelta(undefined), "");

console.log("check-standings: ok");
