// Self-check: the Race Story only states what the data proves.
import assert from "node:assert/strict";
import { buildRaceStory, championshipLine } from "../src/client/modules/race/lib/race-story";
import { extractTrackStatusBands, type ParsedLap, type TrackStatusBand } from "../src/client/modules/race/components/race-utils";
import type { RaceResultRow, TiSessionInfo } from "../src/shared/types";

const row = (p: Partial<RaceResultRow>): RaceResultRow =>
  ({ positionNumber: null, driverCode: "XXX", driverName: "Some Driver", laps: 3, gapMillis: null, gapText: null, gridPosition: null, fastestLap: false, fastestLapTime: null, ...p }) as RaceResultRow;
const results = [
  row({ positionNumber: 1, driverCode: "VER", driverName: "Max Verstappen", gridPosition: 1 }),
  row({ positionNumber: 2, driverCode: "PIA", driverName: "Oscar Piastri", gridPosition: 5, gapMillis: 1672, gapText: "+1.672", fastestLap: true, fastestLapTime: "1:27.335" }),
  row({ positionNumber: 3, driverCode: "HAM", driverName: "Lewis Hamilton", gridPosition: 9 }),
  row({ positionNumber: null, driverCode: "BOR", driverName: "Gabriel Bortoleto", gridPosition: 20 }),
];
const lapRow = (o: { driverCode: string; lap: number; position?: number | null; timeSec?: number | null; stint?: number | null; compound?: string }) =>
  ({ position: null, timeSec: null, stint: null, compound: "UNKNOWN", tyreLife: null, fresh: false, isPitIn: false, isPitOut: false, ...o });
const lead = (codes: number[]) => codes.map((lap) => lapRow({ driverCode: "VER", lap, position: 1 }));
const base = { session: "Race", results, pitStops: [], laps: [], bands: [], hasRain: false, rainShare: 0 };
const text = (i: Parameters<typeof buildRaceStory>[0]) => buildRaceStory(i).map((l) => l.text);

assert.deepEqual(buildRaceStory({ ...base, session: "Qualifying" }), [], "no story outside Race/Sprint");
assert.deepEqual(buildRaceStory({ ...base, results: [] }), [], "no story without a winner");

// "ahead at the end of every lap" needs a P1 entry for every lap.
assert.equal(text({ ...base, laps: lead([1, 2, 3]) })[0], "Verstappen won the race from pole by 1.672s, ahead at the end of all 3 laps.");
assert.equal(text({ ...base, laps: lead([1, 3]) })[0], "Verstappen won the race from pole by 1.672s.", "one missing lap kills the claim");
assert.equal(text(base)[0], "Verstappen won the race from pole by 1.672s.", "no lap data, no claim");

// Grid gain and mover (needs +3); retirements are ignored.
const climb = text({ ...base, results: [results[0], results[1], row({ positionNumber: 3, driverCode: "HAM", driverName: "Lewis Hamilton", gridPosition: 9 }), results[3]] });
assert.ok(climb.includes("Biggest climb: Hamilton, P9 to P3 (+6)."));
assert.equal(text({ ...base, results: [results[0], row({ positionNumber: 2, gridPosition: 3 }), row({ positionNumber: 3, gridPosition: 4 })] }).some((t) => t.startsWith("Biggest")), false, "+1 and +2 are not a story");
assert.equal(text({ ...base, results: [row({ ...results[0], gridPosition: 4 }), results[1]] })[0], "Verstappen won the race by 1.672s, up 3 places from P4.");

