import { useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flag,
  GitCompareArrows,
  Globe2,
  PanelLeft,
  Radio,
  Route,
  Trophy,
  Users,
  type AppIconComponent,
} from "@/components/ui/icons";
import { SlipstreamMark } from "@/components/brand/SlipstreamMark";
import { cn } from "@/lib/utils";
import { parseDriverFocus } from "@/hooks/useDriverFocus";
import { crossPageSearch } from "@/lib/cross-page-links";
import { hasLapData } from "@shared/f1-constants";
import { DEFAULT_RACE_VIEW, parseRaceView, raceViewsFor } from "@/lib/race-views";
import { useRoundReveal } from "@/store/useRoundReveal";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { t } from "@/lib/i18n";
import type { RaceSummary } from "@shared/types";

interface SidebarProps {
  year: number;
  round: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  races: RaceSummary[];
}

const itemBase =
  "group/nav relative flex min-h-10 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-[color,background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]";
const itemIdle = "text-zinc-400 hover:bg-white/[0.07] hover:text-white";
const itemActive = "bg-white/[0.09] text-white";

function NavItem({
  to,
  label,
  icon: Icon,
  active,
  collapsed,
  end,
}: {
  to: string;
  label: string;
  icon: AppIconComponent;
  active: boolean;
  collapsed: boolean;
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(itemBase, collapsed && "justify-center px-0", active ? itemActive : itemIdle)}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </NavLink>
  );
}

const stepClass = "grid size-8 shrink-0 place-items-center rounded-md transition-colors";

/** Round stepper: previous and next Grand Prix of the season, on the same view. */
function RoundStepper({ races, round, hrefFor }: { races: RaceSummary[]; round: number; hrefFor: (r: RaceSummary) => string }) {
  const locale = useSlipstreamStore((s) => s.language);
  const sorted = [...races].sort((a, b) => a.round - b.round);
  const i = sorted.findIndex((r) => r.round === round);
  if (i < 0) return null;
  const step = (target: RaceSummary | undefined, label: string, Icon: AppIconComponent) =>
    target ? (
      <Link to={hrefFor(target)} aria-label={`${label}: ${target.shortName}`} className={cn(stepClass, "text-zinc-300 hover:bg-white/[0.07] hover:text-white")}>
        <Icon aria-hidden="true" className="size-4" />
      </Link>
    ) : (
      <span role="img" aria-disabled="true" aria-label={label} className={cn(stepClass, "text-zinc-600")}>
        <Icon aria-hidden="true" className="size-4" />
      </span>
    );
  return (
    <div className="flex items-center justify-between gap-1">
      {step(sorted[i - 1], t("nav.prevRound", locale), ChevronLeft)}
      <p className="min-w-0 truncate text-xs font-medium text-zinc-200" aria-live="polite">
        R{round} · {sorted[i].shortName.replace(/ Grand Prix$/i, "")}
      </p>
      {step(sorted[i + 1], t("nav.nextRound", locale), ChevronRight)}
    </div>
  );
}

