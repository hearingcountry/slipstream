// Self-check for seasons before 2018. The importer rules always run. When the seeds and the F1DB
// release are in .cache, every season is also loaded in memory and compared with F1DB.
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildUniqueDriverCodes, describeEngineEntries, mergeSharedDrives } from "./lib/historic.ts";
import type { F1dbConstructorStanding, F1dbDriver, F1dbRaceResult } from "./lib/f1db.ts";

const driver = (id: string, firstName: string, lastName: string, abbreviation: string | null, totalRaceStarts: number) =>
  ({ id, firstName, lastName, abbreviation, totalRaceStarts }) as F1dbDriver;
const codes = buildUniqueDriverCodes(
  [driver("phil", "Phil", "Hill", "HIL", 48), driver("graham", "Graham", "Hill", "HIL", 175), driver("damon", "Damon", "Hill", "HIL", 115), driver("hans", "Hans", "Herrmann", null, 18)],
  [{ year: 1962, driverId: "phil" }, { year: 1962, driverId: "graham" }, { year: 1996, driverId: "damon" }, { year: 1962, driverId: "hans" }],
);
assert.equal(codes.get("graham"), "HIL", "the driver with more starts keeps the code");
assert.notEqual(codes.get("phil"), "HIL", "two drivers of one season never share a code");
assert.equal(codes.get("damon"), "HIL", "a code may return in another season");
assert.equal(codes.get("hans"), "HER", "a missing code comes from the surname");

const drive = (over: Partial<F1dbRaceResult>) =>
  ({ round: 4, constructorId: "alfa-romeo", sharedCar: false, positionNumber: null, positionText: "DNF", points: null, polePosition: false, fastestLap: false, gridPositionNumber: null, gridPositionText: null, ...over }) as F1dbRaceResult;
const merged = mergeSharedDrives(
  [
    drive({ driverId: "fagioli", driverNumber: 8, positionNumber: 1, positionText: "1", positionDisplayOrder: 1, points: 4, gridPositionNumber: 7 }),
    drive({ driverId: "fangio", driverNumber: 8, positionNumber: 1, positionText: "1", positionDisplayOrder: 2, points: 5, sharedCar: true }),
    drive({ driverId: "fagioli", driverNumber: 4, positionNumber: 11, positionText: "11", positionDisplayOrder: 13, sharedCar: true }),
    drive({ driverId: "fangio", driverNumber: 4, positionNumber: 11, positionText: "11", positionDisplayOrder: 12, polePosition: true, gridPositionNumber: 1 }),
  ],
  (id) => id,
);
assert.equal(merged.length, 2, "one row per driver, even after a car swap");
assert.deepEqual(merged.map((r) => [r.driverId, r.positionNumber, r.points, r.gridPositionNumber, r.polePosition]),
  [["fagioli", 1, 4, 7, false], ["fangio", 1, 5, 1, true]]);
assert.equal(merged[1].note, "Shared car 8 with fagioli. Also drove car 4 (P11).");

const entry = (engineManufacturerId: string, points: number, positionNumber: number) =>
  ({ engineManufacturerId, points, positionNumber }) as F1dbConstructorStanding;
assert.equal(describeEngineEntries(entry("Climax", 48, 1), [], String), null);
assert.equal(describeEngineEntries(entry("Climax", 48, 1), [entry("Maserati", 3, 5)], String),
  "Counts the cars with Climax engines. Counted separately: Maserati engines, 3 points (P5).");

const seedDir = ".cache/seeds";
const years = fs.existsSync(seedDir)
  ? fs.readdirSync(seedDir).map((f) => Number(/^seed_(\d{4})\.sql$/.exec(f)?.[1])).filter(Boolean).sort((a, b) => b - a)
  : [];
const release = fs.existsSync(".cache/f1db")
  ? fs.readdirSync(".cache/f1db").filter((d) => fs.existsSync(`.cache/f1db/${d}/extracted/package/data`)).sort().at(-1)
  : undefined;

if (!release || !years.includes(1950)) {
  console.log("check-historic: importer rules ok, no seeds or F1DB release in .cache to compare");
  process.exit(0);
}

