// Self-check: links from the bottom nav keep session, driver focus and (telemetry only) the compare pair and laps.
import assert from "node:assert/strict";
import { crossPageSearch } from "../src/client/lib/cross-page-links";

const parse = (search: string) => Object.fromEntries(new URLSearchParams(search));

const from = new URLSearchParams("session=Qualifying&drivers=VER%2CNOR&laps=23%2C25&compare=2025%3A12%3AVER%3A17&tab=replay");

assert.deepEqual(parse(crossPageSearch(from, "telemetry", "Qualifying")), {
  session: "Qualifying",
  drivers: "VER,NOR",
  laps: "23,25",
  compare: "2025:12:VER:17",
}, "telemetry keeps session, drivers, laps and compare");

assert.deepEqual(parse(crossPageSearch(from, "race", "Qualifying")), {
  session: "Qualifying",
  drivers: "VER,NOR",
}, "race keeps session and drivers, drops telemetry-only laps and compare");

// Telemetry, with the session fallback decided by the target page: session passed through, nothing else invented.
assert.deepEqual(parse(crossPageSearch(new URLSearchParams(""), "telemetry", "Race")), { session: "Race" }, "no context: session only");

assert.deepEqual(parse(crossPageSearch(new URLSearchParams("drivers=LEC"), "race", "Sprint")), {
  session: "Sprint",
  drivers: "LEC",
}, "single driver carries to race");

assert.equal(crossPageSearch(new URLSearchParams(""), "race", "Race"), "?session=Race", "exact string for the simplest case");

console.log("check-cross-page-links: 5 assertions passed");