// The winner can be the biggest climber: the winner line states the gain, and no second line repeats it.
const ace = row({ positionNumber: 1, driverCode: "ACE", driverName: "Alpha Ace", gridPosition: 10 });
const berger = row({ positionNumber: 4, driverCode: "BER", driverName: "Bo Berger", gridPosition: 8 });
assert.deepEqual(text({ ...base, results: [ace, berger] }), ["Ace won the race, up 9 places from P10."], "winner +9 beats +4: winner line only, no contradiction");
// Winner gains less than another car: the other car gets the line, the winner line keeps its own gain.
assert.deepEqual(text({ ...base, results: [row({ ...ace, gridPosition: 2 }), berger] }), ["Ace won the race, up 1 place from P2.", "Biggest climb: Berger, P8 to P4 (+4)."], "winner +1 loses to +4");
// Tie at +4: the better finish (the winner) keeps it, so no line for the other car.
assert.deepEqual(text({ ...base, results: [row({ ...ace, gridPosition: 5 }), berger] }), ["Ace won the race, up 4 places from P5."], "tie at +4: better finish wins");
// Tie between two non-winners at +3: the better finish is named, whatever the row order.
const p2 = row({ positionNumber: 2, driverCode: "P2X", driverName: "Carl Second", gridPosition: 5 });
const p3 = row({ positionNumber: 3, driverCode: "P3X", driverName: "Dan Third", gridPosition: 6 });
assert.ok(text({ ...base, results: [results[0], p3, p2] }).includes("Biggest climb: Second, P5 to P2 (+3)."), "tie at +3: P2 beats P3 regardless of order");
// No grid data: no climb line, and the winner line has no "up N places".
assert.deepEqual(text({ ...base, results: [row({ ...ace, gridPosition: null }), row({ positionNumber: 2, driverName: "Bo Berger", gridPosition: null })] }), ["Ace won the race."], "no grid, no climb");
// A retirement (no classified position) never counts as a climb, even from a deep grid slot.
assert.equal(text({ ...base, results: [results[0], row({ positionNumber: null, driverCode: "RET", driverName: "Rex Retired", gridPosition: 20 })] }).some((t) => t.startsWith("Biggest")), false, "retirement is not a climb");

// Neutralisations.
const sc = buildRaceStory({ ...base, bands: [{ startLap: 12, endLap: 15, status: "4" }, { startLap: 40, endLap: 40, status: "4" }, { startLap: 30, endLap: 31, status: "6" }] }).find((l) => l.key === "neutral");
assert.equal(sc?.text, "2 safety cars (5 laps: 12–15, 40), 1 VSC (2 laps: 30–31).");
assert.equal(sc?.lap, 12);
assert.ok(text({ ...base, bands: [{ startLap: 2, endLap: 2, status: "5" }] }).includes("1 red flag (1 lap: 2)."));

// Pit stops only for the Grand Prix, fastest lap number only when the time matches.
const pits = [{ driverCode: "ALB", driverSurname: "Albon", lap: 15, durationSec: 1.95 }, { driverCode: "HAM", driverSurname: "Hamilton", lap: 36, durationSec: 2.08 }];
assert.equal(buildRaceStory({ ...base, pitStops: pits }).find((l) => l.key === "pit")?.lap, 15);
assert.equal(buildRaceStory({ ...base, session: "Sprint", pitStops: pits }).some((l) => l.key === "pit"), false, "sprint has no DHL pit stops");