const db = new DatabaseSync(":memory:");
for (const file of fs.readdirSync("migrations").sort()) db.exec(fs.readFileSync(`migrations/${file}`, "utf8"));
for (const year of years) db.exec(fs.readFileSync(`${seedDir}/seed_${year}.sql`, "utf8")); // newest first, as documented
const one = <T>(sql: string, ...args: Array<string | number>) => db.prepare(sql).get(...args) as T;
const f1db = <T>(name: string): T[] =>
  JSON.parse(fs.readFileSync(`.cache/f1db/${release}/extracted/package/data/f1db-${name}.json`, "utf8")).filter((r: { year: number }) => years.includes(r.year));

// Facts anyone can look up.
const table = (kind: "driver" | "constructor", year: number) =>
  db.prepare(`SELECT ${kind}_id AS id, points, wins FROM ${kind}_standings WHERE season_year = ? AND round = (SELECT max(round) FROM ${kind}_standings WHERE season_year = ?) ORDER BY position LIMIT 2`)
    .all(year, year) as Array<{ id: string; points: number; wins: number }>;
assert.equal(table("driver", 1950)[0].id, "nino-farina");
assert.equal(table("constructor", 1957).length, 0, "no constructors' title before 1958");
assert.equal(table("constructor", 1958)[0].id, "vanwall");
assert.deepEqual([table("constructor", 1988)[0].id, table("constructor", 1988)[0].wins], ["mclaren", 15]);
assert.deepEqual(table("driver", 1984).map((d) => d.points), [72, 71.5], "Lauda beat Prost by half a point");
const [first, second] = table("driver", 2008);
assert.deepEqual([first.id, first.points - second.points], ["lewis-hamilton", 1]);
assert.equal(one<{ n: number }>("SELECT count(*) AS n FROM race_results WHERE season_year = 1951 AND round = 4 AND position_number = 1").n, 2, "Fagioli and Fangio share the 1951 French GP");

// Champions and season totals of every season against F1DB.
const same = (label: string, mine: unknown, theirs: unknown) => { assert.deepEqual(mine, theirs, label); compared++; };
let compared = 0;
interface Standing { year: number; positionNumber: number | null; points: number; driverId?: string; constructorId?: string }
for (const kind of ["driver", "constructor"] as const) {
  for (const s of f1db<Standing>(`seasons-${kind}-standings`).filter((s) => s.positionNumber === 1)) {
    const top = table(kind, s.year)[0];
    same(`${s.year} ${kind} champion`, [top?.id, top?.points], [s[`${kind}Id`], s.points]);
  }
}
const totals = new Map(
  (db.prepare(`SELECT season_year || driver_id AS key, sum(position_text NOT IN ('DNS','DNQ','DNPQ','DNP','EX','WD')) AS starts,
      sum(ifnull(position_number = 1, 0)) AS wins, sum(ifnull(position_number <= 3, 0)) AS podiums, sum(fastest_lap) AS fastestLaps
    FROM race_results WHERE session_type = 'race' GROUP BY 1`).all() as Array<Record<string, number>>).map((r) => [r.key as unknown as string, r]),
);
interface SeasonDriver { year: number; driverId: string; totalRaceEntries: number; totalRaceStarts: number; totalRaceWins: number; totalPodiums: number; totalFastestLaps: number }
for (const s of f1db<SeasonDriver>("seasons-drivers").filter((s) => s.totalRaceEntries > 0)) {
  const t = totals.get(`${s.year}${s.driverId}`);
  same(`${s.year} ${s.driverId} starts, wins, podiums, fastest laps`,
    [t?.starts, t?.wins, t?.podiums, t?.fastestLaps],
    [s.totalRaceStarts, s.totalRaceWins, s.totalPodiums, s.totalFastestLaps]);
}
assert.equal(one<{ n: number }>("SELECT count(*) AS n FROM (SELECT 1 FROM season_entrants GROUP BY season_year, driver_code HAVING count(DISTINCT driver_id) > 1)").n, 0, "codes are unique in every season");
assert.equal(one<{ n: number }>("SELECT count(*) AS n FROM races WHERE season_year < 2018 AND (circuit_svg IS NULL OR circuit_svg = '')").n, 0, "every old race has its own circuit layout");
assert.equal(one<{ n: number }>("SELECT count(*) AS n FROM seasons WHERE year < 2018 AND ti_repo <> ''").n, 0, "old seasons never point at TracingInsights");
console.log(`check-historic: ok, ${years.length} seasons and ${compared} season facts match F1DB ${release}`);
