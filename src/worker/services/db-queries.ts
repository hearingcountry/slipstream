import { getConstructorColor } from "@shared/f1-constants";
import type {
  ConstructorStandingRound,
  DhlPitStopRow,
  DotdRow,
  DriverStandingRound,
  EntrantInfo,
  FiaPitStopRow,
  QualifyingResultRow,
  RaceResultRow,
  RaceSummary,
  SeasonSummary,
} from "@shared/types";

export const D1_CACHE_CONTROL = "public, max-age=300, s-maxage=3600";

/** Entered but did not start. EX is an exclusion before the race; a disqualified starter is DSQ. */
export const NON_START_CODES = new Set(["DNS", "DNQ", "DNPQ", "DNP", "EX", "WD", "W"]);

export interface TeamMeta {
  teamName: string;
  teamColor: string;
}

// ============================================================
// Raw SQL Row Types
// ============================================================

export interface SeasonRow {
  year: number;
  ti_repo: string;
  ti_release_tag: string;
  total_rounds: number;
  champion_driver_id: string | null;
  champion_driver_name: string | null;
  champion_driver_code: string | null;
  champion_constructor_id: string | null;
  champion_constructor_name: string | null;
  synced_at: string;
}

export interface RaceRow {
  id: number;
  season_year: number;
  round: number;
  slug: string;
  grand_prix_id: string;
  official_name: string;
  short_name: string;
  circuit_id: string;
  circuit_name: string | null;
  place_name: string | null;
  country_id: string | null;
  circuit_type: string | null;
  direction: string | null;
  date: string;
  time: string | null;
  laps: number | null;
  scheduled_laps: number | null;
  distance_km: number | null;
  course_length_km: number | null;
  turns: number | null;
  has_sprint: number;
  schedule_json?: string | null;
  ti_event_name: string | null;
  ti_sessions_json: string;
  ti_race_data_json: string | null;
  has_pit_stops: number;
  overtakes_count: number | null;
  winner_driver_id: string | null;
  winner_driver_code: string | null;
  winner_driver_name: string | null;
  winner_constructor_id: string | null;
  winner_team_color: string | null;
  pole_driver_id: string | null;
  pole_driver_code: string | null;
  fastest_lap_driver_id: string | null;
  fastest_lap_driver_code: string | null;
  fastest_lap_time: string | null;
  circuit_svg: string | null;
}

export interface EntrantRow {
  season_year: number;
  driver_id: string;
  driver_code: string;
  driver_number: number | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  nationality_country_id: string | null;
  constructor_id: string;
  team_name: string;
  team_color: string | null;
  chassis_name: string | null;
  engine_manufacturer: string | null;
  rounds_text: string | null;
  headshot_url: string | null;
  driver_image_path: string | null;
  car_image_path: string | null;
}

export interface DriverStandingDbRow {
  round: number;
  position: number;
  driver_id: string;
  driver_code: string;
  driver_name: string | null;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  points: number;
  wins: number;
}

export interface ConstructorStandingDbRow {
  round: number;
  position: number;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  points: number;
  wins: number;
  note: string | null;
}

export interface RaceResultDbRow {
  round: number;
  session_type: "race" | "sprint";
  position_display_order: number;
  position_number: number | null;
  position_text: string;
  driver_id: string;
  driver_code: string;
  driver_name: string | null;
  driver_number: number | null;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  laps: number | null;
  time_text: string | null;
  time_millis: number | null;
  gap_text: string | null;
  gap_millis: number | null;
  interval_text: string | null;
  reason_retired: string | null;
  points: number;
  grid_position: number | null;
  grid_position_text: string | null;
  grid_penalty_positions: number | null;
  grid_penalty_reason?: string | null;
  positions_gained: number | null;
  fastest_lap: number;
  fastest_lap_time: string | null;
  note: string | null;
}

export interface QualifyingResultDbRow {
  round: number;
  session_type: "qualifying" | "sprint_qualifying";
  position_display_order: number;
  position_number: number | null;
  position_text: string;
  driver_id: string;
  driver_code: string;
  driver_name: string | null;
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
  gap_millis: number | null;
  laps: number | null;
}

