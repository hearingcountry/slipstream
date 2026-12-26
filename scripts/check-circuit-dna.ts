// Self-check: Circuit DNA summary. Run: pnpm check:circuit-dna
import assert from "node:assert/strict";
import type { CircuitEraPolePoint } from "../src/shared/types";
import type { SessionLapsBundleResponse, TiTelemetryPayload, TiWeather } from "../src/shared/types";
import type { DriverLapGroup } from "../src/client/lib/telemetry-math";
import { buildCircuitDna, median } from "../src/client/modules/atlas/lib/circuit-dna";
import {
  brakingZones,
  cornerMix,
  elevationRangeM,
  fastestCleanLap,
  lapCandidates,
  loadLapSample,
  sessionWeather,
  topSpeedKph,
  type LapSample,
  type LapSampleRace,
  type LapSource,
} from "../src/client/modules/atlas/lib/circuit-dna-lap";

const race = (
  year: number,
  overrides: Partial<CircuitEraPolePoint> = {},
): CircuitEraPolePoint => ({
  year,
  round: 1,
  poleMillis: null,
  poleText: null,
  poleDriverCode: null,
  poleTeamColor: null,
  winnerDriverCode: null,
  winnerTeamColor: null,
  overtakesCount: null,
  pitStopCount: null,
  pitLaneAvgSec: null,
  ...overrides,
});

// median: odd, even, empty
assert.equal(median([30, 10, 20]), 20, "odd count takes the middle value");
assert.equal(median([10, 20, 30, 40]), 25, "even count averages the two middle values");
assert.equal(median([]), null, "no values, no median");

// pole: zero and null are not laps; median pole lap, seasons, sample
const poles = buildCircuitDna(
  [
    race(2019, { poleMillis: 80_500 }),
    race(2020, { poleMillis: null }),
    race(2021, { poleMillis: 79_000 }),
    race(2022, { poleMillis: 0 }),
  ],
  null,
);
assert.deepEqual(poles.rows, [
  { id: "pole", headline: 79.75, detail: null, parts: null, firstSeason: 2019, lastSeason: 2021, sample: 2 },
]);

// an alternate-layout outlier (Sakhir 2020, 53.377 s) must not set the headline
const withOutlier = buildCircuitDna(
  [race(2019, { poleMillis: 90_000 }), race(2020, { poleMillis: 53_377 }), race(2021, { poleMillis: 91_000 }), race(2022, { poleMillis: 92_000 })],
  null,
);
assert.equal(withOutlier.rows[0].headline, 90.5, "median ignores a single outlier");

// overtakes: null is unknown (not zero), counts give median and most
const overtakes = buildCircuitDna(
  [
    race(2018, { overtakesCount: 10 }),
    race(2019, { overtakesCount: null }),
    race(2020, { overtakesCount: 40 }),
    race(2021, { overtakesCount: 20 }),
    race(2022, { overtakesCount: 30 }),
  ],
  null,
);
const passRow = overtakes.rows.find((r) => r.id === "overtakes");
assert.ok(passRow, "overtakes row exists when counts exist");
assert.equal(passRow.headline, 25, "median of 10, 20, 30, 40 (null excluded)");
assert.equal(passRow.detail, 40, "most overtakes in one race");
assert.equal(passRow.sample, 4, "four races have a count");
assert.equal(passRow.firstSeason, 2018);
assert.equal(passRow.lastSeason, 2022);

// pit lane: races without stops are left out; detail is total stops
const pit = buildCircuitDna(
  [
    race(2018, { pitStopCount: 20, pitLaneAvgSec: 22 }),
    race(2019, { pitStopCount: null, pitLaneAvgSec: null }),
    race(2020, { pitStopCount: 4, pitLaneAvgSec: 24 }),
  ],
  null,
);
const pitRow = pit.rows.find((r) => r.id === "pitLane");
assert.ok(pitRow, "pit row exists");
assert.equal(pitRow.headline, 23, "median of race averages 22 and 24");
assert.equal(pitRow.detail, 24, "total stops across the two races");
assert.equal(pitRow.sample, 2, "races with a pit lane time");

