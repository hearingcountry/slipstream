import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Play } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** Reads the `lap` query param: integer, clamped to 1..max; anything else is ignored. */
export function parseReplayLap(raw: string | null, max: number): number | null {
  if (raw == null || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || max < 1) return null;
  return Math.min(Math.max(n, 1), max);
}

/** Small "▶ Lap N" control that opens the Replay tab at that lap, keeping the other search params. */
export function ReplayLapLink({
  lap,
  children,
  className,
}: {
  lap: number;
  children?: ReactNode;
  className?: string;
}) {
  const locale = useSlipstreamStore((s) => s.language);
  const [searchParams] = useSearchParams();
  const next = new URLSearchParams(searchParams);
  next.set("tab", "replay");
  next.set("lap", String(lap));
  return (
    <Link
      to={{ search: `?${next.toString()}` }}
      aria-label={t("race.replayLap", locale, { n: lap })}
      title={t("race.replayLap", locale, { n: lap })}
      className={cn(
        "inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md border border-rose-400/25 bg-rose-500/[0.07] px-1.5 font-mono text-xs font-semibold tabular-nums text-rose-300 transition-colors",
        "hover:border-rose-400/50 hover:bg-rose-500/20 hover:text-rose-100",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400",
        className,
      )}
    >
      <Play className="h-3 w-3" aria-hidden />
      {children ?? `Lap ${lap}`}
    </Link>
  );
}
