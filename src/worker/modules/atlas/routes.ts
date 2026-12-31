import { createRoute } from "@hono/zod-openapi";
import { FIRST_TELEMETRY_SEASON, getConstructorColor } from "@shared/f1-constants";
import type {
  CircuitAtlasEntry,
  CircuitAtlasResponse,
  CircuitEraPolePoint,
} from "@shared/types";
import {
  AtlasQuerySchema,
  CircuitAtlasResponseSchema,
  createOpenAPIApp,
  ErrorResponseSchema,
  formatZodError,
  GeoJsonFeatureCollectionSchema,
} from "../../schemas/openapi";
import { coWinnerSql, pickQualiLapTime } from "../../services/db-queries";
import {
  CONTRACTS_ATTRIBUTION,
  fetchBacingerCircuitGeoJsonCached,
  fetchPenaltyPoints,
  fetchStewardDocs,
  haversineDistanceKm,
  loadBacingerLocations,
  loadCircuitContracts,
  loadPirelliAllocations,
  lookupBacingerLocation,
  lookupPirelliAllocation,
  matchCircuitContract,
} from "../../services/external-datasets";
import {
  buildCacheKey,
  finalizeMethodResponse,
  getDefaultCache,
  safeCacheMatch,
  safeCachePut,
} from "../../services/tracing-insights";

const ATLAS_EDGE_CACHE_CONTROL = "public, max-age=600, s-maxage=600"; // 10 min edge cache

function getDefaultSeason(env: Env): number {
  const parsed = Number.parseInt(env.DEFAULT_SEASON, 10);
  return Number.isFinite(parsed) ? parsed : 2026;
}

// ============================================================
// Raw SQL Row Interfaces
// ============================================================

interface AtlasRaceCircuitDbRow {
  round: number;
  date: string;
  short_name: string;
  official_name: string;
  has_sprint: number;
  ti_event_name: string | null;
  overtakes_count: number | null;
  fastest_lap_time: string | null;
  length_km: number | null;
  turns: number | null;
  circuit_id: string;
  circuit_name: string | null;
  circuit_full_name: string | null;
  place_name: string | null;
  country_id: string | null;
  circuit_type: string | null;
  direction: string | null;
  latitude: number | null;
  longitude: number | null;
  svg_markup: string | null;
  winner_driver_code: string | null;
  winner_driver_name: string | null;
  winner_constructor_id: string | null;
  winner_team_color: string | null;
  pole_driver_code: string | null;
}

interface EraRaceHistoryDbRow {
  circuit_id: string;
  season_year: number;
  round: number;
  pole_driver_code: string | null;
  winner_driver_code: string | null;
  winner_constructor_id: string | null;
  winner_team_color: string | null;
  overtakes_count: number | null;
  pit_stop_count: number | null;
  pit_lane_avg_sec: number | null;
}

interface EraPoleHistoryDbRow {
  circuit_id: string;
  season_year: number;
  round: number;
  driver_code: string;
  constructor_id: string;
  team_color: string | null;
  q1_text: string | null;
  q1_millis: number | null;
  q2_text: string | null;
  q2_millis: number | null;
  q3_text: string | null;
  q3_millis: number | null;
  best_millis: number | null;
}

interface SeasonTeamColorDbRow {
  season_year: number;
  constructor_id: string;
  team_color: string | null;
}

// ============================================================
// OpenAPI Route Definitions
// ============================================================

