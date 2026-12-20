import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { AlertCircle, GitCompareArrows, Loader2, RefreshCw, RotateCcw } from "@/components/ui/icons";
import type { CrossSeasonCompareResponse } from "@shared/types";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CompareSelectorDeck } from "@/components/compare/CompareSelectorDeck";
import { HeadToHeadHeroCard } from "@/components/compare/HeadToHeadHeroCard";
import { CompareAnalyticsRow } from "@/components/compare/CompareAnalyticsRow";
import { SharedCircuitsDuelTable } from "@/components/compare/SharedCircuitsDuelTable";
import {
  DEFAULT_COMPARE_SELECTION,
  formatDriverYearTag,
  resolveDuelColors,
  type CompareSelection,
} from "@/components/compare/compare-helpers";

function parseYearParam(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isInteger(parsed) && parsed >= 1950 && parsed <= 2100) {
    return parsed;
  }
  return fallback;
}

function parseSelectionFromParams(searchParams: URLSearchParams): CompareSelection {
  const driverA = searchParams.get("driverA")?.trim() || DEFAULT_COMPARE_SELECTION.driverA;
  const yearA = parseYearParam(searchParams.get("yearA"), DEFAULT_COMPARE_SELECTION.yearA);
  const driverB = searchParams.get("driverB")?.trim() || DEFAULT_COMPARE_SELECTION.driverB;
  const yearB = parseYearParam(searchParams.get("yearB"), DEFAULT_COMPARE_SELECTION.yearB);
  return { driverA, yearA, driverB, yearB };
}

function ComparePageSkeleton() {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/[0.08] bg-[#0e1016]/95 p-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto_1fr] items-center">
          <div className="flex items-center gap-3">
            <Skeleton className="h-16 w-16 rounded-full" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-3.5 w-32" />
            </div>
          </div>
          <Skeleton className="h-16 w-24 rounded-xl" />
          <div className="flex items-center justify-end gap-3">
            <div className="space-y-2 flex-1 flex flex-col items-end">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-3.5 w-32" />
            </div>
            <Skeleton className="h-16 w-16 rounded-full" />
          </div>
        </div>
        <div className="space-y-3 pt-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-7 w-full" />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Skeleton className="h-[380px] rounded-xl lg:col-span-5" />
        <Skeleton className="h-[380px] rounded-xl lg:col-span-7" />
      </div>

      <Skeleton className="h-[360px] w-full rounded-xl" />
    </div>
  );
}

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const selection = useMemo(
    () => parseSelectionFromParams(searchParams),
    [searchParams],
  );

  const [data, setData] = useState<CrossSeasonCompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const handleChangeSelection = useCallback(
    (next: CompareSelection) => {
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          updated.set("driverA", next.driverA);
          updated.set("yearA", String(next.yearA));
          updated.set("driverB", next.driverB);
          updated.set("yearB", String(next.yearB));
          return updated;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .compareDrivers({
        driverA: selection.driverA,
        yearA: selection.yearA,
        driverB: selection.driverB,
        yearB: selection.yearB,
      })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : "Failed to load cross-season driver comparison.";
        setError(message);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    selection.driverA,
    selection.yearA,
    selection.driverB,
    selection.yearB,
    retryCount,
  ]);

  const colors = useMemo(() => {
    if (!data) {
      return {
        colorA: "#3671C6",
        colorB: "#FACC15",
        rawTeamColorB: "#3671C6",
        isContrastOverride: true,
      };
    }
    return resolveDuelColors(data.driverA, data.driverB);
  }, [data]);

  const effectiveSelection = useMemo<CompareSelection>(
    () =>
      data
        ? {
            driverA: data.driverA.driverId,
            yearA: data.driverA.seasonYear,
            driverB: data.driverB.driverId,
            yearB: data.driverB.seasonYear,
          }
        : selection,
    [data, selection],
  );

  const handleResetDefault = useCallback(() => {
    handleChangeSelection(DEFAULT_COMPARE_SELECTION);
  }, [handleChangeSelection]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Editorial Top Header */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-widest text-red-400 uppercase">
            <GitCompareArrows className="h-3.5 w-3.5" />
            Cross-Season &amp; Cross-Era Comparator
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-[26px]">
            Head-to-Head Era Telemetry Duel
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {loading && data && (
            <Badge variant="primary" className="font-mono text-[11px]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Updating Duel
            </Badge>
          )}
          {data && (
            <>
              <Badge variant="mono" className="text-[11px]">
                {formatDriverYearTag(data.driverA.driverCode, data.driverA.seasonYear)} vs{" "}
                {formatDriverYearTag(data.driverB.driverCode, data.driverB.seasonYear)}
              </Badge>
              <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                {data.sharedCircuits.length} Shared Circuits
              </Badge>
            </>
          )}
        </div>
      </div>

      {/* Featured Presets + Dual Selector Deck */}
      <CompareSelectorDeck
        selection={effectiveSelection}
        availableDrivers={data?.availableDrivers ?? []}
        colorA={colors.colorA}
        colorB={colors.colorB}
        isContrastOverride={colors.isContrastOverride}
        isFetching={loading}
        onChangeSelection={handleChangeSelection}
      />

      {/* Error State Banner */}
      {error && (
        <Card className="border-red-500/30 bg-red-950/15">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-red-200">
                  Unable to load requested driver comparison
                </p>
                <p className="font-mono text-[11px] text-zinc-400">{error}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setRetryCount((c) => c + 1)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetDefault}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Default
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Initial Load Skeleton */}
      {!data && loading && <ComparePageSkeleton />}

      {/* Main Analytics Content (stays mounted during re-fetch for smooth NumberFlow transitions) */}
      {data && (
        <div
          className={
            loading
              ? "space-y-4 sm:space-y-5 opacity-85 transition-opacity duration-200"
              : "space-y-4 sm:space-y-5 transition-opacity duration-200"
          }
        >
          {/* Head-to-Head Hero Duel Card */}
          <HeadToHeadHeroCard
            driverA={data.driverA}
            driverB={data.driverB}
            colorA={colors.colorA}
            colorB={colors.colorB}
          />

          {/* 2-Column Analytics Row: 6-Axis Radar + Cumulative Points Progression */}
          <CompareAnalyticsRow
            driverA={data.driverA}
            driverB={data.driverB}
            colorA={colors.colorA}
            colorB={colors.colorB}
          />

          {/* Shared Circuits Head-to-Head Era Duel Table + 1-Click Telemetry Overlay */}
          <SharedCircuitsDuelTable
            sharedCircuits={data.sharedCircuits}
            driverA={data.driverA}
            driverB={data.driverB}
            colorA={colors.colorA}
            colorB={colors.colorB}
          />
        </div>
      )}
    </div>
  );
}

export default ComparePage;
