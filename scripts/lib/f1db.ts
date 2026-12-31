import * as fs from "node:fs";
import * as path from "node:path";
import * as tar from "tar";
import {
  downloadFileIfMissing,
  fetchJson,
  fetchTextWithFallback,
  getGithubHeaders,
  mapWithConcurrency,
} from "./http.ts";
import type { F1dbConstructorChronology, F1dbSeasonConstructor } from "./constructor-history.ts";

export interface F1dbReleaseAsset {
  name: string;
  browser_download_url: string;
}

export interface F1dbRelease {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  assets: F1dbReleaseAsset[];
}

export interface F1dbConstructor {
  id: string;
  name: string;
  fullName: string;
  countryId: string | null;
  totalChampionshipWins: number;
  totalRaceWins: number;
  totalPodiums: number;
  totalPolePositions: number;
  totalRaceStarts: number;
}

export interface F1dbDriver {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  fullName: string;
  abbreviation: string | null;
  permanentNumber: string | number | null;
  nationalityCountryId: string | null;
  dateOfBirth: string | null;
  totalRaceStarts: number;
}

export interface F1dbCircuit {
  id: string;
  name: string;
  fullName: string;
  type: string | null;
  direction: string | null;
  placeName: string | null;
  countryId: string | null;
  latitude: number | null;
  longitude: number | null;
  length: number | null;
  turns: number | null;
}

export interface F1dbGrandPrix {
  id: string;
  name: string;
  fullName: string;
  shortName: string;
  abbreviation: string;
  countryId: string | null;
}

export interface F1dbChassis {
  id: string;
  constructorId: string;
  name: string;
  fullName: string;
}

export interface F1dbEngine {
  id: string;
  engineManufacturerId: string;
  name: string;
  fullName: string;
}

export interface F1dbEngineManufacturer {
  id: string;
  name: string;
  countryId: string | null;
}

export interface F1dbSeasonEntrantDriver {
  year: number;
  entrantId: string;
  constructorId: string;
  engineManufacturerId: string;
  driverId: string;
  rounds: number[];
  roundsText: string | null;
  testDriver: boolean;
}

export interface F1dbSeasonEntrantConstructor {
  year: number;
  entrantId: string;
  constructorId: string;
  engineManufacturerId: string;
}

export interface F1dbSeasonEntrantChassis {
  year: number;
  entrantId: string;
  constructorId: string;
  engineManufacturerId: string;
  chassisId: string;
}

export interface F1dbSeasonEntrantEngine {
  year: number;
  entrantId: string;
  constructorId: string;
  engineManufacturerId: string;
  engineId: string;
}

export interface F1dbRace {
  id: number;
  year: number;
  round: number;
  date: string;
  time: string | null;
  grandPrixId: string;
  officialName: string;
  circuitId: string;
  circuitLayoutId: string | null;
  circuitType: string | null;
  direction: string | null;
  courseLength: number | null;
  turns: number | null;
  laps: number | null;
  distance: number | null;
  scheduledLaps: number | null;
  freePractice1Date?: string | null;
  freePractice1Time?: string | null;
  freePractice2Date?: string | null;
  freePractice2Time?: string | null;
  freePractice3Date?: string | null;
  freePractice3Time?: string | null;
  qualifyingDate?: string | null;
  qualifyingTime?: string | null;
  sprintQualifyingDate?: string | null;
  sprintQualifyingTime?: string | null;
  sprintRaceDate: string | null;
  sprintRaceTime?: string | null;
  sprintQualifyingDate: string | null;
}

export interface F1dbRaceResult {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  positionNumber: number | null;
  positionText: string;
  driverNumber: string | number | null;
  driverId: string;
  constructorId: string;
  engineManufacturerId: string;
  /** True for a driver who took over another driver's car. */
  sharedCar: boolean;
  laps: number | null;
  time: string | null;
  timeMillis: number | null;
  gap: string | null;
  gapMillis: number | null;
  interval: string | null;
  reasonRetired: string | null;
  points: number | null;
  polePosition: boolean;
  gridPositionNumber: number | null;
  gridPositionText: string | null;
  positionsGained: number | null;
  fastestLap: boolean;
}