export interface DhlPitStopDbRow {
  round: number;
  race_short_name: string | null;
  position: number;
  driver_id: string | null;
  driver_code: string | null;
  driver_surname: string;
  constructor_id: string | null;
  team_name: string;
  team_color: string | null;
  lap: number;
  duration_sec: number;
  dhl_points: number;
}

export interface FiaPitStopDbRow {
  round: number;
  driver_id: string;
  driver_code: string;
  driver_name: string | null;
  constructor_id: string;
  team_name: string | null;
  team_color: string | null;
  stop_number: number;
  lap: number;
  pit_lane_time_sec: number | null;
  pit_lane_time_text: string | null;
}

export interface DotdDbRow {
  position: number;
  driver_id: string;
  driver_code: string;
  driver_name: string | null;
  constructor_id: string;
  team_color: string | null;
  percentage: number | null;
}

// ============================================================
// Reusable SQL Queries
// ============================================================

export const SEASON_SUMMARY_SQL = `
SELECT
  s.year,
  s.ti_repo,
  s.ti_release_tag,
  s.total_rounds,
  s.champion_driver_id,
  d.full_name AS champion_driver_name,
  COALESCE(d.code, d.abbreviation) AS champion_driver_code,
  s.champion_constructor_id,
  c.name AS champion_constructor_name,
  s.synced_at
FROM seasons s
LEFT JOIN drivers d ON d.id = s.champion_driver_id
LEFT JOIN constructors c ON c.id = s.champion_constructor_id
`;

/** " / <other winner>" for the three shared wins (1951, 1956, 1957), else an empty string. Needs `races r`. */
export const coWinnerSql = (column: "code" | "full_name"): string => `COALESCE((
    SELECT ' / ' || cd.${column} FROM race_results cw INNER JOIN drivers cd ON cd.id = cw.driver_id
    WHERE cw.season_year = r.season_year AND cw.round = r.round AND cw.session_type = 'race'
      AND cw.position_number = 1 AND cw.driver_id <> r.winner_driver_id
  ), '')`;

export function buildRaceSummarySelectSql(includeSvg = true): string {
  return `
SELECT
  r.id,
  r.season_year,
  r.round,
  r.slug,
  r.grand_prix_id,
  r.official_name,
  r.short_name,
  r.circuit_id,
  ci.name AS circuit_name,
  ci.place_name,
  ci.country_id,
  ci.circuit_type,
  ci.direction,
  r.date,
  r.time,
  r.laps,
  r.scheduled_laps,
  r.distance_km,
  COALESCE(r.course_length_km, ci.length_km) AS course_length_km,
  COALESCE(r.turns, ci.turns) AS turns,
  r.has_sprint,
  r.schedule_json,
  r.ti_event_name,
  r.ti_sessions_json,
  r.ti_race_data_json,
  (EXISTS (
    SELECT 1 FROM pit_stops_fia p WHERE p.season_year = r.season_year AND p.round = r.round
  ) OR EXISTS (
    SELECT 1 FROM pit_stops_dhl p WHERE p.season_year = r.season_year AND p.round = r.round
  )) AS has_pit_stops,
  r.overtakes_count,
  r.winner_driver_id,
  COALESCE(wd.code, wd.abbreviation) || ${coWinnerSql("code")} AS winner_driver_code,
  wd.full_name || ${coWinnerSql("full_name")} AS winner_driver_name,
  r.winner_constructor_id,
  wc.color_hex AS winner_team_color,
  r.pole_driver_id,
  COALESCE(pd.code, pd.abbreviation) AS pole_driver_code,
  r.fastest_lap_driver_id,
  COALESCE(fd.code, fd.abbreviation) AS fastest_lap_driver_code,
  r.fastest_lap_time,
  ${includeSvg ? "COALESCE(r.circuit_svg, ci.svg_markup)" : "NULL"} AS circuit_svg
FROM races r
LEFT JOIN circuits ci ON ci.id = r.circuit_id
LEFT JOIN drivers wd ON wd.id = r.winner_driver_id
LEFT JOIN constructors wc ON wc.id = r.winner_constructor_id
LEFT JOIN drivers pd ON pd.id = r.pole_driver_id
LEFT JOIN drivers fd ON fd.id = r.fastest_lap_driver_id
`;
}

