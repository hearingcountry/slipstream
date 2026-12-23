// Self-check: stray 0 °C sensor samples must not reach the weather UI, and one rain sample must not make a session wet.
import assert from "node:assert/strict";
import { cleanTempSeries, extractWeatherSummary } from "../src/client/modules/race/components/race-utils";
import { summarizeQualiDeltas } from "../src/client/modules/compare/components/compare-helpers";
import type { SharedCircuitDuel, TiWeather } from "../src/shared/types";

const weather = (n: number, rainCount: number, tt: number[] = Array(n).fill(30)): TiWeather =>
  ({
    wT: Array.from({ length: n }, (_, i) => i * 60),
    wTT: tt,
    wAT: tt.map((v) => (v === 0 ? 0 : v - 8)),
    wH: Array(n).fill(50),
    wWS: Array(n).fill(2),
    wR: Array.from({ length: n }, (_, i) => i < rainCount),
  }) as unknown as TiWeather;

// zero filter
assert.deepEqual(cleanTempSeries([31, 0, 29, 28]), [31, null, 29, 28], "lone 0 is dropped in a warm session");
assert.deepEqual(cleanTempSeries([2, 0, 3]), [2, 0, 3], "cold sessions keep their zeros");
assert.deepEqual(cleanTempSeries([31, null, "30"]), [31, null, 30], "missing values stay missing");
const warm = extractWeatherSummary(weather(4, 0, [31, 0, 29, 28]));
assert.equal(warm.minTrackTemp, 28, "min ignores the 0 sample");
assert.ok(Math.abs((warm.avgAirTemp as number) - 21.33) < 0.01, "air average ignores the 0 sample");

// 5% rain rule
const rain = (n: number, k: number) => extractWeatherSummary(weather(n, k));
assert.equal(rain(84, 1).hasRain, false, "1 of 84 is dry");
assert.equal(rain(160, 7).hasRain, false, "7 of 160 is dry");
assert.equal(rain(191, 32).hasRain, true, "32 of 191 is wet");
assert.equal(rain(254, 80).hasRain, true, "80 of 254 is wet");
assert.equal(rain(160, 106).hasRain, true, "106 of 160 is wet");
assert.equal(rain(20, 1).hasRain, true, "exactly 5% is wet");
assert.ok(Math.abs(rain(160, 8).rainShare - 0.05) < 1e-9, "rainShare is a 0..1 share");
assert.equal(extractWeatherSummary(null).rainShare, 0);

// compare: median, and outliers stay out of best / biggest
const duel = (ms: number | null, name: string) => ({ qualiDeltaMs: ms, circuitName: name }) as SharedCircuitDuel;
const q = summarizeQualiDeltas([duel(1000, "a"), duel(2000, "b"), duel(3000, "c"), duel(20800, "Interlagos"), duel(-14100, "Vegas"), duel(null, "n")]);
assert.equal(q.validCount, 5);
assert.equal(q.medianMs, 2000, "median counts outliers but is not dragged by them");
assert.equal(q.best?.circuitName, "a");
assert.equal(q.biggest?.circuitName, "c");
console.log("weather ok");