// elevation: venue altitude is one fixed record, with no season range
const high = buildCircuitDna([], 2285);
assert.deepEqual(high.rows, [
  { id: "elevation", headline: 2285, detail: null, parts: null, firstSeason: null, lastSeason: null, sample: 1 },
]);
assert.equal(buildCircuitDna([], null).rows.length, 0, "no altitude, no elevation row");

// a payload from before these fields existed leaves the new rows out and does not throw
const legacy = buildCircuitDna(
  [{ ...race(2019, { poleMillis: 90_000 }), overtakesCount: undefined, pitStopCount: undefined } as unknown as CircuitEraPolePoint],
  null,
);
assert.deepEqual(legacy.rows.map((r) => r.id), ["pole"], "legacy payload keeps only pole");

// nothing recorded: no rows, and every database category is a gap with a reason (lap categories wait for the lap read)
const empty = buildCircuitDna([], null);
assert.equal(empty.rows.length, 0);
assert.deepEqual(empty.gaps.map((g) => g.id), ["pole", "elevation", "overtakes", "pitLane"], "static gaps only until lap files are read");
assert.ok(empty.gaps.every((g) => g.status === "none" && g.reason === "static"));
assert.equal(empty.lapPending, true, "lap rows are pending until a sample exists");

// ---- lap data ----
const lapRace = (year: number, o: Partial<LapSampleRace> = {}): LapSampleRace => ({
  year, round: 1, topSpeedKph: null, brakingZones: null, maxBrakeDropKph: null, elevationRangeM: null, trackTempC: null, wet: null, ...o,
});
const sample = (o: Partial<LapSample>): LapSample => ({ races: [], corners: null, cornersFailed: false, failed: 0, candidates: 3, ...o });

// speed trap: glitches are not cars; null when nothing is readable
const trapLap = (o: Record<string, number | null>) => ({ speedTrapKph: null, finishLineKph: null, speedI1Kph: null, speedI2Kph: null, ...o });
const groups = (laps: Array<Record<string, unknown>>) => [{ driverCode: "AAA", laps }] as unknown as DriverLapGroup[];
assert.equal(topSpeedKph(groups([trapLap({ speedTrapKph: 310 }), trapLap({ finishLineKph: 322 }), trapLap({ speedI1Kph: 999 }), trapLap({ speedI2Kph: 0 })])), 322, "best reading in range");
assert.equal(topSpeedKph(groups([trapLap({}), trapLap({ speedI1Kph: 12 })])), null, "no usable reading is null, not 0");
assert.equal(fastestCleanLap(groups([
  { isCleanFlyingLap: true, lapTimeSec: 80, lapNumber: 3 },
  { isCleanFlyingLap: false, lapTimeSec: 70, lapNumber: 4 },
  { isCleanFlyingLap: true, lapTimeSec: 79, lapNumber: 5 },
]))?.lapNumber, 5, "an unclean quicker lap is skipped");

// braking: two close presses are one zone; a light dab is not heavy; no brake channel is null
const tel = (speed: number[], brake: number[], z?: number[]) =>
  ({ speed, brake, distance: speed.map((_, i) => i * 10), z, time: [], rpm: [], gear: [], throttle: [], drs: [], rel_distance: [], x: [], y: [] }) as unknown as TiTelemetryPayload["tel"];