export const RACE_SUMMARY_SELECT_SQL = buildRaceSummarySelectSql(true);
export const RACE_SUMMARY_NO_SVG_SELECT_SQL = buildRaceSummarySelectSql(false);

export const RACE_RESULTS_SELECT_SQL = `
SELECT
  rr.round,
  rr.session_type,
  rr.position_display_order,
  rr.position_number,
  rr.position_text,
  rr.driver_id,
  rr.driver_code,
  d.full_name AS driver_name,
  rr.driver_number,
  rr.constructor_id,
  c.name AS team_name,
  c.color_hex AS team_color,
  rr.laps,
  rr.time_text,
  rr.time_millis,
  rr.gap_text,
  rr.gap_millis,
  rr.interval_text,
  rr.reason_retired,
  rr.points,
  rr.grid_position,
  rr.grid_position_text,
  rr.grid_penalty_positions,
  rr.grid_penalty_reason,
  rr.positions_gained,
  rr.fastest_lap,
  rr.fastest_lap_time,
  rr.note
FROM race_results rr
LEFT JOIN drivers d ON d.id = rr.driver_id
LEFT JOIN constructors c ON c.id = rr.constructor_id
`;

export const RACE_RESULTS_BY_RACE_SQL = `
${RACE_RESULTS_SELECT_SQL}
WHERE rr.season_year = ? AND rr.round = ?
ORDER BY rr.position_display_order ASC
`;

export const ENTRANTS_BY_SEASON_SQL = `
SELECT
  se.season_year,
  se.driver_id,
  se.driver_code,
  COALESCE(se.driver_number, d.permanent_number) AS driver_number,
  d.first_name,
  d.last_name,
  d.full_name,
  d.nationality_country_id,
  se.constructor_id,
  COALESCE(se.team_name, c.name, se.constructor_id) AS team_name,
  COALESCE(se.team_color, c.color_hex) AS team_color,
  se.chassis_name,
  se.engine_manufacturer,
  se.rounds_text,
  se.headshot_url,
  se.driver_image_path,
  se.car_image_path
FROM season_entrants se
LEFT JOIN drivers d ON d.id = se.driver_id
LEFT JOIN constructors c ON c.id = se.constructor_id
WHERE se.season_year = ?
ORDER BY se.constructor_id ASC, COALESCE(se.driver_number, 999) ASC, se.driver_id ASC
`;

export const DRIVER_STANDINGS_BY_SEASON_SQL = `
SELECT
  ds.round,
  ds.position,
  ds.driver_id,
  ds.driver_code,
  d.full_name AS driver_name,
  ds.constructor_id,
  c.name AS team_name,
  c.color_hex AS team_color,
  ds.points,
  ds.wins
FROM driver_standings ds
LEFT JOIN drivers d ON d.id = ds.driver_id
LEFT JOIN constructors c ON c.id = ds.constructor_id
WHERE ds.season_year = ?
ORDER BY ds.round ASC, ds.position ASC
`;

export const CONSTRUCTOR_STANDINGS_BY_SEASON_SQL = `
SELECT
  cs.round,
  cs.position,
  cs.constructor_id,
  c.name AS team_name,
  c.color_hex AS team_color,
  cs.points,
  cs.wins,
  cs.note
FROM constructor_standings cs
LEFT JOIN constructors c ON c.id = cs.constructor_id
WHERE cs.season_year = ?
ORDER BY cs.round ASC, cs.position ASC
`;

export const DHL_PIT_STOPS_SELECT_SQL = `
SELECT
  p.round,
  r.short_name AS race_short_name,
  p.position,
  p.driver_id,
  COALESCE(p.driver_code, d.code, d.abbreviation) AS driver_code,
  p.driver_surname,
  p.constructor_id,
  p.team_name,
  c.color_hex AS team_color,
  p.lap,
  p.duration_sec,
  p.dhl_points
FROM pit_stops_dhl p
LEFT JOIN races r ON r.season_year = p.season_year AND r.round = p.round
LEFT JOIN drivers d ON d.id = p.driver_id
LEFT JOIN constructors c ON c.id = p.constructor_id
`;

