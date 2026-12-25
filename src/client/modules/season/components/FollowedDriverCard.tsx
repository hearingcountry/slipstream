import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Radio, Timer, X } from "@/components/ui/icons";
import { isResultVisible } from "@/lib/spoiler-free";
import { t, type MessageKey } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { SeasonOverviewResponse } from "@shared/types";
import { buildFollowedDriverCard, type FollowedMissingItem } from "../lib/followed-driver";
import { formatShortGpName } from "./season-helpers";

const MISSING_KEY: Record<FollowedMissingItem, MessageKey> = {
  radio: "follow.missing.radio",
  laps: "follow.missing.laps",
  teammate: "follow.missing.teammate",
  standing: "follow.missing.standing",
};

const linkClass =
  "inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-surface-raised px-3 text-xs font-semibold text-zinc-100 transition-colors hover:border-white/30 hover:text-white focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none";

function Fact({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="mt-0.5 truncate font-mono text-base font-bold tabular-nums text-white">{value}</dd>
      {detail && <dd className="truncate text-xs text-zinc-400">{detail}</dd>}
    </div>
  );
}

/**
 * The followed driver's latest race on the season page (E01). Results follow spoiler-free mode (P06).
 * Items the data does not have are left out and named in one line.
 */
export function FollowedDriverCard({ overview, year }: { overview: SeasonOverviewResponse; year: number }) {
  const driverId = useSlipstreamStore((s) => s.followedDriverId);
  const setFollowedDriverId = useSlipstreamStore((s) => s.setFollowedDriverId);
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const locale = useSlipstreamStore((s) => s.language);
  const [revealedRound, setRevealedRound] = useState<number | null>(null);
  if (!driverId) return null;

  const card = buildFollowedDriverCard(overview, driverId);
  const stop = (
    <button
      type="button"
      onClick={() => setFollowedDriverId(null)}
      aria-label={card ? t("follow.stopNamed", locale, { name: card.driverName }) : t("follow.stop", locale)}
      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
    >
      <X aria-hidden="true" className="size-3.5" />
      {t("follow.stop", locale)}
    </button>
  );

  if (!card) {
    return (
      <section aria-label={t("follow.title", locale)} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm">
        <p className="text-zinc-300">{t("follow.notInSeason", locale, { year })}</p>
        {stop}
      </section>
    );
  }

  const resultVisible = isResultVisible({ spoilerFree, revealedRound, round: card.round });
  const finishLabel = card.finishPosition != null ? `P${card.finishPosition}` : card.finishText;
  const race = `/${year}/race/${card.round}?session=Race`;
  const missing = card.missing.map((item) => t(MISSING_KEY[item], locale)).join(", ");

  return (
    <section aria-labelledby="followed-driver-title" className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-zinc-400">{t("follow.title", locale)}</p>
          <h2 id="followed-driver-title" className="flex min-w-0 items-center gap-2 font-display text-lg font-bold tracking-tight text-white">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: card.teamColor }} />
            <span className="truncate">{card.driverName}</span>
            <span className="shrink-0 font-mono text-xs font-semibold text-zinc-400">{card.driverCode}</span>
          </h2>
          <p className="truncate text-xs text-zinc-400">
            {t("follow.latestRace", locale, { round: card.round })} · {formatShortGpName(card.raceName)}
          </p>
        </div>
        {stop}
      </header>

      {resultVisible ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <Fact
            label={t("follow.finish", locale)}
            value={finishLabel}
            detail={card.gridPosition != null ? t("follow.start", locale, { grid: card.gridPosition }) : undefined}
          />
          <Fact
            label={t("follow.points", locale)}
            value={`+${card.pointsGained}`}
            detail={card.pointsTotal != null ? t("follow.pointsTotal", locale, { total: card.pointsTotal }) : undefined}
          />
          {card.championship && (
            <Fact
              label={t("follow.championship", locale)}
              value={`P${card.championship.position}`}
              detail={
                card.championship.placesGained == null
                  ? undefined
                  : card.championship.placesGained > 0
                    ? t("follow.placesUp", locale, { places: card.championship.placesGained })
                    : card.championship.placesGained < 0
                      ? t("follow.placesDown", locale, { places: -card.championship.placesGained })
                      : t("follow.placesSame", locale)
              }
            />
          )}
          {card.teammate && (
            <Fact
              label={t("follow.teammate", locale)}
              value={card.teammate.code}
              detail={`${card.teammate.finishPosition != null ? `P${card.teammate.finishPosition}` : card.teammate.finishText} · ${t("follow.teammatePoints", locale, { points: card.teammate.points })}`}
            />
          )}
        </dl>
      ) : (
        <div className="flex min-h-10 flex-wrap items-center gap-x-2 text-zinc-300">
          <span>{t("race.resultHidden", locale)} ·</span>
          <button
            type="button"
            onClick={() => setRevealedRound(card.round)}
            className="min-h-10 rounded-md px-1 font-semibold text-white underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
          >
            {t("race.reveal", locale)}
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link to={race} className={linkClass}>
          {t("follow.open", locale)}
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
        {card.hasRadio && (
          <Link to={`${race}&tab=radio-control`} className={linkClass}>
            <Radio aria-hidden="true" className="size-3.5" />
            {t("follow.radio", locale)}
          </Link>
        )}
        {card.hasLaps && (
          <Link to={`${race}&tab=pace&drivers=${card.driverCode}`} className={linkClass}>
            <Timer aria-hidden="true" className="size-3.5" />
            {t("follow.laps", locale)}
          </Link>
        )}
      </div>

      {missing && <p className="text-xs text-zinc-400">{t("follow.missing", locale, { items: missing })}</p>}
      <p className="text-xs text-zinc-400">{t("follow.localOnly", locale)}</p>
    </section>
  );
}