// Winner's stop count from the DHL list (lap null: never a guess-game event). No stops listed for the winner, no line.
const stops = [{ driverCode: "VER", driverSurname: "Verstappen", lap: 15, durationSec: 2.1 }, { driverCode: "VER", driverSurname: "Verstappen", lap: 36, durationSec: 2.3 }, { driverCode: "HAM", driverSurname: "Hamilton", lap: 20, durationSec: 2.0 }];
const strategy = (i: Parameters<typeof buildRaceStory>[0], locale?: "en" | "id") => buildRaceStory(i, locale).find((l) => l.key === "strategy");
assert.deepEqual(strategy({ ...base, pitStops: stops }), { key: "strategy", text: "Strategy: Verstappen, 2 pit stops.", lap: null }, "winner's two stops");
assert.equal(strategy({ ...base, pitStops: [stops[2]] }), undefined, "winner with no listed stops: no line");
assert.equal(strategy({ ...base, session: "Sprint", pitStops: stops }), undefined, "sprint: no strategy line");
assert.equal(strategy({ ...base, pitStops: stops }, "id")?.text, "Strategi: Verstappen, 2 pit stop.", "id: strategy line");
// Tyre order: the winner's stints must start at lap 1, reach the last lap and name a compound on every stint. Otherwise no line.
const tyre = (i: Parameters<typeof buildRaceStory>[0], locale?: "en" | "id") => buildRaceStory(i, locale).find((l) => l.key === "tyres");
const ver = (lap: number, stint: number, compound: string) => lapRow({ driverCode: "VER", lap, stint, compound });
const twoStints = [ver(1, 1, "MEDIUM"), ver(2, 1, "MEDIUM"), ver(3, 2, "HARD")];
assert.deepEqual(tyre({ ...base, laps: twoStints }), { key: "tyres", text: "Tyres: medium, then hard.", lap: null }, "two stints in order");
assert.equal(tyre({ ...base, laps: twoStints }, "id")?.text, "Ban: sedang, lalu keras.", "id: tyre order");
assert.equal(tyre({ ...base, session: "Sprint", laps: twoStints })?.text, "Tyres: medium, then hard.", "sprint tyre order too");
assert.equal(tyre({ ...base, laps: [ver(2, 1, "MEDIUM"), ver(3, 2, "HARD")] }), undefined, "lap 1 has no data: no line");
assert.equal(tyre({ ...base, laps: twoStints.slice(0, 2) }), undefined, "last lap has no data: no line");
assert.equal(tyre({ ...base, laps: [ver(1, 1, "MEDIUM"), ver(2, 1, "MEDIUM"), ver(3, 2, "UNKNOWN")] }), undefined, "a stint with no known compound: no line");
assert.equal(tyre(base), undefined, "no lap data, no line");

const fl = (laps: Parameters<typeof buildRaceStory>[0]["laps"]) => buildRaceStory({ ...base, laps }).find((l) => l.key === "fastest");
assert.equal(fl([lapRow({ driverCode: "PIA", lap: 41, position: 2, timeSec: 87.335 })])?.lap, 41);
assert.equal(fl([lapRow({ driverCode: "PIA", lap: 41, position: 2, timeSec: 88.1 })])?.lap, null);
assert.equal(fl([])?.text, "Fastest lap: Piastri, 1:27.335.");

// Weather and the replay helper.
assert.ok(text({ ...base, hasRain: true, rainShare: 0.381 }).includes("Wet race: rain in 38% of the weather readings."));

// Finish link: the winner line links to the last lap only when the lead-at-the-end claim is made.
assert.equal(buildRaceStory({ ...base, laps: lead([1, 2, 3]) })[0].lap, 3, "lead claim links to the final lap");
assert.equal(buildRaceStory({ ...base, laps: lead([1, 3]) })[0].lap, null, "no lead claim, no finish link");

// Points: the top three classified scorers in finishing order, as the last line. No points data, no line.
const scored = [
  row({ positionNumber: 1, driverCode: "VER", driverName: "Max Verstappen", gridPosition: 1, points: 25 }),
  row({ positionNumber: 2, driverCode: "PIA", driverName: "Oscar Piastri", gridPosition: 5, points: 18 }),
  row({ positionNumber: 3, driverCode: "HAM", driverName: "Lewis Hamilton", gridPosition: 9, points: 15 }),
  row({ positionNumber: 4, driverCode: "NOR", driverName: "Lando Norris", gridPosition: 3, points: 12 }),
  row({ positionNumber: null, driverCode: "RET", driverName: "Rex Retired", gridPosition: 20, points: 0 }),
];
const lastLine = (i: Parameters<typeof buildRaceStory>[0]) => {
  const lines = buildRaceStory(i);
  return lines[lines.length - 1];
};
assert.deepEqual(lastLine({ ...base, results: scored }), { key: "points", text: "Points: Verstappen 25, Piastri 18, Hamilton 15.", lap: null }, "top three scorers, no fourth");
assert.equal(lastLine({ ...base, results: scored, hasRain: true, rainShare: 0.2 }).key, "points", "points comes after the weather line");
assert.equal(lastLine({ ...base, session: "Sprint", results: scored }).text, "Points: Verstappen 25, Piastri 18, Hamilton 15.", "sprint points use the sprint results");
assert.equal(buildRaceStory(base).some((l) => l.key === "points"), false, "no points data, no points line");

