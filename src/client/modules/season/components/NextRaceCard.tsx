import { Link } from "react-router";
import { Calendar, Clock } from "@/components/ui/icons";
import { downloadRaceIcs } from "@/lib/race-ics";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { SeasonOverviewResponse } from "@shared/types";

export function NextRaceCard({ overview }: { overview: SeasonOverviewResponse }) {
  const locale = useSlipstreamStore((s) => s.language);
  const nextRace = overview.races.find((r) => r.winnerDriverId == null);
  if (!nextRace) return null;

  const targetDate = new Date(
    nextRace.time
      ? `${nextRace.date}T${nextRace.time.length === 5 ? `${nextRace.time}:00` : nextRace.time}Z`
      : `${nextRace.date}T14:00:00Z`,
  );
  const diffMs = targetDate.getTime() - Date.now();
  const days = diffMs > 0 ? Math.floor(diffMs / 86_400_000) : 0;
  const hours = diffMs > 0 ? Math.floor((diffMs % 86_400_000) / 3_600_000) : 0;
  const localLabel = Number.isNaN(targetDate.getTime())
    ? nextRace.date
    : new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        ...(nextRace.time ? { hour: "2-digit", minute: "2-digit" } : {}),
      }).format(targetDate);

  return (
    <section
      aria-label={locale === "id" ? "Balapan berikutnya" : "Next race"}
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <div className="min-w-0 space-y-1">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-red-400">
          <Clock className="size-3.5" />
          {locale === "id" ? `Balapan berikutnya · Putaran ${nextRace.round}` : `Next race · Round ${nextRace.round}`}
          {diffMs > 0 && (
            <span className="rounded-full bg-red-500/15 px-2 py-0.5 font-mono text-[11px] text-red-300">
              {locale === "id" ? `${days}h ${hours}j lagi` : `in ${days}d ${hours}h`}
            </span>
          )}
        </p>
        <Link
          to={`/${overview.season.year}/race/${nextRace.round}`}
          className="block truncate font-display text-base font-bold text-white hover:underline"
        >
          {nextRace.shortName} · {nextRace.circuitName}
        </Link>
        <p className="text-xs text-zinc-400">{localLabel}</p>
      </div>

      <button
        type="button"
        onClick={() => downloadRaceIcs(nextRace)}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/15 bg-surface-raised px-3.5 text-xs font-semibold text-zinc-100 hover:bg-white/10"
      >
        <Calendar className="size-4 text-red-400" />
        {locale === "id" ? "Simpan ke Kalender (.ics)" : "Add to Calendar (.ics)"}
      </button>
    </section>
  );
}
