-- Slipstream v2 schema enhancements: grid penalties, pit-lane start text, and entrant lookup index
ALTER TABLE race_results ADD COLUMN grid_position_text TEXT;
ALTER TABLE race_results ADD COLUMN grid_penalty_positions INTEGER;

CREATE INDEX IF NOT EXISTS idx_entrants_season_constructor
  ON season_entrants (season_year, constructor_id);
