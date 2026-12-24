import { createRoute } from "@hono/zod-openapi";
import { FIRST_TELEMETRY_SEASON, getConstructorColor } from "@shared/f1-constants";
import type { CircuitSeasonRaceOption } from "@shared/types";
import {
  CircuitIdParamSchema,
  CircuitRacesResponseSchema,
  createOpenAPIApp,
  ErrorResponseSchema,
  RaceDetailResponseSchema,
  RaceRoundParamSchema,
} from "../../schemas/openapi";
import {
  buildTeamMetaMap,
  coWinnerSql,
  D1_CACHE_CONTROL,
  DHL_PIT_STOPS_SELECT_SQL,
  type DhlPitStopDbRow,
  type DotdDbRow,
  ENTRANTS_BY_SEASON_SQL,
  type EntrantRow,
  type FiaPitStopDbRow,
  mapDhlPitStop,
  mapDotd,
  mapEntrant,
  mapFiaPitStop,
  mapQualifyingResult,
  mapRaceResult,
  mapRaceSummary,
  mapSeasonSummary,
  parseTiSessions,
  pickQualiLapTime,
  type QualifyingResultDbRow,
  RACE_RESULTS_BY_RACE_SQL,
  RACE_SUMMARY_SELECT_SQL,
  type RaceResultDbRow,
  type RaceRow,
  SEASON_SUMMARY_SQL,
  type SeasonRow,
} from "../../services/db-queries";
import { loadPirelliAllocations, lookupPirelliAllocation } from "../../services/external-datasets";

const getRaceDetailRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races/{round}",
  tags: ["Races"],
  summary: "Get full Grand Prix weekend classification & pit stop detail",
  description:
    "Returns race metadata, circuit SVG layout, season entrants, Grand Prix & Sprint classifications (including grid penalties), Qualifying & Sprint Qualifying grids, DHL & FIA pit stop data, and Driver of the Day vote breakdown.",
  request: { params: RaceRoundParamSchema },
  responses: {
    200: {
      description: "Full Grand Prix weekend detail payload",
      content: { "application/json": { schema: RaceDetailResponseSchema } },
    },
    400: {
      description: "Invalid season year or round number",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Season or race round not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getCircuitRacesRoute = createRoute({
  method: "get",
  path: "/circuits/{circuitId}/races",
  tags: ["Races"],
  summary: "List all synced seasons and rounds raced at a circuit",
  description:
    "Returns every synced Grand Prix held at the specified canonical circuit ID, ordered newest season first, with qualifying pole time, race winner, fastest lap, and available TracingInsights telemetry sessions.",
  request: { params: CircuitIdParamSchema },
  responses: {
    200: {
      description: "Multi-season race history for the circuit",
      content: { "application/json": { schema: CircuitRacesResponseSchema } },
    },
    400: {
      description: "Invalid circuit ID",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Circuit not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const racesRoutes = createOpenAPIApp();

racesRoutes.openapi(getRaceDetailRoute, async (c) => {
  const { year, round } = c.req.valid("param");

  const [dbResults, pirelliDataset] = await Promise.all([
    c.env.DB.batch([
      c.env.DB.prepare(`${SEASON_SUMMARY_SQL} WHERE s.year = ?`).bind(year),
      c.env.DB.prepare(`${RACE_SUMMARY_SELECT_SQL} WHERE r.season_year = ? AND r.round = ?`).bind(
        year,
        round,
      ),
      c.env.DB.prepare(ENTRANTS_BY_SEASON_SQL).bind(year),
      c.env.DB.prepare(RACE_RESULTS_BY_RACE_SQL).bind(year, round),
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
         WHERE qr.season_year = ? AND qr.round = ?
         ORDER BY qr.position_display_order ASC`,
      ).bind(year, round),
      c.env.DB.prepare(
        `${DHL_PIT_STOPS_SELECT_SQL} WHERE p.season_year = ? AND p.round = ? ORDER BY p.position ASC, p.duration_sec ASC`,
      ).bind(year, round),
      c.env.DB.prepare(
        `SELECT
           pf.round,
           pf.driver_id,
           pf.driver_code,
           d.full_name AS driver_name,
           pf.constructor_id,
           c.name AS team_name,
           c.color_hex AS team_color,
           pf.stop_number,
           pf.lap,
           pf.pit_lane_time_sec,
           pf.pit_lane_time_text
         FROM pit_stops_fia pf
         LEFT JOIN drivers d ON d.id = pf.driver_id
         LEFT JOIN constructors c ON c.id = pf.constructor_id
         WHERE pf.season_year = ? AND pf.round = ?
         ORDER BY pf.lap ASC, pf.stop_number ASC, pf.driver_code ASC`,
      ).bind(year, round),
      c.env.DB.prepare(
        `SELECT
           dotd.position,
           dotd.driver_id,
           dotd.driver_code,
           d.full_name AS driver_name,
           dotd.constructor_id,
           c.color_hex AS team_color,
           dotd.percentage
         FROM driver_of_the_day dotd
         LEFT JOIN drivers d ON d.id = dotd.driver_id
         LEFT JOIN constructors c ON c.id = dotd.constructor_id
         WHERE dotd.season_year = ? AND dotd.round = ?
         ORDER BY dotd.position ASC`,
      ).bind(year, round),
    ]),
    year >= FIRST_TELEMETRY_SEASON ? loadPirelliAllocations(c).catch(() => null) : null,
  ]);

  const [
    seasonRes,
    raceRes,
    entrantsRes,
    raceResultsRes,
    qualiResultsRes,
    dhlRes,
    fiaRes,
    dotdRes,
  ] = dbResults;

  const seasonRow = (seasonRes.results as SeasonRow[])[0];
  if (!seasonRow) {
    return c.json({ error: `Season ${year} not found` }, 404);
  }

  const raceRow = (raceRes.results as RaceRow[])[0];
  if (!raceRow) {
    return c.json({ error: `Race not found for season ${year} round ${round}` }, 404);
  }

  const entrants = (entrantsRes.results as EntrantRow[]).map(mapEntrant);
  const teamMeta = buildTeamMetaMap(entrants);

  const season = mapSeasonSummary(seasonRow);
  const race = mapRaceSummary(raceRow, teamMeta);

  const allRaceRows = raceResultsRes.results as RaceResultDbRow[];
  const raceResults = allRaceRows
    .filter((row) => row.session_type === "race")
    .map((row) => mapRaceResult(row, teamMeta));
  const sprintResults = allRaceRows
    .filter((row) => row.session_type === "sprint")
    .map((row) => mapRaceResult(row, teamMeta));

  const allQualiRows = qualiResultsRes.results as QualifyingResultDbRow[];
  const qualifyingResults = allQualiRows
    .filter((row) => row.session_type === "qualifying")
    .map((row) => mapQualifyingResult(row, teamMeta));
  const sprintQualifyingResults = allQualiRows
    .filter((row) => row.session_type === "sprint_qualifying")
    .map((row) => mapQualifyingResult(row, teamMeta));

  const pitStopsDhl = (dhlRes.results as DhlPitStopDbRow[]).map((row) =>
    mapDhlPitStop(row, teamMeta),
  );
  const pitStopsFia = (fiaRes.results as FiaPitStopDbRow[]).map((row) =>
    mapFiaPitStop(row, teamMeta),
  );
  const driverOfTheDay = (dotdRes.results as DotdDbRow[]).map((row) => mapDotd(row, teamMeta));

  const pirelliAllocation = lookupPirelliAllocation(pirelliDataset, {
    year,
    round,
    circuitId: race.circuitId,
    placeName: race.placeName,
    shortName: race.shortName,
    tiEventName: race.tiEventName,
  });

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json(
    {
      season,
      race,
      entrants,
      raceResults,
      sprintResults,
      qualifyingResults,
      sprintQualifyingResults,
      pitStopsDhl,
      pitStopsFia,
      driverOfTheDay,
      pirelliAllocation,
    },
    200,
  );
});

interface CircuitMetaDbRow {
  id: string;
  name: string;
}

interface CircuitRaceDbRow {
  season_year: number;
  round: number;
  short_name: string;
  official_name: string;
  date: string;
  ti_event_name: string | null;
  ti_sessions_json: string;
  pole_driver_code: string | null;
  winner_driver_code: string | null;
  winner_driver_name: string | null;
  winner_constructor_id: string | null;
  winner_team_color: string | null;
  fastest_lap_time: string | null;
}

interface CircuitPoleDbRow {
  season_year: number;
  round: number;
  driver_code: string;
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

racesRoutes.openapi(getCircuitRacesRoute, async (c) => {
  const { circuitId } = c.req.valid("param");

  const [circuitRes, racesRes, polesRes, colorsRes] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT id, name FROM circuits WHERE id = ?").bind(circuitId),
    c.env.DB.prepare(
      `SELECT
         r.season_year,
         r.round,
         r.short_name,
         r.official_name,
         r.date,
         r.ti_event_name,
         r.ti_sessions_json,
         COALESCE(pd.code, pd.abbreviation) AS pole_driver_code,
         COALESCE(wd.code, wd.abbreviation) || ${coWinnerSql("code")} AS winner_driver_code,
         wd.full_name || ${coWinnerSql("full_name")} AS winner_driver_name,
         r.winner_constructor_id,
         wc.color_hex AS winner_team_color,
         r.fastest_lap_time
       FROM races r
       LEFT JOIN drivers wd ON wd.id = r.winner_driver_id
       LEFT JOIN constructors wc ON wc.id = r.winner_constructor_id
       LEFT JOIN drivers pd ON pd.id = r.pole_driver_id
       WHERE r.circuit_id = ?
       ORDER BY r.season_year DESC, r.round DESC`,
    ).bind(circuitId),
    c.env.DB.prepare(
      `SELECT
         qr.season_year,
         qr.round,
         qr.driver_code,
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
       WHERE r.circuit_id = ?
         AND qr.session_type = 'qualifying'
         AND qr.position_number = 1`,
    ).bind(circuitId),
    c.env.DB.prepare(
      `SELECT DISTINCT se.season_year, se.constructor_id, se.team_color
       FROM season_entrants se
       INNER JOIN races r ON r.season_year = se.season_year
       WHERE r.circuit_id = ?`,
    ).bind(circuitId),
  ]);

  const circuitRow = (circuitRes.results as CircuitMetaDbRow[])[0];
  const raceRows = racesRes.results as CircuitRaceDbRow[];

  if (!circuitRow && raceRows.length === 0) {
    return c.json({ error: `Circuit '${circuitId}' not found` }, 404);
  }

  const poleByKey = new Map<string, CircuitPoleDbRow>();
  for (const p of polesRes.results as CircuitPoleDbRow[]) {
    const key = `${p.season_year}:${p.round}`;
    if (!poleByKey.has(key)) {
      poleByKey.set(key, p);
    }
  }

  const seasonColorMap = new Map<string, string>();
  for (const row of colorsRes.results as SeasonTeamColorDbRow[]) {
    const key = `${row.season_year}:${row.constructor_id}`;
    if (!seasonColorMap.has(key)) {
      seasonColorMap.set(key, getConstructorColor(row.constructor_id, row.team_color));
    }
  }

  const races: CircuitSeasonRaceOption[] = raceRows.map((row) => {
    const key = `${row.season_year}:${row.round}`;
    const pole = poleByKey.get(key);
    const poleLap = pole ? pickQualiLapTime(pole, "pole") : { millis: null, text: null };
    const winnerTeamColor = row.winner_constructor_id
      ? (seasonColorMap.get(`${row.season_year}:${row.winner_constructor_id}`) ??
        getConstructorColor(row.winner_constructor_id, row.winner_team_color))
      : null;

    return {
      seasonYear: row.season_year,
      round: row.round,
      shortName: row.short_name,
      officialName: row.official_name,
      date: row.date,
      tiEventName: row.ti_event_name,
      tiSessions: parseTiSessions(row.ti_sessions_json),
      poleDriverCode: pole?.driver_code ?? row.pole_driver_code,
      poleTimeText: poleLap.text,
      poleTimeMillis: poleLap.millis,
      winnerDriverCode: row.winner_driver_code,
      winnerDriverName: row.winner_driver_name,
      winnerTeamColor,
      fastestLapTime: row.fastest_lap_time,
    };
  });

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json(
    {
      circuitId: circuitRow?.id ?? circuitId,
      circuitName: circuitRow?.name ?? circuitId,
      races,
    },
    200,
  );
});
