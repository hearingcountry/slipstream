import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  Gauge,
  Layers,
  Play,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  Timer,
} from "@/components/ui/icons";
import type {
  RaceDetailResponse,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiOvertakesRaw,
  TiRcmRaw,
  TiTeamRadioRaw,
} from "@shared/types";
import { api } from "@/lib/api";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { MobileFold } from "@/components/ui/mobile-fold";
import { Skeleton } from "@/components/ui/skeleton";
import { RaceHeroHeader } from "@/components/race/RaceHeroHeader";
import {
  PositionTraceChart,
  type StrategyScope,
} from "@/components/race/PositionTraceChart";
import { TyreStrategyChart } from "@/components/race/TyreStrategyChart";
import { RacePaceChart } from "@/components/race/RacePaceChart";
import { SpeedTrapChart } from "@/components/race/SpeedTrapChart";
import { WeatherChart } from "@/components/race/WeatherChart";
import { OvertakesPanel } from "@/components/race/OvertakesPanel";
import { PitStopsPanel } from "@/components/race/PitStopsPanel";
import { ClassificationPanel } from "@/components/race/ClassificationPanel";
import { RaceControlPanel } from "@/components/race/RaceControlPanel";
import { TeamRadioPanel } from "@/components/race/TeamRadioPanel";
// Heavy tab bodies (about 140 KB of source) load only when their tab is opened.
const RaceReplayConsole = lazy(() =>
  import("@/components/race/RaceReplayConsole").then((m) => ({ default: m.RaceReplayConsole })),
);
const PitStrategySimulator = lazy(() =>
  import("@/components/race/PitStrategySimulator").then((m) => ({ default: m.PitStrategySimulator })),
);
const tabFallback = (
  <div role="status" aria-live="polite" className="rounded-2xl border border-border bg-card p-8 text-sm text-zinc-400">
    Loading…
  </div>
);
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
} from "@/components/race/race-utils";

type ExplorerTab =
  | "strategy"
  | "simulator"
  | "replay"
  | "pace"
  | "overtakes-pits"
  | "speed-weather"
  | "results-feed";

const VALID_EXPLORER_TABS: readonly ExplorerTab[] = [
  "strategy",
  "simulator",
  "replay",
  "pace",
  "overtakes-pits",
  "speed-weather",
  "results-feed",
];

