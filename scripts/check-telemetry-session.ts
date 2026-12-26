// Self-check: telemetry lab session choice, compare-link parsing, cross-era label and lap choice.
import assert from "node:assert/strict";
import {
  buildCrossEraBannerLabel,
  buildEraContextKey,
  buildTelemetryKey,
  chooseLapNumber,
  fallbackSession,
  getRegulationEraShort,
  parseCompareParam,
  pickDefaultSession,
  resolveCompatibleSession,
  sortSessions,
} from "../src/client/modules/telemetry/lib/telemetry-session";

// Session order follows the weekend; unknown names go last, alphabetically.
assert.deepEqual(sortSessions(["Race", "Practice 1", "Qualifying"]), ["Practice 1", "Qualifying", "Race"]);
assert.deepEqual(sortSessions(["Zeta", "Alpha", "Race"]), ["Race", "Alpha", "Zeta"]);
assert.deepEqual(sortSessions([]), []);
const input = ["Race", "Qualifying"];
sortSessions(input);
assert.deepEqual(input, ["Race", "Qualifying"], "the input is not reordered");

// Default session: Qualifying, then Race, then the sprint sessions, then the last one.
assert.equal(pickDefaultSession(["Race", "Qualifying"]), "Qualifying");
assert.equal(pickDefaultSession(["Sprint", "Race"]), "Race");
assert.equal(pickDefaultSession(["Sprint Shootout", "Sprint"]), "Sprint Shootout");
assert.equal(pickDefaultSession(["Sprint Qualifying", "Sprint Shootout"]), "Sprint Qualifying");
assert.equal(pickDefaultSession(["Sprint"]), "Sprint");
assert.equal(pickDefaultSession(["Practice 1", "Practice 2"]), "Practice 2");
assert.equal(pickDefaultSession([]), "Qualifying");
assert.equal(fallbackSession(["Qualifying", "Race"]), "Race", "fallback prefers the race");
assert.equal(fallbackSession(["Qualifying", "Sprint"]), "Qualifying");

// Compatible session: same name, then the renamed sprint qualifying, else the default.
assert.equal(resolveCompatibleSession([], "Race"), "Race");
assert.equal(resolveCompatibleSession(["Race"], "Race"), "Race");
assert.equal(resolveCompatibleSession(["Sprint Shootout", "Race"], "Sprint Qualifying"), "Sprint Shootout");
assert.equal(resolveCompatibleSession(["Sprint Qualifying", "Race"], "Sprint Shootout"), "Sprint Qualifying");
assert.equal(resolveCompatibleSession(["Qualifying", "Race"], "Sprint"), "Qualifying");

// Regulation eras and the cross-era label.
assert.equal(getRegulationEraShort(2026), "Active-Aero");
assert.equal(getRegulationEraShort(2022), "Ground-Effect");
assert.equal(getRegulationEraShort(2021), "Turbo-Hybrid");
assert.equal(buildCrossEraBannerLabel([2025]), null);
assert.equal(buildCrossEraBannerLabel([2025, 2025]), null, "the same year twice is one era");
assert.equal(buildCrossEraBannerLabel([2024, 2026]), "Cross-Era Mode: 2026 Active-Aero vs 2024 Ground-Effect");
assert.equal(buildCrossEraBannerLabel([2023, 2024]), "Cross-Era Mode: 2024 vs 2023 Ground-Effect", "one era is named once");
assert.equal(buildCrossEraBannerLabel([2019, 2026, 2023]), "Cross-Era Mode: 2026 Active-Aero vs 2023 · 2019");

// Keys.
assert.equal(buildEraContextKey(2025, 24, "Race"), "2025:24:Race");
assert.equal(buildTelemetryKey(2025, 24, "Race", "VER", 39), "2025:24:Race:VER:39");

// Compare link: year:round:code[:lap], comma separated, at most two entries, bad tokens skipped.
assert.deepEqual(parseCompareParam(null), []);
assert.deepEqual(parseCompareParam(""), []);
assert.deepEqual(parseCompareParam("2024:24:ham:44"), [{ year: 2024, round: 24, driverCode: "HAM", lapNumber: 44 }]);
assert.deepEqual(parseCompareParam("2024:24:HAM"), [{ year: 2024, round: 24, driverCode: "HAM", lapNumber: null }]);
assert.deepEqual(parseCompareParam("2024:24:HAM:"), [{ year: 2024, round: 24, driverCode: "HAM", lapNumber: null }], "empty lap");
assert.deepEqual(parseCompareParam("2024:24:HAM:0")[0]!.lapNumber, null, "lap 0 is not a lap");
assert.deepEqual(parseCompareParam("2024:24:HAM:1.5")[0]!.lapNumber, null, "laps are whole numbers");
assert.deepEqual(parseCompareParam(" 2024 : 24 : ham ".replace(/ /g, "")), [{ year: 2024, round: 24, driverCode: "HAM", lapNumber: null }]);
assert.deepEqual(parseCompareParam("2024:24"), [], "needs a driver");
assert.deepEqual(parseCompareParam("2024:0:HAM,2024:31:HAM,2036:5:HAM,x:5:HAM,2024:5:"), [], "round 1-30, year up to 2035, a code");
assert.deepEqual(parseCompareParam("1950:5:HAM"), [], "no telemetry before the lap-data era");
assert.equal(parseCompareParam("2024:1:A,2024:2:B,2024:3:C").length, 2, "at most two");
assert.deepEqual(parseCompareParam("bad,2024:2:B").map((e) => e.driverCode), ["B"], "a bad token does not stop the rest");

// Lap choice: the requested lap if the driver has it, else the fastest lap, else the first.
const lap = (lapNumber: number) => ({ lapNumber });
const group = { laps: [lap(3), lap(5), lap(8)], fastestLap: lap(5) };
assert.equal(chooseLapNumber(group, 8), 8);
assert.equal(chooseLapNumber(group, 9999), 5, "an unknown lap falls back to the fastest");
assert.equal(chooseLapNumber(group, undefined), 5);
assert.equal(chooseLapNumber(group, null), 5);
assert.equal(chooseLapNumber(group, Number.NaN), 5);
assert.equal(chooseLapNumber({ laps: [lap(3), lap(4)], fastestLap: null }, 99), 3, "no fastest lap: the first lap");
assert.equal(chooseLapNumber({ laps: [lap(3), lap(4)], fastestLap: null }, 4), 4);

console.log("check-telemetry-session: ok");
