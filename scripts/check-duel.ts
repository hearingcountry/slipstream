// Self-check: laps of other seasons must land on this track, rebuilt layouts must be refused, and every car must cross the line at 0.
import assert from "node:assert/strict";
import type { TiTelemetryPayload } from "../src/shared/types";
import { cornerExitGap, fitLapToCircuit, lapLabel, orderSeasons, parseCameraParam, parseDriverParam, parseVsParam, timedGaps } from "../src/client/lib/nightflight-duel";
import { buildLapOnCircuit, lapTimeAtProgress, runUpSec, sampleDriverAtTime } from "../src/client/lib/nightflight-track";
import type { BuiltCircuit3D, CircuitCorner3D, NightFlightLapEntry, SplineFrame3D } from "../src/client/lib/nightflight-types";

// An oval of about 5 km: unlike a circle it has a long and a short side, so a wrong shift cannot hide
const N = 420, A = 1100, B = 420;
const at = (u: number) => [A * Math.cos(u * 2 * Math.PI), B * Math.sin(u * 2 * Math.PI)] as const;
const raw = Array.from({ length: 6000 }, (_, i) => at(i / 6000));
const cum = [0];
for (let i = 1; i <= raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i % 6000][0] - raw[i - 1][0], raw[i % 6000][1] - raw[i - 1][1]));
const LEN = cum[6000];
/** The point `m` metres after the line. */
const along = (m: number) => {
  const d = ((m % LEN) + LEN) % LEN;
  const i = Math.max(1, cum.findIndex((c) => c >= d));
  return at((i - 1 + (d - cum[i - 1]) / (cum[i] - cum[i - 1])) / 6000);
};
const frames: SplineFrame3D[] = Array.from({ length: N }, (_, i) => {
  const s = (i / N) * LEN, [x, z] = along(s), [ax, az] = along(s - 2), [bx, bz] = along(s + 2), l = Math.hypot(bx - ax, bz - az);
  return {
    progress: i / N, sMeters: s, pos: [x, 0, z], tangent: [(bx - ax) / l, 0, (bz - az) / l], right: [-(bz - az) / l, 0, (bx - ax) / l],
    up: [0, 1, 0], sector: 1, curvature: 0, speedHintKph: 200, isStraightZone: false,
  };
});
const circuit = {
  frames, totalLengthM: LEN, origin: { cx: 0, cy: 0, minZ: 0, scale: 0.1, zScale: 0 },
} as unknown as BuiltCircuit3D;

/** Telemetry at 200 km/h as the API sends it: decimetres, y up, its own clock; `from` and `to` are metres past the line. */
const MPS = 200 / 3.6;
function telemetry(from: number, to: number, shift = [0, 0], bend = (_m: number) => 0): TiTelemetryPayload {
  const count = Math.round((to - from) / MPS / 0.13), m = Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
  const xz = m.map((d) => { const [x, z] = along(d), k = 1 + bend(d) / Math.hypot(x, z); return [x * k - shift[0], z * k - shift[1]]; });
  const same = (v: number) => m.map(() => v);
  return {
    tel: {
      time: m.map((d) => (d - from) / MPS), x: xz.map((p) => p[0] * 10), y: xz.map((p) => -p[1] * 10), distance: m.map((d) => d - from),
      rel_distance: m.map((d) => (((d % LEN) + LEN) % LEN) / LEN), speed: same(200), rpm: same(11000), gear: same(7), throttle: same(100), brake: same(0), drs: same(0),
    },
  };
}
const entry = (season: number, lapTimeSec: number) => ({
  key: `${season}-VER`, season, driverCode: "VER", driverName: "Max Verstappen", lapNumber: 9, lapTimeSec, s1Sec: null, s2Sec: null,
}) as NightFlightLapEntry;

// Alignment
const shifted = fitLapToCircuit(telemetry(0, LEN, [60, -28]).tel, circuit);
assert.equal(shifted.verdict, "same");
assert.ok(Math.hypot(shifted.dx - 60, shifted.dz + 28) < 0.5, `shift found: ${shifted.dx.toFixed(2)}, ${shifted.dz.toFixed(2)}`);
assert.ok(shifted.p95M < 1, "the aligned lap lies on the track");

