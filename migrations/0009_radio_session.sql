-- TracingInsights session name, e.g. 'Qualifying'. Every transcript before this migration is from a race.
ALTER TABLE radio_transcripts ADD COLUMN session TEXT NOT NULL DEFAULT 'Race';
