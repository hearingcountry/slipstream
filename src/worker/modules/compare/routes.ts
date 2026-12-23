import { createRoute } from "@hono/zod-openapi";
import { getConstructorColor } from "@shared/f1-constants";
import type {
  CrossSeasonCompareResponse,
  DriverDossierResponse,
  DriverSeasonProfile,
  SharedCircuitDuel,
} from "@shared/types";
import {
  CompareDriversQuerySchema,
  createOpenAPIApp,
  CrossSeasonCompareResponseSchema,
  DriverDossierResponseSchema,
  DriverIdParamSchema,
  ErrorResponseSchema,
} from "../../schemas/openapi";
import {
  D1_CACHE_CONTROL,
  parseTiSessions,
  pickQualiLapTime,
} from "../../services/db-queries";

const NON_START_CODES = new Set(["DNS", "DNQ", "DNPQ", "WD", "W"]);

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp0to100(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return round1(Math.max(0, Math.min(100, n)));
}

function sanitizeNullableAsset(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "none") return null;
  return trimmed;
}

function isNonStart(positionText: string): boolean {
  return NON_START_CODES.has(positionText.trim().toUpperCase());
}

function isClassifiedFinish(row: {
  position_number: number | null;
  position_text: string;
  reason_retired: string | null;
}): boolean {
  const posText = row.position_text.trim().toUpperCase();
  const reason = (row.reason_retired ?? "").trim();
  if (posText === "DSQ" || posText === "EX" || reason.toLowerCase().includes("disqualif")) {
    return false;
  }
  if (NON_START_CODES.has(posText)) {
    return false;
  }
  if (
    posText === "DNF" ||
    posText === "NC" ||
    posText === "RET" ||
    reason.length > 0 ||
    row.position_number === null
  ) {
    return false;
  }
  return true;
}

// ============================================================
// Raw SQL Row Interfaces
// ============================================================

interface DriverBioDbRow {
  id: string;
  code: string | null;
  abbreviation: string | null;
  permanent_number: number | null;
  first_name: string;
  last_name: string;
  full_name: string;
  nationality_country_id: string | null;
  date_of_birth: string | null;
}

interface AvailableDriverEntrantRow {
  season_year: number;
  driver_id: string;
  driver_code: string;
  driver_name: string | null;
  constructor_id: string;
  team_color: string | null;
}

interface DriverSeasonEntrantRow {
  season_year: number;
  driver_id: string;
  driver_code: string;
  driver_number: number | null;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  headshot_url: string | null;
  driver_image_path: string | null;
  car_image_path: string | null;
}

interface DriverRaceResultRow {
  season_year: number;
  round: number;
  session_type: "race" | "sprint";
  position_number: number | null;
  position_text: string;
  driver_id: string;
  driver_code: string;
  driver_number: number | null;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  reason_retired: string | null;
  points: number;
  grid_position: number | null;
  positions_gained: number | null;
  fastest_lap: number;
  circuit_id: string;
  circuit_name: string | null;
  country_id: string | null;
  race_short_name: string;
  ti_sessions_json: string;
}

interface DriverQualiResultRow {
  season_year: number;
  round: number;
  position_number: number | null;
  position_text: string;
  driver_id: string;
  driver_code: string;
  driver_number: number | null;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  q1_text: string | null;
  q1_millis: number | null;
  q2_text: string | null;
  q2_millis: number | null;
  q3_text: string | null;
  q3_millis: number | null;
  best_millis: number | null;
  circuit_id: string;
  circuit_name: string | null;
  country_id: string | null;
  race_short_name: string;
  ti_sessions_json: string;
}

interface DriverStandingProgressionRow {
  season_year: number;
  round: number;
  position: number;
  driver_id: string;
  driver_code: string;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  points: number;
  wins: number;
  race_short_name: string | null;
}

interface SeasonChampionRow {
  year: number;
  champion_driver_id: string | null;
}

// ============================================================
// Pure Profile & Duel Builders
// ============================================================

