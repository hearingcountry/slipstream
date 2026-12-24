"""Build an idempotent D1 seed from the public MikCil/f1-team-radio text rows."""

import argparse
import re
from pathlib import Path

from curl_cffi.requests import Session

DATASET = "MikCil/f1-team-radio"
VIEWER = "https://datasets-server.huggingface.co"
PARQUET_INDEX = f"https://huggingface.co/api/datasets/{DATASET}/parquet"
CLIP_ID = re.compile(r"^(\d{4})_.+_([A-Z0-9]+_\d+_\d{8}_\d{6})$")
PAGE_SIZE = 100


def read_archive(client):
    # Parquet range reads project the text fields without downloading the audio dataset.
    import fsspec
    from pyarrow.parquet import ParquetFile

    response = client.get(PARQUET_INDEX)
    response.raise_for_status()
    files = response.json()["default"]["train"]
    for index, url in enumerate(files, start=1):
        with fsspec.open(url, "rb", block_size=256 * 1024) as source:
            parquet = ParquetFile(source)
            for batch in parquet.iter_batches(columns=["id", "transcription"], use_threads=False):
                yield from batch.to_pylist()
        print(f"Read transcript text from shard {index}/{len(files)}.", flush=True)


def read_races(client, race_ids):
    for race_id in race_ids:
        params = {
            "dataset": DATASET,
            "config": "default",
            "split": "train",
            "length": PAGE_SIZE,
            "where": f"\"race_id\"='{race_id}'",
        }
        offset = 0
        while True:
            response = client.get(f"{VIEWER}/filter", params={**params, "offset": offset})
            response.raise_for_status()
            page = response.json()
            rows = page["rows"]
            if not rows:
                if offset < page["num_rows_total"]:
                    raise RuntimeError(f"Incomplete dataset page at offset {offset}")
                break
            yield from (entry["row"] for entry in rows)
            offset += len(rows)
            if offset >= page["num_rows_total"]:
                break


def quote(value):
    return "'" + value.replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--race", action="append", help="Dataset race ID, e.g. 2024_Monaco_Grand_Prix")
    parser.add_argument("--output", type=Path, default=Path(".cache/seeds/radio_transcripts.sql"))
    args = parser.parse_args()
    if args.race and any(not re.fullmatch(r"\d{4}_[A-Za-z0-9_-]+", race) for race in args.race):
        parser.error("Race IDs must use a year and an underscore-separated Grand Prix name.")

    records = {}
    conflicts = set()
    with Session(timeout=30) as client:
        rows = read_races(client, args.race) if args.race else read_archive(client)
        for row in rows:
            match = CLIP_ID.fullmatch(row.get("id") or "")
            transcript = row.get("transcription")
            if not match or not isinstance(transcript, str):
                continue
            transcript = " ".join(transcript.split()).replace("\0", "")
            if not transcript or len(transcript) > 4000:
                continue
            year, name = match.groups()
            key = (year, f"{name}.MP3")
            if key in records and records[key] != transcript:
                conflicts.add(key)
            records[key] = transcript

    for key in conflicts:
        del records[key]
    if not records:
        raise SystemExit("No unambiguous transcripts were found.")
    statements = ["-- MikCil/f1-team-radio, CC BY 4.0. Automated English transcriptions."]
    values = [f"({year}, {quote(name)}, {quote(text)})" for (year, name), text in sorted(records.items())]
    for start in range(0, len(values), 25):
        batch = ",\n".join(values[start:start + 25])
        statements.append(
            "INSERT INTO radio_transcripts (season_year, clip_file, transcript) VALUES\n"
            f"{batch}\nON CONFLICT (season_year, clip_file) DO UPDATE SET transcript = excluded.transcript, source = 'mikcil';"
        )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text("\n\n".join(statements) + "\n", encoding="utf-8")
    print(f"Wrote {len(records)} transcripts to {args.output} ({len(conflicts)} ambiguous clips skipped).")


if __name__ == "__main__":
    main()
