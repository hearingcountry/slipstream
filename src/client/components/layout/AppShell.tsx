import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import {
  Activity,
  Flag,
  GitCompareArrows,
  Globe2,
  Trophy,
  Building2,
  Radio,
  Users,
  Menu,
  Calendar,
  Wrench,
  Play,
  Timer,
  Layers,
  SlidersHorizontal,
  ArrowRightLeft,
  type AppIconComponent,
} from "@/components/ui/icons";
import { SlipstreamMark } from "@/components/brand/SlipstreamMark";
import type { RaceSummary, SeasonSummary } from "@shared/types";
import { api } from "@/lib/api";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { GlobalSearch } from "@/components/layout/GlobalSearch";
import { ReuiSelect } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface AppShellProps {
  children: React.ReactNode;
}

interface NavigationItem {
  to: string;
  label: string;
  icon: AppIconComponent;
  end: boolean;
}

function Navigation({ items, className, year, round, onNavigate }: { items: NavigationItem[]; className: string; year: number; round: number; onNavigate?: () => void }) {
  const location = useLocation();
  const prefetch = (to: string) => {
    if (to.includes("/race/")) {
      void import("@/pages/RaceExplorerPage").catch(() => {});
      void api.getRaceDetail(year, round).catch(() => {});
      if (to.includes("/telemetry")) void import("@/pages/TelemetryLabPage").catch(() => {});
    } else if (to.startsWith("/atlas")) {
      void import("@/pages/WorldAtlasPage").catch(() => {});
      void api.getWorldAtlas(year).catch(() => {});
    } else if (to.startsWith("/constructors")) {
      void import("@/pages/ConstructorPage").catch(() => {});
      void api.getSeasonOverview(year).catch(() => {});
    } else if (to.startsWith("/compare")) {
      void import("@/pages/ComparePage").catch(() => {});
    } else {
      void import("@/pages/SeasonOverviewPage").catch(() => {});
      void api.getSeasonOverview(year).catch(() => {});
    }
  };

  const currentParams = new URLSearchParams(location.search);

  /**
   * A navigation target is active when the path matches and every query key it
   * declares also matches the live URL. Targets that declare no query key stay
   * active only while the URL carries no competing tab/session selection, so a
   * shortcut such as "Race Weekend" does not light up while a sub-tab is open.
   */
  const isTargetActive = (to: string): boolean => {
    const [path, query = ""] = to.split("?");
    const targetParams = new URLSearchParams(query);
    if (location.pathname !== path) return false;

    if (targetParams.has("tab")) {
      return currentParams.get("tab") === targetParams.get("tab");
    }

    const activeTab = currentParams.get("tab");
    if (activeTab) {
      // Season-level tabs live on the season route; race-level tabs on the race route.
      const tabOwner = targetParams.get("session") != null ? "race" : "season";
      const currentOwner = location.pathname.includes("/race/") ? "race" : "season";
      return tabOwner === currentOwner && targetParams.get("session") != null
        ? currentParams.get("session") === targetParams.get("session")
        : false;
    }

    return true;
  };

  return (
    <nav aria-label="Main navigation" className={className}>
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={label}
          to={to}
          end={end}
          onClick={onNavigate}
          onMouseEnter={() => prefetch(to)}
          onFocus={() => prefetch(to)}
          className={cn(
            "group/nav relative flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md border px-1 text-center text-xs leading-tight font-semibold sm:px-2.5 lg:min-h-10 lg:justify-start lg:gap-2.5 lg:px-3 lg:text-left lg:text-sm",
            "transition-[color,background-color,border-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
            "active:scale-[0.98]",
            isTargetActive(to)
              ? "border-white/12 bg-accent text-white"
              : "border-transparent text-muted-foreground hover:bg-white/10 hover:text-white",
          )}
        >
          <Icon aria-hidden="true" className="hidden size-3.5 shrink-0 min-[380px]:block" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function AppShell({ children }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const mobileMenu = useRef<HTMLDialogElement>(null);
  const { selectedSeason, selectedRound, setSeason, setRound } = useSlipstreamStore();

  const [seasons, setSeasons] = useState<SeasonSummary[]>([]);
  const [races, setRaces] = useState<RaceSummary[]>([]);

  const cleanPath = location.pathname.replace(/\/+$/, "") || "/";

  useEffect(() => {
    api
      .getSeasons()
      .then((res) => setSeasons(res.seasons))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let current = true;
    setRaces([]);
    api
      .getSeasonRaces(selectedSeason, false)
      .then((res) => {
        if (current) setRaces(res.races);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [selectedSeason]);

  const seasonOptions =
    seasons.length > 0
      ? seasons.map((s) => ({
          value: String(s.year),
          label: `${s.year} Season`,
          sublabel: `${s.totalRounds}R`,
        }))
      : [{ value: String(selectedSeason), label: `${selectedSeason} Season` }];

  const raceOptions = races.map((r) => ({
    value: String(r.round),
    label: `R${String(r.round).padStart(2, "0")} · ${r.shortName.replace(/ Grand Prix$/i, "")}`,
    sublabel: r.date.slice(5),
    dotColor: r.winnerTeamColor ?? undefined,
  }));

  const isTelemetryRoute = location.pathname.includes("/telemetry");
  const isRaceRoute = location.pathname.includes("/race/");
  const isAtlasRoute = location.pathname.startsWith("/atlas");
  const isCompareRoute = cleanPath === "/compare" || cleanPath.startsWith("/compare/");
  const isDriverRoute = cleanPath === "/drivers" || cleanPath.startsWith("/drivers/");
  const isConstructorRoute = cleanPath === "/constructors" || cleanPath.startsWith("/constructors/");
  const showSeasonSelector = !isCompareRoute && !isDriverRoute && !isConstructorRoute;

  const handleSeasonChange = (val: string) => {
    const nextYear = Number(val);
    setSeason(nextYear);
    if (isTelemetryRoute) {
      navigate(`/${nextYear}/race/1/telemetry`);
    } else if (isRaceRoute) {
      navigate(`/${nextYear}/race/1`);
    } else if (isAtlasRoute) {
      navigate(`/atlas?year=${nextYear}`);
    } else {
      navigate(`/${nextYear}`);
    }
  };

  const handleRoundChange = (val: string) => {
    const nextRound = Number(val);
    setRound(nextRound);
    if (isTelemetryRoute) {
      navigate(`/${selectedSeason}/race/${nextRound}/telemetry`);
    } else {
      navigate(`/${selectedSeason}/race/${nextRound}`);
    }
  };

  const navItems = [
    {
      to: `/${selectedSeason}`,
      label: "Season",
      icon: Trophy,
      end: true,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}?session=Race`,
      label: "Race Weekend",
      icon: Flag,
      end: true,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}/telemetry?session=Race`,
      label: "Telemetry Lab",
      icon: Activity,
      end: false,
    },
    {
      to: `/constructors?year=${selectedSeason}`,
      label: "Constructors",
      icon: Building2,
      end: false,
    },
    {
      to: `/${selectedSeason}?tab=pitstops`,
      label: "Season Pit Stops",
      icon: Wrench,
      end: false,
    },
    {
      to: `/${selectedSeason}?tab=calendar`,
      label: "Calendar",
      icon: Calendar,
      end: false,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}?session=Race&tab=strategy`,
      label: "Tyre Strategy",
      icon: Layers,
      end: false,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}?session=Race&tab=simulator`,
      label: "Strategy Simulator",
      icon: SlidersHorizontal,
      end: false,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}?session=Race&tab=replay`,
      label: "Race Replay",
      icon: Play,
      end: false,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}?session=Race&tab=pace`,
      label: "Race Pace",
      icon: Timer,
      end: false,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}?session=Race&tab=overtakes-pits`,
      label: "Overtakes & Pit Stops",
      icon: ArrowRightLeft,
      end: false,
    },
    {
      to: `/${selectedSeason}/race/${selectedRound}?session=Race&tab=results-feed`,
      label: "Radio & Results",
      icon: Radio,
      end: false,
    },
    {
      to: "/compare",
      label: "Era Compare",
      icon: GitCompareArrows,
      end: false,
    },
    {
      to: `/atlas?year=${selectedSeason}`,
      label: "World Atlas",
      icon: Globe2,
      end: false,
    },
  ];

  const activeSection = isTelemetryRoute ? "Telemetry Lab"
    : isRaceRoute ? "Race Weekend"
    : isAtlasRoute ? "World Atlas"
    : isCompareRoute ? "Era Compare"
    : isDriverRoute ? "Driver Dossier"
    : isConstructorRoute ? "Constructors"
    : "Season Overview";

  const brand = (
    <Link
      to={`/${selectedSeason}`}
      className="group/brand flex w-fit items-center gap-2.5 rounded-md"
    >
      <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-primary text-white shadow-[0_1px_0_rgba(255,255,255,0.18)_inset] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/brand:scale-[1.06]">
        <SlipstreamMark className="size-[22px]" title="Slipstream" />
      </span>
      <span className="font-display text-sm font-bold tracking-[-0.02em] text-white">
        Slipstream
      </span>
    </Link>
  );

  return (
    <div className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[208px_minmax(0,1fr)] xl:grid-cols-[228px_minmax(0,1fr)]">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-card focus:p-3">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-5 border-r border-border bg-[#141415] px-3 py-5 lg:flex xl:px-4">
        <div className="px-2">{brand}</div>
        <div className="min-h-0 overflow-y-auto">
          <p className="px-3 pb-2 text-xs font-medium text-muted-foreground">Championship</p>
          <Navigation items={navItems.slice(0, 3)} year={selectedSeason} round={selectedRound} className="grid gap-1" />
          <div className="ml-4 border-l border-border pl-2">
            <Navigation items={navItems.slice(3, 6)} year={selectedSeason} round={selectedRound} className="grid gap-1" />
          </div>
          <p className="px-3 pb-2 pt-5 text-xs font-medium text-muted-foreground">Race weekend</p>
          <div className="ml-4 border-l border-border pl-2">
            <Navigation items={navItems.slice(6, 12)} year={selectedSeason} round={selectedRound} className="grid gap-1" />
          </div>
          <p className="px-3 pb-2 pt-5 text-xs font-medium text-muted-foreground">Explore</p>
          <Navigation items={navItems.slice(12)} year={selectedSeason} round={selectedRound} className="grid gap-1" />
          <button type="button" onClick={() => window.dispatchEvent(new Event("slipstream:search"))}
            className="mt-1 flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm font-semibold text-muted-foreground hover:bg-white/10 hover:text-white">
            <Users className="size-3.5" /> Drivers
          </button>
        </div>

      </aside>
      {/* Bottom clearance for the mobile navigation bar (64 px + the safe-area inset). */}
      <div className="flex min-w-0 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="sticky top-0 z-40 h-14 border-b border-border bg-background/95 backdrop-blur-xl">
          <div className="mx-auto flex h-full max-w-[1520px] items-center justify-between gap-2 px-3 sm:px-5">
            <div className="lg:hidden">{brand}</div>
            <p className="hidden text-sm font-semibold text-zinc-200 lg:block">{activeSection}</p>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <GlobalSearch year={selectedSeason} />
              {showSeasonSelector && (
                <ReuiSelect
                  ariaLabel="Select season"
                  align="end"
                  value={String(selectedSeason)}
                  onValueChange={handleSeasonChange}
                  options={seasonOptions}
                  className="min-w-[104px] sm:min-w-[116px]"
                />
              )}

              {isRaceRoute && raceOptions.length > 0 && (
                <ReuiSelect
                  ariaLabel="Select Grand Prix"
                  align="end"
                  value={String(selectedRound)}
                  onValueChange={handleRoundChange}
                  options={raceOptions}
                  className="hidden min-w-[140px] max-w-[175px] sm:inline-flex xl:min-w-[160px] xl:max-w-[215px]"
                />
              )}

            </div>
          </div>
        </header>

        {isRaceRoute && raceOptions.length > 0 && (
          <div className="border-b border-border px-3 py-2 sm:hidden">
            <ReuiSelect ariaLabel="Select Grand Prix" value={String(selectedRound)}
              onValueChange={handleRoundChange} options={raceOptions} className="w-full" />
          </div>
        )}

        <dialog ref={mobileMenu} aria-labelledby="mobile-menu-title"
          className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground backdrop:bg-black/70 lg:hidden">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="mobile-menu-title" className="text-base font-semibold">Explore</h2>
            <button type="button" onClick={() => mobileMenu.current?.close()} className="min-h-11 rounded-md px-3 text-sm text-muted-foreground">Close</button>
          </div>
          <Navigation items={navItems} year={selectedSeason} round={selectedRound}
            onNavigate={() => mobileMenu.current?.close()}
            className="grid grid-cols-2 gap-1 [&_a]:justify-start [&_a]:px-3 [&_svg]:block [&_svg]:size-4" />
          <button type="button" onClick={() => { mobileMenu.current?.close(); window.dispatchEvent(new Event("slipstream:search")); }}
            className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-sm font-semibold text-muted-foreground">
            <Users className="size-4" /> Find drivers
          </button>
        </dialog>

        <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
          <div className="mx-auto flex h-16 max-w-lg items-stretch gap-1 px-2 py-1.5">
            {[
              { to: `/${selectedSeason}`, label: "Season", icon: Trophy, active: !isRaceRoute && !isAtlasRoute && !isCompareRoute && !isDriverRoute && !isConstructorRoute },
              { to: `/${selectedSeason}/race/${selectedRound}?session=Race`, label: "Race", icon: Flag, active: isRaceRoute && !isTelemetryRoute },
              { to: `/${selectedSeason}/race/${selectedRound}/telemetry?session=Race`, label: "Telemetry", icon: Activity, active: isTelemetryRoute },
              { to: `/atlas?year=${selectedSeason}`, label: "Atlas", icon: Globe2, active: isAtlasRoute },
            ].map(({ to, label, icon: Icon, active }) => (
              <Link key={label} to={to} aria-current={active ? "page" : undefined}
                className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium", active ? "bg-accent text-white" : "text-muted-foreground")}>
                <Icon className="size-5" /><span>{label}</span>
              </Link>
            ))}
            <button type="button" onClick={() => mobileMenu.current?.showModal()}
              aria-haspopup="dialog" className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium text-muted-foreground">
              <Menu className="size-5" /><span>Menu</span>
            </button>
          </div>
        </nav>

        <main id="main-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1520px] flex-1 scroll-mt-16 px-3 py-4 sm:px-5 sm:py-5">
          {children}
        </main>

        <footer className="mt-8 border-t border-white/[0.07] bg-background py-4">
          <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-3 text-[11px] text-zinc-500 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-display font-semibold text-zinc-300">
                <SlipstreamMark className="size-3.5 text-red-500" title="Slipstream" />
                SLIPSTREAM
              </span>
              <span>·</span>
              <span>Unofficial motorsport telemetry &amp; analytics dashboard.</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Data:{" "}
                <a
                  href="https://github.com/f1db/f1db"
                  target="_blank"
                  rel="noreferrer"
                  className="data-touch-target text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
                >
                  F1DB (CC BY 4.0)
                </a>
                ,{" "}
                <a
                  href="https://github.com/TracingInsights/2026"
                  target="_blank"
                  rel="noreferrer"
                  className="data-touch-target text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
                >
                  TracingInsights (Apache 2.0)
                </a>
                ,{" "}
                <a
                  href="https://github.com/TracingInsights-Archive/PitStops"
                  target="_blank"
                  rel="noreferrer"
                  className="data-touch-target text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
                >
                  PitStops (MIT)
                </a>
              </span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
