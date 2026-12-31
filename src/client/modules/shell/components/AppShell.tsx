import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  Activity,
  BookOpen,
  Flag,
  GitCompareArrows,
  Globe2,
  Trophy,
  Building2,
  Users,
  Menu,
  Radio,
  Route,
} from "@/components/ui/icons";
import { F1GuideDialog, openF1Guide } from "@/components/guide/F1GuideDialog";
import { SlipstreamMark } from "@/components/brand/SlipstreamMark";
import type { RaceSummary, SeasonSummary } from "@shared/types";
import { api } from "@/lib/api";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { GlobalSearch } from "@/modules/shell/components/GlobalSearch";
import { Sidebar } from "@/modules/shell/components/Sidebar";
import { Combobox } from "@/components/ui/combobox";
import { ReuiSelect } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { hasLapData } from "@shared/f1-constants";
import { RACE_VIEWS, parseRaceView } from "@/lib/race-views";
import { t } from "@/lib/i18n";
import { isResultVisible } from "@/lib/spoiler-free";
import { Switch } from "@/components/ui/switch";
import { crossPageSearch } from "@/lib/cross-page-links";

interface AppShellProps {
  children: React.ReactNode;
}

/** The newest round that already has a winner, or null while the calendar is empty or not yet run. */
function latestPlayedRound(races: RaceSummary[]): number | null {
  return races.reduce<number | null>((m, r) => (r.winnerDriverCode && (m === null || r.round > m) ? r.round : m), null);
}

/** "Abu Dhabi Grand Prix" -> "Abu Dhabi GP". */
const gpName = (r: RaceSummary) => r.shortName.replace(/ Grand Prix$/i, " GP");

const menuItemClass = "flex min-h-14 w-full items-center gap-3 rounded-lg px-3 text-base font-medium text-zinc-200 active:bg-accent";

