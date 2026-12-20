CREATE TABLE IF NOT EXISTS radio_transcripts (
  season_year INTEGER NOT NULL,
  clip_file TEXT NOT NULL,
  transcript TEXT NOT NULL,
  PRIMARY KEY (season_year, clip_file)
);