export interface F1dbStartingGridPosition {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  positionNumber: number | null;
  positionText: string;
  driverNumber: string | number | null;
  driverId: string;
  constructorId: string;
  qualificationPositionNumber: number | null;
  qualificationPositionText: string | null;
  gridPenalty: string | null;
  gridPenaltyPositions: number | null;
  time: string | null;
  timeMillis: number | null;
}

export interface F1dbQualifyingResult {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  positionNumber: number | null;
  positionText: string;
  driverNumber: string | number | null;
  driverId: string;
  constructorId: string;
  time: string | null;
  timeMillis: number | null;
  q1: string | null;
  q1Millis: number | null;
  q2: string | null;
  q2Millis: number | null;
  q3: string | null;
  q3Millis: number | null;
  gap: string | null;
  gapMillis: number | null;
  laps: number | null;
}

export interface F1dbDriverStanding {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  positionNumber: number | null;
  positionText: string;
  driverId: string;
  points: number;
  championshipWon: boolean;
}

export interface F1dbConstructorStanding {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  positionNumber: number | null;
  positionText: string;
  constructorId: string;
  engineManufacturerId: string | null;
  points: number;
  championshipWon: boolean;
}

export interface F1dbPitStop {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  driverNumber: string | number | null;
  driverId: string;
  constructorId: string;
  stop: number;
  lap: number;
  time: string | null;
  timeMillis: number | null;
}

export interface F1dbDotdResult {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  positionNumber: number | null;
  driverId: string;
  constructorId: string;
  percentage: number | null;
}

export interface F1dbFastestLap {
  raceId: number;
  year: number;
  round: number;
  positionDisplayOrder: number;
  positionNumber: number | null;
  driverId: string;
  constructorId: string;
  lap: number | null;
  time: string | null;
  timeMillis: number | null;
}

export interface F1dbDataset {
  tag: string;
  constructors: F1dbConstructor[];
  /** Every constructor since 1950, including ones not in this season. */
  constructorNames: Map<string, string>;
  constructorSeasons: F1dbSeasonConstructor[];
  constructorChronology: F1dbConstructorChronology[];
  drivers: F1dbDriver[];
  /** Every driver and season entry since 1950, to keep driver codes unique within a season. */
  allDrivers: F1dbDriver[];
  allEntries: F1dbSeasonEntrantDriver[];
  circuits: F1dbCircuit[];
  grandsPrix: F1dbGrandPrix[];
  chassis: F1dbChassis[];
  engines: F1dbEngine[];
  engineManufacturers: F1dbEngineManufacturer[];
  seasonEntrantsDrivers: F1dbSeasonEntrantDriver[];
  seasonEntrantsConstructors: F1dbSeasonEntrantConstructor[];
  seasonEntrantsChassis: F1dbSeasonEntrantChassis[];
  seasonEntrantsEngines: F1dbSeasonEntrantEngine[];
  races: F1dbRace[];
  raceResults: F1dbRaceResult[];
  sprintResults: F1dbRaceResult[];
  startingGridPositions: F1dbStartingGridPosition[];
  sprintStartingGridPositions: F1dbStartingGridPosition[];
  qualifyingResults: F1dbQualifyingResult[];
  sprintQualifyingResults: F1dbQualifyingResult[];
  driverStandings: F1dbDriverStanding[];
  constructorStandings: F1dbConstructorStanding[];
  pitStops: F1dbPitStop[];
  dotdResults: F1dbDotdResult[];
  fastestLaps: F1dbFastestLap[];
}

const SPLITTED_ASSET_NAME = "f1db-json-splitted.tgz";

