-- Store full F1DB weekend session schedule (FP1..Race) and grid penalty reason.
ALTER TABLE races ADD COLUMN schedule_json TEXT;
ALTER TABLE race_results ADD COLUMN grid_penalty_reason TEXT;