const getAtlasRoute = createRoute({
  method: "get",
  path: "/atlas",
  tags: ["World Atlas"],
  summary: "Get F1 World Circuit Atlas, calendar flight logistics & multi-era pole evolution",
  description:
    "Returns the ordered season calendar with circuit coordinates, Haversine inter-round flight legs and total travel distance, altitude & opened year (bacinger/f1-circuits), contract status & expiry (TracingInsights/circuit-contracts), Pirelli C1–C6 dry compound allocations (ARIS + F1-StratLab), and multi-era pole/winner history per circuit.",
  request: { query: AtlasQuerySchema },
  responses: {
    200: {
      description: "Full World Circuit Atlas payload",
      content: { "application/json": { schema: CircuitAtlasResponseSchema } },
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

const getExternalCircuitGeoJsonRoute = createRoute({
  method: "get",
  path: "/external/circuit-geojson",
  tags: ["World Atlas"],
  summary: "Proxy edge-cached GeoJSON outlines of all F1 circuits (bacinger/f1-circuits)",
  description:
    "Streams the open-source bacinger/f1-circuits GeoJSON FeatureCollection with 7-day Cloudflare edge caching and raw GitHub fallback.",
  responses: {
    200: {
      description: "GeoJSON FeatureCollection of Formula 1 circuit layouts",
      content: { "application/json": { schema: GeoJsonFeatureCollectionSchema } },
    },
    502: {
      description: "Upstream circuit GeoJSON dataset unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

// ============================================================
// Router Registration
// ============================================================

export const atlasRoutes = createOpenAPIApp();

// Register OpenAPI specs for edge-cached raw-Response routes
atlasRoutes.openAPIRegistry.registerPath(getAtlasRoute);
atlasRoutes.openAPIRegistry.registerPath(getExternalCircuitGeoJsonRoute);

atlasRoutes.get("/atlas", async (c) => {
  const parsed = AtlasQuerySchema.safeParse({ year: c.req.query("year") });
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const year = parsed.data.year ?? getDefaultSeason(c.env);

  const cache = getDefaultCache();
  const cacheKey = buildCacheKey(c, `/__d1_cache/atlas/${year}`);
  const cached = await safeCacheMatch(cache, cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Cache", "HIT");
    const hitResponse = new Response(cached.body, {
      status: cached.status,
      statusText: cached.statusText,
      headers,
    });
    return finalizeMethodResponse(c, hitResponse);
  }

  const [dbResults, contractsDataset, bacingerLocations, pirelliDataset] = await Promise.all([
    c.env.DB.batch([
      c.env.DB.prepare("SELECT year FROM seasons WHERE year = ?").bind(year),
      c.env.DB.prepare(
        `SELECT
           r.round,
           r.date,
           r.short_name,
           r.official_name,
           r.has_sprint,
           r.ti_event_name,
           r.overtakes_count,
           r.fastest_lap_time,
           COALESCE(r.course_length_km, ci.length_km) AS length_km,
           COALESCE(r.turns, ci.turns) AS turns,
           r.circuit_id,
           ci.name AS circuit_name,
           ci.full_name AS circuit_full_name,
           ci.place_name,
           ci.country_id,
           ci.circuit_type,
           ci.direction,
           ci.latitude,
           ci.longitude,
           COALESCE(r.circuit_svg, ci.svg_markup) AS svg_markup,
           COALESCE(wd.code, wd.abbreviation) || ${coWinnerSql("code")} AS winner_driver_code,
           wd.full_name || ${coWinnerSql("full_name")} AS winner_driver_name,
           r.winner_constructor_id,
           wc.color_hex AS winner_team_color,
           COALESCE(pd.code, pd.abbreviation) AS pole_driver_code
         FROM races r
         LEFT JOIN circuits ci ON ci.id = r.circuit_id
         LEFT JOIN drivers wd ON wd.id = r.winner_driver_id
         LEFT JOIN constructors wc ON wc.id = r.winner_constructor_id
         LEFT JOIN drivers pd ON pd.id = r.pole_driver_id
         WHERE r.season_year = ?
         ORDER BY r.round ASC`,
      ).bind(year),
      c.env.DB.prepare(
        `SELECT
           r.circuit_id,
           r.season_year,
           r.round,
           COALESCE(pd.code, pd.abbreviation) AS pole_driver_code,
           COALESCE(wd.code, wd.abbreviation) || ${coWinnerSql("code")} AS winner_driver_code,
           r.winner_constructor_id,
           wc.color_hex AS winner_team_color,
           r.overtakes_count,
           ps.pit_stop_count,
           ps.pit_lane_avg_sec
         FROM races r
         LEFT JOIN drivers pd ON pd.id = r.pole_driver_id
         LEFT JOIN drivers wd ON wd.id = r.winner_driver_id
         LEFT JOIN constructors wc ON wc.id = r.winner_constructor_id
         LEFT JOIN (
           SELECT season_year, round, COUNT(*) AS pit_stop_count, AVG(pit_lane_time_sec) AS pit_lane_avg_sec
           FROM pit_stops_fia
           WHERE (season_year, round) IN (
             SELECT season_year, round FROM races
             WHERE circuit_id IN (SELECT circuit_id FROM races WHERE season_year = ?)
           )
           GROUP BY season_year, round
         ) ps ON ps.season_year = r.season_year AND ps.round = r.round
         WHERE r.circuit_id IN (SELECT circuit_id FROM races WHERE season_year = ?)
         ORDER BY r.season_year ASC, r.round ASC`,
      ).bind(year, year),
      c.env.DB.prepare(
        `SELECT
           r.circuit_id,
           qr.season_year,
           qr.round,
           qr.driver_code,
           qr.constructor_id,
           c.color_hex AS team_color,
           qr.q1_text,
           qr.q1_millis,
           qr.q2_text,
           qr.q2_millis,
           qr.q3_text,
           qr.q3_millis,
           qr.best_millis
         FROM qualifying_results qr
         INNER JOIN races r
           ON r.season_year = qr.season_year AND r.round = qr.round
         LEFT JOIN constructors c ON c.id = qr.constructor_id
         WHERE r.circuit_id IN (SELECT circuit_id FROM races WHERE season_year = ?)
           AND qr.session_type = 'qualifying'
           AND qr.position_number = 1
         ORDER BY qr.season_year ASC, qr.round ASC`,
      ).bind(year),
      c.env.DB.prepare(
        `SELECT DISTINCT season_year, constructor_id, team_color
         FROM season_entrants
         WHERE season_year IN (
           SELECT season_year FROM races
           WHERE circuit_id IN (SELECT circuit_id FROM races WHERE season_year = ?)
         )`,
      ).bind(year),
    ]),
    // Contracts are about today's calendar, so they say nothing about an old season.
    year >= FIRST_TELEMETRY_SEASON ? loadCircuitContracts(c).catch(() => null) : null,
    loadBacingerLocations(c).catch(() => null),
    year >= FIRST_TELEMETRY_SEASON ? loadPirelliAllocations(c).catch(() => null) : null,
  ]);

  const [seasonRes, racesRes, eraHistoryRes, eraPolesRes, colorsRes] = dbResults;
  if (seasonRes.results.length === 0) {
    return c.json({ error: `Season ${year} not found` }, 404);
  }

  const seasonColorMap = new Map<string, string>();
  for (const row of colorsRes.results as SeasonTeamColorDbRow[]) {
    const key = `${row.season_year}:${row.constructor_id}`;
    if (!seasonColorMap.has(key)) {
      seasonColorMap.set(key, getConstructorColor(row.constructor_id, row.team_color));
    }
  }

  function resolveSeasonTeamColor(
    seasonYear: number,
    constructorId: string | null,
    explicitColor: string | null,
  ): string | null {
    if (!constructorId) return null;
    return (
      seasonColorMap.get(`${seasonYear}:${constructorId}`) ??
      getConstructorColor(constructorId, explicitColor)
    );
  }

  // Index pole qualifying results by (season_year, round)
  const poleByRaceKey = new Map<string, EraPoleHistoryDbRow>();
  for (const p of eraPolesRes.results as EraPoleHistoryDbRow[]) {
    const key = `${p.season_year}:${p.round}`;
    if (!poleByRaceKey.has(key)) {
      poleByRaceKey.set(key, p);
    }
  }

  // Group multi-era evolution points per circuit_id ordered year ASC, round ASC
  const eraByCircuit = new Map<string, CircuitEraPolePoint[]>();
  for (const h of eraHistoryRes.results as EraRaceHistoryDbRow[]) {
    const pole = poleByRaceKey.get(`${h.season_year}:${h.round}`);
    const poleLap = pole ? pickQualiLapTime(pole, "pole") : { millis: null, text: null };
    const point: CircuitEraPolePoint = {
      year: h.season_year,
      round: h.round,
      poleMillis: poleLap.millis,
      poleText: poleLap.text,
      poleDriverCode: pole?.driver_code ?? h.pole_driver_code,
      poleTeamColor: pole
        ? resolveSeasonTeamColor(h.season_year, pole.constructor_id, pole.team_color)
        : null,
      winnerDriverCode: h.winner_driver_code,
      winnerTeamColor: resolveSeasonTeamColor(
        h.season_year,
        h.winner_constructor_id,
        h.winner_team_color,
      ),
      overtakesCount: h.overtakes_count ?? null,
      pitStopCount: h.pit_stop_count ?? null,
      pitLaneAvgSec: h.pit_lane_avg_sec == null ? null : Number(h.pit_lane_avg_sec),
    };
    const list = eraByCircuit.get(h.circuit_id);
    if (list) list.push(point);
    else eraByCircuit.set(h.circuit_id, [point]);
  }

  const raceRows = racesRes.results as AtlasRaceCircuitDbRow[];
  const circuits: CircuitAtlasEntry[] = raceRows.map((row) => {
    const bacinger = lookupBacingerLocation(
      bacingerLocations,
      row.circuit_id,
      row.latitude,
      row.longitude,
    );
    const contract = matchCircuitContract(contractsDataset, {
      circuitId: row.circuit_id,
      circuitName: row.circuit_name,
      fullName: row.circuit_full_name,
      latitude: row.latitude,
      longitude: row.longitude,
    });
    const pirelliAllocation = lookupPirelliAllocation(pirelliDataset, {
      year,
      round: row.round,
      circuitId: row.circuit_id,
      placeName: row.place_name,
      shortName: row.short_name,
      tiEventName: row.ti_event_name,
    });

    return {
      circuitId: row.circuit_id,
      bacingerId: bacinger.bacingerId,
      name: row.circuit_name ?? row.circuit_id,
      fullName: row.circuit_full_name ?? row.circuit_name ?? row.circuit_id,
      placeName: row.place_name,
      countryId: row.country_id,
      circuitType: row.circuit_type,
      direction: row.direction,
      lengthKm: row.length_km,
      turns: row.turns,
      latitude: row.latitude,
      longitude: row.longitude,
      altitudeM: bacinger.altitudeM,
      openedYear: bacinger.openedYear,
      round: row.round,
      date: row.date,
      shortName: row.short_name,
      officialName: row.official_name,
      hasSprint: Boolean(row.has_sprint),
      winnerDriverCode: row.winner_driver_code,
      winnerDriverName: row.winner_driver_name,
      winnerTeamColor: resolveSeasonTeamColor(year, row.winner_constructor_id, row.winner_team_color),
      poleDriverCode: row.pole_driver_code,
      fastestLapTime: row.fastest_lap_time,
      overtakesCount: row.overtakes_count,
      svgMarkup: row.svg_markup,
      contract,
      pirelliAllocation,
      eraEvolution: eraByCircuit.get(row.circuit_id) ?? [],
    };
  });

  // Compute consecutive Haversine flight legs ([lon, lat]) & total flight distance
  const legs: CircuitAtlasResponse["legs"] = [];
  let totalFlightDistanceKm = 0;

  for (let i = 0; i < circuits.length - 1; i++) {
    const from = circuits[i]!;
    const to = circuits[i + 1]!;
    if (
      from.latitude === null ||
      from.longitude === null ||
      to.latitude === null ||
      to.longitude === null
    ) {
      continue;
    }
    const distanceKm = Math.round(
      haversineDistanceKm(from.latitude, from.longitude, to.latitude, to.longitude),
    );
    totalFlightDistanceKm += distanceKm;
    legs.push({
      fromRound: from.round,
      toRound: to.round,
      fromName: from.placeName ?? from.name,
      toName: to.placeName ?? to.name,
      fromCoords: [from.longitude, from.latitude],
      toCoords: [to.longitude, to.latitude],
      distanceKm,
    });
  }

  const payload: CircuitAtlasResponse = {
    seasonYear: year,
    totalRounds: circuits.length,
    totalFlightDistanceKm,
    legs,
    circuits,
    contractsAttribution: CONTRACTS_ATTRIBUTION,
  };

  // Avoid caching a degraded response if all external enrichment datasets failed simultaneously
  const allExternalFailed =
    contractsDataset === null && bacingerLocations === null && pirelliDataset === null;

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": allExternalFailed ? "no-store" : ATLAS_EDGE_CACHE_CONTROL,
    "X-Cache": allExternalFailed ? "BYPASS" : "MISS",
  });
  const outResponse = new Response(JSON.stringify(payload), { status: 200, headers });

  if (cache && !allExternalFailed) {
    safeCachePut(c, cache, cacheKey, outResponse.clone());
  }

  return finalizeMethodResponse(c, outResponse);
});

atlasRoutes.get("/external/circuit-geojson", async (c) => {
  const result = await fetchBacingerCircuitGeoJsonCached(c);
  if (result.ok) {
    return result.response;
  }
  return c.json(
    { error: `Upstream circuit GeoJSON dataset unavailable (status ${result.status})` },
    502,
  );
});

atlasRoutes.get("/external/penalty-points", async (c) => {
  const drivers = await fetchPenaltyPoints(c);
  c.header("Cache-Control", "public, max-age=3600, s-maxage=21600");
  return c.json({ drivers }, 200);
});

atlasRoutes.get("/external/steward-docs", async (c) => {
  const rawYear = Number(c.req.query("year"));
  const year = Number.isInteger(rawYear) && rawYear >= 1950 ? rawYear : getDefaultSeason(c.env);
  let gpHint = c.req.query("gp")?.trim() || null;

  if (!gpHint) {
    const rawRound = Number(c.req.query("round"));
    if (Number.isInteger(rawRound) && rawRound >= 1) {
      const row = await c.env.DB.prepare(
        "SELECT short_name, official_name, ti_event_name FROM races WHERE season_year = ? AND round = ? LIMIT 1",
      )
        .bind(year, rawRound)
        .first<{
          short_name: string | null;
          official_name: string | null;
          ti_event_name: string | null;
        }>();
      gpHint = row?.ti_event_name || row?.short_name || row?.official_name || null;
    }
  }

  const payload = await fetchStewardDocs(c, year, gpHint);
  c.header("Cache-Control", "public, max-age=3600, s-maxage=21600");
  return c.json(payload, 200);
});
