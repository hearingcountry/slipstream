import { Link, NavLink, useLocation } from "react-router";
import {
  Activity,
  Building2,
  Flag,
  GitCompareArrows,
  Globe2,
  PanelLeft,
  Route,
  Trophy,
  Users,
  type AppIconComponent,
} from "@/components/ui/icons";
import { SlipstreamMark } from "@/components/brand/SlipstreamMark";
import { cn } from "@/lib/utils";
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

export function Sidebar({
  year,
  round,
  collapsed,
  onToggleCollapsed,
  races,
}: SidebarProps) {
  const location = useLocation();
  const path = location.pathname.replace(/\/+$/, "") || "/";

  const isTelemetry = path.includes("/telemetry");
  const isRace = path.includes("/race/") && !isTelemetry;
  const isSeason = path === `/${year}` || /^\/\d{4}$/.test(path);
  const isConstructors = path.startsWith("/constructors");
  const isCompare = path.startsWith("/compare");
  const isAtlas = path.startsWith("/atlas");
  const isDriver = path.startsWith("/drivers");

  const latest = races
    .filter((race) => race.winnerDriverCode)
    .sort((a, b) => b.round - a.round)[0];

  const raceBase = `/${year}/race/${round}`;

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

      <nav aria-label="Main navigation" className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1 pb-2">
        <NavItem to={`/${year}`} label="Season" icon={Trophy} active={isSeason} collapsed={collapsed} end />
        <NavItem to={`${raceBase}?session=Race`} label="Race weekend" icon={Flag} active={isRace} collapsed={collapsed} />
        <NavItem
          to={`${raceBase}/telemetry?session=Race`}
          label="Telemetry lab"
          icon={Activity}
          active={isTelemetry}
          collapsed={collapsed}
        />
        <NavItem to={`${raceBase}/3d`} label="3D circuit" icon={Route} active={false} collapsed={collapsed} />

        <div className="my-3 border-t border-border" />
        <NavItem to={`/constructors?year=${year}`} label="Constructors" icon={Building2} active={isConstructors} collapsed={collapsed} />
        <NavItem to="/compare" label="Era compare" icon={GitCompareArrows} active={isCompare} collapsed={collapsed} />
        <NavItem to={`/atlas?year=${year}`} label="World atlas" icon={Globe2} active={isAtlas} collapsed={collapsed} />
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("slipstream:search"))}
          title={collapsed ? "Find a driver" : undefined}
          aria-label={collapsed ? "Find a driver" : undefined}
          className={cn(itemBase, collapsed && "justify-center px-0", isDriver ? itemActive : itemIdle)}
        >
          <Users aria-hidden="true" className="size-4 shrink-0" />
          {!collapsed && <span className="truncate">Find a driver</span>}
        </button>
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
