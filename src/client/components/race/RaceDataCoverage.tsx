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
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-zinc-300">Race data coverage</p>
      <ul className="flex flex-wrap gap-1.5">
        {datasets.map(({ label, available, indexed }) => {
          const Icon = available == null ? CircleHelp : available ? Check : Minus;
          const status = available == null
            ? "Unknown"
            : available
              ? indexed ? "Indexed" : "Available"
              : indexed ? "Not listed" : "No records";
          return (
            <li
              key={label}
              title={compact ? `${label}: ${status}` : undefined}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]",
                available
                  ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                  : "border-white/15 bg-white/5 text-zinc-300",
              )}
            >
              <Icon aria-hidden="true" className="size-3 shrink-0" />
              <span>{label}</span>
              <span className={compact ? "sr-only" : "opacity-85"}> · {status}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