// Comparable layouts: racing lines may differ, a 30 m chicane may not, and holes in the data are not a layout
assert.equal(fitLapToCircuit(telemetry(0, LEN, [60, -28], (m) => 5 * Math.sin(m / 90)).tel, circuit).verdict, "same");
assert.equal(fitLapToCircuit(telemetry(0, LEN, [60, -28], (m) => (m > 2000 && m < 2200 ? 30 : 0)).tel, circuit).verdict, "layout");
const holed = telemetry(0, LEN).tel;
for (let i = 150; i < 420; i++) { holed.x[i] = holed.x[150]; holed.y[i] = holed.y[150]; }
assert.equal(fitLapToCircuit(holed, circuit).verdict, "gaps");

// Run-up: 10 s of the lap before, ending on the line at time 0, whatever the season's origin or the wait in the garage
const lapSec = LEN / MPS;
const a = buildLapOnCircuit({ ...entry(2025, lapSec), payload: telemetry(0, LEN), previousLap: telemetry(-3000, 0) }, circuit, null);
const b = buildLapOnCircuit({ ...entry(2024, lapSec + 1), payload: telemetry(0, LEN, [60, -28]), previousLap: telemetry(-LEN * 0.6, 0, [60, -28]) }, circuit, null, shifted);
for (const lap of [a, b]) {
  assert.ok(Math.abs(runUpSec(lap) - 10) < 0.11, `run-up lasts ${runUpSec(lap)} s`);
  assert.ok(Math.abs(sampleDriverAtTime(lap, 0, circuit).progress) < 1e-6, "on the line at 0");
  const before = sampleDriverAtTime(lap, -5, circuit);
  assert.ok(Math.abs((1 - before.progress) * LEN - 5 * MPS) < 12, `5 s out: ${((1 - before.progress) * LEN).toFixed(0)} m to go`);
  let prev = sampleDriverAtTime(lap, -9.9, circuit);
  for (let t = -9.8; t < 3; t += 0.1) {
    const s = sampleDriverAtTime(lap, t, circuit), kph = (Math.hypot(s.x - prev.x, s.z - prev.z) / 0.1) * 3.6;
    assert.ok(Math.abs(kph - 200) < 5, `${t.toFixed(1)} s: ${kph.toFixed(0)} km/h, no jump at the line`);
    prev = s;
  }
}
const without = (previousLap: TiTelemetryPayload | null) => buildLapOnCircuit({ ...entry(2025, lapSec), payload: telemetry(0, LEN), previousLap }, circuit, null);
assert.equal(runUpSec(without(null)), 0, "no lap before, no run-up");
assert.equal(runUpSec(without(telemetry(-200, 0))), 0, "too short");
assert.equal(runUpSec(without(telemetry(-3000, -500))), 0, "ends far from the line");
assert.equal(sampleDriverAtTime(without(null), -5, circuit).timeSec, 0, "a lap without run-up waits on the line");

// URL
assert.deepEqual(parseVsParam("2024-ver", 2025), { lineup: "seasons", season: 2024, code: "VER" });
assert.deepEqual(parseVsParam("2025-NOR", 2025), { lineup: "battle", season: 2025, code: "NOR" });
assert.equal(parseVsParam("poles", 2025).lineup, "poles");
for (const bad of [null, "", "2024", "2024-", "1890-VER", "2024-VERS", "<script>", "solo"]) assert.equal(parseVsParam(bad, 2025).lineup, "solo", `vs=${bad}`);
assert.equal(parseDriverParam(" ver "), "VER");
assert.equal(parseDriverParam("../x"), null);
assert.deepEqual([null, "track", "onboard", "tcam", "nonsense"].map(parseCameraParam), ["heli", "orbit", "chase", "tcam", "heli"]);

const years = (list: number[], page: number) => orderSeasons(list.map((seasonYear) => ({ seasonYear })), page).map((r) => r.seasonYear);
assert.deepEqual(years([2026, 2025, 2024, 2020, 2020, 2022], 2024), [2022, 2020, 2025, 2026], "nearest earlier season first");
assert.equal(lapLabel(entry(2024, 1), true), "VER 24");