/** A section of the nav list that folds, remembers it, and opens by itself when it holds the current page. */
function NavGroup({ id, label, active, children }: { id: string; label: string; active: boolean; children: ReactNode }) {
  const key = `slipstream:nav:${id}`;
  const [folded, setFolded] = useState(() => {
    try { return window.localStorage.getItem(key) === "0"; } catch { return false; }
  });
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (active) setFolded(false);
  }
  const toggle = () => {
    setFolded(!folded);
    try { window.localStorage.setItem(key, folded ? "1" : "0"); } catch { /* storage unavailable */ }
  };
  return (
    <div className="pt-3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!folded}
        aria-controls={`nav-${id}`}
        className="flex min-h-8 w-full items-center justify-between rounded-md px-2.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
      >
        {label}
        <ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform duration-200", folded && "-rotate-90")} />
      </button>
      {/* The grid-rows trick animates to the content's own height */}
      <div
        id={`nav-${id}`}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
          folded ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
        )}
      >
        <div className="min-h-0 overflow-hidden" inert={folded}>
          <div className="space-y-1 pt-1">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({
  year,
  round,
  collapsed,
  onToggleCollapsed,
  races,
}: SidebarProps) {
  const location = useLocation();
  const selectedSession = useSlipstreamStore((s) => s.selectedSession);
  const locale = useSlipstreamStore((s) => s.language);
  const path = location.pathname.replace(/\/+$/, "") || "/";

  const isTelemetry = path.includes("/telemetry");
  const is3d = path.endsWith("/3d") || path === "/night-flight";
  const isRace = path.includes("/race/") && !isTelemetry && !is3d;
  const isSeason = path === `/${year}` || /^\/\d{4}$/.test(path);
  const isConstructors = path.startsWith("/constructors");
  const isCompare = path.startsWith("/compare");
  const isAtlas = path.startsWith("/atlas");
  const isDriver = path.startsWith("/drivers");
  const isRadio = path === "/radio";

  const latest = races
    .filter((race) => race.winnerDriverCode)
    .sort((a, b) => b.round - a.round)[0];
  const { visible: winnerVisible } = useRoundReveal(year, latest?.round ?? 0);

  const raceBase = `/${year}/race/${round}`;
  const query = new URLSearchParams(location.search);
  const session = query.get("session") || selectedSession;
  const activeView = parseRaceView(query.get("tab"), year);
  // The shared driver focus rides along when switching views.
  const drivers = parseDriverFocus(query.get("drivers")).join(",");
  const driversParam = drivers ? `&drivers=${drivers}` : "";
  // The stepper keeps the page the reader is on: its view and session on the race page, the route suffix elsewhere.
  const suffix = isTelemetry ? "/telemetry" : is3d ? "/3d" : "";
  const stepSearch = isRace ? location.search : is3d ? "" : `?session=${encodeURIComponent(session)}`;
  const raceItems = (
    <>
      {!collapsed && races.length > 0 && (
        <RoundStepper races={races} round={round} hrefFor={(r) => `/${year}/race/${r.round}${suffix}${stepSearch}`} />
      )}
      <NavItem to={`${raceBase}${crossPageSearch(query, "race", session)}`} label={t("nav.raceWeekend", locale)} icon={Flag} active={isRace} collapsed={collapsed} />
      {!collapsed && isRace && (
        <ul aria-label={t("nav.raceViews", locale)} className="ml-4 space-y-0.5 border-l border-white/[0.08] pl-2">
          {raceViewsFor(year).map(({ id, label: labelKey, icon: Icon, color }) => {
            const active = id === activeView;
            return (
              <li key={id}>
                <Link
                  to={`${raceBase}?session=${encodeURIComponent(session)}${id === DEFAULT_RACE_VIEW ? "" : `&tab=${id}`}${driversParam}`}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex min-h-8 items-center gap-2 rounded-md px-2 text-[13px] transition-colors", active ? itemActive : itemIdle)}
                >
                  <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", active && color)} />
                  <span className="truncate">{t(labelKey, locale)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {hasLapData(year) ? (
        <>
          <NavItem to={`${raceBase}/telemetry${crossPageSearch(query, "telemetry", session)}`} label={t("race.telemetryLab", locale)} icon={Activity} active={isTelemetry} collapsed={collapsed} />
          <NavItem to={`${raceBase}/3d`} label={t("race.circuit3d", locale)} icon={Route} active={is3d} collapsed={collapsed} />
        </>
      ) : (
        !collapsed && <p className="px-2.5 py-1 text-xs text-zinc-500">{t("nav.startsIn2018", locale)}</p>
      )}
    </>
  );
  const exploreItems = (
    <>
      <NavItem to={`/constructors?year=${year}`} label={t("nav.constructors", locale)} icon={Building2} active={isConstructors} collapsed={collapsed} />
      <NavItem to="/compare" label={t("nav.compare", locale)} icon={GitCompareArrows} active={isCompare} collapsed={collapsed} />
      <NavItem to={`/atlas?year=${year}`} label={t("nav.atlas", locale)} icon={Globe2} active={isAtlas} collapsed={collapsed} />
      <NavItem to="/radio" label={t("nav.radio", locale)} icon={Radio} active={isRadio} collapsed={collapsed} />
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("slipstream:search"))}
        title={collapsed ? t("nav.findDriver", locale) : undefined}
        aria-label={collapsed ? t("nav.findDriver", locale) : undefined}
        className={cn(itemBase, collapsed && "justify-center px-0", isDriver ? itemActive : itemIdle)}
      >
        <Users aria-hidden="true" className="size-4 shrink-0" />
        {!collapsed && <span className="truncate">{t("nav.findDriver", locale)}</span>}
      </button>
    </>
  );

  return (
    <aside
      aria-label={t("nav.sidebar", locale)}
      className="sticky top-0 hidden h-dvh flex-col gap-3 border-r border-border bg-[#141415] px-2.5 py-4 lg:flex"
    >
      <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between px-1")}>
        {!collapsed && (
          <Link to={`/${year}`} className="flex min-w-0 items-center gap-2.5 rounded-md">
            <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-primary text-white">
              <SlipstreamMark className="size-[22px]" title="Slipstream" />
            </span>
            <span className="font-display text-sm font-bold tracking-[-0.02em] text-white">Slipstream</span>
          </Link>
        )}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? t("nav.expand", locale) : t("nav.collapse", locale)}
          aria-pressed={collapsed}
          className="grid size-9 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white"
        >
          <PanelLeft aria-hidden="true" className="size-4" />
        </button>
      </div>

      <nav aria-label={t("nav.main", locale)} className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1 pb-2">
        <NavItem to={`/${year}`} label={t("nav.season", locale)} icon={Trophy} active={isSeason} collapsed={collapsed} end />
        {collapsed ? (
          <>
            {raceItems}
            <div className="my-3 border-t border-border" />
            {exploreItems}
          </>
        ) : (
          <>
            <NavGroup id="race" label={t("nav.race", locale)} active={isRace || isTelemetry || is3d}>{raceItems}</NavGroup>
            <NavGroup id="explore" label={t("nav.explore", locale)} active={isConstructors || isCompare || isAtlas || isDriver || isRadio}>{exploreItems}</NavGroup>
          </>
        )}
      </nav>

      {!collapsed && latest && (
        <Link
          to={`/${year}/race/${latest.round}${crossPageSearch(query, "race", session)}`}
          className="block rounded-xl border border-border bg-white/[0.03] p-3 transition-colors hover:bg-white/[0.07]"
        >
          <p className="text-xs text-zinc-400">{t("nav.latestResult", locale, { round: latest.round })}</p>
          <p className="mt-1 truncate text-sm font-semibold text-white">{latest.shortName}</p>
          {/* The winner is a result: spoiler-free mode (P06) hides it, which also keeps the E07 guess honest. */}
          {winnerVisible && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-300">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: latest.winnerTeamColor ?? "#8b8b96" }}
                aria-hidden="true"
              />
              {t("nav.won", locale, { name: latest.winnerDriverName ?? latest.winnerDriverCode ?? "" })}
            </p>
          )}
        </Link>
      )}
    </aside>
  );
}
