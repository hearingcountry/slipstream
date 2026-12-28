import { useMemo, useState, type ReactNode } from "react";
import { Check, Minus, X } from "@/components/ui/icons";
import { Card } from "@/components/ui/card";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { ReuiSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { RevealGate } from "@/components/ui/reveal-gate";
import { t, type MessageKey } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { RaceDetailResponse } from "@shared/types";
import { buildRaceStory } from "@/modules/race/lib/race-story";
import { guessEvents, guessOptions, guessView, PODIUM_SIZE, type GuessOption, type GuessView, type SlotVerdict } from "@/modules/race/lib/race-guess";
import type { ParsedLap, TrackStatusBand, WeatherSummary } from "./race-utils";
import { ReplayLapLink } from "./ReplayLapLink";

interface RaceGuessProps {
  year: number;
  round: number;
  activeSession: string;
  raceDetail: RaceDetailResponse;
  parsedLaps: ParsedLap[];
  trackStatusBands: TrackStatusBand[];
  weatherSummary: WeatherSummary;
  /** The replay. Not rendered while the reader still has to guess. */
  children: ReactNode;
}

const buttonClass =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-10";

const VERDICT: Record<SlotVerdict, { key: MessageKey; Icon: typeof Check; tone: string }> = {
  exact: { key: "guess.exact", Icon: Check, tone: "text-emerald-300" },
  podium: { key: "guess.podium", Icon: Minus, tone: "text-amber-300" },
  miss: { key: "guess.miss", Icon: X, tone: "text-zinc-400" },
};

function Pick({ code, teamColor }: { code: string; teamColor: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: teamColor }} />
      <span className="truncate font-mono text-sm font-bold text-zinc-100">{code}</span>
    </span>
  );
}