// Championship line: the leader's lead after this round, and how it moved from the round before (Race only; the rest of the story is unchanged).
const srow = (round: number, position: number, driverId: string, driverName: string, points: number) => ({ round, position, driverId, driverName, points });
const champ = (standings: ReturnType<typeof srow>[], round = 2, locale: "en" | "id" = "en") => championshipLine(standings, round, locale)?.text ?? null;
const st1 = [srow(1, 1, "RUS", "George Russell", 25), srow(1, 2, "ANT", "Kimi Antonelli", 18)];
const st2 = [srow(2, 1, "RUS", "George Russell", 51), srow(2, 2, "ANT", "Kimi Antonelli", 47)];
assert.equal(champ([...st1, ...st2]), "Championship: Russell leads by 4 points, down from 7.", "lead shrinks from 7 to 4");
assert.equal(champ([...st1, ...st2], 2, "id"), "Klasemen: Russell memimpin dengan selisih 4 poin, turun dari 7.", "id: lead shrinks");
assert.equal(champ([...st1, srow(2, 1, "RUS", "George Russell", 60), srow(2, 2, "ANT", "Kimi Antonelli", 47)]), "Championship: Russell leads by 13 points, up from 7.", "lead grows");
assert.equal(champ([...st1, srow(2, 1, "RUS", "George Russell", 44), srow(2, 2, "ANT", "Kimi Antonelli", 37)]), "Championship: Russell leads by 7 points, unchanged.", "lead unchanged");
assert.equal(champ([...st1, srow(2, 1, "RUS", "George Russell", 44), srow(2, 2, "ANT", "Kimi Antonelli", 43)]), "Championship: Russell leads by 1 point, down from 7.", "one point is singular");
assert.equal(champ([...st1, srow(2, 1, "ANT", "Kimi Antonelli", 44), srow(2, 2, "RUS", "George Russell", 42)]), "Championship: Antonelli takes the lead, ahead by 2 points.", "new leader");
assert.equal(champ([...st1, srow(2, 1, "ANT", "Kimi Antonelli", 44), srow(2, 2, "RUS", "George Russell", 42)], 2, "id"), "Klasemen: Antonelli merebut puncak, unggul 2 poin.", "id: new leader");
assert.equal(champ(st1, 1), "Championship: Russell leads by 7 points.", "round 1: no round before, so no 'from'");
assert.equal(champ(st1, 1, "id"), "Klasemen: Russell memimpin dengan selisih 7 poin.", "id: round 1");
assert.equal(champ(st2), "Championship: Russell leads by 4 points.", "round before missing from the data: no 'from'");
assert.equal(champ([...st1, srow(2, 1, "RUS", "George Russell", 44), srow(2, 2, "ANT", "Kimi Antonelli", 44)]), null, "tie for the lead: no line");
assert.equal(champ(st1), null, "round 2 missing: no line");
assert.equal(champ([...st2].reverse().concat([...st1].reverse())), "Championship: Russell leads by 4 points, down from 7.", "row order does not matter");

const withChamp = (extra: Partial<Parameters<typeof buildRaceStory>[0]> = {}) => buildRaceStory({ ...base, round: 2, standings: [...st1, ...st2], ...extra });
assert.equal(withChamp().at(-1)?.key, "championship", "after points, last line");
assert.equal(withChamp().at(-1)?.lap, null, "championship line is not a guess-game event");
assert.equal(withChamp({ session: "Sprint" }).some((l) => l.key === "championship"), false, "sprint: the round standings include the race, so no line");
assert.equal(withChamp({ standings: undefined }).some((l) => l.key === "championship"), false, "no standings, no line");
assert.equal(withChamp({ standings: [] }).some((l) => l.key === "championship"), false, "empty standings, no line");
assert.equal(withChamp({ round: undefined }).some((l) => l.key === "championship"), false, "no round, no line");

// Track status bands: real 2026 timelines (raw track_status + each lap's end time), checked against the raw events by hand.
// Format per band: status:startLap-endLap.
const sessionWith = (start: number, Time: number[], Status: string[]) =>
  ({ session_start_time: start, track_status: { Time, Status, Message: Status } }) as unknown as TiSessionInfo;