export function AppShell({ children }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const mobileMenu = useRef<HTMLDialogElement>(null);
  const { selectedSeason, selectedRound, selectedSession, language, spoilerFree, revealedRounds, setSeason, setRound, setLanguage } = useSlipstreamStore();

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("slipstream:sidebar") === "collapsed";
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("slipstream:sidebar", next ? "collapsed" : "open");
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };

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
          label: t("season.yearLabel", language, { year: s.year }),
          // A champion is the result of the season's last round (P06).
          sublabel: `${s.totalRounds} rounds${s.championDriverName && isResultVisible({ spoilerFree, revealed: revealedRounds, year: s.year, round: s.totalRounds }) ? ` · ${s.championDriverName}` : ""}`,
          keywords: `${Math.floor(s.year / 10) * 10}s`,
        }))
      : [{ value: String(selectedSeason), label: t("season.yearLabel", language, { year: selectedSeason }) }];

  const raceOptions = races.map((r) => ({
    value: String(r.round),
    label: `R${String(r.round).padStart(2, "0")} · ${r.shortName.replace(/ Grand Prix$/i, "")}`,
    sublabel: r.date.slice(5),
    dotColor: isResultVisible({ spoilerFree, revealed: revealedRounds, year: r.seasonYear, round: r.round }) ? (r.winnerTeamColor ?? undefined) : undefined,
  }));

  // Round for links: the route's own, else the one picked this visit, else the latest with a winner.
  // The season page shows no round, so a round picked earlier this visit must not stick there (it would contradict its "latest result" card).
  const routeRound = Number(cleanPath.match(/^\/\d{4}\/race\/(\d+)/)?.[1]) || null;
  const isSeasonRoute = /^\/\d{4}$/.test(cleanPath);
  const activeRound = routeRound ?? (selectedRound > 0 && !isSeasonRoute ? selectedRound : (latestPlayedRound(races) ?? 1));

  // Bottom-nav links keep the session on screen (store default when the URL has none) and the driver focus.
  const pageQuery = new URLSearchParams(location.search);
  const linkSession = pageQuery.get("session") || selectedSession;

  const is3dRoute = /^\/(?:\d{4}\/race\/\d+\/3d|night-flight)(?:\/|$)/.test(cleanPath);
  const isTelemetryRoute = location.pathname.includes("/telemetry");
  const isRaceRoute = location.pathname.includes("/race/");
  const isAtlasRoute = location.pathname.startsWith("/atlas");
  const isCompareRoute = cleanPath === "/compare" || cleanPath.startsWith("/compare/");
  const isDriverRoute = cleanPath === "/drivers" || cleanPath.startsWith("/drivers/");
  const isConstructorRoute = cleanPath === "/constructors" || cleanPath.startsWith("/constructors/");
  const isRadioRoute = cleanPath === "/radio";
  const showSeasonSelector = !isCompareRoute && !isDriverRoute && !isConstructorRoute && !isRadioRoute;

  const routeSuffix = isTelemetryRoute ? "/telemetry" : /\/3d$/.test(cleanPath) ? "/3d" : "";

  const handleSeasonChange = (val: string) => {
    const nextYear = Number(val);
    if (isRaceRoute) {
      // Same circuit in the target season when it ran there, else its latest round. The route itself
      // updates the store, so the picker only flips once the page moves.
      const circuitId = races.find((r) => r.round === activeRound)?.circuitId;
      const kept = new URLSearchParams();
      for (const key of ["tab", "session"]) {
        const v = new URLSearchParams(location.search).get(key);
        if (v) kept.set(key, v);
      }
      const query = kept.size > 0 ? `?${kept}` : "";
      api
        .getSeasonRaces(nextYear, false)
        .then((res) => (res.races.find((r) => r.circuitId === circuitId)?.round ?? latestPlayedRound(res.races) ?? 1))
        .catch(() => 1)
        // Telemetry and 3D have no older seasons, so those pages move to the race itself.
        .then((round) => navigate(`/${nextYear}/race/${round}${hasLapData(nextYear) ? routeSuffix : ""}${query}`));
      return;
    }
    setSeason(nextYear);
    if (isAtlasRoute) {
      navigate(`/atlas?year=${nextYear}`);
    } else {
      navigate(`/${nextYear}`);
    }
  };

  const handleRoundChange = (val: string) => {
    const nextRound = Number(val);
    setRound(nextRound);
    navigate(`/${selectedSeason}/race/${nextRound}${routeSuffix}${location.search}`);
  };

  // One title per route. The 3D page sets and restores its own.
  useEffect(() => {
    if (routeSuffix === "/3d" || cleanPath === "/night-flight") return;
    const query = new URLSearchParams(location.search);
    const year = Number(cleanPath.match(/^\/(\d{4})(\/|$)/)?.[1]) || Number(query.get("year")) || selectedSeason;
    const race = races.find((r) => r.seasonYear === year && r.round === routeRound);
    const gp = race ? `${gpName(race)} ${year}` : t("title.round", language, { round: String(routeRound), year });
    let title: string;
    if (isTelemetryRoute) title = t("title.telemetry", language, { gp });
    else if (isRaceRoute) {
      const view = RACE_VIEWS.find((v) => v.id === parseRaceView(query.get("tab"), year));
      title = `${gp} · ${view ? t(view.label, language) : ""}`;
    } else if (isAtlasRoute) title = t("title.atlas", language, { year });
    else if (isCompareRoute) title = t("title.compare", language);
    else if (isDriverRoute) title = t("title.driver", language);
    else if (isConstructorRoute) title = t("title.constructors", language, { year });
    else if (isRadioRoute) title = t("title.radio", language);
    else title = t("title.season", language, { year });
    document.title = `${title} — Slipstream`;
  }, [cleanPath, location.search, routeSuffix, routeRound, races, selectedSeason, language, isTelemetryRoute, isRaceRoute, isAtlasRoute, isCompareRoute, isDriverRoute, isConstructorRoute, isRadioRoute]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const menuItems = [
    ...(hasLapData(selectedSeason) ? [{ to: `/${selectedSeason}/race/${activeRound}/3d`, label: t("race.circuit3d", language), icon: Route }] : []),
    { to: `/constructors?year=${selectedSeason}`, label: t("nav.constructors", language), icon: Building2 },
    { to: "/compare", label: t("nav.compare", language), icon: GitCompareArrows },
    { to: "/radio", label: t("nav.radio", language), icon: Radio },
  ];

  const activeSection = isTelemetryRoute ? t("race.telemetryLab", language)
    : isRaceRoute ? t("shell.section.race", language)
    : isAtlasRoute ? t("shell.section.atlas", language)
    : isCompareRoute ? t("shell.section.compare", language)
    : isDriverRoute ? t("shell.section.driver", language)
    : isConstructorRoute ? t("shell.section.constructors", language)
    : isRadioRoute ? t("shell.section.radio", language)
    : t("shell.section.season", language);

  const brand = (
    <Link
      to={`/${selectedSeason}`}
      className="group/brand flex w-fit items-center gap-2.5 rounded-md"
    >
      <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-primary text-white shadow-[0_1px_0_rgba(255,255,255,0.18)_inset] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/brand:scale-[1.06]">
        <SlipstreamMark className="size-[22px]" title="Slipstream" />
      </span>
      {/* Below 390 px the wordmark hides so the header fits 320 px; the mark keeps the name (title on the SVG). */}
      <span className="font-display text-sm font-bold tracking-[-0.02em] text-white max-[389px]:sr-only">
        Slipstream
      </span>
    </Link>
  );

  return (
    <div
      data-sidebar={sidebarCollapsed ? "collapsed" : "open"}
      className="min-h-dvh bg-background text-foreground transition-[grid-template-columns] duration-200 lg:grid lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]"
      style={{ "--sidebar-w": sidebarCollapsed ? "68px" : "248px" } as React.CSSProperties}
    >
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-card focus:p-3">
        {t("shell.skip", language)}
      </a>
      <Sidebar
        year={selectedSeason}
        round={activeRound}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleSidebar}
        races={races}
      />
      {/* Bottom clearance for the mobile navigation bar (64 px + the safe-area inset). */}
      <div className="flex min-w-0 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="sticky top-0 z-40 h-14 border-b border-border bg-background/95 backdrop-blur-xl">
          <div className="mx-auto flex h-full max-w-[1520px] items-center justify-between gap-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-5">
            <div className="lg:hidden">{brand}</div>
            <p className="hidden text-sm font-semibold text-zinc-200 lg:block">{activeSection}</p>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* One language switch for the whole app. English stays the default; 44 px tall on phones. */}
              <Switch
                checked={language === "id"}
                onCheckedChange={(on) => setLanguage(on ? "id" : "en")}
                label="ID"
                ariaLabel={language === "id" ? "Ganti bahasa ke Inggris" : "Switch language to Indonesian"}
                className="min-h-11 sm:min-h-0"
              />
              <button
                type="button"
                onClick={() => openF1Guide("format")}
                aria-label={language === "id" ? "Panduan F1 101" : "F1 101 Guide"}
                title={language === "id" ? "Panduan F1 101 & Kuis" : "F1 101 Guide & Quiz"}
                className="hidden min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground hover:text-white sm:inline-flex"
              >
                <BookOpen className="size-4 text-red-400" />
                <span className="hidden xl:inline">F1 101</span>
              </button>
              <GlobalSearch year={selectedSeason} />
              {showSeasonSelector && (
                <Combobox
                  ariaLabel={t("shell.selectSeason", language)}
                  searchPlaceholder={t("shell.seasonSearch", language)}
                  value={String(selectedSeason)}
                  onValueChange={handleSeasonChange}
                  options={seasonOptions}
                  className="min-w-[104px] sm:min-w-[132px]"
                />
              )}

              {isRaceRoute && raceOptions.length > 0 && (
                <ReuiSelect
                  ariaLabel={t("shell.selectRound", language)}
                  align="end"
                  value={String(activeRound)}
                  onValueChange={handleRoundChange}
                  options={raceOptions}
                  className="hidden min-w-[140px] max-w-[175px] sm:inline-flex xl:min-w-[160px] xl:max-w-[215px]"
                />
              )}

            </div>
          </div>
        </header>

        {/* Rendered before the race list loads so the page does not shift down. */}
        {isRaceRoute && (
          <div className="border-b border-border px-3 py-2 sm:hidden">
            <ReuiSelect ariaLabel={t("shell.selectRound", language)} value={String(activeRound)}
              onValueChange={handleRoundChange} options={raceOptions} className="w-full" />
          </div>
        )}

        <dialog ref={mobileMenu} aria-labelledby="mobile-menu-title"
          onClick={(e) => { if (e.target === e.currentTarget) mobileMenu.current?.close(); }}
          className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground backdrop:bg-black/70 lg:hidden">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="mobile-menu-title" className="text-base font-semibold">{t("nav.more", language)}</h2>
            <button type="button" onClick={() => mobileMenu.current?.close()} className="min-h-11 rounded-md px-3 text-sm text-muted-foreground">{t("nav.close", language)}</button>
          </div>
          <nav aria-label={t("nav.morePages", language)}>
            {menuItems.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={to} onClick={() => mobileMenu.current?.close()} className={menuItemClass}>
                <Icon aria-hidden="true" className="size-5" /> {label}
              </Link>
            ))}
            <button type="button" onClick={() => { mobileMenu.current?.close(); openF1Guide("format"); }} className={menuItemClass}>
              <BookOpen aria-hidden="true" className="size-5" /> {language === "id" ? "Panduan F1 101 & Kuis" : "F1 101 Guide & Quiz"}
            </button>
            <button type="button" onClick={() => { mobileMenu.current?.close(); window.dispatchEvent(new Event("slipstream:search")); }} className={menuItemClass}>
              <Users aria-hidden="true" className="size-5" /> {t("nav.findDriver", language)}
            </button>
          </nav>
        </dialog>
        <F1GuideDialog />

        <nav aria-label={t("nav.quickNav", language)} className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-md lg:hidden">
          <div className="mx-auto flex h-16 max-w-lg items-stretch gap-1 px-2 py-1.5">
            {[
              { to: `/${selectedSeason}`, label: t("nav.season", language), icon: Trophy, active: !isRaceRoute && !isAtlasRoute && !isCompareRoute && !isDriverRoute && !isConstructorRoute && !isRadioRoute && !is3dRoute },
              { to: `/${selectedSeason}/race/${activeRound}${crossPageSearch(pageQuery, "race", linkSession)}`, label: t("nav.race", language), icon: Flag, active: isRaceRoute && !isTelemetryRoute && !is3dRoute },
              ...(hasLapData(selectedSeason) ? [{ to: `/${selectedSeason}/race/${activeRound}/telemetry${crossPageSearch(pageQuery, "telemetry", linkSession)}`, label: t("nav.telemetryShort", language), icon: Activity, active: isTelemetryRoute }] : []),
              { to: `/atlas?year=${selectedSeason}`, label: t("nav.atlasShort", language), icon: Globe2, active: isAtlasRoute },
            ].map(({ to, label, icon: Icon, active }) => (
              <Link key={label} to={to} aria-current={active ? "page" : undefined}
                className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium", active ? "bg-accent text-white" : "text-muted-foreground")}>
                <Icon className="size-5" /><span>{label}</span>
              </Link>
            ))}
            <button type="button" onClick={() => mobileMenu.current?.showModal()}
              aria-haspopup="dialog" className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium", isCompareRoute || isDriverRoute || isConstructorRoute || isRadioRoute || is3dRoute ? "bg-accent text-white" : "text-muted-foreground")}>
              <Menu className="size-5" /><span>{t("nav.more", language)}</span>
            </button>
          </div>
        </nav>

        <main id="main-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1520px] flex-1 scroll-mt-16 py-4 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-5 sm:py-5">
          {children}
        </main>

        <footer className="mt-8 border-t border-white/[0.07] bg-background py-4">
          <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-3 text-xs text-zinc-500 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-display font-semibold text-zinc-300">
                <SlipstreamMark className="size-3.5 text-red-500" title="Slipstream" />
                SLIPSTREAM
              </span>
              <span>·</span>
              <span>{t("shell.footer", language)}</span>
              <span>·</span>
              <span>
                {t("shell.createdBy", language, { name: "Dicky Surya" })}{" "}
                <a
                  href="https://github.com/hearingcountry"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
                >
                  GitHub
                </a>
                ,{" "}
                <a
                  href="https://x.com/talkwithdicky"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
                >
                  X (Twitter)
                </a>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Data:{" "}
                <a
                  href="https://github.com/f1db/f1db"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
                >
                  F1DB (CC BY 4.0)
                </a>
                ,{" "}
                <a
                  href="https://github.com/TracingInsights/2026"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
                >
                  TracingInsights (Apache 2.0)
                </a>
                ,{" "}
                <a
                  href="https://github.com/TracingInsights-Archive/PitStops"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center text-zinc-400 underline decoration-white/20 hover:text-zinc-200"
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