function GuessForm({ options, onLock, onSkip }: { options: GuessOption[]; onLock: (picks: string[]) => void; onSkip: () => void }) {
  const locale = useSlipstreamStore((s) => s.language);
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const setSpoilerFree = useSlipstreamStore((s) => s.setSpoilerFree);
  const [picks, setPicks] = useState<string[]>(() => Array(PODIUM_SIZE).fill(""));
  const ready = picks.every(Boolean);
  return (
    <Card className="space-y-4 px-3.5 py-4 sm:px-5" aria-labelledby="guess-title">
      <div className="space-y-1">
        <h3 id="guess-title" className="font-display text-base font-semibold text-white">{t("guess.title", locale)}</h3>
        <p className="text-sm text-zinc-300">{t("guess.intro", locale)}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {picks.map((picked, i) => (
          <div key={i} className="space-y-1">
            <span id={`guess-slot-${i}`} className="text-xs font-medium text-zinc-400">{t("guess.slot", locale, { place: `P${i + 1}` })}</span>
            <ReuiSelect
              ariaLabel={t("guess.slot", locale, { place: `P${i + 1}` })}
              className="w-full"
              value={picked}
              placeholder={t("guess.choose", locale)}
              onValueChange={(v) => setPicks((prev) => prev.map((p, j) => (j === i ? v : p)))}
              options={options
                .filter((o) => o.driverId === picked || !picks.includes(o.driverId))
                .map((o) => ({ value: o.driverId, label: o.name, sublabel: o.code, dotColor: o.teamColor }))}
            />
          </div>
        ))}
      </div>
      {!spoilerFree && (
        <div className="space-y-1.5 text-xs text-zinc-400">
          <p>{t("guess.headerNote", locale)}</p>
          <Switch checked={spoilerFree} onCheckedChange={setSpoilerFree} label={t("race.spoilerFree", locale)} className="min-h-11 sm:min-h-0" />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!ready} onClick={() => onLock(picks)} className={`${buttonClass} bg-brand text-white hover:bg-[#ad1218]`}>
          {t("guess.lock", locale)}
        </button>
        <button type="button" onClick={onSkip} className={`${buttonClass} border border-white/15 text-zinc-200 hover:border-white/30 hover:text-white`}>
          {t("guess.skip", locale)}
        </button>
      </div>
    </Card>
  );
}

function Revealed({
  view,
  picks,
  options,
  raceDetail,
  parsedLaps,
  trackStatusBands,
  weatherSummary,
  onClear,
}: Pick<RaceGuessProps, "raceDetail" | "parsedLaps" | "trackStatusBands" | "weatherSummary"> & {
  view: Extract<GuessView, { stage: "revealed" }>;
  picks: string[];
  options: GuessOption[];
  onClear: () => void;
}) {
  const locale = useSlipstreamStore((s) => s.language);
  const events = useMemo(() => {
    const story = buildRaceStory(
      {
        session: "Race",
        results: raceDetail.raceResults,
        pitStops: raceDetail.pitStopsDhl,
        laps: parsedLaps,
        bands: trackStatusBands,
        hasRain: weatherSummary.hasRain,
        rainShare: weatherSummary.rainShare,
      },
      locale,
    );
    return guessEvents(story, raceDetail.pitStopsDhl, view.podium, locale);
  }, [raceDetail, parsedLaps, trackStatusBands, weatherSummary, view.podium, locale]);
  const byId = new Map(options.map((o) => [o.driverId, o]));
  const { score } = view;
  return (
    <Card className="mb-5 space-y-4 px-3.5 py-4 sm:px-5" aria-labelledby="guess-result-title">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 id="guess-result-title" className="font-display text-base font-semibold text-white">{t("guess.resultTitle", locale)}</h3>
        <DataOriginBadge origin="official" />
      </div>
      <ol className="space-y-2">
        {score.slots.map((slot, i) => {
          const { key, Icon, tone } = VERDICT[slot.verdict];
          return (
            <li key={i} className="grid grid-cols-[2.25rem_1fr_1fr] items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-mono text-xs font-semibold text-zinc-400">P{i + 1}</span>
              <span className="flex min-w-0 flex-col text-xs text-zinc-400">
                {t("guess.you", locale)}
                <Pick code={byId.get(picks[i])?.code ?? "?"} teamColor={byId.get(picks[i])?.teamColor ?? "#9ca3af"} />
              </span>
              <span className="flex min-w-0 flex-col text-xs text-zinc-400">
                {t("guess.actual", locale)}
                <Pick code={view.podium[i].driverCode} teamColor={view.podium[i].teamColor} />
              </span>
              <span className={`col-span-2 col-start-2 inline-flex items-center gap-1 text-xs font-medium ${tone}`}>
                <Icon className="size-3.5" aria-hidden="true" />
                {t(key, locale)}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-200">
        <DataOriginBadge origin="calculated" />
        {t("guess.summary", locale, { exact: score.exact, podium: score.onPodium })}
      </p>
      <div>
        <h4 className="mb-2 text-xs font-semibold text-zinc-300">{t("guess.eventsTitle", locale)}</h4>
        {events.length === 0 ? (
          <p className="text-xs text-zinc-400">{t("guess.eventsNone", locale)}</p>
        ) : (
          <ul className="space-y-2 text-sm text-zinc-300">
            {events.map((e) => (
              <li key={e.key} className="flex items-start gap-2">
                <ReplayLapLink lap={e.lap} className="min-h-8 sm:min-h-6" />
                <span className="min-w-0">{e.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="button" onClick={onClear} className={`${buttonClass} border border-white/15 text-zinc-300 hover:border-white/30 hover:text-white`}>
        {t("guess.clear", locale)}
      </button>
    </Card>
  );
}

/**
 * E07: in front of the Race replay, the reader guesses the podium first. The replay (children) and the result
 * appear only after a guess is locked in or skipped. Races without a classified podium go straight to the replay.
 */
export function RaceGuess({ year, round, activeSession, raceDetail, parsedLaps, trackStatusBands, weatherSummary, children }: RaceGuessProps) {
  const key = `${year}:${round}`;
  const saved = useSlipstreamStore((s) => s.raceGuesses[key]);
  const setRaceGuess = useSlipstreamStore((s) => s.setRaceGuess);
  const revealRound = useSlipstreamStore((s) => s.revealRound);
  const view = useMemo(
    () => (activeSession === "Race" ? guessView(saved, raceDetail.entrants ?? [], raceDetail.raceResults) : null),
    [activeSession, saved, raceDetail],
  );
  if (!view || view.stage === "skipped") return <>{children}</>;
  if (view.stage === "guess") {
    // Locking the guess is the reveal (the intro says so), so the round opens on every surface, as with Reveal (DEC-009).
    return <GuessForm options={view.options} onLock={(picks) => { setRaceGuess(key, picks); revealRound(year, round); }} onSkip={() => setRaceGuess(key, [])} />;
  }
  return (
    <>
      {/* A guess saved before spoiler-free was switched on would otherwise show the podium again. */}
      <RevealGate year={year} round={round}>
        <Revealed
          view={view}
          picks={saved ?? []}
          options={guessOptions(raceDetail.entrants ?? [])}
          raceDetail={raceDetail}
          parsedLaps={parsedLaps}
          trackStatusBands={trackStatusBands}
          weatherSummary={weatherSummary}
          onClear={() => setRaceGuess(key, null)}
        />
      </RevealGate>
      {children}
    </>
  );
}
