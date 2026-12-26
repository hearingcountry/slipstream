import { useId, useState } from "react";
import { Link } from "react-router";
import { ArrowDown, ArrowRight, ArrowUp, RotateCcw, SlidersHorizontal } from "@/components/ui/icons";
import { DataOriginBadge, type DataOrigin } from "@/components/ui/data-origin-badge";
import { isResultVisible } from "@/lib/spoiler-free";
import { t, type MessageKey } from "@/lib/i18n";
import {
  HOME_SHORTCUTS,
  homeShortcutLinks,
  isDefaultHomeLayout,
  moveHomeBlock,
  sanitizeHomeLayout,
  toggleHomeShortcut,
  type HomeBlockId,
} from "@/lib/personal-home";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { SeasonOverviewResponse } from "@shared/types";
import { FollowedDriverCard } from "./FollowedDriverCard";
import { formatShortGpName } from "./season-helpers";

const cardClass = "space-y-3 rounded-xl border border-border bg-card p-4 text-sm";
const buttonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-surface-raised px-3 text-xs font-semibold text-zinc-100 transition-colors hover:border-white/30 hover:text-white focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40";

function Origins({ origins, locale }: { origins: DataOrigin[]; locale: "en" | "id" }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
      <span>{t("home.origin.label", locale)}</span>
      {origins.map((origin) => <DataOriginBadge key={origin} origin={origin} />)}
    </div>
  );
}

/** First visit: nobody followed yet. Picking a driver here is the same E01 preference the driver page sets. */
function FavoriteEmpty({ overview }: { overview: SeasonOverviewResponse }) {
  const locale = useSlipstreamStore((s) => s.language);
  const setFollowedDriverId = useSlipstreamStore((s) => s.setFollowedDriverId);
  const id = useId();
  const drivers = overview.resultsMatrix
    .filter((d) => Object.keys(d.rounds).length > 0)
    .sort((a, b) => a.driverName.localeCompare(b.driverName));
  return (
    <section aria-labelledby={`${id}-title`} className={cardClass}>
      <div>
        <h3 id={`${id}-title`} className="font-display text-base font-bold tracking-tight text-white">{t("home.favorite.emptyTitle", locale)}</h3>
        <p className="text-xs text-zinc-400">{t("home.favorite.emptyHint", locale)}</p>
      </div>
      {drivers.length > 0 && (
        <div className="grid gap-1">
          <label htmlFor={`${id}-pick`} className="text-xs text-zinc-400">{t("home.favorite.pick", locale)}</label>
          <select
            id={`${id}-pick`}
            value=""
            onChange={(e) => e.target.value && setFollowedDriverId(e.target.value)}
            className="min-h-11 rounded-lg border border-white/15 bg-surface-raised px-3 text-sm text-zinc-100 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:max-w-xs"
          >
            <option value="">{t("home.favorite.choose", locale)}</option>
            {drivers.map((d) => <option key={d.driverId} value={d.driverId}>{d.driverName}</option>)}
          </select>
        </div>
      )}
    </section>
  );
}

/** Latest finished race of the season. The winner follows spoiler-free mode (P06). */
function LatestRace({ overview, year }: { overview: SeasonOverviewResponse; year: number }) {
  const locale = useSlipstreamStore((s) => s.language);
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const [revealedRound, setRevealedRound] = useState<number | null>(null);
  const id = useId();
  const race = overview.races.filter((r) => r.winnerDriverId != null).at(-1);

  if (!race) {
    return (
      <section aria-labelledby={`${id}-title`} className={cardClass}>
        <h3 id={`${id}-title`} className="text-xs font-normal text-zinc-400">{t("home.block.latest", locale)}</h3>
        <p className="text-zinc-300">{t("home.latest.none", locale, { year })}</p>
        <Origins origins={["unavailable"]} locale={locale} />
      </section>
    );
  }
  const visible = isResultVisible({ spoilerFree, revealedRound, round: race.round });
  return (
    <section aria-labelledby={`${id}-title`} className={cardClass}>
      <div className="min-w-0">
        <h3 id={`${id}-title`} className="text-xs font-normal text-zinc-400">{t("home.block.latest", locale)} · R{race.round}</h3>
        <p className="truncate font-display text-lg font-bold tracking-tight text-white">{formatShortGpName(race.shortName)}</p>
      </div>
      {visible ? (
        race.winnerDriverName && <p className="truncate text-zinc-300">{t("race.wonBy", locale)}: <span className="font-semibold text-white">{race.winnerDriverName}</span></p>
      ) : (
        <div className="flex min-h-11 flex-wrap items-center gap-x-2 text-zinc-300">
          <span>{t("race.resultHidden", locale)} ·</span>
          <button
            type="button"
            onClick={() => setRevealedRound(race.round)}
            className="min-h-11 rounded-md px-1 font-semibold text-white underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
          >
            {t("race.reveal", locale)}
          </button>
        </div>
      )}
      <Link to={`/${year}/race/${race.round}?session=Race`} className={cn(buttonClass, "w-fit")}>
        {t("home.latest.open", locale)}
        <ArrowRight aria-hidden="true" className="size-3.5" />
      </Link>
      <Origins origins={["official"]} locale={locale} />
    </section>
  );
}

