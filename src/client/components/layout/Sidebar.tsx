import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Activity,
  Building2,
  ChevronDown,
  Flag,
  GitCompareArrows,
  Globe2,
  PanelLeft,
  Search,
  Trophy,
  Users,
  type AppIconComponent,
} from "@/components/ui/icons";
import { SlipstreamMark } from "@/components/brand/SlipstreamMark";
import { ReuiSelect, type SelectOption } from "@/components/ui/select";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { RaceSummary } from "@shared/types";

interface FavouriteDriver {
  driverId: string;
  code: string;
  name: string;
  teamColor: string;
  points: number;
  position: number;
}

interface SidebarProps {
  year: number;
  round: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  seasonOptions: SelectOption[];
  onSeasonChange: (value: string) => void;
  races: RaceSummary[];
}

/** localStorage-backed boolean that survives private windows and SSR-less previews. */
function usePersistedFlag(key: string, initial: boolean): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(key);
      return stored == null ? initial : stored === "1";
    } catch {
      return initial;
    }
  });
  const update = (next: boolean) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, next ? "1" : "0");
    } catch {
      /* storage unavailable: the in-memory value still works */
    }
  };
  return [value, update];
}

const RACE_VIEWS: Array<{ tab: string | null; label: string }> = [
  { tab: null, label: "Strategy" },
  { tab: "simulator", label: "Simulator" },
  { tab: "replay", label: "Replay" },
  { tab: "pace", label: "Pace & gaps" },
  { tab: "overtakes-pits", label: "Overtakes & pits" },
  { tab: "speed-weather", label: "Speed & weather" },
  { tab: "results-feed", label: "Results & radio" },
];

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

function GroupHeader({
  label,
  open,
  onToggle,
  id,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  id: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={id}
      className="flex min-h-8 w-full items-center justify-between rounded-md px-2.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
    >
      <span>{label}</span>
      <ChevronDown
        aria-hidden="true"
        className={cn("size-3.5 transition-transform duration-200", !open && "-rotate-90")}
      />
    </button>
  );
}

/** Animated open/close wrapper: grid-rows trick keeps the height transition CSS-only. */
function Collapsible({ open, id, children }: { open: boolean; id: string; children: ReactNode }) {
  return (
    <div
      id={id}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden" inert={!open}>
        {children}
      </div>
    </div>
  );
}

