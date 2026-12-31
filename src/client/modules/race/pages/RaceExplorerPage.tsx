import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { AlertCircle, ArrowLeft, RefreshCw, Route } from "@/components/ui/icons";
import type {
  DriverStandingRound,
  RaceDetailResponse,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiOvertakesRaw,
  TiRcmRaw,
  TiTeamRadioRaw,
} from "@shared/types";
import { api } from "@/lib/api";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { DEFAULT_RACE_VIEW, parseRaceView, raceViewsFor } from "@/lib/race-views";
import { sessionTitle, t } from "@/lib/i18n";
import { FIRST_PIT_STOP_SEASON, hasLapData } from "@shared/f1-constants";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDriverFocus } from "@/hooks/useDriverFocus";
import { RaceHeroHeader } from "@/modules/race/components/RaceHeroHeader";
import {
  PositionTraceChart,
  type StrategyScope,
} from "@/modules/race/components/PositionTraceChart";
import { TyreStrategyChart } from "@/modules/race/components/TyreStrategyChart";
import { RacePaceChart } from "@/modules/race/components/RacePaceChart";
import { SpeedTrapChart } from "@/modules/race/components/SpeedTrapChart";
import { WeatherChart } from "@/modules/race/components/WeatherChart";
import { OvertakesPanel } from "@/modules/race/components/OvertakesPanel";
import { PitStopsPanel } from "@/modules/race/components/PitStopsPanel";
import { ClassificationPanel } from "@/modules/race/components/ClassificationPanel";
import { useRoundReveal } from "@/store/useRoundReveal";
import { RevealGate } from "@/components/ui/reveal-gate";
import { RaceStory } from "@/modules/race/components/RaceStory";
import { RaceGuess } from "@/modules/race/components/RaceGuess";
import { RaceControlPanel } from "@/modules/race/components/RaceControlPanel";
import { TeamRadioPanel } from "@/modules/race/components/TeamRadioPanel";
// Heavy tab bodies (about 140 KB of source) load only when their tab is opened.
const RaceReplayConsole = lazy(() =>
  import("@/modules/race/components/RaceReplayConsole").then((m) => ({ default: m.RaceReplayConsole })),
);
const PitStrategySimulator = lazy(() =>
  import("@/modules/race/components/PitStrategySimulator").then((m) => ({ default: m.PitStrategySimulator })),
);
function TabFallback() {
  const locale = useSlipstreamStore((s) => s.language);
  return (
    <div role="status" aria-live="polite" className="rounded-2xl border border-border bg-card p-8 text-sm text-zinc-400">
      {t("race.loading", locale)}
    </div>
  );
}
const tabFallback = <TabFallback />;
import {
  buildDriverMetaMap,
  extractTrackStatusBands,
  extractWeatherSummary,
  getOrderedDriverCodes,
  isRaceLikeSession,
  parseOvertakes,
  parseSessionLaps,
  sortSessionsChronologically,
  toNum,
} from "@/modules/race/components/race-utils";

