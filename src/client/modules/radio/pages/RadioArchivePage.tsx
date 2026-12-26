import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { CrossSeasonCompareResponse, RadioSearchClip, SeasonSummary } from "@shared/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Loader2, Pause, Play, Search } from "@/components/ui/icons";
import { ReuiSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TranscriptCredit } from "@/components/ui/transcript-credit";
import { api } from "@/lib/api";
import { splitMatches } from "../lib/highlight";
import { hasLapData } from "@shared/f1-constants";

const SUGGESTIONS = ["box box", "world champion", "puncture", "no power", "blue flags", "are you okay", "safety car", "smooth operator"];

const SESSION_OPTIONS = [
  { value: "", label: "All sessions" },
  { value: "Race", label: "Race" },
  { value: "Qualifying", label: "Qualifying" },
  { value: "Sprint", label: "Sprint" },
];

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

type Playback = { id: string; state: "loading" | "playing" | "failed" } | null;

function ClipRow({ clip, phrase, playback, onToggle }: {
  clip: RadioSearchClip;
  phrase: string;
  playback: Playback;
  onToggle: (clip: RadioSearchClip) => void;
}) {
  const state = playback?.id === clip.id ? playback.state : null;
  const who = clip.driverName ?? "Unknown driver";
  const Icon = state === "loading" ? Loader2 : state === "playing" ? Pause : Play;
  return (
    <li className="flex gap-3 rounded-xl border border-l-4 border-border bg-card p-4" style={{ borderLeftColor: clip.teamColor ?? undefined }}>
      <button
        type="button"
        onClick={() => onToggle(clip)}
        disabled={!clip.audioPath}
        aria-label={`${state === "playing" ? "Pause" : "Play"} ${who}, ${clip.raceName ?? ""} ${clip.seasonYear}`}
        className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-white/20 bg-surface-raised text-white hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Icon aria-hidden="true" className={state === "loading" ? "size-4 animate-spin" : "size-4"} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {clip.driverId
            ? <Link to={`/drivers/${encodeURIComponent(clip.driverId)}`} className="inline-flex min-h-6 items-center font-semibold text-white hover:underline">{who}</Link>
            : <span className="font-semibold text-white">{who}</span>}
          {clip.round != null && (
            <Link to={`/${clip.seasonYear}/race/${clip.round}?session=${encodeURIComponent(clip.session)}&tab=radio-control`} className="inline-flex min-h-6 items-center text-zinc-300 underline decoration-white/25 underline-offset-2 hover:text-white">
              {clip.raceName} {clip.seasonYear}
            </Link>
          )}
          <span className="text-xs text-zinc-400">{clip.session}, {formatDate(clip.date)}</span>
          {clip.source === "whisper" && <Badge variant="outline">Auto transcript</Badge>}
        </p>
        <p className="mt-1.5 break-words text-base leading-relaxed text-zinc-100">
          {splitMatches(clip.transcript, phrase).map((part, index) =>
            index % 2 ? <mark key={index} className="rounded-sm bg-amber-300/25 px-0.5 text-amber-100">{part}</mark> : part)}
        </p>
        {state === "failed" && <p role="alert" className="mt-1.5 text-sm text-amber-300">This recording is not available any more.</p>}
      </div>
    </li>
  );
}