const lapsEnding = (ends: number[]) => ends.map((sessionTimeSec, i) => ({ lap: i + 1, sessionTimeSec }) as unknown as ParsedLap);
const bandsOf = (bands: TrackStatusBand[]) => bands.map((b) => `${b.status}:${b.startLap}-${b.endLap}`);

// 2026 R12 Race (Dutch GP): red flag at 3525.4-3677.1 s, VSCs at 9472.2-9729.8 s and 10658.9-10722.6 s.
const r12 = extractTrackStatusBands(
  sessionWith(3405.791,
    [0, 1415.485, 1417.057, 2771.141, 3493.788, 3525.416, 3677.062, 3677.928, 4441.635, 4491.949, 4500.732, 4504.133, 4524.46, 4542.851, 4594.279, 5326.268, 5389.72, 5584.451, 5585.936, 9441.35, 9472.189, 9718.65, 9729.771, 10658.903, 10710.518, 10722.607, 11166.738],
    ["2", "1", "2", "1", "2", "5", "1", "2", "1", "2", "1", "2", "1", "2", "1", "2", "1", "2", "1", "2", "6", "7", "1", "6", "7", "1", "2"]),
  lapsEnding([3489.37, 3616.695, 5319.132, 5518.339, 5659.776, 5737.622, 5814.627, 5891.657, 5968.915, 6046.259, 6123.544, 6200.765, 6277.942, 6355.182, 6432.624, 6510.13, 6587.595, 6668.111, 6745.625, 6823.06, 6902.369, 6989.03, 7064.999, 7141.265, 7217.409, 7298.39, 7374.907, 7451.61, 7528.209, 7604.804, 7681.334, 7758.292, 7835.133, 7911.99, 7988.934, 8066.11, 8143.028, 8219.79, 8297.192, 8374.924, 8452.247, 8529.082, 8608.966, 8686.921, 8763.026, 8835.407, 8911.936, 8990.687, 9066.537, 9142.479, 9218.244, 9293.832, 9370.172, 9447.856, 9545.49, 9649.7, 9750.621, 9826.202, 9901.676, 9977.095, 10052.531, 10128.015, 10203.648, 10279.313, 10354.774, 10430.834, 10506.239, 10581.538, 10656.721, 10749.807, 10824.891, 10889.313]),
  72,
  "Race",
);
assert.deepEqual(bandsOf(r12), ["5:2-3", "6:55-57", "6:70-70"], "R12: red 3525-3677 s is lap 2-3; VSC 9472-9730 s is lap 55-57; VSC 10659-10723 s is lap 70");

// 2026 R02 Sprint (Chinese GP): one safety car at 4059.5-4518.4 s.
const r2 = extractTrackStatusBands(
  sessionWith(2801.459,
    [0, 198.993, 202.133, 333.013, 428.238, 464.807, 1165.514, 1186.716, 1227.842, 1237.215, 2874.341, 2881.522, 4027.837, 4059.474, 4518.363],
    ["2", "1", "2", "1", "2", "1", "2", "1", "2", "1", "2", "1", "2", "4", "1"]),
  lapsEnding([2903.584, 3001.249, 3098.785, 3196.857, 3293.886, 3391.421, 3488.788, 3586.669, 3685.15, 3782.719, 3880.491, 3977.557, 4087.625, 4243.508, 4392.167, 4535.763, 4631.639, 4726.392, 4821.4]),
  19,
  "Sprint",
);
assert.deepEqual(bandsOf(r2), ["4:13-16"], "R02 Sprint: safety car 4059-4518 s is lap 13-16");

