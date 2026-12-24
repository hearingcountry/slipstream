"""Transcribe team-radio clips that MikCil/f1-team-radio does not cover, and build a D1 seed.

Runs Whisper locally (faster-whisper). Audio is kept in .cache/whisper/audio and finished clips in
.cache/whisper/<year>.jsonl, so a stopped run continues where it left off.
"""

import argparse
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RAW = "https://raw.githubusercontent.com/TracingInsights"
CLIP_FILE = re.compile(r"^[A-Z0-9]+_\d+_\d{8}_\d{6}\.MP3$")
# Vocabulary hint: Whisper otherwise writes "books, books" for "box, box".
PROMPT = (
    "Formula 1 team radio. Box, box. DRS, undercut, overcut, delta, deg, graining, "
    "softs, mediums, hards, inters, safety car, VSC, P1, copy, understood."
)
# Whisper's own thresholds for text that is probably invented from noise.
MIN_LOGPROB = -1.0
MAX_NO_SPEECH = 0.6
MAX_COMPRESSION = 2.4
# What it writes for a beep or static when those thresholds pass: a stock phrase alone, or made-up Icelandic.
NOISE = re.compile(r"(?:(?:beep|bye|thank you|we'll be right back)[.,! ]*)+|.*[þðë].*", re.IGNORECASE)


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "slipstream-radio-import"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def list_events(year):
    root = json.loads(fetch(f"https://api.github.com/repos/TracingInsights/{year}/git/trees/main"))
    return [node["path"] for node in root["tree"] if node["type"] == "tree" and node["path"].endswith("Grand Prix")]


def list_clips(year, sessions):
    for event in list_events(year):
        for session in sessions:
            base = f"{RAW}/{year}/main/{urllib.parse.quote(event)}/{urllib.parse.quote(session)}"
            try:
                index = json.loads(fetch(f"{base}/team_radio.json"))
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    continue
                raise
            for path in index.get("file") or []:
                name = path.split("/")[-1].upper()
                if CLIP_FILE.fullmatch(name):
                    yield name, f"{base}/{urllib.parse.quote(path)}", session


def download(clip, folder):
    name, url, session = clip
    path = folder / name
    if not path.exists():
        try:
            data = fetch(url)
        except (urllib.error.URLError, TimeoutError) as error:
            print(f"{name}: {error}", file=sys.stderr, flush=True)
            return name, session, None
        path.write_bytes(data)
    return name, session, path


def keep(segment):
    return (
        segment.avg_logprob >= MIN_LOGPROB
        and segment.no_speech_prob <= MAX_NO_SPEECH
        and segment.compression_ratio <= MAX_COMPRESSION
    )


def quote(value):
    return "'" + value.replace("'", "''") + "'"


def write_seed(year, records, output):
    noise = sorted(n for n, (t, _) in records.items() if NOISE.fullmatch(t))
    rows = [
        f"({year}, {quote(n)}, {quote(t)}, 'whisper', {quote(s)})"
        for n, (t, s) in sorted(records.items()) if t and n not in noise
    ]
    statements = ["-- Automatic transcripts made with Whisper by scripts/transcribe-radio.py."]
    if noise:
        # An older seed may have loaded them.
        statements.append(
            f"DELETE FROM radio_transcripts WHERE season_year = {year} AND source = 'whisper'"
            f" AND clip_file IN ({', '.join(map(quote, noise))});"
        )
    for start in range(0, len(rows), 25):
        # Never overwrite a transcript that came from the published dataset.
        statements.append(
            "INSERT INTO radio_transcripts (season_year, clip_file, transcript, source, session) VALUES\n"
            + ",\n".join(rows[start : start + 25])
            + "\nON CONFLICT (season_year, clip_file) DO UPDATE SET transcript = excluded.transcript, session = excluded.session"
            + "\nWHERE radio_transcripts.source = 'whisper';"
        )
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n\n".join(statements) + "\n", encoding="utf-8")
    return len(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--season", type=int, required=True)
    parser.add_argument("--session", action="append", help="Race (default), Qualifying, Sprint, Sprint Qualifying, ...; repeat for more")
    parser.add_argument("--model", default="large-v3-turbo")
    parser.add_argument("--device", default="auto", help="auto, cuda or cpu")
    parser.add_argument("--names", default="", help="Driver first names of that season; stops Whisper writing Kimmy for Kimi")
    parser.add_argument("--skip", type=Path, help="Text file with one clip name per line that already has a transcript")
    parser.add_argument("--limit", type=int, help="Stop after this many new clips")
    args = parser.parse_args()

    cache = Path(".cache/whisper")
    cache.mkdir(parents=True, exist_ok=True)
    journal = cache / f"{args.season}.jsonl"
    records = {}
    if journal.exists():
        for line in journal.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            records[row["clip"]] = (row["text"], row.get("session", "Race"))
    skip = set(args.skip.read_text(encoding="utf-8").upper().split()) if args.skip else set()

    todo = [clip for clip in list_clips(args.season, args.session or ["Race"]) if clip[0] not in records and clip[0] not in skip]
    todo = todo[: args.limit] if args.limit else todo
    print(f"{len(records)} done, {len(todo)} to transcribe.", flush=True)
    failed = 0
    if todo:
        import av
        from faster_whisper import WhisperModel

        model = WhisperModel(args.model, device=args.device, download_root=str(cache / "models"))
        audio = cache / "audio"
        audio.mkdir(exist_ok=True)
        with journal.open("a", encoding="utf-8") as log, ThreadPoolExecutor(8) as pool:
            for index, (name, session, path) in enumerate(pool.map(lambda clip: download(clip, audio), todo), start=1):
                if path is None:
                    failed += 1
                    continue
                try:
                    segments, _ = model.transcribe(
                        str(path), language="en", beam_size=5, vad_filter=True,
                        condition_on_previous_text=False, initial_prompt=f"{PROMPT} {args.names}".strip(),
                    )
                except av.error.FFmpegError as error:  # a few upstream files are not valid audio
                    print(f"{name}: {error}", file=sys.stderr, flush=True)
                    failed += 1
                    continue
                text = " ".join(" ".join(s.text for s in segments if keep(s)).split())
                records[name] = (text, session)
                log.write(json.dumps({"clip": name, "session": session, "text": text}, ensure_ascii=False) + "\n")
                log.flush()
                if index % 50 == 0:
                    print(f"{index}/{len(todo)}", flush=True)

    output = Path(f".cache/seeds/radio_whisper_{args.season}.sql")
    print(f"Wrote {write_seed(args.season, records, output)} transcripts to {output} ({failed} clips failed).")


if __name__ == "__main__":
    main()
