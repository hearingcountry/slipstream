CREATE TABLE driver_of_the_day_with_optional_share (
  season_year INTEGER NOT NULL,
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  driver_id TEXT NOT NULL,
  driver_code TEXT NOT NULL,
  constructor_id TEXT NOT NULL,
  percentage REAL,
  PRIMARY KEY (season_year, round, driver_id)
);

INSERT INTO driver_of_the_day_with_optional_share
  (season_year, round, position, driver_id, driver_code, constructor_id, percentage)
SELECT season_year, round, position, driver_id, driver_code, constructor_id, percentage
FROM driver_of_the_day;

DROP TABLE driver_of_the_day;
ALTER TABLE driver_of_the_day_with_optional_share RENAME TO driver_of_the_day;
CREATE INDEX idx_dotd_season_round ON driver_of_the_day (season_year, round);
