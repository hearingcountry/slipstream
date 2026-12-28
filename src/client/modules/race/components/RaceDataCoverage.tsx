import { hasLapData } from "@shared/f1-constants";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { RaceSummary } from "@shared/types";
import { DataOriginBadge, originOf } from "@/components/ui/data-origin-badge";

interface RaceDataCoverageProps {
  race: RaceSummary;
  /** Kept for SeasonCalendarGrid; the line is already compact. */
  compact?: boolean;
}

/** Quiet by default: renders only when a dataset is missing or unknown. */
export function RaceDataCoverage({ race }: RaceDataCoverageProps) {
  const locale = useSlipstreamStore((s) => s.language);
  if (!hasLapData(race.seasonYear)) {
    return (
      <ul aria-label="Race data coverage" className="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
        <li className="flex items-center gap-1.5">
          <DataOriginBadge origin={originOf(false)} />
          <span>{t("race.coverage.from2018", locale)}</span>
        </li>
      </ul>
    );
  }
  const { tiRaceData, hasPitStops } = race;
  const datasets = [
    { label: t("race.coverage.lapTiming", locale), available: tiRaceData?.lapTiming },
    { label: t("race.coverage.telemetry", locale), available: tiRaceData?.telemetry },
    { label: t("race.coverage.teamRadio", locale), available: tiRaceData?.teamRadio },
    { label: t("race.coverage.pitStops", locale), available: hasPitStops },
  ];
  const missing = datasets.filter((d) => d.available === false);
  const unknown = datasets.filter((d) => d.available == null);
  if (missing.length === 0 && unknown.length === 0) return null;

  return (
    <ul aria-label="Race data coverage" className="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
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