function parseF1dbTagVersion(tag: string): [number, number, number] | null {
  const match = /^v(\d+)\.(\d+)\.(\d+)/i.exec(tag.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareTagDesc(a: string, b: string): number {
  const va = parseF1dbTagVersion(a);
  const vb = parseF1dbTagVersion(b);
  if (va && vb) {
    if (va[0] !== vb[0]) return vb[0] - va[0];
    if (va[1] !== vb[1]) return vb[1] - va[1];
    if (va[2] !== vb[2]) return vb[2] - va[2];
  } else if (va) {
    return -1;
  } else if (vb) {
    return 1;
  }
  return b.localeCompare(a);
}

function findCachedF1dbRelease(
  season: number,
  cacheRoot: string,
): { tag: string; tgzPath: string; extractedDir: string } | null {
  const f1dbRoot = path.join(cacheRoot, "f1db");
  if (!fs.existsSync(f1dbRoot)) return null;

  const entries = fs.readdirSync(f1dbRoot, { withFileTypes: true });
  const candidates: Array<{ tag: string; tgzPath: string; extractedDir: string }> = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const version = parseF1dbTagVersion(entry.name);
    if (!version || version[0] < season) continue;

    const tagDir = path.join(f1dbRoot, entry.name);
    const tgzPath = path.join(tagDir, SPLITTED_ASSET_NAME);
    const extractedDir = path.join(tagDir, "extracted");

    const hasTgz = fs.existsSync(tgzPath) && fs.statSync(tgzPath).size > 0;
    let hasExtracted = false;
    if (fs.existsSync(extractedDir)) {
      try {
        locateDataDir(extractedDir);
        hasExtracted = true;
      } catch {
        hasExtracted = false;
      }
    }

    if (hasExtracted || hasTgz) {
      candidates.push({ tag: entry.name, tgzPath, extractedDir });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => compareTagDesc(a.tag, b.tag));
  return candidates[0];
}

async function resolveF1dbRelease(season: number): Promise<{ tag: string; downloadUrl: string }> {
  const releases = await fetchJson<F1dbRelease[]>(
    "https://api.github.com/repos/f1db/f1db/releases?per_page=30",
    { headers: getGithubHeaders() },
  );
  if (!releases || releases.length === 0) {
    throw new Error("Could not fetch releases from f1db/f1db");
  }

  const valid = releases
    .filter((r) => !r.draft && r.assets.some((a) => a.name === SPLITTED_ASSET_NAME))
    .sort((a, b) => compareTagDesc(a.tag_name, b.tag_name));
  if (valid.length === 0) {
    throw new Error(`No f1db/f1db release found containing ${SPLITTED_ASSET_NAME}`);
  }

  // f1db archives are cumulative (1950..releaseYear); prefer latest stable release >= target season
  const coversSeason = (r: F1dbRelease): boolean => {
    const version = parseF1dbTagVersion(r.tag_name);
    return version !== null && version[0] >= season;
  };

  const chosen =
    valid.find((r) => !r.prerelease && coversSeason(r)) ??
    valid.find((r) => coversSeason(r)) ??
    valid.find((r) => !r.prerelease) ??
    valid[0];

  const asset = chosen.assets.find((a) => a.name === SPLITTED_ASSET_NAME);
  if (!asset) {
    throw new Error(`Asset ${SPLITTED_ASSET_NAME} missing on release ${chosen.tag_name}`);
  }

  return { tag: chosen.tag_name, downloadUrl: asset.browser_download_url };
}

function locateDataDir(extractedRoot: string): string {
  const candidates = [
    path.join(extractedRoot, "package", "data"),
    path.join(extractedRoot, "data"),
    extractedRoot,
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "f1db-races.json"))) {
      return dir;
    }
  }
  throw new Error(`Could not locate f1db-races.json inside extracted archive at ${extractedRoot}`);
}

