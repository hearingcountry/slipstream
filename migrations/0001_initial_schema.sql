-- Slipstream Multi-Season Motorsport Analytics Schema (Cloudflare D1 / SQLite)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS seasons (
  year INTEGER PRIMARY KEY,
  ti_repo TEXT NOT NULL,
  ti_release_tag TEXT NOT NULL,
  total_rounds INTEGER NOT NULL DEFAULT 0,
  champion_driver_id TEXT,
  champion_constructor_id TEXT,
  synced_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS constructors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  country_id TEXT,
  color_hex TEXT NOT NULL DEFAULT '#71717a'
);

CREATE TABLE IF NOT EXISTS drivers (
  id TEXT PRIMARY KEY,
  code TEXT,
  permanent_number INTEGER,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  abbreviation TEXT,
  nationality_country_id TEXT,
  date_of_birth TEXT
);

CREATE TABLE IF NOT EXISTS circuits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  place_name TEXT,
  country_id TEXT,
  circuit_type TEXT,
  direction TEXT,
  length_km REAL,
  turns INTEGER,
  latitude REAL,
  longitude REAL,
  svg_markup TEXT
);

CREATE TABLE IF NOT EXISTS season_entrants (
  season_year INTEGER NOT NULL,
  driver_id TEXT NOT NULL,
  driver_code TEXT NOT NULL,
  driver_number INTEGER,
  constructor_id TEXT NOT NULL,
  team_name TEXT NOT NULL,
  team_color TEXT NOT NULL DEFAULT '#71717a',
  chassis_name TEXT,
  engine_manufacturer TEXT,
  rounds_text TEXT,
  headshot_url TEXT,
  driver_image_path TEXT,
  car_image_path TEXT,
  PRIMARY KEY (season_year, driver_id, constructor_id)
);

CREATE TABLE IF NOT EXISTS races (
  id INTEGER PRIMARY KEY,
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  slug TEXT NOT NULL,
  grand_prix_id TEXT NOT NULL,
  official_name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  circuit_id TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT,
  laps INTEGER,
  scheduled_laps INTEGER,
  distance_km REAL,
  course_length_km REAL,
  turns INTEGER,
  has_sprint INTEGER NOT NULL DEFAULT 0,
  ti_event_name TEXT,
  ti_sessions_json TEXT NOT NULL DEFAULT '[]',
  pitstops_file_name TEXT,
  overtakes_count INTEGER,
  winner_driver_id TEXT,
  winner_constructor_id TEXT,
  pole_driver_id TEXT,
  fastest_lap_driver_id TEXT,
  fastest_lap_time TEXT,
  UNIQUE (season_year, round)
);

CREATE TABLE IF NOT EXISTS race_results (
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  session_type TEXT NOT NULL CHECK (session_type IN ('race', 'sprint')),
  position_display_order INTEGER NOT NULL,
  position_number INTEGER,
  position_text TEXT NOT NULL,
  driver_id TEXT NOT NULL,
  driver_code TEXT NOT NULL,
  driver_number INTEGER,
  constructor_id TEXT NOT NULL,
  laps INTEGER,
  time_text TEXT,
  time_millis INTEGER,
  gap_text TEXT,
  gap_millis INTEGER,
  interval_text TEXT,
  reason_retired TEXT,
  points REAL NOT NULL DEFAULT 0,
  grid_position INTEGER,
  positions_gained INTEGER,
  fastest_lap INTEGER NOT NULL DEFAULT 0,
  fastest_lap_time TEXT,
  PRIMARY KEY (season_year, round, session_type, driver_id)
);

CREATE TABLE IF NOT EXISTS qualifying_results (
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  session_type TEXT NOT NULL CHECK (session_type IN ('qualifying', 'sprint_qualifying')),
  position_display_order INTEGER NOT NULL,
  position_number INTEGER,
  position_text TEXT NOT NULL,
  driver_id TEXT NOT NULL,
  driver_code TEXT NOT NULL,
  driver_number INTEGER,
  constructor_id TEXT NOT NULL,
  q1_text TEXT,
  q1_millis INTEGER,
  q2_text TEXT,
  q2_millis INTEGER,
  q3_text TEXT,
  q3_millis INTEGER,
  best_millis INTEGER,
  gap_millis INTEGER,
  laps INTEGER,
  PRIMARY KEY (season_year, round, session_type, driver_id)
);

CREATE TABLE IF NOT EXISTS driver_standings (
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  driver_id TEXT NOT NULL,
  driver_code TEXT NOT NULL,
  constructor_id TEXT NOT NULL,
  points REAL NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (season_year, round, driver_id)
);

CREATE TABLE IF NOT EXISTS constructor_standings (
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  constructor_id TEXT NOT NULL,
  points REAL NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (season_year, round, constructor_id)
);

CREATE TABLE IF NOT EXISTS pit_stops_dhl (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  driver_id TEXT,
  driver_code TEXT,
  driver_surname TEXT NOT NULL,
  constructor_id TEXT,
  team_name TEXT NOT NULL,
  lap INTEGER NOT NULL,
  duration_sec REAL NOT NULL,
  dhl_points INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pit_stops_fia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  driver_id TEXT NOT NULL,
  driver_code TEXT NOT NULL,
  constructor_id TEXT NOT NULL,
  stop_number INTEGER NOT NULL,
  lap INTEGER NOT NULL,
  pit_lane_time_sec REAL,
  pit_lane_time_text TEXT
);

CREATE TABLE IF NOT EXISTS driver_of_the_day (
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  driver_id TEXT NOT NULL,
  driver_code TEXT NOT NULL,
  constructor_id TEXT NOT NULL,
  percentage REAL NOT NULL,
  PRIMARY KEY (season_year, round, driver_id)
);

-- Indexes for fast multi-season queries
CREATE INDEX IF NOT EXISTS idx_races_season_round ON races (season_year, round);
CREATE INDEX IF NOT EXISTS idx_entrants_season ON season_entrants (season_year);
CREATE INDEX IF NOT EXISTS idx_race_results_season_round ON race_results (season_year, round, session_type);
CREATE INDEX IF NOT EXISTS idx_quali_results_season_round ON qualifying_results (season_year, round, session_type);
CREATE INDEX IF NOT EXISTS idx_driver_standings_season ON driver_standings (season_year, round);
CREATE INDEX IF NOT EXISTS idx_constructor_standings_season ON constructor_standings (season_year, round);
CREATE INDEX IF NOT EXISTS idx_pit_stops_dhl_season_round ON pit_stops_dhl (season_year, round);
CREATE INDEX IF NOT EXISTS idx_pit_stops_fia_season_round ON pit_stops_fia (season_year, round);
CREATE INDEX IF NOT EXISTS idx_dotd_season_round ON driver_of_the_day (season_year, round);