// Corner exit: the gap is read at the exit, shown from there to the next apex, and b is one second slower over the lap
const turn = (n: number, progress: number, exitProgress: number) => ({
  number: n, letter: "", label: `T${n}`, progress, exitProgress, distanceM: 0, x: 0, y: 0, z: 0, direction: "Left", apexSpeedKph: null,
}) as CircuitCorner3D;
const turns = [turn(1, 0.2, 0.22), turn(2, 0.6, 0.62)];
assert.equal(cornerExitGap(a, b, turns, 0.21), null, "between apex and exit: nothing yet");
const first = cornerExitGap(a, b, turns, 0.23);
assert.equal(first?.corner.label, "T1");
assert.ok(first && first.gapSec > 0 && Math.abs(first.gapSec - 0.22) < 0.05, `gap at T1 exit: ${first?.gapSec}`);
assert.equal(cornerExitGap(a, b, turns, 0.5)?.corner.label, "T1", "still T1 until the next apex");
assert.equal(cornerExitGap(a, b, turns, 0.61), null, "T2 apex reached, T2 exit not yet");
assert.equal(cornerExitGap(a, b, turns, 0.7)?.corner.label, "T2");
assert.equal(cornerExitGap(a, b, turns, 0.05), null, "after the line nothing from the lap before");
assert.equal(cornerExitGap(a, b, [turn(1, 0.9, 1.02)], 0.03), null, "an exit over the line belongs to the lap before");
assert.equal(cornerExitGap(a, b, [turn(1, 0.9, 0.93)], 0.95)?.corner.label, "T1", "last corner: shown to the end of the lap");

// Origin of a gap: only the sector ends and the line are differences of official times, everything between is read off the trace
const timed = (s1: number, s2: number, sectors: [number, number], pin: boolean) => {
  const pa = buildLapOnCircuit({ ...entry(2025, lapSec), s1Sec: s1, s2Sec: s2, payload: telemetry(0, LEN) }, circuit, null);
  const pb = buildLapOnCircuit({ ...entry(2024, lapSec + 1), s1Sec: sectors[0], s2Sec: sectors[1], payload: telemetry(0, LEN) }, circuit, pin ? pa : null);
  return { pa, pb, gaps: timedGaps(pa, pb) };
};
const pinned = timed(25, 30, [25.4, 30.3], true);
assert.deepEqual(pinned.gaps.map((g) => g.point), ["s1", "s2", "line"], "pinned laps: both sector ends and the line are timing");
assert.ok(Math.abs(pinned.gaps[0].gapSec - 0.4) < 1e-9 && Math.abs(pinned.gaps[1].gapSec - 0.7) < 1e-9, "sector gaps are the cumulative official differences");
assert.ok(Math.abs(pinned.gaps[2].gapSec - 1) < 1e-9 && pinned.gaps[2].progress === 1, "the line is the lap-time difference");
for (const g of pinned.gaps) {
  const traced = lapTimeAtProgress(pinned.pb, g.progress % 1) - lapTimeAtProgress(pinned.pa, g.progress % 1);
  assert.ok(g.point === "line" || Math.abs(traced - g.gapSec) < 0.05, `${g.point}: the trace shows the same number as the timing`);
}
assert.deepEqual(timed(25, 30, [25.4, 30.3], false).gaps.map((g) => g.point), ["line"], "laps not pinned to the sector lines: only the line is timing");
assert.deepEqual(timedGaps({ ...pinned.pa, s2Sec: null }, pinned.pb).map((g) => g.point), ["s1", "line"], "no sector 2 time: that end stays an estimate");
assert.deepEqual(timedGaps({ ...pinned.pa, s1Sec: null, s2Sec: null }, pinned.pb).map((g) => g.point), ["line"], "no sector times: only the line");
assert.ok(timedGaps(pinned.pb, pinned.pa).every((g) => Math.abs(g.gapSec + timedGaps(pinned.pa, pinned.pb).find((h) => h.point === g.point)!.gapSec) < 1e-9), "swapping the laps flips the sign");
console.log("duel ok");
