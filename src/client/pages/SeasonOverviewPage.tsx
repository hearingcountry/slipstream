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
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { Deferred } from "@/components/ui/deferred";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FirstPaint } from "@/components/season/FirstPaint";
import { SeasonKpiStrip } from "@/components/season/SeasonKpiStrip";
import { LatestRaceInSixty } from "@/components/season/LatestRaceInSixty";
import { ChampionshipProgression } from "@/components/season/ChampionshipProgression";
import { SeasonResultsMatrix } from "@/components/season/SeasonResultsMatrix";
import { TeammateH2HSection } from "@/components/season/TeammateH2HSection";
import { PowerUnitBattlePanel } from "@/components/season/PowerUnitBattlePanel";
import { DhlPitStopAnalytics } from "@/components/season/DhlPitStopAnalytics";
import { SeasonCalendarGrid } from "@/components/season/SeasonCalendarGrid";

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
      {/* Compact Header Strip Skeleton */}
      <FirstPaint year={year} fallback={
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-7 w-72 max-w-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-5 w-28" />
          </div>
        </div>
      } />

      {/* Featured 2-Col Spotlight Skeleton */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-5 space-y-4">
          <Skeleton className="h-3.5 w-32" />
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 sm:gap-4">
              <Skeleton className="h-12 w-12 sm:h-16 sm:w-16 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            </div>
            <Skeleton className="h-10 w-20" />
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-5 space-y-4">
          <Skeleton className="h-3.5 w-32" />
          <div className="flex items-end justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="h-10 w-36" />
          </div>
        </div>
      </div>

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

  const parsedYear = yearParam ? Number(yearParam) : Number.NaN;
  const activeYear =
    Number.isInteger(parsedYear) && parsedYear >= 1950 && parsedYear <= 2100
      ? parsedYear
      : selectedSeason;

  const activeTab = parseWorkspaceTab(searchParams.get("tab"));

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

    api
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
  }, [activeYear, retryCount]);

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
              Unable to load {activeYear} Season Telemetry
            </h2>
            <p className="max-w-md text-xs text-zinc-400">
              {error ?? "Season analytics payload was empty."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="secondary" onClick={handleRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Telemetry Sync
            </Button>
            <Link to="/2026" className={buttonVariants({ variant: "outline" })}>
              Return to 2026 Season
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const isSyncing = loading && Boolean(overview);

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
            className="border-red-500/40 bg-surface-raised/95 font-mono text-[11px] text-red-200 shadow-lg shadow-black/50 backdrop-blur-md"
          >
            <Loader2 className="h-3 w-3 animate-spin text-red-400" />
            Syncing {activeYear}…
          </Badge>
        </div>
      )}

      <div
        className={cn(
          "space-y-5 transition-opacity duration-200",
          isSyncing && "opacity-85",
        )}
      >
        {/* Compact Hero Bento 2+4 Spotlight */}
        <SeasonKpiStrip overview={overview} />
        <LatestRaceInSixty overview={overview} />

      {/* 4 Focused Workspace Tabs synced with ?tab= */}
      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        className="gap-5"
      >
        {/* Sticky Workspace Tab Bar */}
        <div className="sticky top-14 z-30 -mx-3 border-y border-border bg-background/95 px-3 py-2 backdrop-blur-md sm:-mx-5 sm:px-5">
          <div className="flex items-center justify-between gap-3 overflow-x-auto">
            <TabsList className="shrink-0 flex-nowrap">
              <TabsTrigger value="championship">
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                Championship
              </TabsTrigger>
              <TabsTrigger value="teams">
                <Swords className="h-3.5 w-3.5 text-emerald-400" />
                Teams & Power Units
              </TabsTrigger>
              <TabsTrigger value="pitstops">
                <Wrench className="h-3.5 w-3.5 text-amber-300" />
                DHL Pit Lab
              </TabsTrigger>
              <TabsTrigger value="calendar">
                <Calendar className="h-3.5 w-3.5 text-red-400" />
                Calendar
                <span className="ml-0.5 font-mono text-[11px] text-zinc-500">
                  {overview.races.length}
                </span>
              </TabsTrigger>
            </TabsList>

          </div>
        </div>

        {/* Tab 1: Championship Progression + Results Heatmap Matrix */}
        <TabsContent value="championship" className="space-y-8">
          <Deferred minHeight={900}>
            <ChampionshipProgression overview={overview} />
          </Deferred>
          <Deferred minHeight={700}>
            <SeasonResultsMatrix
              year={activeYear}
              races={overview.races}
              resultsMatrix={overview.resultsMatrix}
              entrants={overview.entrants}
            />
          </Deferred>
        </TabsContent>

        {/* Tab 2: Teammate H2H + 100% Reliability + Power Unit Battle */}
        <TabsContent value="teams" className="space-y-8">
          <TeammateH2HSection
            year={activeYear}
            teammateH2H={overview.teammateH2H}
            reliability={overview.reliability}
            entrants={overview.entrants}
          />
          <PowerUnitBattlePanel overview={overview} />
        </TabsContent>

        {/* Tab 3: DHL Pit Stop Lab */}
        <TabsContent value="pitstops">
          <DhlPitStopAnalytics
            year={activeYear}
            races={overview.races}
            entrants={overview.entrants}
            dhlTeamSummary={overview.dhlTeamSummary}
            dhlPitStops={dhlPitStops}
            pitStopsLoading={pitStopsLoading}
          />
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