// ============================================================
// Pure Mappers
// ============================================================

export function parseTiSessions(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
  } catch {
    return [];
  }
}

export function buildTeamMetaMap(entrants: readonly EntrantInfo[]): Map<string, TeamMeta> {
  const map = new Map<string, TeamMeta>();
  for (const e of entrants) {
    if (!map.has(e.constructorId)) {
      map.set(e.constructorId, {
        teamName: e.teamName,
        teamColor: e.teamColor,
      });
    }
  }
  return map;
}

export function resolveTeamName(
  constructorId: string | null,
  explicitName: string | null | undefined,
  teamMeta?: Map<string, TeamMeta>,
): string {
  if (constructorId && teamMeta?.has(constructorId)) {
    return teamMeta.get(constructorId)!.teamName;
  }
  if (explicitName && explicitName.trim().length > 0) return explicitName;
  return constructorId ?? "Unknown";
}

export function resolveTeamColor(
  constructorId: string | null,
  explicitColor: string | null | undefined,
  teamMeta?: Map<string, TeamMeta>,
): string {
  if (constructorId && teamMeta?.has(constructorId)) {
    return teamMeta.get(constructorId)!.teamColor;
  }
  return getConstructorColor(constructorId, explicitColor);
}

export function mapSeasonSummary(row: SeasonRow): SeasonSummary {
  return {
    year: row.year,
    tiRepo: row.ti_repo,
    tiReleaseTag: row.ti_release_tag,
    totalRounds: row.total_rounds,
    championDriverId: row.champion_driver_id,
    championDriverName: row.champion_driver_name,
    championDriverCode: row.champion_driver_code,
    championConstructorId: row.champion_constructor_id,
    championConstructorName: row.champion_constructor_name,
    syncedAt: row.synced_at,
  };
}

function sanitizeNullableAssetString(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "none") return null;
  return trimmed;
}

export function mapEntrant(row: EntrantRow): EntrantInfo {
  const fallbackName = row.driver_id;
  return {
    seasonYear: row.season_year,
    driverId: row.driver_id,
    driverCode: row.driver_code,
    driverNumber: row.driver_number,
    firstName: row.first_name ?? "",
    lastName: row.last_name ?? "",
    fullName: row.full_name ?? fallbackName,
    nationalityCountryId: row.nationality_country_id,
    constructorId: row.constructor_id,
    teamName: row.team_name,
    teamColor: getConstructorColor(row.constructor_id, row.team_color),
    chassisName: row.chassis_name,
    engineManufacturer: row.engine_manufacturer,
    roundsText: row.rounds_text,
    headshotUrl: sanitizeNullableAssetString(row.headshot_url),
    driverImagePath: sanitizeNullableAssetString(row.driver_image_path),
    carImagePath: sanitizeNullableAssetString(row.car_image_path),
  };
}

function parseRaceSessionData(raw: string | null): RaceSummary["tiRaceData"] {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<NonNullable<RaceSummary["tiRaceData"]>> | null;
    if (
      typeof data?.lapTiming === "boolean" &&
      typeof data.telemetry === "boolean" &&
      typeof data.teamRadio === "boolean"
    ) {
      return { lapTiming: data.lapTiming, telemetry: data.telemetry, teamRadio: data.teamRadio };
    }
  } catch {
    // Older or invalid snapshots have unknown upstream availability.
  }
  return null;
}

