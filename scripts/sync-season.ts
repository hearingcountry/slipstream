import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { FIRST_TELEMETRY_SEASON, getConstructorColor, normalizeHexColor } from "../src/shared/f1-constants.ts";
import {
  circuitSvgKey,
  fetchCircuitSvgs,
  loadF1dbForSeason,
  type F1dbQualifyingResult,
  type F1dbRaceResult,
  type F1dbStartingGridPosition,
} from "./lib/f1db.ts";
import { buildConstructorHistory } from "./lib/constructor-history.ts";
import {
  buildUniqueDriverCodes,
  deriveDriverCode,
  describeEngineEntries,
  mergeSharedDrives,
  type MergedRaceResult,
} from "./lib/historic.ts";
import { loadDhlPitStopsForSeason } from "./lib/pitstops-dhl.ts";
import {
  buildInsertChunks,
  matchConstructorId,
  normalizeKey,
  parseInteger,
  parseTimeTextToSeconds,
  type DriverMatchCandidate,
  type SqlPrimitive,
} from "./lib/normalize.ts";
import { loadTracingInsightsForSeason, type TiDriverRaw } from "./lib/tracing-insights.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const FIRST_SEASON = 1950;
const LATEST_SEASON = 2026;

interface CliArgs {
  season: number;
  archive: boolean;
  skipD1: boolean;
  remote: boolean;
  forceRefresh: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  let season = LATEST_SEASON;
  let archive = false;
  let skipD1 = false;
  let remote = false;
  let forceRefresh = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--archive") {
      archive = true;
    } else if (arg === "--skip-d1") {
      skipD1 = true;
    } else if (arg === "--remote") {
      remote = true;
    } else if (arg === "--force-refresh") {
      forceRefresh = true;
    } else if (arg === "--season" && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (!Number.isFinite(parsed) || parsed < FIRST_SEASON || parsed > 2100) {
        throw new Error(`Invalid --season value: ${argv[i]}`);
      }
      season = parsed;
    } else if (arg.startsWith("--season=")) {
      const val = arg.slice("--season=".length);
      const parsed = Number.parseInt(val, 10);
      if (!Number.isFinite(parsed) || parsed < FIRST_SEASON || parsed > 2100) {
        throw new Error(`Invalid --season value: ${val}`);
      }
      season = parsed;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: pnpm run sync [--season <year> | --archive] [--skip-d1] [--remote] [--force-refresh]",
      );
      process.exit(0);
    }
  }

  if (archive && argv.some((arg) => arg === "--season" || arg.startsWith("--season="))) {
    throw new Error("Choose either --season or --archive.");
  }
  return { season, archive, skipD1, remote, forceRefresh };
}

function sanitizeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "none" || lower === "null" || lower === "nan" || lower === "n/a") {
    return null;
  }
  return trimmed;
}