// segments of [speed, brake] samples 10 m apart: cruise, a heavy zone (-180), cruise, a dab (-40), cruise, a heavy zone (-200)
const cruise = Array.from({ length: 6 }, () => [300, 0]);
const seg = [...cruise, [300, 100], [250, 100], [200, 100], [150, 100], [120, 100], [140, 0], ...cruise, [300, 100], [280, 100], [260, 100], [270, 0], ...cruise, [310, 100], [220, 100], [120, 100], [110, 100], [200, 0], ...cruise];
const speeds = seg.map((x) => x[0]);
const brakes = seg.map((x) => x[1]);
const zones = brakingZones(tel(speeds, brakes));
assert.equal(zones?.count, 2, "two heavy zones, the dab does not count");
assert.equal(zones?.maxDropKph, 200, "most speed shed in one zone");
assert.equal(brakingZones(tel(speeds, brakes.map((b) => (b ? 1 : 0))))?.count, 2, "an on/off brake channel (0 and 1) counts the same");
assert.equal(brakingZones(tel(speeds, speeds.map(() => 0))), null, "no brake channel is unknown, not zero zones");
assert.equal(brakingZones(tel(speeds, brakes.slice(1))), null, "columns that do not line up are refused");
assert.equal(brakingZones(null), null);

// lap height: tenths of a metre; flat or short is null
assert.equal(elevationRangeM(Array.from({ length: 60 }, (_, i) => 3654 + i * 17)), (59 * 17) / 10, "z is in tenths of a metre");
assert.equal(elevationRangeM(Array(60).fill(100)), null, "a flat lap has no range");
assert.equal(elevationRangeM(Array(10).fill(1)), null, "too few samples");
assert.equal(elevationRangeM(undefined), null);

// corner map: counts sections by class and the lap share on straights
const map = cornerMix({ SectionType: ["Straight", "Medium", "Straight", "Low", "High", "Straight"], SectionStartPercent: [0, 20, 30, 50, 60, 80], SectionEndPercent: [20, 30, 50, 60, 80, 100], LayoutYear: 2022 });
assert.deepEqual(map, { low: 1, medium: 1, high: 1, straightPct: 60, layoutYear: 2022 });
assert.equal(cornerMix({ SectionType: ["Straight", "Straight"], SectionStartPercent: [0, 50], SectionEndPercent: [50, 100] }), null, "straights only is no corner map");
assert.equal(cornerMix({ SectionType: ["Low", "High"], SectionStartPercent: [0], SectionEndPercent: [50, 100] }), null, "mismatched columns are refused");
assert.equal(cornerMix({}), null);

// weather: median track temperature, a stray 0 °C is dropped, 5 % rain makes it wet
const wx = (wTT: number[], rainOf: number) => ({ wTT, wR: wTT.map((_, i) => i < rainOf) }) as unknown as TiWeather;
assert.deepEqual(sessionWeather(wx([30, 0, 32, 34], 0)), { trackTempC: 32, wet: false });
assert.deepEqual(sessionWeather(wx(Array(20).fill(25), 1)), { trackTempC: 25, wet: true });
assert.deepEqual(sessionWeather(null), { trackTempC: null, wet: null }, "no weather file is unknown, not dry");

// lap rows: medians per race, sample and seasons count only races that have the value
const full = buildCircuitDna([], null, sample({
  races: [
    lapRace(2023, { topSpeedKph: 330, brakingZones: 8, maxBrakeDropKph: 200, elevationRangeM: 40, trackTempC: 30, wet: false }),
    lapRace(2024, { topSpeedKph: 340, brakingZones: null, elevationRangeM: 44, trackTempC: 20, wet: true }),
    lapRace(2025, { topSpeedKph: 350, brakingZones: 10, maxBrakeDropKph: 240, elevationRangeM: null, trackTempC: null, wet: null }),
  ],
  corners: { year: 2025, mix: { low: 3, medium: 2, high: 4, straightPct: 41.2, layoutYear: 2022 } },
}));
const byId = (id: string) => full.rows.find((r) => r.id === id);
assert.deepEqual([byId("topSpeed")?.headline, byId("topSpeed")?.detail, byId("topSpeed")?.sample], [340, 350, 3]);
assert.deepEqual([byId("braking")?.headline, byId("braking")?.detail, byId("braking")?.sample, byId("braking")?.firstSeason, byId("braking")?.lastSeason], [9, 240, 2, 2023, 2025], "the race without a brake channel is left out");
assert.deepEqual([byId("lapElevation")?.headline, byId("lapElevation")?.detail, byId("lapElevation")?.sample], [42, 44, 2]);
assert.deepEqual([byId("weather")?.headline, byId("weather")?.detail, byId("weather")?.sample], [25, 1, 2], "one wet session of two");
assert.deepEqual(byId("corners"), { id: "corners", headline: 9, detail: 41.2, parts: [3, 2, 4], firstSeason: 2022, lastSeason: 2022, sample: 1 });
assert.equal(full.lapPending, false);
assert.ok(full.gaps.every((g) => g.reason === "static"), "only the database categories are gaps here");