export function Sidebar({
  year,
  round,
  collapsed,
  onToggleCollapsed,
  seasonOptions,
  onSeasonChange,
  races,
}: SidebarProps) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const path = location.pathname.replace(/\/+$/, "") || "/";

  const isTelemetry = path.includes("/telemetry");
  const isRace = path.includes("/race/") && !isTelemetry;
  const isSeason = path === `/${year}` || /^\/\d{4}$/.test(path);
  const isConstructors = path.startsWith("/constructors");
  const isCompare = path.startsWith("/compare");
  const isAtlas = path.startsWith("/atlas");
  const isDriver = path.startsWith("/drivers");

  const [exploreOpen, setExploreOpen] = usePersistedFlag("slipstream:nav:explore", true);
  const [titleOpen, setTitleOpen] = usePersistedFlag("slipstream:nav:title", true);
  const [raceOpen, setRaceOpen] = usePersistedFlag("slipstream:nav:race", true);

  const [favourites, setFavourites] = useState<FavouriteDriver[]>([]);
  useEffect(() => {
    let current = true;
    api
      .getSeasonOverview(year)
      .then((overview) => {
        if (!current) return;
        setFavourites(
          overview.driverStandingsFinal
            .slice()
            .sort((a, b) => a.position - b.position)
            .slice(0, 3)
            .map((row) => ({
              driverId: row.driverId,
              code: row.driverCode,
              name: row.driverName,
              teamColor: row.teamColor,
              points: row.points,
              position: row.position,
            })),
        );
      })
      .catch(() => {
        if (current) setFavourites([]);
      });
    return () => {
      current = false;
    };
  }, [year]);

  const latest = races
    .filter((race) => race.winnerDriverCode)
    .sort((a, b) => b.round - a.round)[0];

  const raceBase = `/${year}/race/${round}`;
  const activeRaceTab = params.get("tab");

  return (
    <aside
      aria-label="Sidebar"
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
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-pressed={collapsed}
          className="grid size-9 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white"
        >
          <PanelLeft aria-hidden="true" className="size-4" />
        </button>
      </div>

      {!collapsed && (
        <ReuiSelect
          ariaLabel="Select season"
          value={String(year)}
          onValueChange={onSeasonChange}
          options={seasonOptions}
          className="w-full"
        />
      )}

      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("slipstream:search"))}
        title={collapsed ? "Search" : undefined}
        aria-label="Search drivers, races and teams"
        className={cn(
          "flex min-h-10 items-center gap-2.5 rounded-lg border border-border bg-white/[0.03] px-2.5 text-sm text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white",
          collapsed && "justify-center px-0",
        )}
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        {!collapsed && (
          <>
            <span className="flex-1 text-left">Search</span>
            <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[11px] text-zinc-400">Ctrl K</kbd>
          </>
        )}
      </button>

      <nav aria-label="Main navigation" className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1 pb-2">
        <NavItem to={`/${year}`} label="Season" icon={Trophy} active={isSeason} collapsed={collapsed} end />
        <div className="relative">
          <NavItem
            to={`${raceBase}?session=Race`}
            label="Race weekend"
            icon={Flag}
            active={isRace}
            collapsed={collapsed}
          />
          {!collapsed && (
            <button
              type="button"
              aria-label={raceOpen ? "Hide race views" : "Show race views"}
              aria-expanded={raceOpen}
              aria-controls="nav-race-views"
              onClick={() => setRaceOpen(!raceOpen)}
              className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <ChevronDown
                aria-hidden="true"
                className={cn("size-3.5 transition-transform duration-200", !raceOpen && "-rotate-90")}
              />
            </button>
          )}
        </div>
        {!collapsed && (
          <Collapsible open={raceOpen && isRace} id="nav-race-views">
            <div className="ml-[18px] space-y-0.5 border-l border-border py-0.5 pl-2">
              {RACE_VIEWS.map(({ tab, label }) => {
                const active = isRace && (tab == null ? !activeRaceTab || activeRaceTab === "strategy" : activeRaceTab === tab);
                return (
                  <Link
                    key={label}
                    to={`${raceBase}?session=Race${tab ? `&tab=${tab}` : ""}`}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 items-center rounded-md px-2.5 text-[13px] transition-colors",
                      active ? "bg-white/[0.09] font-medium text-white" : "text-zinc-400 hover:bg-white/[0.07] hover:text-white",
                    )}
                  >
                    {label}
                  </Link>
                );
              })}
            </div>
          </Collapsible>
        )}
        <NavItem
          to={`${raceBase}/telemetry?session=Race`}
          label="Telemetry lab"
          icon={Activity}
          active={isTelemetry}
          collapsed={collapsed}
        />

        {!collapsed && favourites.length > 0 && (
          <div className="pt-3">
            <GroupHeader label="Title fight" open={titleOpen} onToggle={() => setTitleOpen(!titleOpen)} id="nav-title" />
            <Collapsible open={titleOpen} id="nav-title">
              <div className="space-y-0.5 pt-1">
                {favourites.map((driver) => (
                  <Link
                    key={driver.driverId}
                    to={`/drivers/${driver.driverId}`}
                    className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm text-zinc-300 transition-colors hover:bg-white/[0.07] hover:text-white"
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: driver.teamColor }} aria-hidden="true" />
                    <span className="font-medium">{driver.code}</span>
                    <span className="ml-auto font-mono text-xs tabular-nums text-zinc-400">{driver.points} pts</span>
                  </Link>
                ))}
              </div>
            </Collapsible>
          </div>
        )}
        {collapsed ? (
          <div className="space-y-1 pt-2">
            <NavItem to="/constructors" label="Constructors" icon={Building2} active={isConstructors} collapsed />
            <NavItem to="/compare" label="Era compare" icon={GitCompareArrows} active={isCompare} collapsed />
            <NavItem to={`/atlas?year=${year}`} label="World atlas" icon={Globe2} active={isAtlas} collapsed />
          </div>
        ) : (
          <div className="pt-3">
            <GroupHeader label="Explore" open={exploreOpen} onToggle={() => setExploreOpen(!exploreOpen)} id="nav-explore" />
            <Collapsible open={exploreOpen} id="nav-explore">
              <div className="space-y-1 pt-1">
                <NavItem to={`/constructors?year=${year}`} label="Constructors" icon={Building2} active={isConstructors} collapsed={false} />
                <NavItem to="/compare" label="Era compare" icon={GitCompareArrows} active={isCompare} collapsed={false} />
                <NavItem to={`/atlas?year=${year}`} label="World atlas" icon={Globe2} active={isAtlas} collapsed={false} />
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event("slipstream:search"))}
                  className={cn(itemBase, itemIdle, isDriver && itemActive)}
                >
                  <Users aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">Find a driver</span>
                </button>
              </div>
            </Collapsible>
          </div>
        )}

      </nav>

      {!collapsed && latest && (
        <Link
          to={`/${year}/race/${latest.round}?session=Race`}
          className="block rounded-xl border border-border bg-white/[0.03] p-3 transition-colors hover:bg-white/[0.07]"
        >
          <p className="text-xs text-zinc-400">Latest result · Round {latest.round}</p>
          <p className="mt-1 truncate text-sm font-semibold text-white">{latest.shortName}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-300">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: latest.winnerTeamColor ?? "#8b8b96" }}
              aria-hidden="true"
            />
            {latest.winnerDriverName ?? latest.winnerDriverCode} won
          </p>
        </Link>
      )}
    </aside>
  );
}