export function mapRaceSummary(row: RaceRow, teamMeta?: Map<string, TeamMeta>): RaceSummary {
  return {
    id: row.id,
    seasonYear: row.season_year,
    round: row.round,
    slug: row.slug,
    grandPrixId: row.grand_prix_id,
    officialName: row.official_name,
    shortName: row.short_name,
    circuitId: row.circuit_id,
    circuitName: row.circuit_name ?? row.circuit_id,
    placeName: row.place_name,
    countryId: row.country_id,
    circuitType: row.circuit_type,
    direction: row.direction,
    date: row.date,
    time: row.time,
    laps: row.laps,
    scheduledLaps: row.scheduled_laps,
    distanceKm: row.distance_km,
    courseLengthKm: row.course_length_km,
    turns: row.turns,
    hasSprint: Boolean(row.has_sprint),
    schedule: (() => {
      if (!row.schedule_json) return null;
      try {
        const parsed = JSON.parse(row.schedule_json);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
      } catch {
        return null;
      }
    })(),
    tiEventName: row.ti_event_name,
    tiSessions: parseTiSessions(row.ti_sessions_json),
    tiRaceData: parseRaceSessionData(row.ti_race_data_json),
    hasPitStops: row.has_pit_stops === 1,
    overtakesCount: row.overtakes_count,
    winnerDriverId: row.winner_driver_id,
    winnerDriverCode: row.winner_driver_code,
    winnerDriverName: row.winner_driver_name,
    winnerConstructorId: row.winner_constructor_id,
    winnerTeamColor: row.winner_constructor_id
      ? resolveTeamColor(row.winner_constructor_id, row.winner_team_color, teamMeta)
      : null,
    poleDriverId: row.pole_driver_id,
    poleDriverCode: row.pole_driver_code,
    fastestLapDriverId: row.fastest_lap_driver_id,
    fastestLapDriverCode: row.fastest_lap_driver_code,
    fastestLapTime: row.fastest_lap_time,
    circuitSvg: row.circuit_svg,
  };
}

export function mapDriverStanding(
  row: DriverStandingDbRow,
  teamMeta?: Map<string, TeamMeta>,
): DriverStandingRound {
  return {
    round: row.round,
    position: row.position,
    driverId: row.driver_id,
    driverCode: row.driver_code,
    driverName: row.driver_name ?? row.driver_id,
    constructorId: row.constructor_id,
    teamName: resolveTeamName(row.constructor_id, row.team_name, teamMeta),
    teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
    points: row.points,
    wins: row.wins,
  };
}

export function mapConstructorStanding(
  row: ConstructorStandingDbRow,
  teamMeta?: Map<string, TeamMeta>,
): ConstructorStandingRound {
  return {
    round: row.round,
    position: row.position,
    constructorId: row.constructor_id,
    teamName: resolveTeamName(row.constructor_id, row.team_name, teamMeta),
    teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
    points: row.points,
    wins: row.wins,
    ...(row.note ? { note: row.note } : {}),
  };
}

export function mapDhlPitStop(
  row: DhlPitStopDbRow,
  teamMeta?: Map<string, TeamMeta>,
): DhlPitStopRow {
  const mapped: DhlPitStopRow = {
    round: row.round,
    position: row.position,
    driverId: row.driver_id,
    driverCode: row.driver_code,
    driverSurname: row.driver_surname,
    constructorId: row.constructor_id,
    teamName: row.team_name,
    teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
    lap: row.lap,
    durationSec: row.duration_sec,
    dhlPoints: row.dhl_points,
  };
  if (row.race_short_name) {
    mapped.raceShortName = row.race_short_name;
  }
  return mapped;
}

export function mapRaceResult(
  row: RaceResultDbRow,
  teamMeta?: Map<string, TeamMeta>,
): RaceResultRow {
  return {
    positionDisplayOrder: row.position_display_order,
    positionNumber: row.position_number,
    positionText: row.position_text,
    driverId: row.driver_id,
    driverCode: row.driver_code,
    driverName: row.driver_name ?? row.driver_id,
    driverNumber: row.driver_number,
    constructorId: row.constructor_id,
    teamName: resolveTeamName(row.constructor_id, row.team_name, teamMeta),
    teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
    laps: row.laps,
    timeText: row.time_text,
    timeMillis: row.time_millis,
    gapText: row.gap_text,
    gapMillis: row.gap_millis,
    intervalText: row.interval_text,
    reasonRetired: row.reason_retired,
    points: row.points,
    gridPosition: row.grid_position,
    gridPositionText: row.grid_position_text ?? null,
    gridPenaltyPositions: row.grid_penalty_positions ?? null,
    gridPenaltyReason: row.grid_penalty_reason ?? null,
    positionsGained: row.positions_gained,
    fastestLap: Boolean(row.fastest_lap),
    fastestLapTime: row.fastest_lap_time,
    ...(row.note ? { note: row.note } : {}),
  };
}