// gaps: no sessions, files failed, and channel empty are three different answers
const gapOf = (d: ReturnType<typeof buildCircuitDna>, id: string) => d.gaps.find((g) => g.id === id);
const pre = buildCircuitDna([], null, sample({ candidates: 0 }));
assert.deepEqual(gapOf(pre, "topSpeed"), { id: "topSpeed", status: "none", reason: "noSessions" }, "a pre-2018 venue has no telemetry");
const broken = buildCircuitDna([], null, sample({ failed: 3, cornersFailed: true }));
assert.deepEqual(gapOf(broken, "braking"), { id: "braking", status: "unchecked", reason: "readFailed" }, "failed reads are unknown, not none");
assert.deepEqual(gapOf(broken, "corners"), { id: "corners", status: "unchecked", reason: "readFailed" });
const blank = buildCircuitDna([], null, sample({ races: [lapRace(2025)] }));
assert.deepEqual(gapOf(blank, "braking"), { id: "braking", status: "none", reason: "noBrake" });
assert.deepEqual(gapOf(blank, "weather"), { id: "weather", status: "none", reason: "noWeather" });
assert.deepEqual(gapOf(blank, "corners"), { id: "corners", status: "none", reason: "noMap" });
assert.ok(blank.rows.every((r) => !["topSpeed", "braking", "lapElevation", "weather", "corners"].includes(r.id)), "no zero rows for missing lap values");

// loader: newest sessions first, pre-2018 and pole-less races skipped, a failed session replaced by an older one, files read once
const points = [
  race(2017, { round: 1, poleMillis: 80_000 }),
  race(2019, { round: 1, poleMillis: 80_000 }),
  race(2020, { round: 1, poleMillis: null }),
  race(2021, { round: 1, poleMillis: 80_000 }),
  race(2022, { round: 1, poleMillis: 80_000 }),
  race(2023, { round: 1, poleMillis: 80_000 }),
];
assert.deepEqual(lapCandidates(points).map((p) => p.year), [2023, 2022, 2021, 2019], "newest first, no 2017, no race without a pole time");
const asked: string[] = [];
const bundle = (year: number) => ({ weather: { wTT: [30, 31, 32], wR: [false, false, false] }, drivers: [], laps: { drv: ["AAA"], lap: [1], time: [80], status: ["1"], pout: [null], pin: [null], del: [false], vst: [320 + (year % 10)], vi1: [null], vi2: [null], vfl: [null] } }) as unknown as SessionLapsBundleResponse;
const source: LapSource = {
  getSessionLaps: async (year) => {
    asked.push(`laps ${year}`);
    if (year === 2022) throw new Error("404");
    return bundle(year);
  },
  getLapTelemetry: async () => { throw new Error("no telemetry"); },
  getSessionCorners: async () => ({ SectionType: ["Straight", "Low"], SectionStartPercent: [0, 50], SectionEndPercent: [50, 100], LayoutYear: 2020 }),
};
const loaded = await loadLapSample(points, source);
assert.deepEqual(loaded.races.map((r) => r.year), [2023, 2021, 2019], "2022 failed and 2019 replaced it");
assert.equal(loaded.failed, 1);
assert.equal(loaded.races[0].topSpeedKph, 323, "speed trap read from the laps file");
assert.equal(loaded.races[0].brakingZones, null, "telemetry that failed to load leaves braking unknown");
assert.deepEqual(loaded.races[0].trackTempC, 31);
assert.equal(loaded.corners?.mix.layoutYear, 2020);
assert.equal(loaded.candidates, 4);