function buildDriverSeasonProfile(params: {
  driverId: string;
  seasonYear: number;
  bio: DriverBioDbRow | null;
  entrants: readonly DriverSeasonEntrantRow[];
  raceResults: readonly DriverRaceResultRow[];
  qualiResults: readonly DriverQualiResultRow[];
  standings: readonly DriverStandingProgressionRow[];
}): DriverSeasonProfile | null {
  const { driverId, seasonYear, bio, entrants, raceResults, qualiResults, standings } = params;

  if (
    entrants.length === 0 &&
    raceResults.length === 0 &&
    qualiResults.length === 0 &&
    standings.length === 0
  ) {
    return null;
  }

  const raceOnlyRows = raceResults.filter((r) => r.session_type === "race");
  const latestStanding = standings.length > 0 ? standings[standings.length - 1]! : null;
  const latestRaceRow = raceOnlyRows.length > 0 ? raceOnlyRows[raceOnlyRows.length - 1]! : null;
  const latestQualiRow = qualiResults.length > 0 ? qualiResults[qualiResults.length - 1]! : null;

  // Resolve primary constructor for the season (prefer latest standing / latest race result)
  const preferredConstructorId =
    latestStanding?.constructor_id ??
    latestRaceRow?.constructor_id ??
    latestQualiRow?.constructor_id ??
    entrants[entrants.length - 1]?.constructor_id ??
    "unknown";

  const matchedEntrant =
    entrants.find((e) => e.constructor_id === preferredConstructorId) ??
    entrants[entrants.length - 1] ??
    null;

  const driverCode =
    matchedEntrant?.driver_code ??
    latestStanding?.driver_code ??
    latestRaceRow?.driver_code ??
    latestQualiRow?.driver_code ??
    bio?.code ??
    bio?.abbreviation ??
    driverId.slice(0, 3).toUpperCase();

  const driverName = bio?.full_name ?? driverId;

  const teamName =
    matchedEntrant?.team_name ??
    latestStanding?.team_name ??
    latestRaceRow?.team_name ??
    latestQualiRow?.team_name ??
    preferredConstructorId;

  const teamColor = getConstructorColor(
    preferredConstructorId,
    matchedEntrant?.team_color ??
      latestStanding?.team_color ??
      latestRaceRow?.team_color ??
      latestQualiRow?.team_color,
  );

  const driverNumber =
    matchedEntrant?.driver_number ??
    latestRaceRow?.driver_number ??
    latestQualiRow?.driver_number ??
    bio?.permanent_number ??
    null;

  // Prefer matched entrant media, falling back to any entrant record for this driver+season
  const headshotUrl =
    sanitizeNullableAsset(matchedEntrant?.headshot_url) ??
    entrants.map((e) => sanitizeNullableAsset(e.headshot_url)).find((v) => v !== null) ??
    null;
  const driverImagePath =
    sanitizeNullableAsset(matchedEntrant?.driver_image_path) ??
    entrants.map((e) => sanitizeNullableAsset(e.driver_image_path)).find((v) => v !== null) ??
    null;
  const carImagePath =
    sanitizeNullableAsset(matchedEntrant?.car_image_path) ??
    entrants.map((e) => sanitizeNullableAsset(e.car_image_path)).find((v) => v !== null) ??
    null;

  // Race & Qualifying Metrics
  let starts = 0;
  let finished = 0;
  let dnfs = 0;
  let wins = 0;
  let podiums = 0;
  let fastestLaps = 0;
  let finishSum = 0;
  let finishCount = 0;
  let gainedSum = 0;
  let gainedCount = 0;

  const raceByRound = new Map<number, DriverRaceResultRow>();

  for (const row of raceOnlyRows) {
    raceByRound.set(row.round, row);
    if (isNonStart(row.position_text)) {
      continue;
    }
    starts += 1;
    if (isClassifiedFinish(row)) {
      finished += 1;
    } else {
      dnfs += 1;
    }
    if (row.position_number !== null) {
      finishSum += row.position_number;
      finishCount += 1;
      if (row.position_number === 1) wins += 1;
      if (row.position_number >= 1 && row.position_number <= 3) podiums += 1;
    }
    if (Boolean(row.fastest_lap)) {
      fastestLaps += 1;
    }
    const gained =
      row.positions_gained !== null
        ? row.positions_gained
        : row.grid_position !== null && row.position_number !== null
          ? row.grid_position - row.position_number
          : null;
    if (gained !== null) {
      gainedSum += gained;
      gainedCount += 1;
    }
  }

  let poles = 0;
  let qualiSum = 0;
  let qualiCount = 0;
  for (const q of qualiResults) {
    if (q.position_number !== null) {
      qualiSum += q.position_number;
      qualiCount += 1;
      if (q.position_number === 1) poles += 1;
    }
  }

  const summedPoints = raceResults.reduce((acc, r) => acc + r.points, 0);
  const points = round2(latestStanding ? latestStanding.points : summedPoints);
  const finalPosition = latestStanding ? latestStanding.position : null;
  const pointsPerStart = starts > 0 ? round2(points / starts) : 0;
  const avgQualiPos = qualiCount > 0 ? round2(qualiSum / qualiCount) : null;
  const avgFinishPos = finishCount > 0 ? round2(finishSum / finishCount) : null;
  const avgPositionsGained = gainedCount > 0 ? round2(gainedSum / gainedCount) : null;
  const completionRate = starts > 0 ? round1((finished / starts) * 100) : 0;

  // 6 normalized 0-100 radar axes
  const radar = {
    qualiPace: avgQualiPos !== null ? clamp0to100(((22 - avgQualiPos) / 21) * 100) : 0,
    raceFinish: avgFinishPos !== null ? clamp0to100(((22 - avgFinishPos) / 21) * 100) : 0,
    pointsEfficiency: clamp0to100((pointsPerStart / 25) * 100),
    podiumRate: starts > 0 ? clamp0to100((podiums / starts) * 100) : 0,
    racecraft: avgPositionsGained !== null ? clamp0to100(50 + avgPositionsGained * 10) : 50,
    reliability: clamp0to100(completionRate),
  };

  // Championship & race finish progression per round
  const progression: DriverSeasonProfile["progression"] = [];
  if (standings.length > 0) {
    for (const s of standings) {
      const raceRow = raceByRound.get(s.round);
      progression.push({
        round: s.round,
        raceShortName: s.race_short_name ?? raceRow?.race_short_name ?? `Round ${s.round}`,
        points: round2(s.points),
        position: s.position,
        finishPos: raceRow?.position_number ?? null,
        finishText: raceRow?.position_text ?? "—",
      });
    }
  } else if (raceOnlyRows.length > 0) {
    let cumulative = 0;
    const sprintPointsByRound = new Map<number, number>();
    for (const r of raceResults) {
      if (r.session_type === "sprint") {
        sprintPointsByRound.set(r.round, (sprintPointsByRound.get(r.round) ?? 0) + r.points);
      }
    }
    for (const row of raceOnlyRows) {
      cumulative += row.points + (sprintPointsByRound.get(row.round) ?? 0);
      progression.push({
        round: row.round,
        raceShortName: row.race_short_name,
        points: round2(cumulative),
        position: row.position_number ?? 20,
        finishPos: row.position_number,
        finishText: row.position_text,
      });
    }
  }

  return {
    driverId,
    driverCode,
    driverName,
    seasonYear,
    constructorId: preferredConstructorId,
    teamName,
    teamColor,
    driverNumber,
    headshotUrl,
    driverImagePath,
    carImagePath,
    finalPosition,
    points,
    wins,
    podiums,
    poles,
    fastestLaps,
    starts,
    finished,
    dnfs,
    pointsPerStart,
    avgQualiPos,
    avgFinishPos,
    avgPositionsGained,
    completionRate,
    radar,
    progression,
  };
}

