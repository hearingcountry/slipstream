// Self-check: every Race view sits in exactly one group, and every old tab id and ?tab= URL still opens its view.
import assert from "node:assert/strict";
import { DEFAULT_RACE_VIEW, RACE_GROUPS, RACE_VIEWS, parseRaceView, raceViewsFor } from "../src/client/lib/race-views";

const OLD_IDS = ["result", "strategy", "pace", "overtakes-pits", "speed-weather", "radio-control", "replay", "simulator"];

// Groups: unique ids, in the roadmap order.
assert.deepEqual(RACE_GROUPS.map((g) => g.id), ["overview", "replay", "strategy", "analysis", "circuit"], "group order");

// Views: unique ids, all old ids present, each in exactly one defined group.
const ids = RACE_VIEWS.map((v) => v.id);
assert.equal(new Set(ids).size, ids.length, "view ids are unique");
for (const id of OLD_IDS) assert.ok(ids.includes(id as (typeof ids)[number]), `old view ${id} still exists`);
for (const view of RACE_VIEWS) {
  const groups = RACE_GROUPS.filter((g) => g.id === view.group);
  assert.equal(groups.length, 1, `${view.id} is in exactly one group`);
}
const grouped = RACE_GROUPS.flatMap((g) => RACE_VIEWS.filter((v) => v.group === g.id).map((v) => v.id));
assert.deepEqual([...grouped].sort(), [...ids].sort(), "every view appears once across the groups");

// Old URLs: ?tab=<old id> opens that view for a season with lap data, and a pre-2018 season keeps the result.
for (const id of OLD_IDS) assert.equal(parseRaceView(id, 2025), id, `tab=${id} opens its view`);
assert.equal(parseRaceView("results-feed", 2025), DEFAULT_RACE_VIEW, "legacy results-feed falls back to result");
assert.equal(parseRaceView("replay", 2010), DEFAULT_RACE_VIEW, "views without data fall back to result");
assert.deepEqual(raceViewsFor(2010).map((v) => v.id), ["result", "overtakes-pits"], "pre-2018 seasons keep result and pit stops");

console.log(`race views: ${RACE_VIEWS.length} views in ${RACE_GROUPS.length} groups, all old ids and URLs OK`);
