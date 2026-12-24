import { createRoute } from "@hono/zod-openapi";
import { getPowerUnitColor } from "@shared/f1-constants";
import type {
  ConstructorStandingRound,
  DhlPitStopRow,
  DriverStandingRound,
  EntrantInfo,
  PowerUnitSummary,
  SeasonOverviewResponse,
  TeammateH2H,
} from "@shared/types";
import {
  createOpenAPIApp,
  ErrorResponseSchema,
  formatZodError,
  SeasonOverviewResponseSchema,
  SeasonPitStopsResponseSchema,
  SeasonRacesQuerySchema,
  SeasonRacesResponseSchema,
  SeasonsListResponseSchema,
  SeasonStandingsResponseSchema,
  YearParamSchema,
} from "../../schemas/openapi";
import {
  buildRaceSummarySelectSql,
  buildTeamMetaMap,
  CONSTRUCTOR_STANDINGS_BY_SEASON_SQL,
  type ConstructorStandingDbRow,
  D1_CACHE_CONTROL,
  DHL_PIT_STOPS_SELECT_SQL,
  type DhlPitStopDbRow,
  DRIVER_STANDINGS_BY_SEASON_SQL,
  type DriverStandingDbRow,
  ENTRANTS_BY_SEASON_SQL,
  type EntrantRow,
  mapConstructorStanding,
  mapDhlPitStop,
  mapDriverStanding,
  mapEntrant,
  mapRaceSummary,
  mapSeasonSummary,
  NON_START_CODES,
  type QualifyingResultDbRow,
  RACE_RESULTS_SELECT_SQL,
  RACE_SUMMARY_SELECT_SQL,
  type RaceResultDbRow,
  type RaceRow,
  resolveTeamColor,
  resolveTeamName,
  SEASON_SUMMARY_SQL,
  type SeasonRow,
  type TeamMeta,
} from "../../services/db-queries";
import {
  buildCacheKey,
  finalizeMethodResponse,
  getDefaultCache,
  safeCacheMatch,
  safeCachePut,
} from "../../services/tracing-insights";

const OVERVIEW_EDGE_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

export const overviewCachePath = (year: number) => `/__ti_cache/seasons/${year}/overview-v3`;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeMedian(sortedAsc: readonly number[]): number {
  const len = sortedAsc.length;
  if (len === 0) return 0;
  const mid = Math.floor(len / 2);
  if (len % 2 === 1) {
    return sortedAsc[mid] ?? 0;
  }
  return ((sortedAsc[mid - 1] ?? 0) + (sortedAsc[mid] ?? 0)) / 2;
}

function getLatestStandings<T extends { round: number }>(
  progression: readonly T[],
): { finalRound: number; rows: T[] } {
  if (progression.length === 0) {
    return { finalRound: 0, rows: [] };
  }
  let maxRound = 0;
  for (const row of progression) {
    if (row.round > maxRound) maxRound = row.round;
  }
  return {
    finalRound: maxRound,
    rows: progression.filter((row) => row.round === maxRound),
  };
}

// ============================================================
// Route Definitions
// ============================================================

const listSeasonsRoute = createRoute({
  method: "get",
  path: "/seasons",
  tags: ["Seasons"],
  summary: "List all available Formula 1 seasons",
  description:
    "Returns all synced championship seasons in Slipstream with WDC/WCC champion metadata and TracingInsights release tags.",
  responses: {
    200: {
      description: "List of seasons ordered newest first",
      content: { "application/json": { schema: SeasonsListResponseSchema } },
    },
  },
});

const getSeasonOverviewRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/overview",
  tags: ["Seasons"],
  summary: "Get comprehensive season overview & analytics",
  description:
    "Returns championship KPIs, race calendar, entrants, WDC/WCC progression, full race results matrix, teammate head-to-head stats, DHL pit stop boxplots, constructor reliability, and power unit supplier summary.",
  request: { params: YearParamSchema },
  responses: {
    200: {
      description: "Full season overview analytics payload",
      content: { "application/json": { schema: SeasonOverviewResponseSchema } },
    },
    400: {
      description: "Invalid season year",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Season not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getSeasonStandingsRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/standings",
  tags: ["Seasons"],
  summary: "Get driver & constructor championship standings",
  description:
    "Returns final (latest round) driver and constructor standings plus full round-by-round championship progression.",
  request: { params: YearParamSchema },
  responses: {
    200: {
      description: "Driver and constructor standings and round progression",
      content: { "application/json": { schema: SeasonStandingsResponseSchema } },
    },
    400: {
      description: "Invalid season year",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Season not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getSeasonRacesRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races",
  tags: ["Seasons"],
  summary: "List all Grand Prix rounds for a season",
  description:
    "Returns the full season calendar ordered by round with circuit metadata, winner, pole, fastest lap, overtake counts, and available telemetry sessions. Pass ?includeSvg=0 to omit circuit SVG markup for compact calendar payloads.",
  request: { params: YearParamSchema, query: SeasonRacesQuerySchema },
  responses: {
    200: {
      description: "Ordered list of Grand Prix rounds for the season",
      content: { "application/json": { schema: SeasonRacesResponseSchema } },
    },
    400: {
      description: "Invalid season year",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Season not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getSeasonPitStopsRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/pitstops",
  tags: ["Seasons"],
  summary: "List DHL Fastest Pit Stop classifications for a season",
  description:
    "Returns every DHL pit stop timing entry across all rounds of the specified season.",
  request: { params: YearParamSchema },
  responses: {
    200: {
      description: "Season DHL pit stop records",
      content: { "application/json": { schema: SeasonPitStopsResponseSchema } },
    },
    400: {
      description: "Invalid season year",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Season not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

// ============================================================
// Analytics Computation Helpers
// ============================================================

function computeResultsMatrix(
  raceOnlyRows: readonly RaceResultDbRow[],
  allRaceAndSprintRows: readonly RaceResultDbRow[],
  driverStandingsFinal: readonly DriverStandingRound[],
  teamMeta: Map<string, TeamMeta>,
) {
  const standingByDriver = new Map<string, DriverStandingRound>();
  for (const s of driverStandingsFinal) {
    standingByDriver.set(s.driverId, s);
  }

  const totalPointsByDriver = new Map<string, number>();
  for (const row of allRaceAndSprintRows) {
    totalPointsByDriver.set(
      row.driver_id,
      (totalPointsByDriver.get(row.driver_id) ?? 0) + row.points,
    );
  }

  interface MatrixAccumulator {
    driverId: string;
    driverCode: string;
    driverName: string;
    constructorId: string;
    teamColor: string;
    bestFinish: number;
    rounds: Record<
      string,
      {
        positionNumber: number | null;
        positionText: string;
        points: number;
        gridPosition: number | null;
        fastestLap: boolean;
        reasonRetired: string | null;
      }
    >;
  }

  const driverMap = new Map<string, MatrixAccumulator>();

  for (const row of raceOnlyRows) {
    const existing = driverMap.get(row.driver_id);
    const cell = {
      positionNumber: row.position_number,
      positionText: row.position_text,
      points: row.points,
      gridPosition: row.grid_position,
      fastestLap: Boolean(row.fastest_lap),
      reasonRetired: row.reason_retired,
    };
    const finishRank = row.position_number ?? 999;

    if (!existing) {
      driverMap.set(row.driver_id, {
        driverId: row.driver_id,
        driverCode: row.driver_code,
        driverName: row.driver_name ?? row.driver_id,
        constructorId: row.constructor_id,
        teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
        bestFinish: finishRank,
        rounds: { [String(row.round)]: cell },
      });
    } else {
      existing.constructorId = row.constructor_id;
      existing.teamColor = resolveTeamColor(row.constructor_id, row.team_color, teamMeta);
      if (finishRank < existing.bestFinish) existing.bestFinish = finishRank;
      existing.rounds[String(row.round)] = cell;
    }
  }

  // Ensure drivers present in final standings (even if sprint-only) are included
  for (const standing of driverStandingsFinal) {
    if (!driverMap.has(standing.driverId)) {
      driverMap.set(standing.driverId, {
        driverId: standing.driverId,
        driverCode: standing.driverCode,
        driverName: standing.driverName,
        constructorId: standing.constructorId,
        teamColor: standing.teamColor,
        bestFinish: 999,
        rounds: {},
      });
    }
  }

  const entries = Array.from(driverMap.values()).map((acc) => {
    const standing = standingByDriver.get(acc.driverId);
    return {
      driverId: acc.driverId,
      driverCode: standing?.driverCode ?? acc.driverCode,
      driverName: standing?.driverName ?? acc.driverName,
      constructorId: standing?.constructorId ?? acc.constructorId,
      teamColor: standing?.teamColor ?? acc.teamColor,
      totalPoints: standing?.points ?? (totalPointsByDriver.get(acc.driverId) ?? 0),
      finalPosition: standing?.position ?? 9999,
      bestFinish: acc.bestFinish,
      rounds: acc.rounds,
    };
  });

  entries.sort((a, b) => {
    if (a.finalPosition !== b.finalPosition) return a.finalPosition - b.finalPosition;
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (a.bestFinish !== b.bestFinish) return a.bestFinish - b.bestFinish;
    return a.driverId.localeCompare(b.driverId);
  });

  let nextFallbackPos = driverStandingsFinal.reduce((max, d) => Math.max(max, d.position), 0);
  return entries.map(({ bestFinish: _best, ...item }) => {
    if (item.finalPosition === 9999) {
      nextFallbackPos += 1;
      return { ...item, finalPosition: nextFallbackPos };
    }
    return item;
  });
}

function computeTeammateH2H(
  raceOnlyRows: readonly RaceResultDbRow[],
  allRaceAndSprintRows: readonly RaceResultDbRow[],
  qualiRows: readonly QualifyingResultDbRow[],
  constructorStandingsFinal: readonly ConstructorStandingRound[],
  driverStandingsFinal: readonly DriverStandingRound[],
  teamMeta: Map<string, TeamMeta>,
): TeammateH2H[] {
  const wccOrder = new Map<string, number>();
  constructorStandingsFinal.forEach((c) => wccOrder.set(c.constructorId, c.position));

  const wdcOrder = new Map<string, number>();
  driverStandingsFinal.forEach((d) => wdcOrder.set(d.driverId, d.position));

  interface DriverTeamStats {
    driverId: string;
    driverCode: string;
    driverName: string;
    raceStarts: number;
    points: number;
    finishSum: number;
    finishCount: number;
  }

  interface ConstructorBucket {
    constructorId: string;
    teamName: string;
    teamColor: string;
    drivers: Map<string, DriverTeamStats>;
    raceByRound: Map<number, Map<string, RaceResultDbRow>>;
    qualiByRound: Map<number, Map<string, QualifyingResultDbRow>>;
  }

  const buckets = new Map<string, ConstructorBucket>();

  function getOrCreateBucket(
    constructorId: string,
    explicitName: string | null,
    explicitColor: string | null,
  ): ConstructorBucket {
    let bucket = buckets.get(constructorId);
    if (!bucket) {
      bucket = {
        constructorId,
        teamName: resolveTeamName(constructorId, explicitName, teamMeta),
        teamColor: resolveTeamColor(constructorId, explicitColor, teamMeta),
        drivers: new Map(),
        raceByRound: new Map(),
        qualiByRound: new Map(),
      };
      buckets.set(constructorId, bucket);
    }
    return bucket;
  }

  function getOrCreateDriver(
    bucket: ConstructorBucket,
    driverId: string,
    driverCode: string,
    driverName: string | null,
  ): DriverTeamStats {
    let stats = bucket.drivers.get(driverId);
    if (!stats) {
      stats = {
        driverId,
        driverCode,
        driverName: driverName ?? driverId,
        raceStarts: 0,
        points: 0,
        finishSum: 0,
        finishCount: 0,
      };
      bucket.drivers.set(driverId, stats);
    }
    return stats;
  }

  // Sum points from both race and sprint results per (constructor, driver)
  for (const row of allRaceAndSprintRows) {
    const bucket = getOrCreateBucket(row.constructor_id, row.team_name, row.team_color);
    const stats = getOrCreateDriver(bucket, row.driver_id, row.driver_code, row.driver_name);
    stats.points += row.points;
  }

  // Track race appearances, finishes, and round maps
  for (const row of raceOnlyRows) {
    const bucket = getOrCreateBucket(row.constructor_id, row.team_name, row.team_color);
    const stats = getOrCreateDriver(bucket, row.driver_id, row.driver_code, row.driver_name);
    stats.raceStarts += 1;
    if (row.position_number !== null) {
      stats.finishSum += row.position_number;
      stats.finishCount += 1;
    }
    let roundMap = bucket.raceByRound.get(row.round);
    if (!roundMap) {
      roundMap = new Map();
      bucket.raceByRound.set(row.round, roundMap);
    }
    roundMap.set(row.driver_id, row);
  }

  // Track qualifying rounds per constructor
  for (const row of qualiRows) {
    const bucket = getOrCreateBucket(row.constructor_id, row.team_name, row.team_color);
    getOrCreateDriver(bucket, row.driver_id, row.driver_code, row.driver_name);
    let roundMap = bucket.qualiByRound.get(row.round);
    if (!roundMap) {
      roundMap = new Map();
      bucket.qualiByRound.set(row.round, roundMap);
    }
    roundMap.set(row.driver_id, row);
  }

  const results: TeammateH2H[] = [];

  for (const bucket of buckets.values()) {
    const candidates = Array.from(bucket.drivers.values());
    if (candidates.length < 2) continue;

    // Select the 2 drivers with the most race starts for this constructor
    candidates.sort((a, b) => {
      if (b.raceStarts !== a.raceStarts) return b.raceStarts - a.raceStarts;
      if (b.points !== a.points) return b.points - a.points;
      return a.driverId.localeCompare(b.driverId);
    });

    const pair = [candidates[0]!, candidates[1]!];
    // Order driverA before driverB by team points DESC, then WDC standing ASC
    pair.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const wdcA = wdcOrder.get(a.driverId) ?? 999;
      const wdcB = wdcOrder.get(b.driverId) ?? 999;
      if (wdcA !== wdcB) return wdcA - wdcB;
      return a.driverId.localeCompare(b.driverId);
    });

    const [aStats, bStats] = [pair[0]!, pair[1]!];
    let sharedQualiRounds = 0;
    let aQualiWins = 0;
    let bQualiWins = 0;

    for (const roundMap of bucket.qualiByRound.values()) {
      const qa = roundMap.get(aStats.driverId);
      const qb = roundMap.get(bStats.driverId);
      if (!qa || !qb) continue;
      sharedQualiRounds += 1;
      const rankA = qa.position_number ?? 1000 + qa.position_display_order;
      const rankB = qb.position_number ?? 1000 + qb.position_display_order;
      if (rankA < rankB) aQualiWins += 1;
      else if (rankB < rankA) bQualiWins += 1;
    }

    let sharedRaceRounds = 0;
    let aRaceWins = 0;
    let bRaceWins = 0;

    for (const roundMap of bucket.raceByRound.values()) {
      const ra = roundMap.get(aStats.driverId);
      const rb = roundMap.get(bStats.driverId);
      if (!ra || !rb) continue;
      if (
        NON_START_CODES.has(ra.position_text.trim().toUpperCase()) ||
        NON_START_CODES.has(rb.position_text.trim().toUpperCase())
      ) {
        continue;
      }
      sharedRaceRounds += 1;
      const rankA = ra.position_number ?? 1000 + ra.position_display_order;
      const rankB = rb.position_number ?? 1000 + rb.position_display_order;
      if (rankA < rankB) aRaceWins += 1;
      else if (rankB < rankA) bRaceWins += 1;
    }

    results.push({
      constructorId: bucket.constructorId,
      teamName: bucket.teamName,
      teamColor: bucket.teamColor,
      driverA: {
        driverId: aStats.driverId,
        driverCode: aStats.driverCode,
        driverName: aStats.driverName,
        qualiWins: aQualiWins,
        raceWins: aRaceWins,
        points: aStats.points,
        avgFinish:
          aStats.finishCount > 0 ? round2(aStats.finishSum / aStats.finishCount) : null,
      },
      driverB: {
        driverId: bStats.driverId,
        driverCode: bStats.driverCode,
        driverName: bStats.driverName,
        qualiWins: bQualiWins,
        raceWins: bRaceWins,
        points: bStats.points,
        avgFinish:
          bStats.finishCount > 0 ? round2(bStats.finishSum / bStats.finishCount) : null,
      },
      sharedQualiRounds,
      sharedRaceRounds,
    });
  }

  results.sort((a, b) => {
    const posA = wccOrder.get(a.constructorId) ?? 999;
    const posB = wccOrder.get(b.constructorId) ?? 999;
    if (posA !== posB) return posA - posB;
    return a.teamName.localeCompare(b.teamName);
  });

  return results;
}

function computeDhlTeamSummary(
  dhlPitStops: readonly DhlPitStopRow[],
): SeasonOverviewResponse["dhlTeamSummary"] {
  interface DhlBucket {
    constructorId: string | null;
    teamName: string;
    teamColor: string;
    dhlPoints: number;
    allDurations: number[];
    stopCount: number;
  }

  const buckets = new Map<string, DhlBucket>();

  for (const stop of dhlPitStops) {
    const key = stop.constructorId ?? `name:${stop.teamName.trim().toLowerCase()}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        constructorId: stop.constructorId,
        teamName: stop.teamName,
        teamColor: stop.teamColor,
        dhlPoints: 0,
        allDurations: [],
        stopCount: 0,
      };
      buckets.set(key, bucket);
    }
    bucket.dhlPoints += stop.dhlPoints;
    bucket.stopCount += 1;
    if (Number.isFinite(stop.durationSec) && stop.durationSec > 0) {
      bucket.allDurations.push(stop.durationSec);
    }
  }

  const summary = Array.from(buckets.values()).map((bucket) => {
    const sortedAll = [...bucket.allDurations].sort((a, b) => a - b);
    const cleanDurations = sortedAll.filter((d) => d < 15);
    const statsSample = cleanDurations.length > 0 ? cleanDurations : sortedAll;

    const fastestSec = sortedAll.length > 0 ? round2(sortedAll[0]!) : 0;
    const medianSec = round2(computeMedian(statsSample));
    const avgSec =
      statsSample.length > 0
        ? round2(statsSample.reduce((sum, val) => sum + val, 0) / statsSample.length)
        : 0;

    return {
      constructorId: bucket.constructorId,
      teamName: bucket.teamName,
      teamColor: bucket.teamColor,
      dhlPoints: bucket.dhlPoints,
      fastestSec,
      medianSec,
      avgSec,
      stopCount: bucket.stopCount,
      durations: cleanDurations,
    };
  });

  summary.sort((a, b) => {
    if (b.dhlPoints !== a.dhlPoints) return b.dhlPoints - a.dhlPoints;
    if (a.fastestSec !== b.fastestSec) return a.fastestSec - b.fastestSec;
    return a.teamName.localeCompare(b.teamName);
  });

  return summary;
}

function computeReliability(
  raceOnlyRows: readonly RaceResultDbRow[],
  teamMeta: Map<string, TeamMeta>,
): SeasonOverviewResponse["reliability"] {
  interface ReliabilityBucket {
    constructorId: string;
    teamName: string;
    teamColor: string;
    finished: number;
    dnf: number;
    dsq: number;
    dns: number;
  }

  const buckets = new Map<string, ReliabilityBucket>();

  for (const row of raceOnlyRows) {
    let bucket = buckets.get(row.constructor_id);
    if (!bucket) {
      bucket = {
        constructorId: row.constructor_id,
        teamName: resolveTeamName(row.constructor_id, row.team_name, teamMeta),
        teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
        finished: 0,
        dnf: 0,
        dsq: 0,
        dns: 0,
      };
      buckets.set(row.constructor_id, bucket);
    }

    const posText = row.position_text.trim().toUpperCase();
    // Cars that never made the grid say nothing about reliability.
    if (posText !== "DNS" && NON_START_CODES.has(posText)) continue;
    const reason = (row.reason_retired ?? "").trim();

    if (posText === "DSQ" || posText === "EX" || reason.toLowerCase().includes("disqualif")) {
      bucket.dsq += 1;
    } else if (NON_START_CODES.has(posText)) {
      bucket.dns += 1;
    } else if (
      posText === "DNF" ||
      posText === "NC" ||
      posText === "RET" ||
      reason.length > 0 ||
      row.position_number === null
    ) {
      bucket.dnf += 1;
    } else {
      bucket.finished += 1;
    }
  }

  const results = Array.from(buckets.values()).map((b) => {
    const total = b.finished + b.dnf + b.dsq + b.dns;
    const completionRate = total > 0 ? Math.round((b.finished / total) * 1000) / 10 : 0;
    return { ...b, completionRate };
  });

  results.sort((a, b) => {
    if (b.completionRate !== a.completionRate) return b.completionRate - a.completionRate;
    if (b.finished !== a.finished) return b.finished - a.finished;
    return a.teamName.localeCompare(b.teamName);
  });

  return results;
}

function computePowerUnitSummary(
  entrants: readonly EntrantInfo[],
  constructorStandingsFinal: readonly ConstructorStandingRound[],
  raceOnlyRows: readonly RaceResultDbRow[],
  poleRows: readonly QualifyingResultDbRow[],
  reliability: SeasonOverviewResponse["reliability"],
  teamMeta: Map<string, TeamMeta>,
): PowerUnitSummary[] {
  const engineByConstructor = new Map<string, string>();
  for (const e of entrants) {
    const mfr = e.engineManufacturer?.trim();
    if (mfr && mfr.toLowerCase() !== "none") {
      // Results do not say which engine a car had, so a team with two makes cannot be split fairly.
      if ((engineByConstructor.get(e.constructorId) ?? mfr) !== mfr || mfr.includes(" / ")) return [];
      engineByConstructor.set(e.constructorId, mfr);
    }
  }

  interface PowerUnitBucket {
    engineManufacturer: string;
    teamsMap: Map<string, { constructorId: string; teamName: string; teamColor: string }>;
    points: number;
    wins: number;
    poles: number;
    podiums: number;
    totalLaps: number;
    finishedStarts: number;
    totalStarts: number;
  }

  const buckets = new Map<string, PowerUnitBucket>();

  function getOrCreateBucket(engineManufacturer: string): PowerUnitBucket {
    let bucket = buckets.get(engineManufacturer);
    if (!bucket) {
      bucket = {
        engineManufacturer,
        teamsMap: new Map(),
        points: 0,
        wins: 0,
        poles: 0,
        podiums: 0,
        totalLaps: 0,
        finishedStarts: 0,
        totalStarts: 0,
      };
      buckets.set(engineManufacturer, bucket);
    }
    return bucket;
  }

  for (const [constructorId, engineManufacturer] of engineByConstructor) {
    const bucket = getOrCreateBucket(engineManufacturer);
    if (!bucket.teamsMap.has(constructorId)) {
      bucket.teamsMap.set(constructorId, {
        constructorId,
        teamName: resolveTeamName(constructorId, null, teamMeta),
        teamColor: resolveTeamColor(constructorId, null, teamMeta),
      });
    }
  }

  const wccOrder = new Map<string, number>();
  for (const cs of constructorStandingsFinal) {
    wccOrder.set(cs.constructorId, cs.position);
    const engineManufacturer = engineByConstructor.get(cs.constructorId);
    if (!engineManufacturer) continue;
    const bucket = getOrCreateBucket(engineManufacturer);
    bucket.points += cs.points;
    bucket.wins += cs.wins;
  }

  for (const q of poleRows) {
    const engineManufacturer = engineByConstructor.get(q.constructor_id);
    if (!engineManufacturer) continue;
    const bucket = getOrCreateBucket(engineManufacturer);
    bucket.poles += 1;
  }

  for (const row of raceOnlyRows) {
    const engineManufacturer = engineByConstructor.get(row.constructor_id);
    if (!engineManufacturer) continue;
    const bucket = getOrCreateBucket(engineManufacturer);
    if (row.position_number !== null && row.position_number >= 1 && row.position_number <= 3) {
      bucket.podiums += 1;
    }
    if (row.laps !== null && row.laps > 0) {
      bucket.totalLaps += row.laps;
    }
  }

  for (const r of reliability) {
    const engineManufacturer = engineByConstructor.get(r.constructorId);
    if (!engineManufacturer) continue;
    const bucket = getOrCreateBucket(engineManufacturer);
    bucket.finishedStarts += r.finished;
    bucket.totalStarts += r.finished + r.dnf + r.dsq + r.dns;
  }

  const summary: PowerUnitSummary[] = Array.from(buckets.values()).map((bucket) => {
    const teams = Array.from(bucket.teamsMap.values()).sort((a, b) => {
      const posA = wccOrder.get(a.constructorId) ?? 999;
      const posB = wccOrder.get(b.constructorId) ?? 999;
      if (posA !== posB) return posA - posB;
      return a.teamName.localeCompare(b.teamName);
    });
    const completionRate =
      bucket.totalStarts > 0
        ? Math.round((bucket.finishedStarts / bucket.totalStarts) * 1000) / 10
        : 0;
    return {
      engineManufacturer: bucket.engineManufacturer,
      color: getPowerUnitColor(bucket.engineManufacturer),
      teams,
      points: round2(bucket.points),
      wins: bucket.wins,
      poles: bucket.poles,
      podiums: bucket.podiums,
      totalLaps: bucket.totalLaps,
      finishedStarts: bucket.finishedStarts,
      totalStarts: bucket.totalStarts,
      completionRate,
    };
  });

  summary.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.podiums !== a.podiums) return b.podiums - a.podiums;
    return a.engineManufacturer.localeCompare(b.engineManufacturer);
  });

  return summary;
}

// ============================================================
// Router Registration
// ============================================================

export const seasonsRoutes = createOpenAPIApp();

seasonsRoutes.openapi(listSeasonsRoute, async (c) => {
  const { results } = await c.env.DB.prepare(
    `${SEASON_SUMMARY_SQL} ORDER BY s.year DESC`,
  ).all<SeasonRow>();

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json({ seasons: results.map(mapSeasonSummary) }, 200);
});

// Register overview OpenAPI spec; served via raw handler for zero-parse caches.default edge caching
seasonsRoutes.openAPIRegistry.registerPath(getSeasonOverviewRoute);

seasonsRoutes.get("/seasons/:year/overview", async (c) => {
  const parsed = YearParamSchema.safeParse({ year: c.req.param("year") });
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }
  const { year } = parsed.data;

  const cache = getDefaultCache();
  const cacheKey = buildCacheKey(c, overviewCachePath(year));
  const cached = await safeCacheMatch(cache, cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Cache", "HIT");
    if (c.req.method === "HEAD") {
      await cached.body?.cancel().catch(() => {});
      return new Response(null, { status: cached.status, headers });
    }
    return new Response(cached.body, {
      status: cached.status,
      statusText: cached.statusText,
      headers,
    });
  }

  const [
    seasonRes,
    racesRes,
    entrantsRes,
    driverStandingsRes,
    constructorStandingsRes,
    raceResultsRes,
    qualiResultsRes,
    dhlPitStopsRes,
  ] = await c.env.DB.batch([
    c.env.DB.prepare(`${SEASON_SUMMARY_SQL} WHERE s.year = ?`).bind(year),
    c.env.DB.prepare(`${RACE_SUMMARY_SELECT_SQL} WHERE r.season_year = ? ORDER BY r.round ASC`).bind(
      year,
    ),
    c.env.DB.prepare(ENTRANTS_BY_SEASON_SQL).bind(year),
    c.env.DB.prepare(DRIVER_STANDINGS_BY_SEASON_SQL).bind(year),
    c.env.DB.prepare(CONSTRUCTOR_STANDINGS_BY_SEASON_SQL).bind(year),
    c.env.DB.prepare(
      `${RACE_RESULTS_SELECT_SQL} WHERE rr.season_year = ? ORDER BY rr.round ASC, rr.position_display_order ASC`,
    ).bind(year),
    c.env.DB.prepare(
      `SELECT
         qr.round,
         qr.session_type,
         qr.position_display_order,
         qr.position_number,
         qr.position_text,
         qr.driver_id,
         qr.driver_code,
         d.full_name AS driver_name,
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
         qr.gap_millis,
         qr.laps
       FROM qualifying_results qr
       LEFT JOIN drivers d ON d.id = qr.driver_id
       LEFT JOIN constructors c ON c.id = qr.constructor_id
       WHERE qr.season_year = ? AND qr.session_type = 'qualifying'
       ORDER BY qr.round ASC, qr.position_display_order ASC`,
    ).bind(year),
    c.env.DB.prepare(
      `${DHL_PIT_STOPS_SELECT_SQL} WHERE p.season_year = ? ORDER BY p.round ASC, p.position ASC, p.duration_sec ASC`,
    ).bind(year),
  ]);

  const seasonRows = seasonRes.results as SeasonRow[];
  const seasonRow = seasonRows[0];
  if (!seasonRow) {
    return c.json({ error: `Season ${year} not found` }, 404);
  }

  const season = mapSeasonSummary(seasonRow);
  const entrants = (entrantsRes.results as EntrantRow[]).map(mapEntrant);
  const teamMeta = buildTeamMetaMap(entrants);

  const races = (racesRes.results as RaceRow[]).map((row) => mapRaceSummary(row, teamMeta));
  const driverProgression = (driverStandingsRes.results as DriverStandingDbRow[]).map((row) =>
    mapDriverStanding(row, teamMeta),
  );
  const constructorProgression = (
    constructorStandingsRes.results as ConstructorStandingDbRow[]
  ).map((row) => mapConstructorStanding(row, teamMeta));

  const { rows: driverStandingsFinal } = getLatestStandings(driverProgression);
  const { rows: constructorStandingsFinal } = getLatestStandings(constructorProgression);

  const allRaceAndSprintRows = raceResultsRes.results as RaceResultDbRow[];
  const raceOnlyRows = allRaceAndSprintRows.filter((row) => row.session_type === "race");
  const qualiRows = qualiResultsRes.results as QualifyingResultDbRow[];
  const dhlPitStops = (dhlPitStopsRes.results as DhlPitStopDbRow[]).map((row) =>
    mapDhlPitStop(row, teamMeta),
  );

  // KPI: WDC & WCC Leaders
  const topDriver = driverStandingsFinal[0] ?? null;
  const wdcLeader = topDriver
    ? {
        driverId: topDriver.driverId,
        code: topDriver.driverCode,
        name: topDriver.driverName,
        teamName: topDriver.teamName,
        teamColor: topDriver.teamColor,
        points: topDriver.points,
        wins: topDriver.wins,
      }
    : null;

  const topConstructor = constructorStandingsFinal[0] ?? null;
  const wccLeader = topConstructor
    ? {
        constructorId: topConstructor.constructorId,
        name: topConstructor.teamName,
        teamColor: topConstructor.teamColor,
        points: topConstructor.points,
        wins: topConstructor.wins,
      }
    : null;

  // KPI: Most Poles. A grid penalty can move pole away from the fastest qualifier.
  const poleByRound = new Map(races.map((r) => [r.round, r.poleDriverId]));
  const poleRows = qualiRows.filter((q) => poleByRound.get(q.round) === q.driver_id);
  const wdcRankByDriver = new Map<string, number>();
  driverStandingsFinal.forEach((d) => wdcRankByDriver.set(d.driverId, d.position));

  const poleCounts = new Map<
    string,
    {
      driverId: string;
      code: string;
      name: string;
      teamColor: string;
      poles: number;
      firstRound: number;
    }
  >();

  for (const q of poleRows) {
    const existing = poleCounts.get(q.driver_id);
    if (!existing) {
      poleCounts.set(q.driver_id, {
        driverId: q.driver_id,
        code: q.driver_code,
        name: q.driver_name ?? q.driver_id,
        teamColor: resolveTeamColor(q.constructor_id, q.team_color, teamMeta),
        poles: 1,
        firstRound: q.round,
      });
    } else {
      existing.poles += 1;
      existing.teamColor = resolveTeamColor(q.constructor_id, q.team_color, teamMeta);
    }
  }

  const sortedPoles = Array.from(poleCounts.values()).sort((a, b) => {
    if (b.poles !== a.poles) return b.poles - a.poles;
    const rA = wdcRankByDriver.get(a.driverId) ?? 999;
    const rB = wdcRankByDriver.get(b.driverId) ?? 999;
    if (rA !== rB) return rA - rB;
    return a.firstRound - b.firstRound;
  });

  const bestPole = sortedPoles[0] ?? null;
  const mostPoles = bestPole
    ? {
        driverId: bestPole.driverId,
        code: bestPole.code,
        name: bestPole.name,
        teamColor: bestPole.teamColor,
        poles: bestPole.poles,
      }
    : null;

  // KPI: Fastest DHL Pit Stop
  let fastestStopRow: DhlPitStopRow | null = null;
  for (const stop of dhlPitStops) {
    if (!Number.isFinite(stop.durationSec) || stop.durationSec <= 0) continue;
    if (
      !fastestStopRow ||
      stop.durationSec < fastestStopRow.durationSec ||
      (stop.durationSec === fastestStopRow.durationSec && stop.round < fastestStopRow.round)
    ) {
      fastestStopRow = stop;
    }
  }

  const fastestPitStop = fastestStopRow
    ? {
        driverSurname: fastestStopRow.driverSurname,
        teamName: fastestStopRow.teamName,
        teamColor: fastestStopRow.teamColor,
        durationSec: fastestStopRow.durationSec,
        round: fastestStopRow.round,
        raceShortName: fastestStopRow.raceShortName ?? `Round ${fastestStopRow.round}`,
      }
    : null;

  // Derived Analytics
  const resultsMatrix = computeResultsMatrix(
    raceOnlyRows,
    allRaceAndSprintRows,
    driverStandingsFinal,
    teamMeta,
  );
  const teammateH2H = computeTeammateH2H(
    raceOnlyRows,
    allRaceAndSprintRows,
    qualiRows,
    constructorStandingsFinal,
    driverStandingsFinal,
    teamMeta,
  );
  const dhlTeamSummary = computeDhlTeamSummary(dhlPitStops);
  const reliability = computeReliability(raceOnlyRows, teamMeta);
  const powerUnitSummary = computePowerUnitSummary(
    entrants,
    constructorStandingsFinal,
    raceOnlyRows,
    poleRows,
    reliability,
    teamMeta,
  );

  // KPI: Total Overtakes & Total DNFs (derived from reliability classification so DSQs/DNSs are not miscounted)
  const totalOvertakes = races.reduce((sum, r) => sum + (r.overtakesCount ?? 0), 0);
  const totalDnfs = reliability.reduce((sum, r) => sum + r.dnf, 0);

  const payload: SeasonOverviewResponse = {
    season,
    kpis: {
      wdcLeader,
      wccLeader,
      mostPoles,
      fastestPitStop,
      totalOvertakes,
      totalDnfs,
    },
    races,
    entrants,
    driverStandingsFinal,
    constructorStandingsFinal,
    driverProgression,
    constructorProgression,
    resultsMatrix,
    teammateH2H,
    dhlTeamSummary,
    reliability,
    powerUnitSummary,
  };

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": OVERVIEW_EDGE_CACHE_CONTROL,
    "X-Cache": "MISS",
  });
  const outResponse = new Response(JSON.stringify(payload), { status: 200, headers });

  if (cache) {
    safeCachePut(c, cache, cacheKey, outResponse.clone());
  }

  return finalizeMethodResponse(c, outResponse);
});

seasonsRoutes.openapi(getSeasonStandingsRoute, async (c) => {
  const { year } = c.req.valid("param");

  const [seasonRes, entrantsRes, driverRes, constructorRes] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT year FROM seasons WHERE year = ?").bind(year),
    c.env.DB.prepare(ENTRANTS_BY_SEASON_SQL).bind(year),
    c.env.DB.prepare(DRIVER_STANDINGS_BY_SEASON_SQL).bind(year),
    c.env.DB.prepare(CONSTRUCTOR_STANDINGS_BY_SEASON_SQL).bind(year),
  ]);

  if (seasonRes.results.length === 0) {
    return c.json({ error: `Season ${year} not found` }, 404);
  }

  const entrants = (entrantsRes.results as EntrantRow[]).map(mapEntrant);
  const teamMeta = buildTeamMetaMap(entrants);

  const driverProgression = (driverRes.results as DriverStandingDbRow[]).map((row) =>
    mapDriverStanding(row, teamMeta),
  );
  const constructorProgression = (
    constructorRes.results as ConstructorStandingDbRow[]
  ).map((row) => mapConstructorStanding(row, teamMeta));

  const latestDrivers = getLatestStandings(driverProgression);
  const latestConstructors = getLatestStandings(constructorProgression);
  const finalRound = Math.max(latestDrivers.finalRound, latestConstructors.finalRound);

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json(
    {
      seasonYear: year,
      finalRound,
      drivers: latestDrivers.rows,
      constructors: latestConstructors.rows,
      driverProgression,
      constructorProgression,
    },
    200,
  );
});

seasonsRoutes.openapi(getSeasonRacesRoute, async (c) => {
  const { year } = c.req.valid("param");
  const { includeSvg: includeSvgParam } = c.req.valid("query");
  const includeSvg = includeSvgParam !== "0" && includeSvgParam !== "false";
  const raceSelectSql = buildRaceSummarySelectSql(includeSvg);

  const [seasonRes, entrantsRes, racesRes] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT year FROM seasons WHERE year = ?").bind(year),
    c.env.DB.prepare(ENTRANTS_BY_SEASON_SQL).bind(year),
    c.env.DB.prepare(`${raceSelectSql} WHERE r.season_year = ? ORDER BY r.round ASC`).bind(year),
  ]);

  if (seasonRes.results.length === 0) {
    return c.json({ error: `Season ${year} not found` }, 404);
  }

  const entrants = (entrantsRes.results as EntrantRow[]).map(mapEntrant);
  const teamMeta = buildTeamMetaMap(entrants);
  const races = (racesRes.results as RaceRow[]).map((row) => mapRaceSummary(row, teamMeta));

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json({ seasonYear: year, races }, 200);
});

seasonsRoutes.openapi(getSeasonPitStopsRoute, async (c) => {
  const { year } = c.req.valid("param");

  const [seasonRes, entrantsRes, pitStopsRes] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT year FROM seasons WHERE year = ?").bind(year),
    c.env.DB.prepare(ENTRANTS_BY_SEASON_SQL).bind(year),
    c.env.DB.prepare(
      `${DHL_PIT_STOPS_SELECT_SQL} WHERE p.season_year = ? ORDER BY p.round ASC, p.position ASC, p.duration_sec ASC`,
    ).bind(year),
  ]);

  if (seasonRes.results.length === 0) {
    return c.json({ error: `Season ${year} not found` }, 404);
  }

  const entrants = (entrantsRes.results as EntrantRow[]).map(mapEntrant);
  const teamMeta = buildTeamMetaMap(entrants);
  const dhlPitStops = (pitStopsRes.results as DhlPitStopDbRow[]).map((row) =>
    mapDhlPitStop(row, teamMeta),
  );

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json({ seasonYear: year, dhlPitStops }, 200);
});
