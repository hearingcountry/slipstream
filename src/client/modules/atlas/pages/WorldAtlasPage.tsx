import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import {
  AlertCircle,
  ArrowUpRight,
  FileCheck2,
  Flag,
  Globe2,
  Loader2,
  Plane,
  RefreshCw,
  Route,
} from "@/components/ui/icons";
import { hasLapData } from "@shared/f1-constants";
import type { CircuitAtlasEntry, CircuitAtlasResponse } from "@shared/types";
import { api } from "@/lib/api";
import { formatNumber, intlLocale, t } from "@/lib/i18n";
import { latestResultRound } from "@/lib/spoiler-free";
import { cn } from "@/lib/utils";
import { useRoundReveal } from "@/store/useRoundReveal";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { Badge } from "@/components/ui/badge";
import { RevealGate } from "@/components/ui/reveal-gate";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { WorldCalendarMap } from "@/modules/atlas/components/WorldCalendarMap";
import { RoundTimelineStrip } from "@/modules/atlas/components/RoundTimelineStrip";
import { CircuitDossierPanel } from "@/modules/atlas/components/CircuitDossierPanel";
import {
  formatShortGpLabel,
  formatWholeNumber,
  getContractStatusKey,
  hexToRgba,
  type MapColorMode,
} from "@/modules/atlas/components/atlas-utils";

const EARTH_EQUATOR_KM = 40075;


/** A circuit with the round's result removed: winner, pole, fastest lap, passes and that season's pole point (P06). */
function withoutRoundResult(circuit: CircuitAtlasEntry, seasonYear: number): CircuitAtlasEntry {
  return {
    ...circuit,
    winnerDriverCode: null,
    winnerDriverName: null,
    winnerTeamColor: null,
    poleDriverCode: null,
    fastestLapTime: null,
    overtakesCount: null,
    eraEvolution: (circuit.eraEvolution ?? []).map((pt) =>
      pt.year === seasonYear && pt.round === circuit.round
        ? { ...pt, poleMillis: null, poleText: null, poleDriverCode: null, poleTeamColor: null, winnerDriverCode: null, winnerTeamColor: null }
        : pt,
    ),
  };
}

function AtlasKpiTile({
  accentColor,
  label,
  icon,
  children,
  className,
}: {
  accentColor: string;
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 p-3.5 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset] transition-colors hover:border-white/[0.15]", className)}>
      <div
        className="absolute inset-x-0 top-0 h-[2px]"
        style={{ backgroundColor: accentColor }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-14 opacity-55"
        style={{
          background: `radial-gradient(ellipse 80% 70% at 50% 0%, ${hexToRgba(accentColor, 0.14)}, transparent 75%)`,
        }}
      />
      <div className="relative flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-400">
          {label}
        </span>
        <span className="text-zinc-500">{icon}</span>
      </div>
      <div className="relative mt-2.5 flex flex-1 flex-col justify-end">{children}</div>
    </div>
  );
}

function WorldAtlasSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-3 w-44" />
          <Skeleton className="h-7 w-72 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-32" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 max-sm:[&>:nth-child(-n+2)]:hidden lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-3.5 space-y-2.5"
          >
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-3 w-44" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7 xl:col-span-8">
          <Skeleton className="h-[480px] w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-5 xl:col-span-4">
          <Skeleton className="h-[620px] w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function WorldAtlasPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedSeason = useSlipstreamStore((s) => s.selectedSeason);
  const setSeason = useSlipstreamStore((s) => s.setSeason);
  const locale = useSlipstreamStore((s) => s.language);

  const rawYearParam = searchParams.get("year");
  const parsedYearParam = rawYearParam ? Number.parseInt(rawYearParam, 10) : NaN;
  const hasValidYearParam =
    Number.isInteger(parsedYearParam) &&
    parsedYearParam >= 1950 &&
    parsedYearParam <= 2100;

  const year = hasValidYearParam ? parsedYearParam : selectedSeason;
  const requestedCircuitParam = searchParams.get("circuit");

  // Sync valid ?year= query parameter back into global Zustand season store
  useEffect(() => {
    if (hasValidYearParam && parsedYearParam !== selectedSeason) {
      setSeason(parsedYearParam);
    }
  }, [hasValidYearParam, parsedYearParam, selectedSeason, setSeason]);

  const [atlas, setAtlas] = useState<CircuitAtlasResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [geoJson, setGeoJson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [geoJsonLoading, setGeoJsonLoading] = useState(true);

  const [selectedRound, setSelectedRound] = useState<number | null>(null);
  const lastSelectedCircuitIdRef = useRef<string | null>(requestedCircuitParam);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const lapData = hasLapData(year);
  const [pickedColorMode, setColorMode] = useState<MapColorMode>("contract");
  // Contracts, tyres and the circuit outlines describe recent seasons only.
  const colorMode = lapData ? pickedColorMode : "winner";

  // 1. Fetch World Atlas dataset for active season
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getWorldAtlas(year)
      .then((res) => {
        if (cancelled) return;
        setAtlas(res);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("atlas.page.loadFailedDefault", localeRef.current));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [year, reloadNonce]);

  // 2. Fetch real circuit GeoJSON once (non-blocking; graceful SVG fallback)
  useEffect(() => {
    if (!lapData) return;
    let cancelled = false;
    setGeoJsonLoading(true);

    api
      .getCircuitGeoJson()
      .then((fc) => {
        if (!cancelled) {
          setGeoJson(fc);
          setGeoJsonLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGeoJsonLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [lapData]);

  // The latest round's result waits for a reveal (P06, DEC-009). Everything below reads the masked copy.
  const seasonYear = atlas?.seasonYear ?? year;
  const latestRound = useMemo(
    () => (atlas ? latestResultRound(atlas.circuits.map((c) => ({ round: c.round, winnerDriverId: c.winnerDriverCode }))) : null),
    [atlas],
  );
  const { visible: latestVisible } = useRoundReveal(seasonYear, latestRound ?? 0);
  const hiddenRound = latestRound != null && !latestVisible ? latestRound : null;

  // Keep selectedRound valid across season changes (preserving matching circuit venue when possible)
  const sortedCircuits = useMemo(() => {
    if (!atlas) return [];
    return [...atlas.circuits]
      .sort((a, b) => a.round - b.round)
      .map((c) => (c.round === hiddenRound ? withoutRoundResult(c, seasonYear) : c));
  }, [atlas, hiddenRound, seasonYear]);

  useEffect(() => {
    if (sortedCircuits.length === 0) return;
    const preferredCircuitId = requestedCircuitParam ?? lastSelectedCircuitIdRef.current;
    setSelectedRound((prevRound) => {
      if (prevRound != null && preferredCircuitId) {
        const existing = sortedCircuits.find(
          (c) => c.round === prevRound && c.circuitId === preferredCircuitId,
        );
        if (existing) {
          lastSelectedCircuitIdRef.current = existing.circuitId;
          return prevRound;
        }
      }
      const matchingVenue = preferredCircuitId
        ? sortedCircuits.find((c) => c.circuitId === preferredCircuitId)
        : undefined;
      const nextEntry = matchingVenue ?? sortedCircuits[0];
      lastSelectedCircuitIdRef.current = nextEntry.circuitId;
      return nextEntry.round;
    });
  }, [sortedCircuits, requestedCircuitParam]);

  const selectedCircuit = useMemo(() => {
    if (sortedCircuits.length === 0) return null;
    return sortedCircuits.find((c) => c.round === selectedRound) ?? sortedCircuits[0];
  }, [sortedCircuits, selectedRound]);

  const handleSelectRound = useCallback(
    (round: number) => {
      setSelectedRound(round);
      const match = sortedCircuits.find((c) => c.round === round);
      if (match) {
        lastSelectedCircuitIdRef.current = match.circuitId;
        setSearchParams(
          (prev) => {
            if (prev.get("circuit") === match.circuitId) return prev;
            const next = new URLSearchParams(prev);
            next.set("circuit", match.circuitId);
            return next;
          },
          { replace: true },
        );
      }
    },
    [sortedCircuits, setSearchParams],
  );

  // Derived KPI metrics
  const kpiStats = useMemo(() => {
    if (!atlas) {
      return {
        sprintCount: 0,
        completedCount: 0,
        longestLeg: null as CircuitAtlasResponse["legs"][number] | null,
        newCount: 0,
        finalYearCount: 0,
        rotationCount: 0,
        trackedContracts: 0,
        earthOrbits: 0,
      };
    }

    let sprintCount = 0;
    let completedCount = 0;
    let newCount = 0;
    let finalYearCount = 0;
    let rotationCount = 0;
    let trackedContracts = 0;

    for (const c of atlas.circuits) {
      if (c.hasSprint) sprintCount += 1;
      if (c.winnerDriverCode) completedCount += 1;
      if (c.contract) {
        trackedContracts += 1;
        const statusKey = getContractStatusKey(c.contract);
        if (statusKey === "New") newCount += 1;
        else if (statusKey === "Final Year") finalYearCount += 1;
        else if (statusKey === "Rotation") rotationCount += 1;
      }
    }

    let longestLeg: CircuitAtlasResponse["legs"][number] | null = null;
    for (const leg of atlas.legs) {
      if (!longestLeg || leg.distanceKm > longestLeg.distanceKm) {
        longestLeg = leg;
      }
    }

    return {
      sprintCount,
      completedCount,
      longestLeg,
      newCount,
      finalYearCount,
      rotationCount,
      trackedContracts,
      earthOrbits: atlas.totalFlightDistanceKm / EARTH_EQUATOR_KM,
    };
  }, [atlas]);

  if (loading && !atlas) {
    return <WorldAtlasSkeleton />;
  }

  if (error && !atlas) {
    return (
      <Card className="mx-auto max-w-xl border-red-500/25">
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-red-400">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-white">
              {t("atlas.page.loadFailed", locale, { year })}
            </h2>
            <p className="font-mono text-xs text-zinc-400">{error}</p>
          </div>
          <Button
            variant="secondary"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="mt-1"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("atlas.page.retrySync", locale)}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!atlas) return null;

  const isSyncing = loading && Boolean(atlas);
  // Indonesian writes 40075, not 40,075 (DEC-007)
  const numberFormat = locale === "en" ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 0, useGrouping: false };

  return (
    <div className="space-y-4">
      {/* Editorial Top Header */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-cyan-400">
            <Globe2 className="h-3.5 w-3.5" />
            <span>{t("atlas.page.eyebrow", locale)}</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-[26px]">
            {t("atlas.page.title", locale, { year: atlas.seasonYear })}
          </h1>
          <p className="max-w-2xl pt-1 text-sm leading-snug text-zinc-300">
            {t("atlas.page.intro", locale, {
              rounds: atlas.totalRounds,
              year: atlas.seasonYear,
              sprint: kpiStats.sprintCount > 0 ? t("atlas.page.introSprint", locale, { n: kpiStats.sprintCount }) : "",
              km: formatWholeNumber(atlas.totalFlightDistanceKm, locale),
              tyres: lapData ? t("atlas.page.introTyres", locale) : "",
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isSyncing && (
            <Badge
              variant="primary"
              role="status"
              aria-live="polite"
              className="font-mono text-xs"
            >
              <Loader2 className="h-3 w-3 animate-spin" />
              {t("atlas.page.syncing", locale, { year })}
            </Badge>
          )}
          <Badge variant="mono" className="text-xs max-sm:hidden">
            {t("atlas.page.circuits", locale, { n: atlas.totalRounds })}
          </Badge>
          {kpiStats.sprintCount > 0 && (
            <Badge variant="warning" className="font-mono text-xs max-sm:hidden">
              {t("atlas.page.sprintBadge", locale, { n: kpiStats.sprintCount })}
            </Badge>
          )}
        </div>
      </div>

      {/* Non-blocking Inline Error Banner when a season switch fails while retaining cached atlas */}
      {error && atlas && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <div className="min-w-0">
              <span className="font-semibold text-red-100">
                {t("atlas.page.loadFailed", locale, { year })}:
              </span>{" "}
              <span className="font-mono text-xs text-red-200/90">{error}</span>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="shrink-0 border-red-500/30 bg-red-950/50 text-red-100 hover:border-red-400/50 hover:bg-red-900/60"
          >
            <RefreshCw className="h-3 w-3" />
            {t("atlas.page.retry", locale)}
          </Button>
        </div>
      )}

      <div
        className={cn(
          "space-y-4 transition-opacity duration-200",
          isSyncing && "opacity-85",
        )}
      >
        {/* Top Tactical KPI Strip (<NumberFlow />) */}
      <NumberFlowGroup>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Total Rounds */}
          <AtlasKpiTile
            accentColor="#e10600"
            label={t("atlas.kpi.totalRounds", locale)}
            className="max-sm:hidden" // the intro sentence already says this
            icon={<Flag className="h-3.5 w-3.5 text-red-400" />}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold leading-none tabular-nums text-white">
                <NumberFlow
                  value={atlas.totalRounds}
                  locales={intlLocale(locale)}
                  format={numberFormat}
                  className="tabular-nums"
                  willChange
                />
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-zinc-400">
                {t("atlas.kpi.run", locale, { done: kpiStats.completedCount, total: atlas.totalRounds })}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              {kpiStats.sprintCount > 0
                ? t("atlas.kpi.sprintWeekends", locale, { n: kpiStats.sprintCount, year: atlas.seasonYear })
                : t("atlas.kpi.fullCalendar", locale, { year: atlas.seasonYear })}
            </p>
          </AtlasKpiTile>

          {/* 2. Total Air-Freight Distance */}
          <AtlasKpiTile
            accentColor="#38BDF8"
            label={t(lapData ? "atlas.kpi.travel" : "atlas.kpi.distance", locale)}
            className="max-sm:hidden"
            icon={<Plane className="h-3.5 w-3.5 text-sky-400" />}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold leading-none tabular-nums text-white">
                <NumberFlow
                  value={Math.round(atlas.totalFlightDistanceKm)}
                  locales={intlLocale(locale)}
                  format={numberFormat}
                  suffix=" km"
                  className="tabular-nums"
                  willChange
                />
              </span>
            </div>
            <p className="mt-1.5 font-mono text-xs tabular-nums text-zinc-400">
              {t("atlas.kpi.legs", locale, { n: atlas.legs.length })}{" "}
              <span className="text-sky-300">{formatNumber(kpiStats.earthOrbits, 2, locale)}×</span>{" "}
              {t("atlas.kpi.equator", locale)}
            </p>
          </AtlasKpiTile>

          {/* 3. Longest Flight Leg */}
          <AtlasKpiTile
            accentColor="#A855F7"
            label={t(lapData ? "atlas.kpi.longestLeg" : "atlas.kpi.longestTrip", locale)}
            icon={<Route className="h-3.5 w-3.5 text-purple-400" />}
          >
            {kpiStats.longestLeg ? (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono text-xl font-bold leading-none tabular-nums text-white">
                    <NumberFlow
                      value={Math.round(kpiStats.longestLeg.distanceKm)}
                      locales={intlLocale(locale)}
                      format={numberFormat}
                      suffix=" km"
                      className="tabular-nums"
                      willChange
                    />
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectRound(kpiStats.longestLeg!.toRound)}
                    className="inline-flex min-h-6 items-center gap-0.5 rounded bg-purple-500/15 px-1.5 py-0.5 font-mono text-xs font-semibold text-purple-300 transition hover:bg-purple-500/25 hover:text-white cursor-pointer"
                  >
                    R{String(kpiStats.longestLeg.fromRound).padStart(2, "0")}→R
                    {String(kpiStats.longestLeg.toRound).padStart(2, "0")}
                    <ArrowUpRight className="h-2.5 w-2.5" />
                  </button>
                </div>
                <p className="mt-1.5 truncate text-xs text-zinc-300">
                  {formatShortGpLabel(kpiStats.longestLeg.fromName)} →{" "}
                  {formatShortGpLabel(kpiStats.longestLeg.toName)}
                </p>
              </>
            ) : (
              <p className="font-mono text-xs text-zinc-500">{t("atlas.kpi.noLegs", locale)}</p>
            )}
          </AtlasKpiTile>

          {/* 4. Contracts Expiring / New; older seasons show the countries visited */}
          {!lapData ? (
            <AtlasKpiTile accentColor="#22D3EE" label={t("atlas.kpi.countries", locale)} icon={<Globe2 className="h-3.5 w-3.5 text-cyan-400" />}>
              <span className="font-mono text-2xl font-bold leading-none tabular-nums text-white">
                {new Set(atlas.circuits.map((c) => c.countryId)).size}
              </span>
            </AtlasKpiTile>
          ) : (
          <AtlasKpiTile
            accentColor={kpiStats.finalYearCount > 0 ? "#F59E0B" : "#22D3EE"}
            label={t("atlas.kpi.contracts", locale)}
            icon={<FileCheck2 className="h-3.5 w-3.5 text-cyan-400" />}
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono text-lg font-bold leading-none tabular-nums">
              <span className="text-cyan-300">
                <NumberFlow
                  value={kpiStats.newCount}
                  locales={intlLocale(locale)}
                  format={numberFormat}
                  suffix={` ${t("atlas.kpi.new", locale)}`}
                  className="tabular-nums"
                  willChange
                />
              </span>
              <span className="text-zinc-600 max-sm:hidden">·</span>
              <span className="text-amber-300">
                <NumberFlow
                  value={kpiStats.finalYearCount}
                  locales={intlLocale(locale)}
                  format={numberFormat}
                  suffix={` ${t("atlas.kpi.ending", locale)}`}
                  className="tabular-nums"
                  willChange
                />
              </span>
            </div>
            <p className="mt-1.5 font-mono text-xs tabular-nums text-zinc-400">
              {kpiStats.rotationCount > 0
                ? t("atlas.kpi.rotation", locale, { n: kpiStats.rotationCount, total: kpiStats.trackedContracts })
                : t("atlas.kpi.withContract", locale, { n: kpiStats.trackedContracts, total: atlas.totalRounds })}
            </p>
          </AtlasKpiTile>
          )}
        </section>
      </NumberFlowGroup>

      {/* Gate for the hidden round's result; renders nothing once it is revealed */}
      <RevealGate year={seasonYear} round={hiddenRound}>{null}</RevealGate>

      {/* Main Split Workspace (Map + Timeline on Left, Sticky Circuit Dossier on Right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Column */}
        <div className="flex flex-col gap-3 lg:col-span-7 xl:col-span-8">
          <WorldCalendarMap
            seasonYear={atlas.seasonYear}
            circuits={sortedCircuits}
            legs={atlas.legs}
            selectedRound={selectedCircuit?.round ?? null}
            onSelectRound={handleSelectRound}
            colorMode={colorMode}
            onColorModeChange={setColorMode}
          />

          <RoundTimelineStrip
            circuits={sortedCircuits}
            legs={atlas.legs}
            selectedRound={selectedCircuit?.round ?? null}
            onSelectRound={handleSelectRound}
            colorMode={colorMode}
          />
        </div>

        {/* Right Column (Sticky Dossier Panel on Desktop) */}
        <div className="lg:col-span-5 xl:col-span-4">
          {selectedCircuit ? (
            <div className="lg:sticky lg:top-[64px]">
              <CircuitDossierPanel
                seasonYear={atlas.seasonYear}
                entry={selectedCircuit}
                geoJson={lapData ? geoJson : null}
                geoJsonLoading={lapData && geoJsonLoading}
                contractsAttribution={atlas.contractsAttribution}
              />
            </div>
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-xs text-zinc-500">
                {t("atlas.page.empty", locale, { year: atlas.seasonYear })}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      </div>

      {/* Atlas Upstream Open-Data Attribution Bar */}
      <footer className="rounded-xl border border-white/[0.07] bg-surface-sunken/85 px-4 py-3 text-xs text-zinc-500">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-zinc-400">
            {t("atlas.page.sources", locale)}
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a
              href="https://github.com/bacinger/f1-circuits"
              target="_blank"
              rel="noreferrer"
              className="text-zinc-400 underline decoration-white/20 transition hover:text-zinc-200"
            >
              bacinger/f1-circuits (MIT)
            </a>
            <span className="text-zinc-700">·</span>
            <a
              href="https://github.com/topojson/world-atlas"
              target="_blank"
              rel="noreferrer"
              className="text-zinc-400 underline decoration-white/20 transition hover:text-zinc-200"
            >
              world-atlas (ISC)
            </a>
            <span className="text-zinc-700">·</span>
            <a
              href="https://github.com/TracingInsights/circuit-contracts"
              target="_blank"
              rel="noreferrer"
              className="text-zinc-400 underline decoration-white/20 transition hover:text-zinc-200"
            >
              TracingInsights/circuit-contracts (CC BY-SA 4.0 / Wikipedia contributors)
            </a>
            <span className="text-zinc-700">·</span>
            <a
              href="https://github.com/AnassNadeem/ARIS"
              target="_blank"
              rel="noreferrer"
              className="text-zinc-400 underline decoration-white/20 transition hover:text-zinc-200"
            >
              AnassNadeem/ARIS (MIT)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default WorldAtlasPage;