export function RaceExplorerPage() {
  const params = useParams<{ year?: string; round?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    selectedSeason,
    selectedRound,
    selectedSession,
    setSeason,
    setRound,
    setSession,
    language: locale,
  } = useSlipstreamStore();

  const parsedYear = Number(params.year);
  const parsedRound = Number(params.round);
  const year =
    Number.isInteger(parsedYear) && parsedYear >= 1950 ? parsedYear : selectedSeason;
  const round =
    Number.isInteger(parsedRound) && parsedRound >= 1 ? parsedRound : selectedRound || 1;

  // Sync URL params with Zustand store cleanly without spurious resets
  useEffect(() => {
    if (year !== selectedSeason) {
      setSeason(year);
    }
  }, [year, selectedSeason, setSeason]);

  useEffect(() => {
    if (round !== selectedRound) {
      setRound(round);
    }
  }, [round, selectedRound, setRound]);

  // Race Detail state
  const [raceDetail, setRaceDetail] = useState<RaceDetailResponse | null>(null);
  const [raceLoading, setRaceLoading] = useState(true);
  const [raceError, setRaceError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Session TracingInsights state
  const [sessionBundle, setSessionBundle] = useState<SessionLapsBundleResponse | null>(
    null,
  );
  const [corners, setCorners] = useState<TiCornersRaw | null>(null);
  const [overtakes, setOvertakes] = useState<TiOvertakesRaw | null>(null);
  const [rcm, setRcm] = useState<TiRcmRaw | null>(null);
  const [radio, setRadio] = useState<TiTeamRadioRaw | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [lapsUnavailableMsg, setLapsUnavailableMsg] = useState<string | null>(null);
  // Set when the URL asked for a session this weekend lacks; kept after the URL is rewritten to the one shown.
  const [sessionFallback, setSessionFallback] = useState<{ requested: string; shown: string } | null>(null);

  const lapData = hasLapData(year);
  const activeTab = parseRaceView(searchParams.get("tab"), year);

  // Eight tabs do not fit on a phone: keep the open one in view, also when arriving from a link.
  const tabScroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = tabScroller.current;
    const tab = scroller?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (scroller && tab) scroller.scrollLeft = tab.offsetLeft - (scroller.clientWidth - tab.offsetWidth) / 2;
  }, [activeTab, raceDetail]);

  const handleTabChange = useCallback(
    (next: unknown) => {
      const resolved = parseRaceView(typeof next === "string" ? next : null, year);
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (resolved === DEFAULT_RACE_VIEW) {
            updated.delete("tab");
          } else {
            updated.set("tab", resolved);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [setSearchParams, year],
  );

  // Shared Tab 1 Strategy Highlight State (synced across PositionTraceChart & TyreStrategyChart)
  const [strategyScope, setStrategyScope] = useState<StrategyScope>("top8");
  const { focus, toggleFocus, clearFocus } = useDriverFocus();

  // Season driver standings for the race story's championship line: one request per season. A failed request leaves it empty, so the line is omitted.
  const [driverStandings, setDriverStandings] = useState<DriverStandingRound[]>([]);
  useEffect(() => {
    let cancelled = false;
    setDriverStandings([]);
    api
      .getSeasonStandings(year)
      .then((res) => {
        if (!cancelled) setDriverStandings(res.driverProgression);
      })
      .catch(() => {
        // No championship line for this season; the rest of the story still shows.
      });
    return () => {
      cancelled = true;
    };
  }, [year]);

  // 1. Fetch Race Weekend Detail
  useEffect(() => {
    let cancelled = false;
    setRaceLoading(true);
    setRaceError(null);
    setRaceDetail(null);
    setSessionBundle(null);
    setOvertakes(null);
    setCorners(null);
    setRcm(null);
    setRadio(null);
    setLapsUnavailableMsg(null);
    setSessionFallback(null);

    api
      .getRaceDetail(year, round)
      .then((res) => {
        if (cancelled) return;
        setRaceDetail(res);
        setRaceLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRaceDetail(null);
        setRaceError(
          err instanceof Error ? err.message : "Failed to load race weekend details.",
        );
        setRaceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [year, round, reloadNonce]);

  // Compute effective session (prefer an explicit ?session= deep link, then the
  // store's selection, then Race, then the last available session).
  const availableSessions = useMemo(
    () => sortSessionsChronologically(raceDetail?.race.tiSessions ?? []),
    [raceDetail],
  );

  const urlSession = searchParams.get("session");

  const activeSession = useMemo(() => {
    if (!lapData) return "Race";
    if (availableSessions.length === 0) return selectedSession || "Race";
    if (urlSession && availableSessions.includes(urlSession)) return urlSession;
    // A requested session this weekend lacks falls back to Race (see the note above the hero).
    if (urlSession) return availableSessions.includes("Race") ? "Race" : availableSessions[availableSessions.length - 1];
    if (availableSessions.includes(selectedSession)) return selectedSession;
    if (availableSessions.includes("Race")) return "Race";
    return availableSessions[availableSessions.length - 1];
  }, [availableSessions, selectedSession, urlSession, lapData]);

  // A session this weekend lacks shows Race (activeSession) and says so. The URL is rewritten with replace,
  // so Back does not return to the missing session; the note is state so it survives that rewrite.
  useEffect(() => {
    if (!urlSession || availableSessions.length === 0 || availableSessions.includes(urlSession)) return;
    if (urlSession === activeSession) return; // no Race to fall back to: the URL already names what is shown
    setSessionFallback({ requested: urlSession, shown: activeSession });
    setSearchParams(
      (prev) => {
        const updated = new URLSearchParams(prev);
        updated.set("session", activeSession);
        return updated;
      },
      { replace: true },
    );
  }, [urlSession, availableSessions, activeSession, setSearchParams]);

  // Keep store aligned when fallback session differs on a weekend without the previous session
  useEffect(() => {
    if (availableSessions.length > 0 && activeSession !== selectedSession) {
      setSession(activeSession);
    }
  }, [availableSessions.length, activeSession, selectedSession, setSession]);

  /**
   * Selecting a session writes it to the URL so a deep link (for example the
   * sidebar's "Overtakes & Pit Stops") always reopens on the session the
   * shortcut promised, instead of whatever the last visited session was.
   */
  const handleSessionChange = useCallback(
    (next: string) => {
      setSession(next);
      setSessionFallback(null);
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === "Race") {
            updated.delete("session");
          } else {
            updated.set("session", next);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [setSearchParams, setSession],
  );

  // Reset the Tab 1 preset when changing GP or session; the ?drivers= focus carries over.
  useEffect(() => {
    setStrategyScope("top8");
  }, [year, round, activeSession]);

  // 2. Fetch TracingInsights Session Data in parallel (including corners for PitLoss & TrackX/Y)
  useEffect(() => {
    if (
      !raceDetail ||
      raceDetail.race.seasonYear !== year ||
      raceDetail.race.round !== round
    ) {
      return;
    }
    if (availableSessions.length === 0 && !raceDetail.race.tiEventName) {
      setSessionBundle(null);
      setCorners(null);
      setOvertakes(null);
      setRcm(null);
      setRadio(null);
      setSessionLoading(false);
      // Older seasons get one plain sentence below instead of a warning.
      setLapsUnavailableMsg(
        lapData ? t("race.noSessionTelemetry", locale) : null,
      );
      return;
    }

    let cancelled = false;
    setSessionLoading(true);
    setLapsUnavailableMsg(null);

    Promise.allSettled([
      api.getSessionLaps(year, round, activeSession),
      api.getSessionCorners(year, round, activeSession),
      isRaceLikeSession(activeSession)
        ? api.getSessionOvertakes(year, round, activeSession)
        : Promise.resolve(null),
      api.getSessionRcm(year, round, activeSession),
      api.getSessionRadio(year, round, activeSession),
    ]).then(([lapsRes, cornersRes, overtakesRes, rcmRes, radioRes]) => {
      if (cancelled) return;

      if (lapsRes.status === "fulfilled") {
        setSessionBundle(lapsRes.value);
        setLapsUnavailableMsg(null);
      } else {
        setSessionBundle(null);
        setLapsUnavailableMsg(
          t("race.lapBundleMissing", locale, { session: activeSession }),
        );
      }

      setCorners(cornersRes.status === "fulfilled" ? cornersRes.value : null);
      setOvertakes(overtakesRes.status === "fulfilled" ? overtakesRes.value : null);
      setRcm(rcmRes.status === "fulfilled" ? rcmRes.value : null);
      setRadio(radioRes.status === "fulfilled" ? radioRes.value : null);
      setSessionLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [raceDetail, year, round, activeSession, availableSessions.length]);

  // Derived analytical models
  const driverMap = useMemo(
    () => buildDriverMetaMap(raceDetail, sessionBundle, activeSession),
    [raceDetail, sessionBundle, activeSession],
  );

  const parsedLaps = useMemo(
    () => parseSessionLaps(sessionBundle, driverMap),
    [sessionBundle, driverMap],
  );

  const { visible: finishVisible } = useRoundReveal(year, round);
  // The driver order is the finishing order, so a hidden race result sorts by code instead (P06).
  const orderedDrivers = useMemo(() => {
    const ordered = getOrderedDriverCodes(parsedLaps, driverMap, activeSession);
    return isRaceLikeSession(activeSession) && !finishVisible ? [...ordered].sort() : ordered;
  }, [parsedLaps, driverMap, activeSession, finishVisible]);

  const totalLaps = useMemo(() => {
    const maxFromLaps = parsedLaps.reduce((m, l) => (l.lap > m ? l.lap : m), 0);
    const infoLaps = sessionBundle?.sessionInfo?.total_laps ?? 0;
    const isRace = activeSession === "Race";
    const raceLaps = isRace
      ? (raceDetail?.race.laps ?? raceDetail?.race.scheduledLaps ?? 0)
      : 0;
    return Math.max(1, maxFromLaps, infoLaps, raceLaps);
  }, [parsedLaps, sessionBundle, raceDetail, activeSession]);

  const trackStatusBands = useMemo(
    () =>
      extractTrackStatusBands(
        sessionBundle?.sessionInfo ?? null,
        parsedLaps,
        totalLaps,
        activeSession,
      ),
    [sessionBundle, parsedLaps, totalLaps, activeSession],
  );

  const weatherSummary = useMemo(() => {
    const startSec = toNum(sessionBundle?.sessionInfo?.session_start_time);
    const trimThreshold = startSec != null && startSec > 300 ? startSec - 300 : null;
    return extractWeatherSummary(sessionBundle?.weather ?? null, trimThreshold);
  }, [sessionBundle]);

  // Memoize parseOvertakes ONCE and pass down to BOTH RaceHeroHeader & OvertakesPanel
  const parsedOvertakes = useMemo(() => parseOvertakes(overtakes), [overtakes]);
  const sessionOvertakesCount =
    parsedOvertakes.events.length > 0 ? parsedOvertakes.events.length : null;

  // Focused drivers that exist in this session; while any exist they drive the Tab 1 highlight.
  const focusCodes = useMemo(() => focus.filter((c) => driverMap.has(c)), [focus, driverMap]);
  const strategyCustomDrivers = focusCodes;
  const effectiveStrategyScope: StrategyScope =
    focusCodes.length > 0 ? "custom" : strategyScope === "custom" ? "top8" : strategyScope;

  // Shared Tab 1 Highlight Set
  const handleStrategyScopeChange = useCallback(
    (nextScope: StrategyScope) => {
      setStrategyScope(nextScope);
      if (nextScope !== "custom") clearFocus();
    },
    [clearFocus],
  );

  const handleResetStrategyHighlight = useCallback(() => {
    setStrategyScope("top8");
    clearFocus();
  }, [clearFocus]);

  const strategyHighlightedSet = useMemo<Set<string> | null>(() => {
    if (orderedDrivers.length === 0) return null;
    if (effectiveStrategyScope === "all") return null;
    if (effectiveStrategyScope === "custom") {
      const valid = strategyCustomDrivers.filter((c) => orderedDrivers.includes(c));
      return valid.length > 0 ? new Set(valid) : new Set(orderedDrivers.slice(0, 8));
    }
    if (effectiveStrategyScope === "top10") {
      return orderedDrivers.length <= 10 ? null : new Set(orderedDrivers.slice(0, 10));
    }
    if (effectiveStrategyScope === "midfield") {
      const mid = orderedDrivers.slice(8, 16);
      return mid.length > 0 ? new Set(mid) : new Set(orderedDrivers.slice(0, 8));
    }
    // Default: Top 8 highlighted
    return orderedDrivers.length <= 8 ? null : new Set(orderedDrivers.slice(0, 8));
  }, [orderedDrivers, effectiveStrategyScope, strategyCustomDrivers]);

  const isRaceLike = isRaceLikeSession(activeSession);

  // Initial loading state
  if (raceLoading) {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-white/[0.08] bg-surface-raised p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-7 w-80 max-w-full" />
              <div className="flex gap-2 pt-1">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-6 w-24" />
              </div>
            </div>
            <Skeleton className="h-20 w-44" />
          </div>
          <div className="flex gap-2 border-t border-white/[0.06] pt-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-7 w-16" />
            ))}
          </div>
        </div>

        <Skeleton className="h-10 w-full max-w-xl" />
        <Skeleton className="h-[480px] w-full rounded-xl" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    );
  }

  // Error state
  if (raceError || !raceDetail) {
    return (
      <Card className="mx-auto max-w-xl border-red-500/25">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <AlertCircle className="h-8 w-8 text-red-400" />
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-white">
              {t("race.error.title", locale)}
            </h2>
            <p className="text-xs text-zinc-400">
              {raceError ??
                t("race.error.notFound", locale, { round, year })}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button variant="secondary" onClick={() => setReloadNonce((n) => n + 1)}>
              <RefreshCw className="h-3.5 w-3.5" />
              {t("race.error.retry", locale)}
            </Button>
            <Link
              to={`/${year}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("race.back", locale, { year })}
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const raceViews = raceViewsFor(year);
  const eventNameForAssets = sessionBundle?.eventName ?? raceDetail.race.tiEventName;

  return (
    <div className="space-y-5">
      {sessionFallback && (
        <p role="status" className="rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-300">
          {t("race.sessionFallback", locale, {
            requested: sessionTitle(sessionFallback.requested, locale),
            shown: sessionTitle(sessionFallback.shown, locale),
          })}
        </p>
      )}
      {/* Compact Hero Header + Session Switcher */}
      <RaceHeroHeader
        year={year}
        round={round}
        race={raceDetail.race}
        activeSession={activeSession}
        onSessionChange={handleSessionChange}
        sessionLoading={sessionLoading}
        weatherSummary={weatherSummary}
        sessionOvertakesCount={sessionOvertakesCount}
        driverMap={driverMap}
        pirelliAllocation={raceDetail.pirelliAllocation}
        raceResults={raceDetail.raceResults}
      />

      {focusCodes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
          <span className="font-medium text-zinc-400">{t("race.focus.label", locale)}</span>
          {focusCodes.map((code, i) => (
            <span key={code} className="inline-flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true" className="text-zinc-600">·</span>}
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: driverMap.get(code)?.teamColor ?? "#9ca3af" }}
              />
              <span className="font-mono font-bold text-zinc-100">{code}</span>
            </span>
          ))}
          <button
            type="button"
            onClick={clearFocus}
            className="inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-md border border-white/[0.1] px-2 text-zinc-300 transition hover:border-white/25 hover:text-white"
          >
            {t("race.focus.clear", locale)}
          </button>
        </div>
      )}

      {!lapData && (
        <p className="text-sm text-zinc-400">
          {year < FIRST_PIT_STOP_SEASON
            ? t("race.resultsOnly", locale)
            : t("race.noLapDataYear", locale)}
        </p>
      )}

      {lapsUnavailableMsg && !sessionLoading && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>{lapsUnavailableMsg}</span>
        </div>
      )}

      {/* In-page tabs synced with ?tab=. From lg up the sidebar lists the same views, so the bar stays for phones and the collapsed rail. */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        {raceViews.length > 1 && (
        <div data-sticky-tabbar className="sticky top-14 z-30 -mx-3 border-y border-white/[0.06] bg-background/95 px-3 py-2 backdrop-blur-md sm:-mx-5 sm:px-5 lg:in-data-[sidebar=open]:hidden">
          <div className="flex items-center">
            <div ref={tabScroller} className="flex min-w-0 flex-1 overflow-x-auto">
              <TabsList className="min-w-full shrink-0 flex-nowrap justify-start">
                {raceViews.map(({ id, label, icon: Icon, color, group }, i) => (
                  <Fragment key={id}>
                    {i > 0 && raceViews[i - 1].group !== group && <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-white/10" />}
                    <TabsTrigger value={id} className="shrink-0 whitespace-nowrap">
                      <Icon className={`h-3.5 w-3.5 ${color}`} />
                      {t(label, locale)}
                    </TabsTrigger>
                  </Fragment>
                ))}
              </TabsList>
            </div>
            {/* Circuit group: a link to the 3D page, outside the tabs so it never becomes the active view. */}
            {lapData && (
              <>
                <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-white/10" />
                <Link
                  to={`/${year}/race/${round}/3d`}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:py-1.5"
                >
                  <Route aria-hidden="true" className="h-3.5 w-3.5" />
                  {t("race.circuitTab", locale)}
                </Link>
              </>
            )}
          </div>
        </div>
        )}

        {/* Result: classification, driver of the day, Race/Qualifying switch */}
        <TabsContent value="result">
          {/* The story, table and fan poll name the winner and podium, so a hidden race result holds all three back (P06). */}
          <RevealGate year={year} round={isRaceLike ? round : null}>
          <RaceStory activeSession={activeSession} raceDetail={raceDetail} parsedLaps={parsedLaps} trackStatusBands={trackStatusBands} weatherSummary={weatherSummary} standings={driverStandings} />
          <ClassificationPanel
            year={year}
            round={round}
            entrants={raceDetail.entrants ?? []}
            driverMap={driverMap}
            parsedLaps={parsedLaps}
            raceResults={raceDetail.raceResults}
            qualifyingResults={raceDetail.qualifyingResults}
            sprintResults={raceDetail.sprintResults}
            sprintQualifyingResults={raceDetail.sprintQualifyingResults}
            driverOfTheDay={raceDetail.driverOfTheDay}
            activeSession={activeSession}
          />
          </RevealGate>
        </TabsContent>

        {/* Tab 1: Strategy (Synced Position Trace + Tyre Strategy) */}
        <TabsContent value="strategy" className="space-y-5">
          {isRaceLike && (
          <RevealGate year={year} round={round}>
          <PositionTraceChart
            laps={parsedLaps}
            orderedDrivers={orderedDrivers}
            driverMap={driverMap}
            trackStatusBands={trackStatusBands}
            totalLaps={totalLaps}
            activeSession={activeSession}
            loading={sessionLoading}
            hasRaceSession={
              availableSessions.includes("Race") && activeSession !== "Race"
            }
            onJumpToRace={() => handleSessionChange("Race")}
            scope={effectiveStrategyScope}
            onScopeChange={handleStrategyScopeChange}
            customDrivers={strategyCustomDrivers}
            onToggleCustomDriver={toggleFocus}
            onResetHighlight={handleResetStrategyHighlight}
            highlightedSet={strategyHighlightedSet}
          />
          </RevealGate>
          )}

          <TyreStrategyChart
            laps={parsedLaps}
            orderedDrivers={orderedDrivers}
            driverMap={driverMap}
            trackStatusBands={trackStatusBands}
            totalLaps={totalLaps}
            activeSession={activeSession}
            loading={sessionLoading}
            highlightedSet={isRaceLike ? strategyHighlightedSet : null}
          />
        </TabsContent>

        {/* Tab 2: Interactive Pit Strategy & Undercut Simulator */}
        <TabsContent value="simulator">
          <Suspense fallback={tabFallback}>
          <PitStrategySimulator
            laps={parsedLaps}
            orderedDrivers={orderedDrivers}
            driverMap={driverMap}
            corners={corners}
            sessionInfo={sessionBundle?.sessionInfo ?? null}
            trackStatusBands={trackStatusBands}
            totalLaps={totalLaps}
            activeSession={activeSession}
            year={year}
            round={round}
            pirelliAllocation={raceDetail.pirelliAllocation}
            loading={sessionLoading}
            hasRaceSession={
              availableSessions.includes("Race") && activeSession !== "Race"
            }
            onJumpToRace={() => handleSessionChange("Race")}
          />
          </Suspense>
        </TabsContent>

        {/* Tab 3: 2D Animated Full-Race Replay Console */}
        <TabsContent value="replay">
          <RaceGuess
            year={year}
            round={round}
            activeSession={activeSession}
            raceDetail={raceDetail}
            parsedLaps={parsedLaps}
            trackStatusBands={trackStatusBands}
            weatherSummary={weatherSummary}
          >
          <Suspense fallback={tabFallback}>
          <RaceReplayConsole
            raceDetail={raceDetail}
            sessionBundle={sessionBundle}
            corners={corners}
            parsedLaps={parsedLaps}
            driverMap={driverMap}
            parsedOvertakes={parsedOvertakes}
            rcm={rcm}
            trackStatusBands={trackStatusBands}
            activeSession={activeSession}
            year={year}
            loading={sessionLoading}
            hasRaceSession={
              availableSessions.includes("Race") && activeSession !== "Race"
            }
            onJumpToRace={() => handleSessionChange("Race")}
          />
          </Suspense>
          </RaceGuess>
        </TabsContent>

        {/* Tab 2: Pace & Gaps (Full-Width Boxplot + Segmented Pace / Gap & Pit Window) */}
        <TabsContent value="pace">
          <RacePaceChart
            laps={parsedLaps}
            orderedDrivers={orderedDrivers}
            driverMap={driverMap}
            trackStatusBands={trackStatusBands}
            totalLaps={totalLaps}
            activeSession={activeSession}
            corners={corners}
            loading={sessionLoading}
          />
        </TabsContent>

        {/* Tab 3: Overtakes & Pits (Hotspot Mini-Map + Made/Lost/Net + Segmented Pit Stops) */}
        <TabsContent value="overtakes-pits" className="space-y-5">
          {lapData && (
          <OvertakesPanel
            parsedOvertakes={parsedOvertakes}
            corners={corners}
            driverMap={driverMap}
            year={year}
            trackStatusBands={trackStatusBands}
            totalLaps={totalLaps}
            activeSession={activeSession}
            loading={sessionLoading}
          />
          )}

          <PitStopsPanel
            pitStopsDhl={raceDetail.pitStopsDhl}
            pitStopsFia={raceDetail.pitStopsFia}
            driverMap={driverMap}
            year={year}
          />
        </TabsContent>

        {/* Tab 4: Speed & Weather (Matched-Height xl:grid-cols-12) */}
        <TabsContent value="speed-weather">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-stretch">
            <div className="xl:col-span-6">
              <SpeedTrapChart
                laps={parsedLaps}
                driverMap={driverMap}
                activeSession={activeSession}
                loading={sessionLoading}
              />
            </div>
            <div className="xl:col-span-6">
              <WeatherChart
                weather={sessionBundle?.weather ?? null}
                sessionInfo={sessionBundle?.sessionInfo ?? null}
                activeSession={activeSession}
                loading={sessionLoading}
              />
            </div>
          </div>
        </TabsContent>

        {/* Radio & race control */}
        <TabsContent value="radio-control">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <RaceControlPanel
              rcm={rcm}
              activeSession={activeSession}
              driverMap={driverMap}
              loading={sessionLoading}
            />
            <TeamRadioPanel
              radio={radio}
              sessionInfo={sessionBundle?.sessionInfo ?? null}
              parsedLaps={parsedLaps}
              year={year}
              round={round}
              eventName={eventNameForAssets}
              activeSession={activeSession}
              driverMap={driverMap}
              loading={sessionLoading}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default RaceExplorerPage;
