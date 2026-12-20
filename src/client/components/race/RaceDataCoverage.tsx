import { Check, CircleHelp, Minus } from "@/components/ui/icons";
import type { RaceSummary } from "@shared/types";
import { cn } from "@/lib/utils";

interface RaceDataCoverageProps {
  race: RaceSummary;
  compact?: boolean;
}

export function RaceDataCoverage({ race, compact = false }: RaceDataCoverageProps) {
  const { tiRaceData, hasPitStops } = race;
  const datasets = [
    { label: "Lap timing", available: tiRaceData?.lapTiming, indexed: true },
    { label: "Telemetry", available: tiRaceData?.telemetry, indexed: true },
    { label: "Team radio", available: tiRaceData?.teamRadio, indexed: true },
    { label: "Pit stops", available: hasPitStops, indexed: false },
  ];

  return (
    <ul aria-label="Race data coverage" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
      <li className="text-zinc-300">Data available</li>
      {datasets.map(({ label, available, indexed }) => {
        const Icon = available == null ? CircleHelp : available ? Check : Minus;
        const status = available == null
          ? "Unknown"
          : available
            ? indexed ? "Indexed" : "Available"
            : indexed ? "Not listed" : "No records";
        return (
          <li key={label} title={`${label}: ${status}`} className="inline-flex items-center gap-1.5">
            <Icon
              aria-hidden="true"
              className={cn("size-3.5 shrink-0", available ? "text-emerald-400" : "text-zinc-500")}
            />
            <span className={available ? "text-zinc-200" : undefined}>{label}</span>
            <span className="sr-only">: {status}</span>
          </li>
        );
      })}
    </ul>
  );
}