interface DriverWeekendCircuitData {
  circuitId: string;
  circuitName: string;
  countryId: string | null;
  round: number;
  raceShortName: string;
  tiSessions: string[];
  qualiPos: number | null;
  qualiBestMillis: number | null;
  qualiBestText: string | null;
  finishPos: number | null;
  finishText: string | null;
  points: number;
  gridPos: number | null;
}

function buildCircuitWeekendMap(
  raceResults: readonly DriverRaceResultRow[],
  qualiResults: readonly DriverQualiResultRow[],
): Map<string, DriverWeekendCircuitData[]> {
  const byRound = new Map<number, DriverWeekendCircuitData>();

  for (const r of raceResults) {
    if (r.session_type !== "race") continue;
    byRound.set(r.round, {
      circuitId: r.circuit_id,
      circuitName: r.circuit_name ?? r.circuit_id,
      countryId: r.country_id,
      round: r.round,
      raceShortName: r.race_short_name,
      tiSessions: parseTiSessions(r.ti_sessions_json),
      qualiPos: null,
      qualiBestMillis: null,
      qualiBestText: null,
      finishPos: r.position_number,
      finishText: r.position_text,
      points: r.points,
      gridPos: r.grid_position,
    });
  }

  for (const q of qualiResults) {
    const bestLap = pickQualiLapTime(q, "best");
    const existing = byRound.get(q.round);
    if (existing) {
      existing.qualiPos = q.position_number;
      existing.qualiBestMillis = bestLap.millis;
      existing.qualiBestText = bestLap.text;
    } else {
      byRound.set(q.round, {
        circuitId: q.circuit_id,
        circuitName: q.circuit_name ?? q.circuit_id,
        countryId: q.country_id,
        round: q.round,
        raceShortName: q.race_short_name,
        tiSessions: parseTiSessions(q.ti_sessions_json),
        qualiPos: q.position_number,
        qualiBestMillis: bestLap.millis,
        qualiBestText: bestLap.text,
        finishPos: null,
        finishText: null,
        points: 0,
        gridPos: null,
      });
    }
  }

  const ordered = Array.from(byRound.values()).sort((a, b) => a.round - b.round);
  const byCircuit = new Map<string, DriverWeekendCircuitData[]>();
  for (const item of ordered) {
    const list = byCircuit.get(item.circuitId);
    if (list) list.push(item);
    else byCircuit.set(item.circuitId, [item]);
  }
  return byCircuit;
}

function buildSharedCircuitDuels(
  raceResultsA: readonly DriverRaceResultRow[],
  qualiResultsA: readonly DriverQualiResultRow[],
  raceResultsB: readonly DriverRaceResultRow[],
  qualiResultsB: readonly DriverQualiResultRow[],
): SharedCircuitDuel[] {
  const mapA = buildCircuitWeekendMap(raceResultsA, qualiResultsA);
  const mapB = buildCircuitWeekendMap(raceResultsB, qualiResultsB);

  const duels: SharedCircuitDuel[] = [];

  for (const [circuitId, listB] of mapB) {
    const listA = mapA.get(circuitId);
    if (!listA || listA.length === 0) continue;

    const pairCount = Math.min(listA.length, listB.length);
    for (let i = 0; i < pairCount; i++) {
      const a = listA[i]!;
      const b = listB[i]!;
      const qualiDeltaMs =
        a.qualiBestMillis !== null && b.qualiBestMillis !== null
          ? b.qualiBestMillis - a.qualiBestMillis
          : null;

      duels.push({
        circuitId,
        circuitName: b.circuitName || a.circuitName,
        countryId: b.countryId ?? a.countryId,
        roundA: a.round,
        roundB: b.round,
        raceShortNameA: a.raceShortName,
        raceShortNameB: b.raceShortName,
        tiSessionsA: a.tiSessions,
        tiSessionsB: b.tiSessions,
        qualiPosA: a.qualiPos,
        qualiPosB: b.qualiPos,
        qualiBestMillisA: a.qualiBestMillis,
        qualiBestMillisB: b.qualiBestMillis,
        qualiBestTextA: a.qualiBestText,
        qualiBestTextB: b.qualiBestText,
        qualiDeltaMs,
        finishPosA: a.finishPos,
        finishPosB: b.finishPos,
        finishTextA: a.finishText,
        finishTextB: b.finishText,
        pointsA: round2(a.points),
        pointsB: round2(b.points),
        gridPosA: a.gridPos,
        gridPosB: b.gridPos,
      });
    }
  }

  duels.sort((a, b) => {
    if (a.roundB !== b.roundB) return a.roundB - b.roundB;
    return a.roundA - b.roundA;
  });

  return duels;
}

