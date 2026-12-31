import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
  AlertCircle,
  Calendar,
  Loader2,
  RefreshCw,
  Swords,
  Trophy,
  Wrench,
} from "@/components/ui/icons";
import type { DhlPitStopRow, SeasonOverviewResponse } from "@shared/types";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { HERO } from "@shared/season-headline";
import { hasLapData } from "@shared/f1-constants";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { Deferred } from "@/components/ui/deferred";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MobileFold } from "@/components/ui/mobile-fold";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FirstPaint } from "@/modules/season/components/FirstPaint";
import { NextRaceCard } from "@/modules/season/components/NextRaceCard";
import { OnboardingWelcome } from "@/modules/season/components/OnboardingWelcome";
import { SeasonKpiStrip } from "@/modules/season/components/SeasonKpiStrip";
import { LatestRaceInSixty } from "@/modules/season/components/LatestRaceInSixty";
import { PersonalHome } from "@/modules/season/components/PersonalHome";
import { ChampionshipProgression } from "@/modules/season/components/ChampionshipProgression";
import { TimeMachine } from "@/modules/season/components/TimeMachine";
import { SeasonResultsMatrix } from "@/modules/season/components/SeasonResultsMatrix";
import { TeammateH2HSection } from "@/modules/season/components/TeammateH2HSection";
import { PowerUnitBattlePanel } from "@/modules/season/components/PowerUnitBattlePanel";
import { DhlPitStopAnalytics } from "@/modules/season/components/DhlPitStopAnalytics";
import { SeasonCalendarGrid } from "@/modules/season/components/SeasonCalendarGrid";
import { t } from "@/lib/i18n";
import { latestResultRound } from "@/lib/spoiler-free";
import { RevealGate } from "@/components/ui/reveal-gate";

type WorkspaceTab = "championship" | "teams" | "pitstops" | "calendar";

const VALID_TABS: readonly WorkspaceTab[] = [
  "championship",
  "teams",
  "pitstops",
  "calendar",
];

function parseWorkspaceTab(raw: string | null): WorkspaceTab {
  if (raw && (VALID_TABS as readonly string[]).includes(raw)) {
    return raw as WorkspaceTab;
  }
  return "championship";
}

function SeasonOverviewSkeleton({ year }: { year: number }) {
  return (
    <div className="space-y-5">
      <FirstPaint year={year} fallback={
        <div className="space-y-4">
          <Skeleton className="h-7 w-40" />
          <div className={HERO.grid}>
            <Skeleton className="h-[22rem] rounded-2xl sm:h-[24rem]" />
            <Skeleton className="h-[22rem] rounded-2xl sm:h-[24rem]" />
          </div>
        </div>
      } />

      {/* 4 Benchmark Tiles Skeleton */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-3.5 space-y-2.5"
          >
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3.5 w-full" />
          </div>
        ))}
      </div>

      {/* Sticky Workspace Tab Bar Skeleton */}
      <div className="flex gap-2 border-y border-white/[0.06] py-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-8 w-24" />
      </div>

      {/* Progression Chart + Table Skeleton */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Skeleton className="h-[460px] rounded-xl xl:col-span-8" />
        <Skeleton className="h-[460px] rounded-xl xl:col-span-4" />
      </div>
    </div>
  );
}