export default function RadioArchivePage() {
  const [params, setParams] = useSearchParams();
  const phrase = params.get("q")?.trim() ?? "";
  const year = params.get("year") ?? "";
  const driver = params.get("driver") ?? "";
  const session = params.get("session") ?? "";
  const [draft, setDraft] = useState(phrase);
  const [clips, setClips] = useState<RadioSearchClip[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [seasons, setSeasons] = useState<SeasonSummary[]>([]);
  const [drivers, setDrivers] = useState<CrossSeasonCompareResponse["availableDrivers"]>([]);
  const [playback, setPlayback] = useState<Playback>(null);
  const audio = useRef<HTMLAudioElement>(null);

  // A filter change restarts at page 1 with an empty list.
  const filterKey = `${phrase}|${year}|${driver}|${session}`;
  const [shownKey, setShownKey] = useState(filterKey);
  if (shownKey !== filterKey) {
    setShownKey(filterKey);
    setDraft(phrase);
    setClips([]);
    setTotal(null);
    setPage(1);
  }

  useEffect(() => {
    api.getSeasons().then((value) => setSeasons(value.seasons.filter((season) => hasLapData(season.year)))).catch(() => {});
    api.compareDrivers({}).then((value) => setDrivers(value.availableDrivers.filter((entry) => entry.seasons.some(hasLapData)))).catch(() => {});
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(false);
    api.searchRadio({ q: phrase.length >= 2 ? phrase : "", year, driver, session, page })
      .then((value) => {
        if (!current) return;
        setTotal(value.total);
        setClips((before) => (page === 1 ? value.clips : [...before, ...value.clips]));
      })
      .catch(() => { if (current) setError(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [phrase, year, driver, session, page]);

  // The playing clip may leave the list with a new filter, and its pause button with it.
  useEffect(() => {
    audio.current?.pause();
    setPlayback(null);
  }, [filterKey]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key !== "q" });
  };

  const toggle = (clip: RadioSearchClip) => {
    const player = audio.current;
    if (!player || !clip.audioPath) return;
    if (playback?.id === clip.id && playback.state !== "failed") {
      player.pause();
      setPlayback(null);
      return;
    }
    setPlayback({ id: clip.id, state: "loading" });
    player.src = api.getTiAssetUrl(clip.seasonYear, clip.audioPath);
    player.play().catch((reason: unknown) => {
      // AbortError only means another clip was started first.
      if ((reason as Error)?.name !== "AbortError") setPlayback({ id: clip.id, state: "failed" });
    });
  };

  const seasonOptions = useMemo(
    () => [{ value: "", label: "All seasons" }, ...seasons.map((season) => ({ value: String(season.year), label: String(season.year) }))],
    [seasons],
  );
  const driverOptions = useMemo(
    () => [{ value: "", label: "All drivers" }, ...drivers.map((entry) => ({
      value: entry.driverId, label: entry.driverName, sublabel: entry.driverCode, dotColor: entry.latestTeamColor,
    }))],
    [drivers],
  );

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Radio archive</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground sm:text-base">
          Search what drivers and engineers said in races, qualifying and sprints, then listen to the clip.
        </p>
      </header>

      <form
        role="search"
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => { event.preventDefault(); setFilter("q", draft.trim()); }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">Search radio messages</span>
          <input type="search" value={draft} maxLength={80} onChange={(event) => setDraft(event.target.value)}
            placeholder="Try “box box” or “puncture”"
            className="min-h-11 w-full rounded-lg border border-input bg-popover px-3 text-base text-foreground placeholder:text-zinc-400 sm:text-sm" />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <ReuiSelect ariaLabel="Season" value={year} onValueChange={(value) => setFilter("year", value)} options={seasonOptions} className="min-h-11 flex-1 sm:w-36" />
          <ReuiSelect ariaLabel="Session" value={session} onValueChange={(value) => setFilter("session", value)} options={SESSION_OPTIONS} className="min-h-11 flex-1 sm:w-36" />
          <Combobox ariaLabel="Driver" value={driver} onValueChange={(value) => setFilter("driver", value)} options={driverOptions} searchPlaceholder="Find a driver" className="flex-1 sm:min-h-11 sm:w-48" />
          <Button type="submit" className="min-h-11"><Search aria-hidden="true" className="size-4" />Search</Button>
        </div>
      </form>

      <ul aria-label="Suggested searches" className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((text) => (
          <li key={text}>
            <button type="button" aria-pressed={phrase === text} onClick={() => setFilter("q", phrase === text ? "" : text)}
              className="min-h-9 cursor-pointer rounded-full border border-border bg-card px-3 text-sm text-zinc-200 hover:border-white/30 aria-pressed:border-white/50 aria-pressed:bg-accent aria-pressed:text-white">
              {text}
            </button>
          </li>
        ))}
      </ul>

      <audio ref={audio} preload="none" className="hidden"
        onPlaying={() => setPlayback((now) => now && { ...now, state: "playing" })}
        onEnded={() => setPlayback(null)}
        onError={() => setPlayback((now) => now && { ...now, state: "failed" })} />

      <p role="status" className="text-sm text-muted-foreground">
        {error ? "" : total == null ? "Searching…" : total === 0 ? "No messages match. Try a shorter phrase or fewer filters."
          : `${total.toLocaleString("en-US")} ${total === 1 ? "message" : "messages"}${phrase ? ` with “${phrase}”` : ""}, newest first`}
      </p>
      {error && <p role="alert" className="text-red-300">Could not load the radio archive. Reload the page to try again.</p>}

      <ul className="space-y-3">
        {clips.map((clip) => <ClipRow key={clip.id} clip={clip} phrase={phrase} playback={playback} onToggle={toggle} />)}
        {loading && clips.length === 0 && Array.from({ length: 5 }, (_, index) => <li key={index}><Skeleton className="h-24 w-full rounded-xl" /></li>)}
      </ul>
      {total != null && clips.length < total && !error && (
        <Button type="button" variant="secondary" className="min-h-11 w-full sm:w-auto" disabled={loading} onClick={() => setPage(page + 1)}>
          {loading ? "Loading…" : "Show more messages"}
        </Button>
      )}
      <TranscriptCredit sources={["mikcil", "whisper"]} />
    </div>
  );
}