// ============================================================
// SQL Queries for Driver Profiles
// ============================================================

const DRIVER_BIO_SQL = `
SELECT id, code, abbreviation, permanent_number, first_name, last_name, full_name,
       nationality_country_id, date_of_birth
FROM drivers
WHERE id = ?
`;

const DRIVER_ENTRANTS_FOR_SEASON_SQL = `
SELECT
  se.season_year,
  se.driver_id,
  se.driver_code,
  se.driver_number,
  se.constructor_id,
  COALESCE(se.team_name, c.name, se.constructor_id) AS team_name,
  COALESCE(se.team_color, c.color_hex) AS team_color,
  se.headshot_url,
  se.driver_image_path,
  se.car_image_path
FROM season_entrants se
LEFT JOIN constructors c ON c.id = se.constructor_id
WHERE se.driver_id = ? AND se.season_year = ?
`;

const DRIVER_RACE_RESULTS_FOR_SEASON_SQL = `
SELECT
  rr.season_year,
  rr.round,
  rr.session_type,
  rr.position_number,
  rr.position_text,
  rr.driver_id,
  rr.driver_code,
  rr.driver_number,
  rr.constructor_id,
  c.name AS team_name,
  c.color_hex AS team_color,
  rr.reason_retired,
  rr.points,
  rr.grid_position,
  rr.positions_gained,
  rr.fastest_lap,
  r.circuit_id,
  ci.name AS circuit_name,
  ci.country_id,
  r.short_name AS race_short_name,
  r.ti_sessions_json
FROM race_results rr
INNER JOIN races r ON r.season_year = rr.season_year AND r.round = rr.round
LEFT JOIN circuits ci ON ci.id = r.circuit_id
LEFT JOIN constructors c ON c.id = rr.constructor_id
WHERE rr.driver_id = ? AND rr.season_year = ?
ORDER BY rr.round ASC
`;

const DRIVER_QUALI_RESULTS_FOR_SEASON_SQL = `
SELECT
  qr.season_year,
  qr.round,
  qr.position_number,
  qr.position_text,
  qr.driver_id,
  qr.driver_code,
  qr.driver_number,
  qr.constructor_id,
  c.name AS team_name,
  c.color_hex AS team_color,
  qr.q1_text,
  qr.q1_millis,
  qr.q2_text,
  qr.q2_millis,
  qr.q3_text,
  qr.q3_millis,
  qr.best_millis,
  r.circuit_id,
  ci.name AS circuit_name,
  ci.country_id,
  r.short_name AS race_short_name,
  r.ti_sessions_json
FROM qualifying_results qr
INNER JOIN races r ON r.season_year = qr.season_year AND r.round = qr.round
LEFT JOIN circuits ci ON ci.id = r.circuit_id
LEFT JOIN constructors c ON c.id = qr.constructor_id
WHERE qr.driver_id = ? AND qr.season_year = ? AND qr.session_type = 'qualifying'
ORDER BY qr.round ASC
`;

const DRIVER_STANDINGS_FOR_SEASON_SQL = `
SELECT
  ds.season_year,
  ds.round,
  ds.position,
  ds.driver_id,
  ds.driver_code,
  ds.constructor_id,
  c.name AS team_name,
  c.color_hex AS team_color,
  ds.points,
  ds.wins,
  r.short_name AS race_short_name
FROM driver_standings ds
LEFT JOIN constructors c ON c.id = ds.constructor_id
LEFT JOIN races r ON r.season_year = ds.season_year AND r.round = ds.round
WHERE ds.driver_id = ? AND ds.season_year = ?
ORDER BY ds.round ASC
`;

// ============================================================
// OpenAPI Route Definitions
// ============================================================