function readJsonFile<T>(dataDir: string, fileName: string, optional = false): T[] {
  const fullPath = path.join(dataDir, fileName);
  if (!fs.existsSync(fullPath)) {
    if (optional) return [];
    throw new Error(`Required f1db file missing: ${fullPath}`);
  }
  return JSON.parse(fs.readFileSync(fullPath, "utf8")) as T[];
}

export async function loadF1dbForSeason(
  season: number,
  cacheRoot: string,
  options: { forceRefresh?: boolean } = {},
): Promise<F1dbDataset> {
  let tag: string;
  let tgzPath: string;
  let extractedDir: string;

  const cached = !options.forceRefresh ? findCachedF1dbRelease(season, cacheRoot) : null;
  if (cached) {
    tag = cached.tag;
    tgzPath = cached.tgzPath;
    extractedDir = cached.extractedDir;
    console.log(`[f1db] Reusing cached release ${tag} (covers season ${season})`);
  } else {
    const resolved = await resolveF1dbRelease(season);
    tag = resolved.tag;
    const tagDir = path.join(cacheRoot, "f1db", tag);
    tgzPath = path.join(tagDir, SPLITTED_ASSET_NAME);
    extractedDir = path.join(tagDir, "extracted");

    const downloaded = await downloadFileIfMissing(resolved.downloadUrl, tgzPath, {
      force: options.forceRefresh,
    });
    console.log(
      `[f1db] Release ${tag}: ${downloaded ? "downloaded" : "reused cached"} ${SPLITTED_ASSET_NAME}`,
    );
  }

  let dataDir: string | null = null;
  if (!options.forceRefresh && fs.existsSync(extractedDir)) {
    try {
      dataDir = locateDataDir(extractedDir);
    } catch {
      dataDir = null;
    }
  }

  if (!dataDir) {
    fs.rmSync(extractedDir, { recursive: true, force: true });
    fs.mkdirSync(extractedDir, { recursive: true });
    await tar.x({ file: tgzPath, cwd: extractedDir });
    dataDir = locateDataDir(extractedDir);
    console.log(`[f1db] Extracted JSON dataset to ${dataDir}`);
  }

  const allRaces = readJsonFile<F1dbRace>(dataDir, "f1db-races.json");
  const seasonRaces = allRaces
    .filter((r) => r.year === season)
    .sort((a, b) => a.round - b.round);

  if (seasonRaces.length === 0) {
    throw new Error(`No races found for season ${season} in f1db release ${tag}`);
  }

  const raceIds = new Set(seasonRaces.map((r) => r.id));

  const raceResults = readJsonFile<F1dbRaceResult>(dataDir, "f1db-races-race-results.json").filter(
    (x) => raceIds.has(x.raceId),
  );
  const sprintResults = readJsonFile<F1dbRaceResult>(
    dataDir,
    "f1db-races-sprint-race-results.json",
    true,
  ).filter((x) => raceIds.has(x.raceId));
  const startingGridPositions = readJsonFile<F1dbStartingGridPosition>(
    dataDir,
    "f1db-races-starting-grid-positions.json",
    true,
  ).filter((x) => raceIds.has(x.raceId));
  const sprintStartingGridPositions = readJsonFile<F1dbStartingGridPosition>(
    dataDir,
    "f1db-races-sprint-starting-grid-positions.json",
    true,
  ).filter((x) => raceIds.has(x.raceId));
  const qualifyingResults = readJsonFile<F1dbQualifyingResult>(
    dataDir,
    "f1db-races-qualifying-results.json",
  ).filter((x) => raceIds.has(x.raceId));
  const sprintQualifyingResults = readJsonFile<F1dbQualifyingResult>(
    dataDir,
    "f1db-races-sprint-qualifying-results.json",
    true,
  ).filter((x) => raceIds.has(x.raceId));
  const driverStandings = readJsonFile<F1dbDriverStanding>(
    dataDir,
    "f1db-races-driver-standings.json",
  ).filter((x) => raceIds.has(x.raceId));
  const constructorStandings = readJsonFile<F1dbConstructorStanding>(
    dataDir,
    "f1db-races-constructor-standings.json",
  ).filter((x) => raceIds.has(x.raceId));
  const pitStops = readJsonFile<F1dbPitStop>(dataDir, "f1db-races-pit-stops.json", true).filter(
    (x) => raceIds.has(x.raceId),
  );
  const dotdResults = readJsonFile<F1dbDotdResult>(
    dataDir,
    "f1db-races-driver-of-the-day-results.json",
    true,
  ).filter((x) => raceIds.has(x.raceId));
  const fastestLaps = readJsonFile<F1dbFastestLap>(
    dataDir,
    "f1db-races-fastest-laps.json",
    true,
  ).filter((x) => raceIds.has(x.raceId));

  const allEntries = readJsonFile<F1dbSeasonEntrantDriver>(
    dataDir,
    "f1db-seasons-entrants-drivers.json",
  );
  const seasonEntrantsDrivers = allEntries.filter((x) => x.year === season);
  const seasonEntrantsConstructors = readJsonFile<F1dbSeasonEntrantConstructor>(
    dataDir,
    "f1db-seasons-entrants-constructors.json",
  ).filter((x) => x.year === season);
  const seasonEntrantsChassis = readJsonFile<F1dbSeasonEntrantChassis>(
    dataDir,
    "f1db-seasons-entrants-chassis.json",
  ).filter((x) => x.year === season);
  const seasonEntrantsEngines = readJsonFile<F1dbSeasonEntrantEngine>(
    dataDir,
    "f1db-seasons-entrants-engines.json",
  ).filter((x) => x.year === season);

  // Collect all referenced IDs so dimension tables contain every driver/constructor/circuit used in this season
  const usedConstructorIds = new Set<string>();
  const usedDriverIds = new Set<string>();
  const usedCircuitIds = new Set<string>(seasonRaces.map((r) => r.circuitId));

  for (const e of seasonEntrantsConstructors) usedConstructorIds.add(e.constructorId);
  for (const e of seasonEntrantsDrivers) {
    if (!e.testDriver || (Array.isArray(e.rounds) && e.rounds.length > 0)) {
      usedConstructorIds.add(e.constructorId);
      usedDriverIds.add(e.driverId);
    }
  }
  for (const r of [...raceResults, ...sprintResults]) {
    usedConstructorIds.add(r.constructorId);
    usedDriverIds.add(r.driverId);
  }
  for (const q of [...qualifyingResults, ...sprintQualifyingResults]) {
    usedConstructorIds.add(q.constructorId);
    usedDriverIds.add(q.driverId);
  }
  for (const d of driverStandings) usedDriverIds.add(d.driverId);
  for (const c of constructorStandings) usedConstructorIds.add(c.constructorId);
  for (const p of pitStops) {
    usedConstructorIds.add(p.constructorId);
    usedDriverIds.add(p.driverId);
  }
  for (const dotd of dotdResults) {
    usedConstructorIds.add(dotd.constructorId);
    usedDriverIds.add(dotd.driverId);
  }
  for (const fl of fastestLaps) {
    usedConstructorIds.add(fl.constructorId);
    usedDriverIds.add(fl.driverId);
  }

  const allConstructors = readJsonFile<F1dbConstructor>(dataDir, "f1db-constructors.json");
  const constructors = allConstructors.filter((c) => usedConstructorIds.has(c.id));
  const allDrivers = readJsonFile<F1dbDriver>(dataDir, "f1db-drivers.json");
  const drivers = allDrivers.filter((d) => usedDriverIds.has(d.id));
  const circuits = readJsonFile<F1dbCircuit>(dataDir, "f1db-circuits.json").filter((c) =>
    usedCircuitIds.has(c.id),
  );
  const grandsPrix = readJsonFile<F1dbGrandPrix>(dataDir, "f1db-grands-prix.json");
  const chassis = readJsonFile<F1dbChassis>(dataDir, "f1db-chassis.json");
  const engines = readJsonFile<F1dbEngine>(dataDir, "f1db-engines.json");
  const engineManufacturers = readJsonFile<F1dbEngineManufacturer>(
    dataDir,
    "f1db-engine-manufacturers.json",
  );

  return {
    tag,
    constructors,
    constructorNames: new Map(allConstructors.map((c) => [c.id, c.name])),
    constructorSeasons: readJsonFile<F1dbSeasonConstructor>(dataDir, "f1db-seasons-constructors.json"),
    constructorChronology: readJsonFile<F1dbConstructorChronology>(dataDir, "f1db-constructors-chronology.json"),
    drivers,
    allDrivers,
    allEntries,
    circuits,
    grandsPrix,
    chassis,
    engines,
    engineManufacturers,
    seasonEntrantsDrivers,
    seasonEntrantsConstructors,
    seasonEntrantsChassis,
    seasonEntrantsEngines,
    races: seasonRaces,
    raceResults,
    sprintResults,
    startingGridPositions,
    sprintStartingGridPositions,
    qualifyingResults,
    sprintQualifyingResults,
    driverStandings,
    constructorStandings,
    pitStops,
    dotdResults,
    fastestLaps,
  };
}

