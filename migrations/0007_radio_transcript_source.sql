-- 'mikcil' = published dataset, 'whisper' = made by scripts/transcribe-radio.py.
ALTER TABLE radio_transcripts ADD COLUMN source TEXT NOT NULL DEFAULT 'mikcil';