// 2026 R23 Race (Abu Dhabi GP): VSCs at 3479.2-3531.3 s (lap 2) and 6793.5-6883.9 s (lap 38-39).
const r23 = extractTrackStatusBands(
  sessionWith(3362.279,
    [0, 439.523, 786.124, 787.709, 788.13, 795.976, 3417.947, 3479.165, 3519.666, 3531.3, 6782, 6793.527, 6869.809, 6883.871],
    ["2", "1", "2", "1", "2", "1", "2", "6", "7", "1", "2", "6", "7", "1"]),
  lapsEnding([3455.794, 3562.208, 3651.814, 3741.291, 3830.869, 3920.742, 4010.519, 4100.127, 4190.039, 4279.875, 4369.826, 4459.816, 4550.133, 4640.283, 4731.967, 4826.977, 4917.249, 5007.411, 5097.806, 5193.733, 5283.937, 5373.531, 5462.809, 5552.478, 5642.205, 5731.901, 5821.917, 5911.846, 6002.408, 6092.012, 6183.497, 6276.767, 6371.972, 6461.927, 6558.284, 6646.558, 6736.69, 6836.144, 6937.389, 7025.724, 7113.923, 7202.204, 7290.529, 7379.114, 7467.825, 7556.136, 7644.312, 7732.76, 7821.05, 7909.661, 7998.314, 8087.846, 8176.774, 8265.304, 8353.715, 8442.562, 8531.641, 8620.857]),
  58,
  "Race",
);
assert.deepEqual(bandsOf(r23), ["6:2-2", "6:38-39"], "R23: VSC 3479-3531 s is lap 2; VSC 6794-6884 s is lap 38-39");

// A band still open at the end of the feed (red flag that never cleared) must not claim laps with no data.
const lapEnds10 = Array.from({ length: 10 }, (_, i) => 100 * (i + 1));
const openRed = extractTrackStatusBands(sessionWith(0, [0, 750], ["1", "5"]), lapsEnding(lapEnds10), 12, "Race");
assert.deepEqual(bandsOf(openRed), ["5:8-10"], "data ends at lap 10 of 12: the open red flag stops at lap 10");

// Indonesian wording (locale "id"): same facts, comma decimals, no plural for lap, posisi and bendera merah.
const idText = (i: Parameters<typeof buildRaceStory>[0]) => buildRaceStory(i, "id").map((l) => l.text);
assert.deepEqual(buildRaceStory(base, "en"), buildRaceStory(base), "explicit en equals the default");
assert.deepEqual(idText({ ...base, laps: lead([1, 2, 3]) }), [
  "Verstappen memenangi balapan dari pole dengan selisih 1,672s, memimpin di semua 3 lap.",
  "Kenaikan terbesar: Hamilton, dari P9 ke P3 (+6).",
  "Lap tercepat: Piastri, 1:27,335.",
], "id: winner, biggest climb and fastest lap");
assert.deepEqual(idText({ ...base, session: "Sprint", results: [ace, berger] }), ["Ace memenangi sprint, naik 9 posisi dari P10."], "id: sprint noun and posisi");
assert.equal(idText({ ...base, results: [results[0], row({ positionNumber: 2, driverName: "Oscar Piastri", gapText: "+2 laps", gridPosition: 5 })] })[0], "Verstappen memenangi balapan dari pole dengan selisih 2 lap.", "id: laps down margin");
assert.equal(idText({ ...base, hasRain: true, rainShare: 0.381 }).at(-1), "Kondisi basah saat balapan: hujan pada 38% pembacaan cuaca.", "id: wet line");
assert.equal(idText({ ...base, results: scored }).at(-1), "Poin: Verstappen 25, Piastri 18, Hamilton 15.", "id: points line");
const idSc = buildRaceStory({ ...base, bands: [{ startLap: 12, endLap: 15, status: "4" }, { startLap: 40, endLap: 40, status: "4" }, { startLap: 30, endLap: 31, status: "6" }] }, "id").find((l) => l.key === "neutral");
assert.equal(idSc?.text, "2 safety car (5 lap: 12–15, 40), 1 VSC (2 lap: 30–31).", "id: safety car and VSC counts");
assert.equal(buildRaceStory({ ...base, bands: [{ startLap: 2, endLap: 2, status: "5" }] }, "id").find((l) => l.key === "neutral")?.text, "1 bendera merah (1 lap: 2).", "id: red flag");
assert.equal(buildRaceStory({ ...base, pitStops: pits }, "id").find((l) => l.key === "pit")?.text, "Pit stop tercepat: Albon, 1,95 dtk.", "id: pit stop with comma decimal");
assert.equal(buildRaceStory({ ...base, session: "Qualifying" }, "id").length, 0, "id: still no story outside Race and Sprint");

console.log("race story checks passed");