function normalizeQualifyingBatch(
  rows: readonly F1dbQualifyingResult[],
  sessionType: "qualifying" | "sprint_qualifying",
  season: number,
  driverCodeById: ReadonlyMap<string, string>,
): SqlPrimitive[][] {
  // Group by round so we can compute pole time for gap_millis fallback on Q1/Q2 eliminated drivers
  const byRound = new Map<number, F1dbQualifyingResult[]>();
  for (const row of rows) {
    const list = byRound.get(row.round) ?? [];
    list.push(row);
    byRound.set(row.round, list);
  }

  const output: SqlPrimitive[][] = [];

  for (const [round, roundRows] of [...byRound.entries()].sort((a, b) => a[0] - b[0])) {
    // Deduplicate by driverId (keep lowest positionDisplayOrder)
    const deduped = new Map<string, F1dbQualifyingResult>();
    for (const r of roundRows) {
      const existing = deduped.get(r.driverId);
      if (!existing || r.positionDisplayOrder < existing.positionDisplayOrder) {
        deduped.set(r.driverId, r);
      }
    }

    const sorted = [...deduped.values()].sort(
      (a, b) => a.positionDisplayOrder - b.positionDisplayOrder,
    );

    const poleRow = sorted.find((r) => r.positionNumber === 1) ?? sorted[0];
    const poleClassifyMillis =
      poleRow?.q3Millis ?? poleRow?.q2Millis ?? poleRow?.q1Millis ?? poleRow?.timeMillis ?? null;

    for (const r of sorted) {
      const times = [r.q1Millis, r.q2Millis, r.q3Millis, r.timeMillis].filter(
        (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
      );
      const bestMillis = times.length > 0 ? Math.min(...times) : null;
      const classifyMillis = r.q3Millis ?? r.q2Millis ?? r.q1Millis ?? r.timeMillis ?? bestMillis;

      let gapMillis = r.gapMillis;
      if (
        gapMillis === null &&
        r.positionNumber !== 1 &&
        classifyMillis !== null &&
        poleClassifyMillis !== null
      ) {
        gapMillis = Math.max(0, classifyMillis - poleClassifyMillis);
      }

      output.push([
        season,
        round,
        sessionType,
        r.positionDisplayOrder,
        r.positionNumber,
        r.positionText,
        r.driverId,
        driverCodeById.get(r.driverId) ?? "DRV",
        parseInteger(r.driverNumber),
        r.constructorId,
        r.q1,
        r.q1Millis,
        r.q2,
        r.q2Millis,
        r.q3,
        r.q3Millis,
        bestMillis,
        gapMillis,
        r.laps,
      ]);
    }
  }

  return output;
}

async function syncSeason(season: number, args: CliArgs): Promise<void> {
  const cacheRoot = path.join(ROOT_DIR, ".cache");
  const startTime = Date.now();
  const historic = season < FIRST_TELEMETRY_SEASON;

  console.log(`\n=== Slipstream Season ETL Sync: ${season} ===`);

  // ---------------------------------------------------------------------------
  // 1. Load f1db dataset & circuit SVGs
  // ---------------------------------------------------------------------------
  const f1db = await loadF1dbForSeason(season, cacheRoot, {
    forceRefresh: args.forceRefresh,
  });

  const gpById = new Map(f1db.grandsPrix.map((gp) => [gp.id, gp]));
  const constructorById = new Map(f1db.constructors.map((c) => [c.id, c]));
  const driverById = new Map(f1db.drivers.map((d) => [d.id, d]));
  const chassisById = new Map(f1db.chassis.map((ch) => [ch.id, ch]));
  const engineMfrById = new Map(f1db.engineManufacturers.map((em) => [em.id, em]));

  const raceMatchContexts = f1db.races.map((r) => {
    const gp = gpById.get(r.grandPrixId);
    return {
      round: r.round,
      grandPrixId: r.grandPrixId,
      gpName: gp?.name ?? null,
      gpFullName: gp?.fullName ?? null,
      officialName: r.officialName,
      circuitId: r.circuitId,
    };
  });

  // Fetch circuit SVGs and TracingInsights metadata in parallel (F1DB is the only source before 2018)
  const [circuitSvgs, tiBundle] = await Promise.all([
    fetchCircuitSvgs(f1db.races, cacheRoot, { forceRefresh: args.forceRefresh }),
    historic
      ? { repo: "", releaseTag: "", raceEnrichments: new Map(), driverEntries: [], manifest: null }
      : loadTracingInsightsForSeason(season, raceMatchContexts),
  ]);

  // ---------------------------------------------------------------------------
  // 2. Build TI Enrichment Lookup Maps (team colors, codes, headshots, images)
  // ---------------------------------------------------------------------------
  const tiTeamColorByConstructor = new Map<string, string>();
  const tiTeamNameByConstructor = new Map<string, string>();
  const tiDriverByKey = new Map<string, TiDriverRaw>(); // `${driverCode}|${constructorId}`
  const tiDriverByCode = new Map<string, TiDriverRaw>();
  const tiDriverByNormName = new Map<string, TiDriverRaw>();

  for (const entry of tiBundle.driverEntries) {
    const code = entry.driver?.trim().toUpperCase();
    const constructorId = matchConstructorId(entry.team, constructorById);
    if (constructorId) {
      const normalizedColor = normalizeHexColor(entry.tc, "");
      if (normalizedColor && !tiTeamColorByConstructor.has(constructorId)) {
        tiTeamColorByConstructor.set(constructorId, normalizedColor);
      }
      if (entry.team && !tiTeamNameByConstructor.has(constructorId)) {
        tiTeamNameByConstructor.set(constructorId, entry.team.trim());
      }
    }
    const hasValidUrl = sanitizeUrl(entry.url) !== null;
    if (code) {
      if (constructorId) {
        const pairKey = `${code}|${constructorId}`;
        const prev = tiDriverByKey.get(pairKey);
        if (!prev || (sanitizeUrl(prev.url) === null && hasValidUrl)) {
          tiDriverByKey.set(pairKey, entry);
        }
      }
      const prevCode = tiDriverByCode.get(code);
      if (!prevCode || (sanitizeUrl(prevCode.url) === null && hasValidUrl)) {
        tiDriverByCode.set(code, entry);
      }
    }
    if (entry.fn && entry.ln) {
      const fullNorm = normalizeKey(`${entry.fn} ${entry.ln}`);
      const prevName = tiDriverByNormName.get(fullNorm);
      if (!prevName || (sanitizeUrl(prevName.url) === null && hasValidUrl)) {
        tiDriverByNormName.set(fullNorm, entry);
      }
    }
  }

  // Manifest maps: driver images, headshots, cars (stored as repo-relative "images/..." paths)
  const manifestDriverByKey = new Map<string, { path: string; source?: string }>();
  const manifestDriverByCode = new Map<string, { path: string; source?: string }>();
  const manifestHeadshotByKey = new Map<string, { path: string; source?: string }>();
  const manifestHeadshotByCode = new Map<string, { path: string; source?: string }>();
  const manifestCarByConstructor = new Map<string, string>();

  const toRepoImagePath = (file: string): string => {
    const clean = file.replace(/^\/+/, "");
    return clean.startsWith("images/") ? clean : `images/${clean}`;
  };

  if (tiBundle.manifest) {
    for (const d of tiBundle.manifest.drivers ?? []) {
      const code = d.driver.trim().toUpperCase();
      const constructorId = matchConstructorId(d.team, constructorById);
      const imgInfo = { path: toRepoImagePath(d.file), source: d.source };
      if (constructorId) {
        manifestDriverByKey.set(`${code}|${constructorId}`, imgInfo);
      }
      if (!manifestDriverByCode.has(code)) {
        manifestDriverByCode.set(code, imgInfo);
      }
    }
    for (const h of tiBundle.manifest.headshots ?? []) {
      const code = h.driver.trim().toUpperCase();
      const constructorId = matchConstructorId(h.team, constructorById);
      const hsInfo = { path: toRepoImagePath(h.file), source: h.source };
      if (constructorId) {
        manifestHeadshotByKey.set(`${code}|${constructorId}`, hsInfo);
      }
      if (!manifestHeadshotByCode.has(code)) {
        manifestHeadshotByCode.set(code, hsInfo);
      }
    }
    for (const c of tiBundle.manifest.cars ?? []) {
      const constructorId = matchConstructorId(c.team, constructorById);
      if (constructorId) {
        manifestCarByConstructor.set(constructorId, toRepoImagePath(c.file));
      }
    }
  }

  // Resolve canonical 3-letter driver code per driverId
  const driverCodeById = historic
    ? buildUniqueDriverCodes(f1db.allDrivers, f1db.allEntries)
    : new Map<string, string>();
  for (const d of historic ? [] : f1db.drivers) {
    const nameKey = normalizeKey(d.name);
    const tiMatch =
      (d.abbreviation ? tiDriverByCode.get(d.abbreviation.toUpperCase()) : undefined) ??
      tiDriverByNormName.get(nameKey);
    const code =
      tiMatch?.driver?.trim().toUpperCase() || deriveDriverCode(d.abbreviation, d.lastName);
    driverCodeById.set(d.id, code);
  }

  // Resolve actual driver numbers raced this season per (driverId, constructorId)
  // (null when the number changed from race to race, as it did until the 1970s)
  const racedNumberByPair = new Map<string, number | null>();
  for (const r of [...f1db.raceResults, ...f1db.qualifyingResults, ...f1db.sprintResults]) {
    const num = parseInteger(r.driverNumber);
    if (num !== null) {
      const pair = `${r.driverId}|${r.constructorId}`;
      const changed = historic && (racedNumberByPair.get(pair) ?? num) !== num;
      racedNumberByPair.set(pair, changed || racedNumberByPair.get(pair) === null ? null : num);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Build Season Entrants + Chassis & Engine Mappings
  // ---------------------------------------------------------------------------
  const chassisNamesByConstructor = new Map<string, string[]>();
  for (const ec of f1db.seasonEntrantsChassis) {
    const ch = chassisById.get(ec.chassisId);
    const label = ch?.name ?? ec.chassisId;
    const arr = chassisNamesByConstructor.get(ec.constructorId) ?? [];
    if (!arr.includes(label)) arr.push(label);
    chassisNamesByConstructor.set(ec.constructorId, arr);
  }

  const engineMfrByConstructor = new Map<string, string>();
  for (const ee of f1db.seasonEntrantsEngines) {
    const mfr = engineMfrById.get(ee.engineManufacturerId);
    if (mfr && !engineMfrByConstructor.has(ee.constructorId)) {
      engineMfrByConstructor.set(ee.constructorId, mfr.name);
    }
  }
  for (const ec of f1db.seasonEntrantsConstructors) {
    const mfr = engineMfrById.get(ec.engineManufacturerId);
    if (mfr && !engineMfrByConstructor.has(ec.constructorId)) {
      engineMfrByConstructor.set(ec.constructorId, mfr.name);
    }
  }

  interface EntrantRecord {
    driverId: string;
    constructorId: string;
    engineManufacturer: string | null;
    roundsText: string | null;
  }

  const entrantMap = new Map<string, EntrantRecord>();
  for (const e of f1db.seasonEntrantsDrivers) {
    const participated = !e.testDriver || (Array.isArray(e.rounds) && e.rounds.length > 0);
    if (!participated) continue;

    const key = `${e.driverId}|${e.constructorId}`;
    const mfrName =
      engineMfrById.get(e.engineManufacturerId)?.name ??
      engineMfrByConstructor.get(e.constructorId) ??
      null;
    const existing = entrantMap.get(key);
    if (!existing) {
      entrantMap.set(key, {
        driverId: e.driverId,
        constructorId: e.constructorId,
        engineManufacturer: mfrName,
        roundsText: e.roundsText,
      });
    } else {
      if (!existing.roundsText && e.roundsText) existing.roundsText = e.roundsText;
      if (historic && mfrName && !existing.engineManufacturer?.split(" / ").includes(mfrName)) {
        existing.engineManufacturer = [existing.engineManufacturer, mfrName].filter(Boolean).join(" / ");
      }
    }
  }

  // Ensure every (driverId, constructorId) appearing in results has a season_entrants entry
  for (const r of [
    ...f1db.raceResults,
    ...f1db.sprintResults,
    ...f1db.qualifyingResults,
    ...f1db.sprintQualifyingResults,
  ]) {
    const key = `${r.driverId}|${r.constructorId}`;
    if (!entrantMap.has(key)) {
      entrantMap.set(key, {
        driverId: r.driverId,
        constructorId: r.constructorId,
        engineManufacturer: engineMfrByConstructor.get(r.constructorId) ?? null,
        roundsText: null,
      });
    }
  }

  // Build driver candidates for DHL pit stop matching
  const driverCandidatesMap = new Map<string, DriverMatchCandidate>();
  for (const entrant of entrantMap.values()) {
    const d = driverById.get(entrant.driverId);
    if (!d) continue;
    let cand = driverCandidatesMap.get(d.id);
    if (!cand) {
      cand = {
        driverId: d.id,
        driverCode: driverCodeById.get(d.id) ?? deriveDriverCode(d.abbreviation, d.lastName),
        firstName: d.firstName,
        lastName: d.lastName,
        fullName: d.name,
        constructorIds: new Set<string>(),
      };
      driverCandidatesMap.set(d.id, cand);
    }
    cand.constructorIds.add(entrant.constructorId);
  }

  // ---------------------------------------------------------------------------
  // 4. Load DHL Pit Stops (TracingInsights-Archive/PitStops)
  // ---------------------------------------------------------------------------
  const dhlResult = historic
    ? { rows: [], raceFileByRound: new Map<number, string>(), unmatchedDrivers: [], unmatchedTeams: [] }
    : await loadDhlPitStopsForSeason(
        season,
        raceMatchContexts,
        constructorById,
        [...driverCandidatesMap.values()],
      );

  if (dhlResult.unmatchedDrivers.length > 0) {
    console.warn(`[dhl] Unmatched drivers: ${dhlResult.unmatchedDrivers.join(", ")}`);
  }
  if (dhlResult.unmatchedTeams.length > 0) {
    console.warn(`[dhl] Unmatched teams: ${dhlResult.unmatchedTeams.join(", ")}`);
  }

  // ---------------------------------------------------------------------------
  // 5. Derived Race Summaries, Fastest Laps, Standings Wins, & Champions
  // ---------------------------------------------------------------------------
  const raceResults = mergeSharedDrives(f1db.raceResults, (id) => driverById.get(id)?.name ?? id);
  const fastestLapByRoundDriver = new Map<string, string>(); // `${round}|${driverId}` -> time
  const fastestLapWinnerByRound = new Map<number, { driverId: string; time: string | null }>();

  for (const fl of f1db.fastestLaps) {
    if (fl.time) {
      fastestLapByRoundDriver.set(`${fl.round}|${fl.driverId}`, fl.time);
    }
    // Shared fastest laps (seven drivers in Britain 1954) keep the first one here and flag all in race_results
    if (!fastestLapWinnerByRound.has(fl.round) && (fl.positionNumber === 1 || fl.positionDisplayOrder === 1)) {
      fastestLapWinnerByRound.set(fl.round, { driverId: fl.driverId, time: fl.time });
    }
  }

  // Two drivers can share a win (1951, 1956 and 1957)
  const raceWinnersByRound = new Map<number, MergedRaceResult[]>();
  const poleDriverByRound = new Map<number, string>();
  const driverConstructorByRound = new Map<string, string>(); // `${round}|${driverId}` -> constructorId
  const sprintRounds = new Set<number>([
    ...f1db.sprintResults.map((r) => r.round),
    ...f1db.sprintQualifyingResults.map((q) => q.round),
  ]);

  for (const r of raceResults) {
    driverConstructorByRound.set(`${r.round}|${r.driverId}`, r.constructorId);
    if (r.positionNumber === 1) {
      raceWinnersByRound.set(
        r.round,
        [...(raceWinnersByRound.get(r.round) ?? []), r].sort(
          (a, b) => a.positionDisplayOrder - b.positionDisplayOrder,
        ),
      );
    }
    if (r.polePosition) {
      poleDriverByRound.set(r.round, r.driverId);
    }
  }

  for (const q of f1db.qualifyingResults) {
    if (!driverConstructorByRound.has(`${q.round}|${q.driverId}`)) {
      driverConstructorByRound.set(`${q.round}|${q.driverId}`, q.constructorId);
    }
    if (!poleDriverByRound.has(q.round) && q.positionNumber === 1) {
      poleDriverByRound.set(q.round, q.driverId);
    }
  }

  // Primary constructor fallback per driverId
  const primaryConstructorByDriver = new Map<string, string>();
  for (const e of entrantMap.values()) {
    if (!primaryConstructorByDriver.has(e.driverId)) {
      primaryConstructorByDriver.set(e.driverId, e.constructorId);
    }
  }

  // Cumulative wins up through each round
  const roundsSorted = f1db.races.map((r) => r.round).sort((a, b) => a - b);
  const cumulativeDriverWins = new Map<string, number>(); // `${round}|${driverId}` -> wins
  const cumulativeConstructorWins = new Map<string, number>(); // `${round}|${constructorId}|${engine}` -> wins
  const runningDriverWins = new Map<string, number>();
  const runningConstructorWins = new Map<string, number>();

  for (const round of roundsSorted) {
    const winners = raceWinnersByRound.get(round) ?? [];
    for (const winner of winners) {
      runningDriverWins.set(winner.driverId, (runningDriverWins.get(winner.driverId) ?? 0) + 1);
    }
    if (winners[0]) {
      const entry = `${winners[0].constructorId}|${winners[0].engineManufacturerId}`;
      runningConstructorWins.set(entry, (runningConstructorWins.get(entry) ?? 0) + 1);
    }
    for (const [dId, count] of runningDriverWins.entries()) {
      cumulativeDriverWins.set(`${round}|${dId}`, count);
    }
    for (const [cId, count] of runningConstructorWins.entries()) {
      cumulativeConstructorWins.set(`${round}|${cId}`, count);
    }
  }

  // Resolve season champions from the final available standings round
  const lastDriverStandingRound =
    f1db.driverStandings.length > 0
      ? Math.max(...f1db.driverStandings.map((s) => s.round))
      : null;
  const lastConstructorStandingRound =
    f1db.constructorStandings.length > 0
      ? Math.max(...f1db.constructorStandings.map((s) => s.round))
      : null;

  const championDriver =
    lastDriverStandingRound !== null
      ? f1db.driverStandings.find(
          (s) =>
            s.round === lastDriverStandingRound &&
            (s.championshipWon || s.positionNumber === 1 || s.positionDisplayOrder === 1),
        )?.driverId ?? null
      : null;

  const championConstructor =
    lastConstructorStandingRound !== null
      ? f1db.constructorStandings.find(
          (s) =>
            s.round === lastConstructorStandingRound &&
            (s.championshipWon || s.positionNumber === 1 || s.positionDisplayOrder === 1),
        )?.constructorId ?? null
      : null;

  // ---------------------------------------------------------------------------
  // 6. Prepare SQL Row Arrays
  // ---------------------------------------------------------------------------
  const syncedAt = new Date().toISOString();

  const seasonRows: SqlPrimitive[][] = [
    [
      season,
      tiBundle.repo,
      tiBundle.releaseTag,
      f1db.races.length,
      championDriver,
      championConstructor,
      syncedAt,
    ],
  ];

  const constructorRows: SqlPrimitive[][] = f1db.constructors.map((c) => {
    const colorHex = getConstructorColor(c.id, tiTeamColorByConstructor.get(c.id));
    const history = buildConstructorHistory(c, f1db.constructorSeasons, f1db.constructorChronology, f1db.constructorNames);
    return [c.id, c.name, c.fullName, c.countryId, colorHex, JSON.stringify(history)];
  });

  const driverRows: SqlPrimitive[][] = f1db.drivers.map((d) => {
    const code = driverCodeById.get(d.id) ?? deriveDriverCode(d.abbreviation, d.lastName);
    return [
      d.id,
      code,
      parseInteger(d.permanentNumber),
      d.firstName,
      d.lastName,
      d.name, // Display name (e.g. "Charles Leclerc", not full legal middle names)
      d.abbreviation ?? code,
      d.nationalityCountryId,
      d.dateOfBirth,
    ];
  });

  const svgByCircuit = new Map(
    [...f1db.races].reverse().map((r) => [r.circuitId, circuitSvgs.get(circuitSvgKey(r)) ?? null]),
  );
  const raceByCircuit = new Map(f1db.races.map((r) => [r.circuitId, r]));
  const circuitRows: SqlPrimitive[][] = f1db.circuits.map((c) => {
    const sampleRace = raceByCircuit.get(c.id);
    return [
      c.id,
      c.name,
      c.fullName,
      c.placeName,
      c.countryId,
      c.type ?? sampleRace?.circuitType ?? null,
      c.direction ?? sampleRace?.direction ?? null,
      c.length ?? sampleRace?.courseLength ?? null,
      c.turns ?? sampleRace?.turns ?? null,
      c.latitude,
      c.longitude,
      svgByCircuit.get(c.id) ?? null,
    ];
  });

  const seasonEntrantRows: SqlPrimitive[][] = [...entrantMap.values()]
    .sort(
      (a, b) =>
        a.constructorId.localeCompare(b.constructorId) ||
        a.driverId.localeCompare(b.driverId),
    )
    .map((e) => {
      const driver = driverById.get(e.driverId);
      const constructor = constructorById.get(e.constructorId);
      const driverCode =
        driverCodeById.get(e.driverId) ??
        deriveDriverCode(driver?.abbreviation, driver?.lastName ?? e.driverId);
      const pairKey = `${driverCode}|${e.constructorId}`;
      const tiDriver = tiDriverByKey.get(pairKey) ?? tiDriverByCode.get(driverCode);
      const driverNumber =
        racedNumberByPair.get(`${e.driverId}|${e.constructorId}`) ??
        parseInteger(tiDriver?.dn) ??
        parseInteger(driver?.permanentNumber);
      const teamName =
        tiTeamNameByConstructor.get(e.constructorId) ?? constructor?.name ?? e.constructorId;
      const teamColor = getConstructorColor(
        e.constructorId,
        tiDriver?.tc ?? tiTeamColorByConstructor.get(e.constructorId),
      );
      const chassisNames = chassisNamesByConstructor.get(e.constructorId);
      const chassisName = chassisNames && chassisNames.length > 0 ? chassisNames.join(" / ") : null;

      const manifestDriver =
        manifestDriverByKey.get(pairKey) ?? manifestDriverByCode.get(driverCode);
      const manifestHeadshot =
        manifestHeadshotByKey.get(pairKey) ?? manifestHeadshotByCode.get(driverCode);

      const headshotUrl =
        sanitizeUrl(tiDriver?.url) ??
        sanitizeUrl(manifestHeadshot?.source) ??
        sanitizeUrl(manifestDriver?.source);
      const driverImagePath = manifestDriver?.path ?? null;
      const carImagePath = manifestCarByConstructor.get(e.constructorId) ?? null;

      return [
        season,
        e.driverId,
        driverCode,
        driverNumber,
        e.constructorId,
        teamName,
        teamColor,
        chassisName,
        e.engineManufacturer,
        e.roundsText,
        headshotUrl,
        driverImagePath,
        carImagePath,
      ];
    });

  const raceRows: SqlPrimitive[][] = f1db.races.map((r) => {
    const gp = gpById.get(r.grandPrixId);
    const ti = tiBundle.raceEnrichments.get(r.round);
    const winner = raceWinnersByRound.get(r.round)?.[0];
    const poleDriverId = poleDriverByRound.get(r.round) ?? null;
    const fl = fastestLapWinnerByRound.get(r.round);
    const hasSprint =
      Boolean(r.sprintRaceDate) ||
      Boolean(r.sprintQualifyingDate) ||
      sprintRounds.has(r.round) ||
      Boolean(ti?.sessions.includes("Sprint")) ||
      Boolean(ti?.sessions.includes("Sprint Shootout")) ||
      Boolean(ti?.sessions.includes("Sprint Qualifying"));

    const toIso = (d?: string | null, tm?: string | null): string | undefined => {
      if (!d) return undefined;
      return tm ? `${d}T${tm.length === 5 ? `${tm}:00` : tm}Z` : d;
    };
    const schedule: Record<string, string> = {};
    const fp1 = toIso(r.freePractice1Date, r.freePractice1Time); if (fp1) schedule.fp1 = fp1;
    const fp2 = toIso(r.freePractice2Date, r.freePractice2Time); if (fp2) schedule.fp2 = fp2;
    const fp3 = toIso(r.freePractice3Date, r.freePractice3Time); if (fp3) schedule.fp3 = fp3;
    const sq = toIso(r.sprintQualifyingDate, r.sprintQualifyingTime); if (sq) schedule.sq = sq;
    const sp = toIso(r.sprintRaceDate, r.sprintRaceTime); if (sp) schedule.sprint = sp;
    const qu = toIso(r.qualifyingDate, r.qualifyingTime); if (qu) schedule.quali = qu;
    const scheduleJson = Object.keys(schedule).length > 0 ? JSON.stringify(schedule) : null;

    return [
      r.id,
      season,
      r.round,
      r.grandPrixId,
      r.grandPrixId,
      r.officialName,
      gp?.shortName ?? r.officialName,
      r.circuitId,
      r.date,
      r.time,
      r.laps,
      r.scheduledLaps,
      r.distance,
      r.courseLength,
      r.turns,
      hasSprint ? 1 : 0,
      scheduleJson,
      ti?.eventName ?? null,
      JSON.stringify(ti?.sessions ?? []),
      ti?.raceData ? JSON.stringify(ti.raceData) : null,
      dhlResult.raceFileByRound.get(r.round) ?? null,
      ti?.overtakesCount ?? null,
      winner?.driverId ?? null,
      winner?.constructorId ?? null,
      poleDriverId,
      fl?.driverId ?? null,
      fl?.time ?? null,
      ...(historic ? [circuitSvgs.get(circuitSvgKey(r)) ?? null] : []),
    ];
  });

  // Build starting-grid lookup maps for grid_position_text & grid_penalty_positions
  const buildStartingGridMap = (
    rows: readonly F1dbStartingGridPosition[],
  ): Map<string, F1dbStartingGridPosition> => {
    const map = new Map<string, F1dbStartingGridPosition>();
    for (const sg of rows) {
      const key = `${sg.round}|${sg.driverId}`;
      const prev = map.get(key);
      if (!prev || sg.positionDisplayOrder < prev.positionDisplayOrder) {
        map.set(key, sg);
      }
    }
    return map;
  };

  const raceStartingGridMap = buildStartingGridMap(f1db.startingGridPositions);
  const sprintStartingGridMap = buildStartingGridMap(f1db.sprintStartingGridPositions);

  // Race + Sprint Results (deduplicated by round, session_type, driver_id)
  const buildRaceResultRows = (
    rows: readonly (F1dbRaceResult & { note?: string | null })[],
    sessionType: "race" | "sprint",
    startingGridMap: ReadonlyMap<string, F1dbStartingGridPosition>,
  ): SqlPrimitive[][] => {
    const deduped = new Map<string, F1dbRaceResult & { note?: string | null }>();
    for (const r of rows) {
      const key = `${r.round}|${r.driverId}`;
      const prev = deduped.get(key);
      if (!prev || r.positionDisplayOrder < prev.positionDisplayOrder) {
        deduped.set(key, r);
      }
    }

    return [...deduped.values()]
      .sort((a, b) => a.round - b.round || a.positionDisplayOrder - b.positionDisplayOrder)
      .map((r) => {
        const isFastestLap =
          sessionType === "race" &&
          (r.fastestLap || fastestLapWinnerByRound.get(r.round)?.driverId === r.driverId);
        const fastestLapTime =
          sessionType === "race"
            ? fastestLapByRoundDriver.get(`${r.round}|${r.driverId}`) ?? null
            : null;
        const sg = startingGridMap.get(`${r.round}|${r.driverId}`);
        const gridPositionText =
          r.gridPositionText ??
          sg?.positionText ??
          (r.gridPositionNumber !== null ? String(r.gridPositionNumber) : null);
        const rawPenalty = sg?.gridPenaltyPositions ?? parseInteger(sg?.gridPenalty);
        const gridPenaltyPositions =
          rawPenalty !== null && rawPenalty > 0 ? rawPenalty : null;
        const gridPenaltyReason =
          typeof sg?.gridPenalty === "string" && sg.gridPenalty.trim().length > 0
            ? sg.gridPenalty.trim()
            : null;

        return [
          season,
          r.round,
          sessionType,
          r.positionDisplayOrder,
          r.positionNumber,
          r.positionText,
          r.driverId,
          driverCodeById.get(r.driverId) ?? "DRV",
          parseInteger(r.driverNumber),
          r.constructorId,
          r.laps,
          r.time,
          r.timeMillis,
          r.gap,
          r.gapMillis,
          r.interval,
          r.reasonRetired,
          r.points ?? 0,
          r.gridPositionNumber,
          gridPositionText,
          gridPenaltyPositions,
          gridPenaltyReason,
          r.positionsGained,
          isFastestLap ? 1 : 0,
          fastestLapTime,
          ...(historic ? [r.note ?? null] : []),
        ];
      });
  };

  const raceResultRows: SqlPrimitive[][] = [
    ...buildRaceResultRows(raceResults, "race", raceStartingGridMap),
    ...buildRaceResultRows(f1db.sprintResults, "sprint", sprintStartingGridMap),
  ];

  const qualifyingResultRows: SqlPrimitive[][] = [
    ...normalizeQualifyingBatch(f1db.qualifyingResults, "qualifying", season, driverCodeById),
    ...normalizeQualifyingBatch(
      f1db.sprintQualifyingResults,
      "sprint_qualifying",
      season,
      driverCodeById,
    ),
  ];

  // Driver standings: resolve constructor_id active in or up to that round + cumulative wins
  const driverStandingsRows: SqlPrimitive[][] = [...f1db.driverStandings]
    .sort((a, b) => a.round - b.round || a.positionDisplayOrder - b.positionDisplayOrder)
    .map((s) => {
      let constructorId = driverConstructorByRound.get(`${s.round}|${s.driverId}`);
      if (!constructorId) {
        for (let r = s.round - 1; r >= 1; r--) {
          const prev = driverConstructorByRound.get(`${r}|${s.driverId}`);
          if (prev) {
            constructorId = prev;
            break;
          }
        }
      }
      constructorId = constructorId ?? primaryConstructorByDriver.get(s.driverId) ?? "unknown";

      return [
        season,
        s.round,
        s.positionNumber ?? s.positionDisplayOrder,
        s.driverId,
        driverCodeById.get(s.driverId) ?? "DRV",
        constructorId,
        s.points ?? 0,
        cumulativeDriverWins.get(`${s.round}|${s.driverId}`) ?? 0,
      ];
    });

  // Constructor standings: deduplicate by (round, constructorId) in case of engine variants, keeping best display order
  const csDeduped = new Map<string, (typeof f1db.constructorStandings)[number]>();
  const csByConstructor = new Map<string, (typeof f1db.constructorStandings)[number][]>();
  for (const s of f1db.constructorStandings) {
    const key = `${s.round}|${s.constructorId}`;
    csByConstructor.set(key, [...(csByConstructor.get(key) ?? []), s]);
    const prev = csDeduped.get(key);
    if (!prev || s.positionDisplayOrder < prev.positionDisplayOrder) {
      csDeduped.set(key, s);
    }
  }
  const constructorStandingsRows: SqlPrimitive[][] = [...csDeduped.values()]
    .sort((a, b) => a.round - b.round || a.positionDisplayOrder - b.positionDisplayOrder)
    .map((s) => [
      season,
      s.round,
      s.positionNumber ?? s.positionDisplayOrder,
      s.constructorId,
      s.points ?? 0,
      cumulativeConstructorWins.get(`${s.round}|${s.constructorId}|${s.engineManufacturerId}`) ?? 0,
      ...(historic
        ? [
            describeEngineEntries(
              s,
              csByConstructor.get(`${s.round}|${s.constructorId}`)!.filter((other) => other !== s),
              (id) => engineMfrById.get(id ?? "")?.name ?? "other",
            ),
          ]
        : []),
    ]);

  const dhlPitStopRows: SqlPrimitive[][] = dhlResult.rows.map((p) => [
    p.seasonYear,
    p.round,
    p.position,
    p.driverId,
    p.driverCode,
    p.driverSurname,
    p.constructorId,
    p.teamName,
    p.lap,
    p.durationSec,
    p.dhlPoints,
  ]);

  const fiaPitStopRows: SqlPrimitive[][] = [...f1db.pitStops]
    .sort((a, b) => a.round - b.round || a.positionDisplayOrder - b.positionDisplayOrder)
    .map((p) => {
      const sec =
        p.timeMillis !== null && p.timeMillis !== undefined
          ? Number((p.timeMillis / 1000).toFixed(3))
          : parseTimeTextToSeconds(p.time);
      return [
        season,
        p.round,
        p.driverId,
        driverCodeById.get(p.driverId) ?? "DRV",
        p.constructorId,
        p.stop,
        p.lap,
        sec,
        p.time,
      ];
    });

  const dotdDeduped = new Map<string, (typeof f1db.dotdResults)[number]>();
  for (const d of f1db.dotdResults) {
    const key = `${d.round}|${d.driverId}`;
    const prev = dotdDeduped.get(key);
    if (!prev || d.positionDisplayOrder < prev.positionDisplayOrder) {
      dotdDeduped.set(key, d);
    }
  }
  const dotdRows: SqlPrimitive[][] = [...dotdDeduped.values()]
    .sort((a, b) => a.round - b.round || a.positionDisplayOrder - b.positionDisplayOrder)
    .map((d) => [
      season,
      d.round,
      d.positionNumber ?? d.positionDisplayOrder,
      d.driverId,
      driverCodeById.get(d.driverId) ?? "DRV",
      d.constructorId,
      d.percentage,
    ]);

  // ---------------------------------------------------------------------------
  // 7. Generate Idempotent SQL Seed File (No BEGIN/COMMIT for Cloudflare D1!)
  // ---------------------------------------------------------------------------
  const sqlParts: string[] = [
    `-- Slipstream Multi-Season Seed for ${season}`,
    `-- Generated at ${syncedAt}`,
    historic
      ? `-- Sources: f1db (${f1db.tag})`
      : `-- Sources: f1db (${f1db.tag}), ${tiBundle.repo} (${tiBundle.releaseTag}), TracingInsights-Archive/PitStops`,
    "",
    `DELETE FROM driver_of_the_day WHERE season_year = ${season};`,
    `DELETE FROM pit_stops_fia WHERE season_year = ${season};`,
    `DELETE FROM pit_stops_dhl WHERE season_year = ${season};`,
    `DELETE FROM constructor_standings WHERE season_year = ${season};`,
    `DELETE FROM driver_standings WHERE season_year = ${season};`,
    `DELETE FROM qualifying_results WHERE season_year = ${season};`,
    `DELETE FROM race_results WHERE season_year = ${season};`,
    `DELETE FROM season_entrants WHERE season_year = ${season};`,
    `DELETE FROM races WHERE season_year = ${season};`,
    `DELETE FROM seasons WHERE year = ${season};`,
    "",
    ...buildInsertChunks(
      "seasons",
      [
        "year",
        "ti_repo",
        "ti_release_tag",
        "total_rounds",
        "champion_driver_id",
        "champion_constructor_id",
        "synced_at",
      ],
      seasonRows,
      { chunkSize: 1 },
    ),
    "",
    ...buildInsertChunks(
      "constructors",
      ["id", "name", "full_name", "country_id", "color_hex", "history_json"],
      constructorRows,
      // An old season must not replace the current colour, code or layout, so its shared rows only fill gaps.
      { orIgnore: historic, chunkSize: 25 },
    ),
    "",
    ...buildInsertChunks(
      "drivers",
      [
        "id",
        "code",
        "permanent_number",
        "first_name",
        "last_name",
        "full_name",
        "abbreviation",
        "nationality_country_id",
        "date_of_birth",
      ],
      driverRows,
      { orIgnore: historic, chunkSize: 25 },
    ),
    "",
    // Single-row chunks for circuits because each row carries inline SVG markup
    ...buildInsertChunks(
      "circuits",
      [
        "id",
        "name",
        "full_name",
        "place_name",
        "country_id",
        "circuit_type",
        "direction",
        "length_km",
        "turns",
        "latitude",
        "longitude",
        "svg_markup",
      ],
      circuitRows,
      { orIgnore: historic, chunkSize: 1 },
    ),
    "",
    ...buildInsertChunks(
      "season_entrants",
      [
        "season_year",
        "driver_id",
        "driver_code",
        "driver_number",
        "constructor_id",
        "team_name",
        "team_color",
        "chassis_name",
        "engine_manufacturer",
        "rounds_text",
        "headshot_url",
        "driver_image_path",
        "car_image_path",
      ],
      seasonEntrantRows,
      { chunkSize: 20 },
    ),
    "",
    ...buildInsertChunks(
      "races",
      [
        "id",
        "season_year",
        "round",
        "slug",
        "grand_prix_id",
        "official_name",
        "short_name",
        "circuit_id",
        "date",
        "time",
        "laps",
        "scheduled_laps",
        "distance_km",
        "course_length_km",
        "turns",
        "has_sprint",
        "schedule_json",
        "ti_event_name",
        "ti_sessions_json",
        "ti_race_data_json",
        "pitstops_file_name",
        "overtakes_count",
        "winner_driver_id",
        "winner_constructor_id",
        "pole_driver_id",
        "fastest_lap_driver_id",
        "fastest_lap_time",
        ...(historic ? ["circuit_svg"] : []),
      ],
      raceRows,
      { chunkSize: 15 },
    ),
    "",
    ...buildInsertChunks(
      "race_results",
      [
        "season_year",
        "round",
        "session_type",
        "position_display_order",
        "position_number",
        "position_text",
        "driver_id",
        "driver_code",
        "driver_number",
        "constructor_id",
        "laps",
        "time_text",
        "time_millis",
        "gap_text",
        "gap_millis",
        "interval_text",
        "reason_retired",
        "points",
        "grid_position",
        "grid_position_text",
        "grid_penalty_positions",
        "grid_penalty_reason",
        "positions_gained",
        "fastest_lap",
        "fastest_lap_time",
        ...(historic ? ["note"] : []),
      ],
      raceResultRows,
      { chunkSize: 25 },
    ),
    "",
    ...buildInsertChunks(
      "qualifying_results",
      [
        "season_year",
        "round",
        "session_type",
        "position_display_order",
        "position_number",
        "position_text",
        "driver_id",
        "driver_code",
        "driver_number",
        "constructor_id",
        "q1_text",
        "q1_millis",
        "q2_text",
        "q2_millis",
        "q3_text",
        "q3_millis",
        "best_millis",
        "gap_millis",
        "laps",
      ],
      qualifyingResultRows,
      { chunkSize: 25 },
    ),
    "",
    ...buildInsertChunks(
      "driver_standings",
      [
        "season_year",
        "round",
        "position",
        "driver_id",
        "driver_code",
        "constructor_id",
        "points",
        "wins",
      ],
      driverStandingsRows,
      { chunkSize: 30 },
    ),
    "",
    ...buildInsertChunks(
      "constructor_standings",
      ["season_year", "round", "position", "constructor_id", "points", "wins", ...(historic ? ["note"] : [])],
      constructorStandingsRows,
      { chunkSize: 30 },
    ),
    "",
    ...buildInsertChunks(
      "pit_stops_dhl",
      [
        "season_year",
        "round",
        "position",
        "driver_id",
        "driver_code",
        "driver_surname",
        "constructor_id",
        "team_name",
        "lap",
        "duration_sec",
        "dhl_points",
      ],
      dhlPitStopRows,
      { orReplace: false, chunkSize: 25 },
    ),
    "",
    ...buildInsertChunks(
      "pit_stops_fia",
      [
        "season_year",
        "round",
        "driver_id",
        "driver_code",
        "constructor_id",
        "stop_number",
        "lap",
        "pit_lane_time_sec",
        "pit_lane_time_text",
      ],
      fiaPitStopRows,
      { orReplace: false, chunkSize: 25 },
    ),
    "",
    ...buildInsertChunks(
      "driver_of_the_day",
      [
        "season_year",
        "round",
        "position",
        "driver_id",
        "driver_code",
        "constructor_id",
        "percentage",
      ],
      dotdRows,
      { chunkSize: 25 },
    ),
    "",
  ];

  const seedRelPath = `.cache/seeds/seed_${season}.sql`;
  const seedAbsPath = path.join(ROOT_DIR, seedRelPath);
  fs.mkdirSync(path.dirname(seedAbsPath), { recursive: true });
  fs.writeFileSync(seedAbsPath, sqlParts.join("\n"), "utf8");

  const sizeKb = (fs.statSync(seedAbsPath).size / 1024).toFixed(1);
  console.log(`\n[sql] Wrote ${seedRelPath} (${sizeKb} KB):`);
  console.log(
    `  seasons=${seasonRows.length}, constructors=${constructorRows.length}, drivers=${driverRows.length}, circuits=${circuitRows.length} (svgs=${circuitSvgs.size})`,
  );
  console.log(
    `  season_entrants=${seasonEntrantRows.length}, races=${raceRows.length}, race_results=${raceResultRows.length}, qualifying_results=${qualifyingResultRows.length}`,
  );
  console.log(
    `  driver_standings=${driverStandingsRows.length}, constructor_standings=${constructorStandingsRows.length}, pit_stops_dhl=${dhlPitStopRows.length}, pit_stops_fia=${fiaPitStopRows.length}, dotd=${dotdRows.length}`,
  );

  // ---------------------------------------------------------------------------
  // 8. Execute Seed into Cloudflare D1 (unless --skip-d1)
  // ---------------------------------------------------------------------------
  if (args.skipD1) {
    console.log(`[d1] Skipping D1 execution (--skip-d1)`);
  } else {
    const targetFlag = args.remote ? "--remote" : "--local";
    const cmd = `pnpm wrangler d1 execute slipstream-db ${targetFlag} --file=${seedRelPath}`;
    console.log(`\n[d1] Executing: ${cmd}`);
    execSync(cmd, { cwd: ROOT_DIR, stdio: "inherit" });
  }

  const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Sync complete for season ${season} in ${elapsedSec}s ===\n`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.archive) {
    await syncSeason(args.season, args);
    return;
  }
  for (let season = LATEST_SEASON; season >= FIRST_SEASON; season--) {
    await syncSeason(season, args);
  }
}

main().catch((err) => {
  console.error("\n[sync-season] FATAL ERROR:", err);
  process.exit(1);
});