const compareDriversRoute = createRoute({
  method: "get",
  path: "/compare/drivers",
  tags: ["Compare & Drivers"],
  summary: "Compare two driver-seasons head-to-head across eras and shared circuits",
  description:
    "Compares any two (driver, season) pairs with normalized 6-axis performance radar scores, championship progression, shared circuit qualifying/race duels joined strictly by canonical circuit ID, and the full list of available drivers across all synced seasons.",
  request: { query: CompareDriversQuerySchema },
  responses: {
    200: {
      description: "Cross-season driver comparison payload",
      content: { "application/json": { schema: CrossSeasonCompareResponseSchema } },
    },
    400: {
      description: "Invalid query parameters",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Driver or season data not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getDriverDossierRoute = createRoute({
  method: "get",
  path: "/drivers/{driverId}",
  tags: ["Compare & Drivers"],
  summary: "Get full multi-season driver dossier & circuit mastery breakdown",
  description:
    "Returns driver biographical metadata, career totals across all synced seasons, per-season profiles with 6-axis radar scores ordered newest season first, and career per-circuit statistics sorted by total points.",
  request: { params: DriverIdParamSchema },
  responses: {
    200: {
      description: "Full multi-season driver dossier payload",
      content: { "application/json": { schema: DriverDossierResponseSchema } },
    },
    400: {
      description: "Invalid driver ID",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Driver not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

// ============================================================
// Router Registration
// ============================================================

export const compareRoutes = createOpenAPIApp();

compareRoutes.openapi(compareDriversRoute, async (c) => {
  const query = c.req.valid("query");

  // Fetch all driver-season pairs across synced seasons to build availableDrivers & smart defaults
  const [entrantsPoolRes, resultsPoolRes] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT
         se.season_year,
         se.driver_id,
         se.driver_code,
         d.full_name AS driver_name,
         se.constructor_id,
         COALESCE(se.team_color, c.color_hex) AS team_color
       FROM season_entrants se
       LEFT JOIN drivers d ON d.id = se.driver_id
       LEFT JOIN constructors c ON c.id = se.constructor_id
       ORDER BY se.season_year DESC`,
    ),
    c.env.DB.prepare(
      `SELECT DISTINCT
         rr.season_year,
         rr.driver_id,
         rr.driver_code,
         d.full_name AS driver_name,
         rr.constructor_id,
         c.color_hex AS team_color
       FROM race_results rr
       LEFT JOIN drivers d ON d.id = rr.driver_id
       LEFT JOIN constructors c ON c.id = rr.constructor_id
       ORDER BY rr.season_year DESC`,
    ),
  ]);

  interface DriverPoolAcc {
    driverId: string;
    driverCode: string;
    driverName: string;
    seasonsSet: Set<number>;
    latestSeason: number;
    latestTeamColor: string;
  }

  const poolMap = new Map<string, DriverPoolAcc>();
  const allPoolRows = [
    ...(entrantsPoolRes.results as AvailableDriverEntrantRow[]),
    ...(resultsPoolRes.results as AvailableDriverEntrantRow[]),
  ];

  for (const row of allPoolRows) {
    const color = getConstructorColor(row.constructor_id, row.team_color);
    const existing = poolMap.get(row.driver_id);
    if (!existing) {
      poolMap.set(row.driver_id, {
        driverId: row.driver_id,
        driverCode: row.driver_code,
        driverName: row.driver_name ?? row.driver_id,
        seasonsSet: new Set([row.season_year]),
        latestSeason: row.season_year,
        latestTeamColor: color,
      });
    } else {
      existing.seasonsSet.add(row.season_year);
      if (row.season_year > existing.latestSeason) {
        existing.latestSeason = row.season_year;
        existing.driverCode = row.driver_code;
        existing.latestTeamColor = color;
      }
      if (row.driver_name && existing.driverName === existing.driverId) {
        existing.driverName = row.driver_name;
      }
    }
  }

  const availableDrivers = Array.from(poolMap.values())
    .map((acc) => ({
      driverId: acc.driverId,
      driverCode: acc.driverCode,
      driverName: acc.driverName,
      seasons: Array.from(acc.seasonsSet).sort((a, b) => b - a),
      latestTeamColor: acc.latestTeamColor,
      latestSeason: acc.latestSeason,
    }))
    .sort((a, b) => {
      if (b.latestSeason !== a.latestSeason) return b.latestSeason - a.latestSeason;
      return a.driverName.localeCompare(b.driverName);
    })
    .map(({ latestSeason: _latest, ...item }) => item);

  if (availableDrivers.length === 0) {
    return c.json({ error: "No driver seasons available in database" }, 404);
  }

  const byDriverId = new Map(availableDrivers.map((d) => [d.driverId, d]));
  const defaultDriverId = byDriverId.has("max-verstappen")
    ? "max-verstappen"
    : availableDrivers[0]!.driverId;

  const driverAId = query.driverA ?? defaultDriverId;
  const driverBId = query.driverB ?? defaultDriverId;

  const infoA = byDriverId.get(driverAId);
  const infoB = byDriverId.get(driverBId);

  const seasonsA = infoA?.seasons ?? [];
  const seasonsB = infoB?.seasons ?? [];

  let yearA = query.yearA;
  let yearB = query.yearB;

  if (yearA === undefined && yearB === undefined) {
    if (driverAId === driverBId) {
      if (seasonsA.includes(2025) && seasonsA.includes(2026)) {
        yearA = 2025;
        yearB = 2026;
      } else if (seasonsA.length >= 2) {
        yearA = seasonsA[1];
        yearB = seasonsA[0];
      } else {
        yearA = seasonsA[0];
        yearB = seasonsA[0];
      }
    } else {
      const sharedLatest = seasonsA.find((y) => seasonsB.includes(y));
      yearA = sharedLatest ?? seasonsA[0];
      yearB = sharedLatest ?? seasonsB[0];
    }
  } else if (yearA === undefined && yearB !== undefined) {
    if (driverAId === driverBId) {
      if (yearB === 2026 && seasonsA.includes(2025)) {
        yearA = 2025;
      } else {
        yearA = seasonsA.find((y) => y !== yearB) ?? seasonsA[0];
      }
    } else {
      yearA = seasonsA.includes(yearB) ? yearB : seasonsA[0];
    }
  } else if (yearB === undefined && yearA !== undefined) {
    if (driverAId === driverBId) {
      if (yearA === 2025 && seasonsB.includes(2026)) {
        yearB = 2026;
      } else {
        yearB = seasonsB.find((y) => y !== yearA) ?? seasonsB[0];
      }
    } else {
      yearB = seasonsB.includes(yearA) ? yearA : seasonsB[0];
    }
  }

  if (yearA === undefined) {
    return c.json({ error: `No synced season found for driver '${driverAId}'` }, 404);
  }
  if (yearB === undefined) {
    return c.json({ error: `No synced season found for driver '${driverBId}'` }, 404);
  }

  const [
    bioARes,
    entrantsARes,
    raceARes,
    qualiARes,
    standingsARes,
    bioBRes,
    entrantsBRes,
    raceBRes,
    qualiBRes,
    standingsBRes,
  ] = await c.env.DB.batch([
    c.env.DB.prepare(DRIVER_BIO_SQL).bind(driverAId),
    c.env.DB.prepare(DRIVER_ENTRANTS_FOR_SEASON_SQL).bind(driverAId, yearA),
    c.env.DB.prepare(DRIVER_RACE_RESULTS_FOR_SEASON_SQL).bind(driverAId, yearA),
    c.env.DB.prepare(DRIVER_QUALI_RESULTS_FOR_SEASON_SQL).bind(driverAId, yearA),
    c.env.DB.prepare(DRIVER_STANDINGS_FOR_SEASON_SQL).bind(driverAId, yearA),
    c.env.DB.prepare(DRIVER_BIO_SQL).bind(driverBId),
    c.env.DB.prepare(DRIVER_ENTRANTS_FOR_SEASON_SQL).bind(driverBId, yearB),
    c.env.DB.prepare(DRIVER_RACE_RESULTS_FOR_SEASON_SQL).bind(driverBId, yearB),
    c.env.DB.prepare(DRIVER_QUALI_RESULTS_FOR_SEASON_SQL).bind(driverBId, yearB),
    c.env.DB.prepare(DRIVER_STANDINGS_FOR_SEASON_SQL).bind(driverBId, yearB),
  ]);

  const raceRowsA = raceARes.results as DriverRaceResultRow[];
  const qualiRowsA = qualiARes.results as DriverQualiResultRow[];
  const raceRowsB = raceBRes.results as DriverRaceResultRow[];
  const qualiRowsB = qualiBRes.results as DriverQualiResultRow[];

  const profileA = buildDriverSeasonProfile({
    driverId: driverAId,
    seasonYear: yearA,
    bio: (bioARes.results as DriverBioDbRow[])[0] ?? null,
    entrants: entrantsARes.results as DriverSeasonEntrantRow[],
    raceResults: raceRowsA,
    qualiResults: qualiRowsA,
    standings: standingsARes.results as DriverStandingProgressionRow[],
  });

  if (!profileA) {
    return c.json(
      { error: `No season data found for driver '${driverAId}' in ${yearA}` },
      404,
    );
  }

  const profileB = buildDriverSeasonProfile({
    driverId: driverBId,
    seasonYear: yearB,
    bio: (bioBRes.results as DriverBioDbRow[])[0] ?? null,
    entrants: entrantsBRes.results as DriverSeasonEntrantRow[],
    raceResults: raceRowsB,
    qualiResults: qualiRowsB,
    standings: standingsBRes.results as DriverStandingProgressionRow[],
  });

  if (!profileB) {
    return c.json(
      { error: `No season data found for driver '${driverBId}' in ${yearB}` },
      404,
    );
  }

  const sharedCircuits = buildSharedCircuitDuels(raceRowsA, qualiRowsA, raceRowsB, qualiRowsB);

  const payload: CrossSeasonCompareResponse = {
    driverA: profileA,
    driverB: profileB,
    sharedCircuits,
    availableDrivers,
  };

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json(payload, 200);
});

compareRoutes.openapi(getDriverDossierRoute, async (c) => {
  const { driverId } = c.req.valid("param");

  const [bioRes, seasonsRes, entrantsRes, raceResultsRes, qualiResultsRes, standingsRes] =
    await c.env.DB.batch([
      c.env.DB.prepare(DRIVER_BIO_SQL).bind(driverId),
      c.env.DB.prepare("SELECT year, champion_driver_id FROM seasons ORDER BY year DESC"),
      c.env.DB.prepare(
        `SELECT
           se.season_year,
           se.driver_id,
           se.driver_code,
           se.driver_number,
           se.constructor_id,
           COALESCE(se.team_name, c.name, se.constructor_id) AS team_name,
           COALESCE(se.team_color, c.color_hex) AS team_color,
           se.headshot_url,
           se.driver_image_path,
           se.car_image_path
         FROM season_entrants se
         LEFT JOIN constructors c ON c.id = se.constructor_id
         WHERE se.driver_id = ?
         ORDER BY se.season_year DESC`,
      ).bind(driverId),
      c.env.DB.prepare(
        `SELECT
           rr.season_year,
           rr.round,
           rr.session_type,
           rr.position_number,
           rr.position_text,
           rr.driver_id,
           rr.driver_code,
           rr.driver_number,
           rr.constructor_id,
           c.name AS team_name,
           c.color_hex AS team_color,
           rr.reason_retired,
           rr.points,
           rr.grid_position,
           rr.positions_gained,
           rr.fastest_lap,
           r.circuit_id,
           ci.name AS circuit_name,
           ci.country_id,
           r.short_name AS race_short_name,
           r.ti_sessions_json
         FROM race_results rr
         INNER JOIN races r ON r.season_year = rr.season_year AND r.round = rr.round
         LEFT JOIN circuits ci ON ci.id = r.circuit_id
         LEFT JOIN constructors c ON c.id = rr.constructor_id
         WHERE rr.driver_id = ?
         ORDER BY rr.season_year DESC, rr.round ASC`,
      ).bind(driverId),
      c.env.DB.prepare(
        `SELECT
           qr.season_year,
           qr.round,
           qr.position_number,
           qr.position_text,
           qr.driver_id,
           qr.driver_code,
           qr.driver_number,
           qr.constructor_id,
           c.name AS team_name,
           c.color_hex AS team_color,
           qr.q1_text,
           qr.q1_millis,
           qr.q2_text,
           qr.q2_millis,
           qr.q3_text,
           qr.q3_millis,
           qr.best_millis,
           r.circuit_id,
           ci.name AS circuit_name,
           ci.country_id,
           r.short_name AS race_short_name,
           r.ti_sessions_json
         FROM qualifying_results qr
         INNER JOIN races r ON r.season_year = qr.season_year AND r.round = qr.round
         LEFT JOIN circuits ci ON ci.id = r.circuit_id
         LEFT JOIN constructors c ON c.id = qr.constructor_id
         WHERE qr.driver_id = ? AND qr.session_type = 'qualifying'
         ORDER BY qr.season_year DESC, qr.round ASC`,
      ).bind(driverId),
      c.env.DB.prepare(
        `SELECT
           ds.season_year,
           ds.round,
           ds.position,
           ds.driver_id,
           ds.driver_code,
           ds.constructor_id,
           c.name AS team_name,
           c.color_hex AS team_color,
           ds.points,
           ds.wins,
           r.short_name AS race_short_name
         FROM driver_standings ds
         LEFT JOIN constructors c ON c.id = ds.constructor_id
         LEFT JOIN races r ON r.season_year = ds.season_year AND r.round = ds.round
         WHERE ds.driver_id = ?
         ORDER BY ds.season_year DESC, ds.round ASC`,
      ).bind(driverId),
    ]);

  const bio = (bioRes.results as DriverBioDbRow[])[0] ?? null;
  const seasonChampions = new Map<number, string | null>();
  for (const s of seasonsRes.results as SeasonChampionRow[]) {
    seasonChampions.set(s.year, s.champion_driver_id);
  }

  const allEntrants = entrantsRes.results as DriverSeasonEntrantRow[];
  const allRaceResults = raceResultsRes.results as DriverRaceResultRow[];
  const allQualiResults = qualiResultsRes.results as DriverQualiResultRow[];
  const allStandings = standingsRes.results as DriverStandingProgressionRow[];

  const yearSet = new Set<number>();
  for (const e of allEntrants) yearSet.add(e.season_year);
  for (const r of allRaceResults) yearSet.add(r.season_year);
  for (const q of allQualiResults) yearSet.add(q.season_year);
  for (const s of allStandings) yearSet.add(s.season_year);

  if (!bio && yearSet.size === 0) {
    return c.json({ error: `Driver '${driverId}' not found` }, 404);
  }

  const orderedYears = Array.from(yearSet).sort((a, b) => b - a);
  const seasons: DriverSeasonProfile[] = [];

  for (const year of orderedYears) {
    const profile = buildDriverSeasonProfile({
      driverId,
      seasonYear: year,
      bio,
      entrants: allEntrants.filter((e) => e.season_year === year),
      raceResults: allRaceResults.filter((r) => r.season_year === year),
      qualiResults: allQualiResults.filter((q) => q.season_year === year),
      standings: allStandings.filter((s) => s.season_year === year),
    });
    if (profile) {
      seasons.push(profile);
    }
  }

  // Career Totals (true weighted averages across all synced races & qualifyings)
  let totalStarts = 0;
  let totalPoints = 0;
  let totalWins = 0;
  let totalPodiums = 0;
  let totalPoles = 0;
  let totalFastestLaps = 0;
  let totalDnfs = 0;
  let bestChampionshipPos: number | null = null;
  let championships = 0;

  for (const sp of seasons) {
    totalStarts += sp.starts;
    totalPoints += sp.points;
    totalWins += sp.wins;
    totalPodiums += sp.podiums;
    totalPoles += sp.poles;
    totalFastestLaps += sp.fastestLaps;
    totalDnfs += sp.dnfs;
    if (sp.finalPosition !== null) {
      bestChampionshipPos =
        bestChampionshipPos === null
          ? sp.finalPosition
          : Math.min(bestChampionshipPos, sp.finalPosition);
    }
    if (seasonChampions.get(sp.seasonYear) === driverId) {
      championships += 1;
    }
  }

  let careerFinishSum = 0;
  let careerFinishCount = 0;
  for (const r of allRaceResults) {
    if (r.session_type === "race" && !isNonStart(r.position_text) && r.position_number !== null) {
      careerFinishSum += r.position_number;
      careerFinishCount += 1;
    }
  }

  let careerQualiSum = 0;
  let careerQualiCount = 0;
  for (const q of allQualiResults) {
    if (q.position_number !== null) {
      careerQualiSum += q.position_number;
      careerQualiCount += 1;
    }
  }

  // Per-Circuit Mastery Breakdown
  interface CircuitStatAcc {
    circuitId: string;
    circuitName: string;
    starts: number;
    wins: number;
    podiums: number;
    poles: number;
    bestFinish: number | null;
    finishSum: number;
    finishCount: number;
    totalPoints: number;
    latestYear: number;
    latestRound: number;
  }

  const circuitMap = new Map<string, CircuitStatAcc>();

  function getOrCreateCircuit(
    circuitId: string,
    circuitName: string | null,
    year: number,
    round: number,
  ): CircuitStatAcc {
    let acc = circuitMap.get(circuitId);
    if (!acc) {
      acc = {
        circuitId,
        circuitName: circuitName ?? circuitId,
        starts: 0,
        wins: 0,
        podiums: 0,
        poles: 0,
        bestFinish: null,
        finishSum: 0,
        finishCount: 0,
        totalPoints: 0,
        latestYear: year,
        latestRound: round,
      };
      circuitMap.set(circuitId, acc);
    } else if (year > acc.latestYear || (year === acc.latestYear && round > acc.latestRound)) {
      acc.latestYear = year;
      acc.latestRound = round;
    }
    return acc;
  }

  for (const r of allRaceResults) {
    const acc = getOrCreateCircuit(r.circuit_id, r.circuit_name, r.season_year, r.round);
    acc.totalPoints += r.points;
    if (r.session_type === "race" && !isNonStart(r.position_text)) {
      acc.starts += 1;
      if (r.position_number !== null) {
        acc.finishSum += r.position_number;
        acc.finishCount += 1;
        acc.bestFinish =
          acc.bestFinish === null
            ? r.position_number
            : Math.min(acc.bestFinish, r.position_number);
        if (r.position_number === 1) acc.wins += 1;
        if (r.position_number >= 1 && r.position_number <= 3) acc.podiums += 1;
      }
    }
  }

  for (const q of allQualiResults) {
    const acc = getOrCreateCircuit(q.circuit_id, q.circuit_name, q.season_year, q.round);
    if (q.position_number === 1) {
      acc.poles += 1;
    }
  }

  const circuitStats = Array.from(circuitMap.values())
    .map((acc) => ({
      circuitId: acc.circuitId,
      circuitName: acc.circuitName,
      starts: acc.starts,
      wins: acc.wins,
      podiums: acc.podiums,
      poles: acc.poles,
      bestFinish: acc.bestFinish,
      avgFinish: acc.finishCount > 0 ? round2(acc.finishSum / acc.finishCount) : null,
      totalPoints: round2(acc.totalPoints),
      latestYear: acc.latestYear,
      latestRound: acc.latestRound,
    }))
    .sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.starts !== a.starts) return b.starts - a.starts;
      return a.circuitName.localeCompare(b.circuitName);
    });

  const latestSeasonProfile = seasons[0] ?? null;

  const payload: DriverDossierResponse = {
    driver: {
      driverId: bio?.id ?? driverId,
      code:
        bio?.code ??
        bio?.abbreviation ??
        latestSeasonProfile?.driverCode ??
        driverId.slice(0, 3).toUpperCase(),
      fullName: bio?.full_name ?? latestSeasonProfile?.driverName ?? driverId,
      firstName: bio?.first_name ?? "",
      lastName: bio?.last_name ?? "",
      permanentNumber: bio?.permanent_number ?? latestSeasonProfile?.driverNumber ?? null,
      nationalityCountryId: bio?.nationality_country_id ?? null,
      dateOfBirth: bio?.date_of_birth ?? null,
    },
    careerTotals: {
      seasonsSynced: seasons.length,
      starts: totalStarts,
      points: round2(totalPoints),
      wins: totalWins,
      podiums: totalPodiums,
      poles: totalPoles,
      fastestLaps: totalFastestLaps,
      dnfs: totalDnfs,
      bestChampionshipPos,
      championships,
      avgFinish: careerFinishCount > 0 ? round2(careerFinishSum / careerFinishCount) : null,
      avgQuali: careerQualiCount > 0 ? round2(careerQualiSum / careerQualiCount) : null,
    },
    seasons,
    circuitStats,
  };

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json(payload, 200);
});