export function mapQualifyingResult(
  row: QualifyingResultDbRow,
  teamMeta?: Map<string, TeamMeta>,
): QualifyingResultRow {
  return {
    positionDisplayOrder: row.position_display_order,
    positionNumber: row.position_number,
    positionText: row.position_text,
    driverId: row.driver_id,
    driverCode: row.driver_code,
    driverName: row.driver_name ?? row.driver_id,
    driverNumber: row.driver_number,
    constructorId: row.constructor_id,
    teamName: resolveTeamName(row.constructor_id, row.team_name, teamMeta),
    teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
    q1Text: row.q1_text,
    q1Millis: row.q1_millis,
    q2Text: row.q2_text,
    q2Millis: row.q2_millis,
    q3Text: row.q3_text,
    q3Millis: row.q3_millis,
    bestMillis: row.best_millis,
    gapMillis: row.gap_millis,
    laps: row.laps,
  };
}

export function mapFiaPitStop(
  row: FiaPitStopDbRow,
  teamMeta?: Map<string, TeamMeta>,
): FiaPitStopRow {
  return {
    round: row.round,
    driverId: row.driver_id,
    driverCode: row.driver_code,
    driverName: row.driver_name ?? row.driver_id,
    constructorId: row.constructor_id,
    teamName: resolveTeamName(row.constructor_id, row.team_name, teamMeta),
    teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
    stopNumber: row.stop_number,
    lap: row.lap,
    pitLaneTimeSec: row.pit_lane_time_sec,
    pitLaneTimeText: row.pit_lane_time_text,
  };
}

export function mapDotd(row: DotdDbRow, teamMeta?: Map<string, TeamMeta>): DotdRow {
  return {
    position: row.position,
    driverId: row.driver_id,
    driverCode: row.driver_code,
    driverName: row.driver_name ?? row.driver_id,
    constructorId: row.constructor_id,
    teamColor: resolveTeamColor(row.constructor_id, row.team_color, teamMeta),
    percentage: row.percentage,
  };
}

export function formatLapMillis(millis: number | null | undefined): string | null {
  if (millis === null || millis === undefined || !Number.isFinite(millis) || millis <= 0) {
    return null;
  }
  const totalMs = Math.round(millis);
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  const secStr = minutes > 0 ? String(seconds).padStart(2, "0") : String(seconds);
  const msStr = String(ms).padStart(3, "0");
  return minutes > 0 ? `${minutes}:${secStr}.${msStr}` : `${secStr}.${msStr}`;
}

export function pickQualiLapTime(
  row: {
    q1_text: string | null;
    q1_millis: number | null;
    q2_text: string | null;
    q2_millis: number | null;
    q3_text: string | null;
    q3_millis: number | null;
    best_millis: number | null;
  },
  mode: "pole" | "best",
): { millis: number | null; text: string | null } {
  if (mode === "pole") {
    const millis = row.q3_millis ?? row.q2_millis ?? row.q1_millis ?? row.best_millis ?? null;
    const text = row.q3_text ?? row.q2_text ?? row.q1_text ?? formatLapMillis(millis);
    return { millis, text };
  }

  const millis = row.best_millis ?? row.q3_millis ?? row.q2_millis ?? row.q1_millis ?? null;
  let text: string | null = null;
  if (millis !== null) {
    if (row.q3_millis === millis && row.q3_text) text = row.q3_text;
    else if (row.q2_millis === millis && row.q2_text) text = row.q2_text;
    else if (row.q1_millis === millis && row.q1_text) text = row.q1_text;
    else text = formatLapMillis(millis);
  } else {
    text = row.q3_text ?? row.q2_text ?? row.q1_text ?? null;
  }
  return { millis, text };
}
