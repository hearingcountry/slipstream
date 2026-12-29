import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { LoanwordTerms } from "@/components/ui/glossary-term";
import { buildRaceStory } from "@/modules/race/lib/race-story";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { DriverStandingRound, RaceDetailResponse } from "@shared/types";
import type { ParsedLap, TrackStatusBand, WeatherSummary } from "./race-utils";
import { ReplayLapLink } from "./ReplayLapLink";

/** Loanwords the Result tab uses in Indonesian: the story lines, the table headers (Grid, Lap, Pit) and the DNF rows. */
const STORY_TERMS = ["Lap", "Grid", "Pit", "VSC", "Safety Car", "DNF"] as const;

interface RaceStoryProps {
  activeSession: string;
  raceDetail: RaceDetailResponse;
  parsedLaps: ParsedLap[];
  trackStatusBands: TrackStatusBand[];
  weatherSummary: WeatherSummary;
  /** The season's per-round driver standings; empty until loaded, which omits the championship line. */
  standings: DriverStandingRound[];
}

/** The race in a few lines, at the top of the Result tab. Renders nothing outside Race and Sprint. */
export function RaceStory({ activeSession, raceDetail, parsedLaps, trackStatusBands, weatherSummary, standings }: RaceStoryProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const lines = useMemo(
    () =>
      buildRaceStory({
        session: activeSession,
        results: activeSession === "Sprint" ? raceDetail.sprintResults : raceDetail.raceResults,
        pitStops: raceDetail.pitStopsDhl,
        laps: parsedLaps,
        bands: trackStatusBands,
        hasRain: weatherSummary.hasRain,
        rainShare: weatherSummary.rainShare,
        round: raceDetail.race.round,
        standings,
      }, locale),
    [activeSession, raceDetail, parsedLaps, trackStatusBands, weatherSummary, standings, locale],
  );
  if (lines.length === 0) return null;

  const heading = t(activeSession === "Sprint" ? "race.story.sprint" : "race.story.race", locale);
  return (
    <Card className="mb-5 px-3.5 py-3 sm:px-5">
      {/* h2, not h3: the page's h1 is followed directly by this card (heading-order). The visible heading names the card, so no aria-label on the div. */}
      <h2 className="mb-2 font-display text-sm font-semibold tracking-tight text-zinc-100">
        {heading}
      </h2>
      <ul className="grid gap-x-8 gap-y-1.5 text-sm text-zinc-300 md:grid-cols-2">
        {lines.map((line) => (
          <li key={line.key} className="flex items-baseline gap-2">
            <span aria-hidden className="size-1 shrink-0 translate-y-[-2px] rounded-full bg-zinc-500" />
            <span className="min-w-0">
              {line.text}
              {line.lap != null && <ReplayLapLink lap={line.lap} className="ml-1.5 align-middle" />}
            </span>
          </li>
        ))}
      </ul>
      <LoanwordTerms terms={STORY_TERMS} />
    </Card>
  );
}