export function SeasonOverviewPage() {
  const { year: yearParam } = useParams<{ year?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedSeason = useSlipstreamStore((s) => s.selectedSeason);
  const setSeason = useSlipstreamStore((s) => s.setSeason);
  const locale = useSlipstreamStore((s) => s.language);

  const parsedYear = yearParam ? Number(yearParam) : Number.NaN;
  const activeYear =
    Number.isInteger(parsedYear) && parsedYear >= 1950 && parsedYear <= 2100
      ? parsedYear
      : selectedSeason;

  // Stop times start in 2018; older pit lane times are on each race page.
  const hasPitTab = hasLapData(activeYear);
  const requestedTab = parseWorkspaceTab(searchParams.get("tab"));
  const activeTab = requestedTab === "pitstops" && !hasPitTab ? "championship" : requestedTab;

  const handleTabChange = useCallback(
    (next: unknown) => {
      const resolved = parseWorkspaceTab(typeof next === "string" ? next : null);
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (resolved === "championship") {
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

  const [overview, setOverview] = useState<SeasonOverviewResponse | null>(null);
  const [dhlPitStops, setDhlPitStops] = useState<DhlPitStopRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pitStopsLoading, setPitStopsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  // Keep global store synchronized with route param
  useEffect(() => {
    if (activeYear !== selectedSeason) {
      setSeason(activeYear);
    }
  }, [activeYear, selectedSeason, setSeason]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPitStopsLoading(true);
    setError(null);

    api
      .getSeasonOverview(activeYear)
      .then((res) => {
        if (cancelled) return;
        setOverview(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : `Failed to load ${activeYear} season overview.`;
        setError(message);
        setOverview(null);
        setLoading(false);
      });

    if (!hasPitTab) {
      setDhlPitStops([]);
      setPitStopsLoading(false);
    } else api
      .getSeasonPitStops(activeYear)
      .then((res) => {
        if (cancelled) return;
        setDhlPitStops(res.dhlPitStops ?? []);
        setPitStopsLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDhlPitStops([]);
        setPitStopsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeYear, hasPitTab, retryCount]);

  const handleRetry = useCallback(() => {
    setRetryCount((c) => c + 1);
  }, []);

  if (loading && !overview) {
    return <SeasonOverviewSkeleton year={activeYear} />;
  }

  if (error || !overview) {
    return (
      <Card className="mx-auto my-8 max-w-xl">
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-red-500/30 bg-red-500/12 text-red-400">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-white">
              {t("season.error.title", locale, { year: activeYear })}
            </h2>
            <p className="max-w-md text-xs text-zinc-400">
              {error ?? t("season.error.empty", locale)}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="secondary" onClick={handleRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              {t("season.error.retry", locale)}
            </Button>
            <Link to="/2026" className={buttonVariants({ variant: "outline" })}>
              {t("season.error.return", locale)}
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const isSyncing = loading && Boolean(overview);
  // The progression chart and the results matrix include the latest round, so they wait for its reveal (P06).
  const latestRound = latestResultRound(overview.races);

  return (
    <div className="relative">
      {isSyncing && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none sticky top-[60px] z-40 flex h-0 items-start justify-end overflow-visible"
        >
          <Badge
            variant="primary"
            className="border-red-500/40 bg-surface-raised/95 font-mono text-xs text-red-200 shadow-lg shadow-black/50 backdrop-blur-md"
          >
            <Loader2 className="h-3 w-3 animate-spin text-red-400" />
            {t("season.syncing", locale, { year: activeYear })}
          </Badge>
        </div>
      )}

      <div
        className={cn(
          "space-y-5 transition-opacity duration-200",
          isSyncing && "opacity-85",
        )}
      >
        <OnboardingWelcome overview={overview} />
        <NextRaceCard overview={overview} />
        <SeasonKpiStrip overview={overview} />
        <PersonalHome overview={overview} year={activeYear} />

      {/* 4 Focused Workspace Tabs synced with ?tab= */}
      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        className="gap-5"
      >
        {/* Sticky Workspace Tab Bar */}
        <div data-sticky-tabbar className="sticky top-14 z-30 -mx-3 border-y border-border bg-background/95 px-3 py-2 backdrop-blur-md sm:-mx-5 sm:px-5">
          <TabsList className="flex w-full overflow-x-auto sm:inline-flex sm:w-auto">
            <TabsTrigger value="championship" className="flex-1 px-1.5 sm:px-3">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              {t("season.tab.standings", locale)}
            </TabsTrigger>
            <TabsTrigger value="teams" className="flex-1 px-1.5 sm:px-3">
              <Swords className="h-3.5 w-3.5 text-emerald-400" />
              {t("season.tab.teams", locale)}
            </TabsTrigger>
            {hasPitTab && (
            <TabsTrigger value="pitstops" className="flex-1 px-1.5 sm:px-3">
              <Wrench className="h-3.5 w-3.5 text-amber-300" />
              {t("season.tab.pitstops", locale)}
            </TabsTrigger>
            )}
            <TabsTrigger value="calendar" className="flex-1 px-1.5 sm:px-3">
              <Calendar className="h-3.5 w-3.5 text-red-400" />
              {t("season.tab.calendar", locale)}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab 1: Championship Progression + Results Heatmap Matrix */}
        <TabsContent value="championship" className="space-y-8">
          <LatestRaceInSixty overview={overview} compact />
          <RevealGate year={activeYear} round={latestRound}>
          <Deferred minHeight={900}>
            <ChampionshipProgression overview={overview} />
          </Deferred>
          </RevealGate>
          <LatestRaceInSixty overview={overview} />
          <TimeMachine overview={overview} year={activeYear} />
          <RevealGate year={activeYear} round={latestRound}>
          <MobileFold label={t("season.resultsFold", locale)}>
          <Deferred minHeight={700}>
            <SeasonResultsMatrix
              year={activeYear}
              races={overview.races}
              resultsMatrix={overview.resultsMatrix}
              entrants={overview.entrants}
            />
          </Deferred>
          </MobileFold>
          </RevealGate>
        </TabsContent>

        {/* Tab 2: Teammate H2H + 100% Reliability + Power Unit Battle */}
        <TabsContent value="teams" className="space-y-8">
          <RevealGate year={activeYear} round={latestRound}>
          <TeammateH2HSection
            year={activeYear}
            teammateH2H={overview.teammateH2H}
            reliability={overview.reliability}
            entrants={overview.entrants}
          />
          <PowerUnitBattlePanel overview={overview} />
          </RevealGate>
        </TabsContent>

        {/* Tab 3: DHL Pit Stop Lab */}
        <TabsContent value="pitstops">
          <RevealGate year={activeYear} round={latestRound}>
          <DhlPitStopAnalytics
            year={activeYear}
            races={overview.races}
            entrants={overview.entrants}
            dhlTeamSummary={overview.dhlTeamSummary}
            dhlPitStops={dhlPitStops}
            pitStopsLoading={pitStopsLoading}
          />
          </RevealGate>
        </TabsContent>

        {/* Tab 4: Calendar & Circuit Blueprints */}
        <TabsContent value="calendar">
          <SeasonCalendarGrid
            year={activeYear}
            races={overview.races}
            entrants={overview.entrants}
          />
        </TabsContent>
      </Tabs>
      </div>
    </div>
  );
}

export default SeasonOverviewPage;