/**
 * Personal home on the season page (E06). Summaries, in the order the reader chose, built on the
 * followed driver (E01). Order and shortcuts live on this device only; Reset returns to the default.
 */
export function PersonalHome({ overview, year }: { overview: SeasonOverviewResponse; year: number }) {
  const locale = useSlipstreamStore((s) => s.language);
  const storedLayout = useSlipstreamStore((s) => s.homeLayout);
  const setHomeLayout = useSlipstreamStore((s) => s.setHomeLayout);
  const resetHomeLayout = useSlipstreamStore((s) => s.resetHomeLayout);
  const followedDriverId = useSlipstreamStore((s) => s.followedDriverId);
  const [editing, setEditing] = useState(false);
  const id = useId();
  const layout = sanitizeHomeLayout(storedLayout);
  const latestRound = overview.races.filter((r) => r.winnerDriverId != null).at(-1)?.round ?? null;
  const blockName = (block: HomeBlockId) => t(`home.block.${block}` as MessageKey, locale);

  const renderBlock = (block: HomeBlockId) => {
    if (block === "favorite") {
      if (!followedDriverId) return <FavoriteEmpty overview={overview} />;
      return (
        <div className="space-y-2">
          <FollowedDriverCard overview={overview} year={year} />
          <Origins origins={["official", "calculated"]} locale={locale} />
        </div>
      );
    }
    if (block === "latest") return <LatestRace overview={overview} year={year} />;
    const links = homeShortcutLinks(layout, year, latestRound);
    return (
      <section aria-label={blockName("shortcuts")} className={cardClass}>
        <h3 className="text-xs font-normal text-zinc-400">{blockName("shortcuts")}</h3>
        {links.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {links.map((l) => (
              <li key={l.id}>
                <Link to={l.to} className={buttonClass}>{t(`home.shortcut.${l.id}` as MessageKey, locale)}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-zinc-300">{t("home.shortcuts.none", locale)}</p>
        )}
      </section>
    );
  };

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="font-display text-base font-bold tracking-tight text-white">{t("home.title", locale)}</h2>
        <button type="button" aria-expanded={editing} aria-controls={`${id}-editor`} onClick={() => setEditing((v) => !v)} className={buttonClass}>
          <SlidersHorizontal aria-hidden="true" className="size-3.5" />
          {t(editing ? "home.done" : "home.customize", locale)}
        </button>
      </div>

      {editing && (
        <div id={`${id}-editor`} className={cardClass}>
          <div className="grid gap-1">
            <h3 className="text-xs font-normal text-zinc-400">{t("home.order", locale)}</h3>
            <ol className="grid gap-2">
              {layout.order.map((block, i) => (
                <li key={block} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-semibold text-white">{blockName(block)}</span>
                  <span className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={i === 0}
                      aria-label={t("home.moveUp", locale, { name: blockName(block) })}
                      onClick={() => setHomeLayout(moveHomeBlock(layout, block, -1))}
                      className={buttonClass}
                    >
                      <ArrowUp aria-hidden="true" className="size-4" />
                    </button>
                    <button
                      type="button"
                      disabled={i === layout.order.length - 1}
                      aria-label={t("home.moveDown", locale, { name: blockName(block) })}
                      onClick={() => setHomeLayout(moveHomeBlock(layout, block, 1))}
                      className={buttonClass}
                    >
                      <ArrowDown aria-hidden="true" className="size-4" />
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className="grid gap-2">
            <h3 className="text-xs font-normal text-zinc-400">{t("home.shortcutsPick", locale)}</h3>
            <ul className="flex flex-wrap gap-2">
              {HOME_SHORTCUTS.map((s) => {
                const on = layout.shortcuts.includes(s);
                return (
                  <li key={s}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setHomeLayout(toggleHomeShortcut(layout, s))}
                      className={cn(buttonClass, on && "border-emerald-400/40 bg-emerald-400/10 text-emerald-200")}
                    >
                      {t(`home.shortcut.${s}` as MessageKey, locale)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" disabled={isDefaultHomeLayout(layout)} onClick={resetHomeLayout} className={buttonClass}>
              <RotateCcw aria-hidden="true" className="size-3.5" />
              {t("home.reset", locale)}
            </button>
            <p className="text-xs text-zinc-400">{t("home.resetHint", locale)}</p>
          </div>
          <p className="text-xs text-zinc-400">{t("home.localOnly", locale)}</p>
        </div>
      )}

      {layout.order.map((block) => <div key={block}>{renderBlock(block)}</div>)}
    </section>
  );
}