export const circuitSvgKey = (race: Pick<F1dbRace, "circuitId" | "circuitLayoutId">): string =>
  race.circuitLayoutId ?? race.circuitId;

/**
 * Fetches inline white circuit SVGs from f1db/f1db (cached on disk under `.cache/f1db/circuits-svg/`).
 * Prefers `{circuitLayoutId}.svg`, falling back to `{circuitId}.svg`. Keyed by `circuitSvgKey`.
 */
export async function fetchCircuitSvgs(
  races: readonly F1dbRace[],
  cacheRoot: string,
  options: { forceRefresh?: boolean } = {},
): Promise<Map<string, string>> {
  const svgCacheDir = path.join(cacheRoot, "f1db", "circuits-svg");
  fs.mkdirSync(svgCacheDir, { recursive: true });

  const entries = [...new Map(races.map((r) => [circuitSvgKey(r), r])).entries()];
  const result = new Map<string, string>();

  await mapWithConcurrency(entries, 6, async ([svgKey, { circuitId, circuitLayoutId: layoutId }]) => {
    const fileKeys = [layoutId, circuitId, `${circuitId}-1`].filter(
      (x): x is string => Boolean(x && x.trim().length > 0),
    );
    const uniqueKeys = [...new Set(fileKeys)];

    for (const key of uniqueKeys) {
      const cachedPath = path.join(svgCacheDir, `${key}.svg`);
      if (!options.forceRefresh && fs.existsSync(cachedPath)) {
        const cached = fs.readFileSync(cachedPath, "utf8").trim();
        if (cached.includes("<svg")) {
          result.set(svgKey, cached);
          return;
        }
      }

      const urls = [
        `https://cdn.jsdelivr.net/gh/f1db/f1db@main/src/assets/circuits/white/${encodeURIComponent(key)}.svg`,
        `https://raw.githubusercontent.com/f1db/f1db/main/src/assets/circuits/white/${encodeURIComponent(key)}.svg`,
      ];
      const svg = await fetchTextWithFallback(urls, { allow404: true, retries: 2 });
      if (svg && svg.includes("<svg")) {
        const trimmed = svg.trim();
        fs.writeFileSync(cachedPath, trimmed, "utf8");
        result.set(svgKey, trimmed);
        return;
      }
    }

    console.warn(`[f1db] Warning: No white SVG found for circuit ${circuitId} (layout=${layoutId})`);
  });

  return result;
}