function parseExplorerTab(raw: string | null): ExplorerTab {
  if (raw && (VALID_EXPLORER_TABS as readonly string[]).includes(raw)) {
    return raw as ExplorerTab;
  }
  return "strategy";
}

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
  } = useSlipstreamStore();

  const parsedYear = Number(params.year);
  const parsedRound = Number(params.round);
  const year =
    Number.isInteger(parsedYear) && parsedYear >= 1950 ? parsedYear : selectedSeason;
  const round =
    Number.isInteger(parsedRound) && parsedRound >= 1 ? parsedRound : selectedRound;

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

  const activeTab = parseExplorerTab(searchParams.get("tab"));

  // Seven tabs do not fit on a phone: keep the open one in view, also when arriving from a link.
  const tabScroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = tabScroller.current;
    const tab = scroller?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (scroller && tab) scroller.scrollLeft = tab.offsetLeft - (scroller.clientWidth - tab.offsetWidth) / 2;
  }, [activeTab, raceDetail]);

  const handleTabChange = useCallback(
    (next: unknown) => {
      const resolved = parseExplorerTab(typeof next === "string" ? next : null);
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (resolved === "strategy") {
            updated.delete("tab");
          } else {
            updated.set("tab", resolved);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  // Shared Tab 1 Strategy Highlight State (synced across PositionTraceChart & TyreStrategyChart)
  const [strategyScope, setStrategyScope] = useState<StrategyScope>("top8");
  const [strategyCustomDrivers, setStrategyCustomDrivers] = useState<string[]>([]);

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
    if (availableSessions.length === 0) return selectedSession || "Race";
    if (urlSession && availableSessions.includes(urlSession)) return urlSession;
    if (availableSessions.includes(selectedSession)) return selectedSession;
    if (availableSessions.includes("Race")) return "Race";
    return availableSessions[availableSessions.length - 1];
  }, [availableSessions, selectedSession, urlSession]);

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

  // Reset Tab 1 highlight selection when changing GP or session
  useEffect(() => {
    setStrategyScope("top8");
    setStrategyCustomDrivers([]);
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
      setLapsUnavailableMsg(
        "Session telemetry is not yet published for this Grand Prix.",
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
          `Lap telemetry bundle unavailable for ${activeSession}. Official classifications & pit stop metrics remain available below.`,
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

  const orderedDrivers = useMemo(
    () => getOrderedDriverCodes(parsedLaps, driverMap, activeSession),
    [parsedLaps, driverMap, activeSession],
  );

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

  // Shared Tab 1 Highlight Set
  const handleStrategyScopeChange = useCallback((nextScope: StrategyScope) => {
    setStrategyScope(nextScope);
    if (nextScope !== "custom") {
      setStrategyCustomDrivers([]);
    }
  }, []);

  const handleToggleStrategyDriver = useCallback((code: string) => {
    setStrategyScope("custom");
    setStrategyCustomDrivers((prev) => {
      if (prev.includes(code)) {
        const next = prev.filter((c) => c !== code);
        if (next.length === 0) {
          setStrategyScope("top8");
        }
        return next;
      }
      return [...prev, code];
    });
  }, []);

  const handleResetStrategyHighlight = useCallback(() => {
    setStrategyScope("top8");
    setStrategyCustomDrivers([]);
  }, []);

  const strategyHighlightedSet = useMemo<Set<string> | null>(() => {
    if (orderedDrivers.length === 0) return null;
    if (strategyScope === "all") return null;
    if (strategyScope === "custom") {
      const valid = strategyCustomDrivers.filter((c) => orderedDrivers.includes(c));
      return valid.length > 0 ? new Set(valid) : new Set(orderedDrivers.slice(0, 8));
    }
    if (strategyScope === "top10") {
      return orderedDrivers.length <= 10 ? null : new Set(orderedDrivers.slice(0, 10));
    }
    if (strategyScope === "midfield") {
      const mid = orderedDrivers.slice(8, 16);
      return mid.length > 0 ? new Set(mid) : new Set(orderedDrivers.slice(0, 8));
    }
    // Default: Top 8 highlighted
    return orderedDrivers.length <= 8 ? null : new Set(orderedDrivers.slice(0, 8));
  }, [orderedDrivers, strategyScope, strategyCustomDrivers]);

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
              Unable to Load Race Weekend
            </h2>
            <p className="text-xs text-zinc-400">
              {raceError ??
                `Round ${round} of the ${year} season could not be found.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button variant="secondary" onClick={() => setReloadNonce((n) => n + 1)}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Request
            </Button>
            <Link
              to={`/${year}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {year} Season
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const eventNameForAssets = sessionBundle?.eventName ?? raceDetail.race.tiEventName;

  return (
    <div className="space-y-5">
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
      />

      {lapsUnavailableMsg && !sessionLoading && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>{lapsUnavailableMsg}</span>
        </div>
      )}

      {/* 7 Crisp Single-Row Analytics Tabs synced with ?tab= */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <div className="sticky top-14 z-30 -mx-3 border-y border-white/[0.06] bg-background/95 px-3 py-2 backdrop-blur-md sm:-mx-5 sm:px-5">
          <div ref={tabScroller} className="flex w-full overflow-x-auto">
            <TabsList className="min-w-full shrink-0 flex-nowrap justify-start">
              <TabsTrigger value="strategy" className="shrink-0 whitespace-nowrap">
                <Layers className="h-3.5 w-3.5 text-red-400" />
                Strategy
              </TabsTrigger>
              <TabsTrigger value="simulator" className="shrink-0 whitespace-nowrap">
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                Simulator
              </TabsTrigger>
              <TabsTrigger value="replay" className="shrink-0 whitespace-nowrap">
                <Play className="h-3.5 w-3.5 text-rose-400" />
                Replay
              </TabsTrigger>
              <TabsTrigger value="pace" className="shrink-0 whitespace-nowrap">
                <Timer className="h-3.5 w-3.5 text-orange-400" />
                Pace &amp; Gaps
              </TabsTrigger>
              <TabsTrigger value="overtakes-pits" className="shrink-0 whitespace-nowrap">
                <ArrowRightLeft className="h-3.5 w-3.5 text-emerald-400" />
                Overtakes &amp; Pits
              </TabsTrigger>
              <TabsTrigger value="speed-weather" className="shrink-0 whitespace-nowrap">
                <Gauge className="h-3.5 w-3.5 text-cyan-400" />
                Speed &amp; Weather
              </TabsTrigger>
              <TabsTrigger value="results-feed" className="shrink-0 whitespace-nowrap">
                <Radio className="h-3.5 w-3.5 text-sky-400" />
                Results &amp; Feed
              </TabsTrigger>
            </TabsList>
          </div>
        </div>

        {/* Tab 1: Strategy (Synced Position Trace + Tyre Strategy) */}
        <TabsContent value="strategy" className="space-y-5">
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
            scope={strategyScope}
            onScopeChange={handleStrategyScopeChange}
            customDrivers={strategyCustomDrivers}
            onToggleCustomDriver={handleToggleStrategyDriver}
            onResetHighlight={handleResetStrategyHighlight}
            highlightedSet={strategyHighlightedSet}
          />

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

        {/* Tab 5: Results & Feed (Classification + Mini-Sectors + Ideal Lap + RCM + Context Radio) */}
        <TabsContent value="results-feed" className="space-y-5">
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

          <MobileFold label="Race control messages and team radio">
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
              eventName={eventNameForAssets}
              activeSession={activeSession}
              driverMap={driverMap}
              loading={sessionLoading}
            />
          </div>
          </MobileFold>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default RaceExplorerPage;
