import { hasLapData } from "@shared/f1-constants";
import type { RaceSummary } from "@shared/types";
import { DataOriginBadge, originOf } from "@/components/ui/data-origin-badge";

interface RaceDataCoverageProps {
  race: RaceSummary;
  /** Kept for SeasonCalendarGrid; the line is already compact. */
  compact?: boolean;
}

/** Quiet by default: renders only when a dataset is missing or unknown. */
export function RaceDataCoverage({ race }: RaceDataCoverageProps) {
  if (!hasLapData(race.seasonYear)) {
    return (
      <ul aria-label="Race data coverage" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
        <li className="flex items-center gap-1.5">
          <DataOriginBadge origin={originOf(false)} />
          <span>Lap timing, telemetry, team radio: from 2018 only</span>
        </li>
      </ul>
    );
  }
  const { tiRaceData, hasPitStops } = race;
  const datasets = [
    { label: "Lap timing", available: tiRaceData?.lapTiming },
    { label: "Telemetry", available: tiRaceData?.telemetry },
    { label: "Team radio", available: tiRaceData?.teamRadio },
    { label: "Pit stops", available: hasPitStops },
  ];
  const missing = datasets.filter((d) => d.available === false);
  const unknown = datasets.filter((d) => d.available == null);
  if (missing.length === 0 && unknown.length === 0) return null;

  return (
    <ul aria-label="Race data coverage" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
      {missing.length > 0 && (
        <li className="flex items-center gap-1.5">
          <DataOriginBadge origin={originOf(false)} />
          <span>{missing.map((d) => d.label).join(", ")}</span>
        </li>
      )}
      {unknown.length > 0 && (
        <li className="flex items-center gap-1.5">
          <DataOriginBadge origin={originOf(null)} />
          <span>{unknown.map((d) => d.label).join(", ")}</span>
        </li>
      )}
    </ul>
  );
}
