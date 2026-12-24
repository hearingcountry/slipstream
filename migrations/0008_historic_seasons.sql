-- Seasons before 2018. Newer seasons leave the new columns NULL.
-- Track outline used in that race, when it can differ from the current one in circuits.svg_markup.
ALTER TABLE races ADD COLUMN circuit_svg TEXT;
-- Shared cars and second drives, for example "Shared car 8 with Luigi Fagioli."
ALTER TABLE race_results ADD COLUMN note TEXT;
-- Other championship entries of the same chassis with another engine.
ALTER TABLE constructor_standings ADD COLUMN note TEXT;

-- Driver pages, compare and the atlas look rows up by driver or circuit across all seasons.
CREATE INDEX IF NOT EXISTS idx_race_results_driver ON race_results (driver_id, season_year);
CREATE INDEX IF NOT EXISTS idx_quali_results_driver ON qualifying_results (driver_id, season_year);
CREATE INDEX IF NOT EXISTS idx_driver_standings_driver ON driver_standings (driver_id, season_year);
CREATE INDEX IF NOT EXISTS idx_entrants_driver ON season_entrants (driver_id, season_year);
CREATE INDEX IF NOT EXISTS idx_races_circuit ON races (circuit_id);
CREATE INDEX IF NOT EXISTS idx_quali_results_pole ON qualifying_results (season_year, round)
  WHERE session_type = 'qualifying' AND position_number = 1;
