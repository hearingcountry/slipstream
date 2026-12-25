import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Pause,
  Play,
  RotateCcw,
  TrendingUp,
  Users,
  X,
} from "@/components/ui/icons";
import type {
  ConstructorStandingRound,
  DriverStandingRound,
  RaceSummary,
  SeasonOverviewResponse,
} from "@shared/types";
import { FIRST_CONSTRUCTORS_SEASON, getConstructorColor, hasLapData } from "@shared/f1-constants";
import type { ECharts, EChartsOption } from "@/lib/echarts";
import { useIsMobile, usePrefersReducedMotion } from "@/hooks/useViewport";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/ui/data-table";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { EChartBox } from "@/components/charts/EChartBox";
import { explainDriverStandings } from "@/components/charts/chart-explain";
import { cn } from "@/lib/utils";
import { count, DEFAULT_LOCALE, t, type Locale, type MessageKey } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import {
  describeDelta,
  rankSnapshot,
  standingsDelta,
  type RankedRow,
  type StandingDelta,
} from "@/modules/season/lib/standings-delta";
import {
  buildConstructorAssetMap,
  buildDriverAssetMaps,
  escapeHtml,
  formatAxisTeamName,
  formatPoints,
  formatShortGpName,
  getRoundShortCode,
  getSurname,
  hexToRgba,
} from "./season-helpers";

interface ChampionshipProgressionProps {
  overview: SeasonOverviewResponse;
}

type ViewMode = "trajectory" | "bar-race";
type PlaybackSpeed = "1x" | "2x";

interface TooltipSeriesDatum {
  seriesName?: string;
  value?: number | null;
  color?: string;
  dataIndex?: number;
}

interface BarTooltipDatum {
  dataIndex?: number;
  name?: string;
  value?: number;
  color?: string;
}

type LineDashKind = "solid" | "dashed" | "dotted";

interface DriverStandingTableRow extends DriverStandingRound {
  gapToLeader: number;
  lineType: LineDashKind;
}

interface ConstructorStandingTableRow extends ConstructorStandingRound {
  gapToLeader: number;
}

/** Places moved versus the previous round. Arrow + number + hidden sentence, so colour is never the only cue. */
function PlaceChange({ delta }: { delta: StandingDelta | undefined }) {
  const locale = useSlipstreamStore((s) => s.language);
  if (!delta) return null;
  const { places } = delta;
  const tone =
    places === null ? "text-sky-300" : places > 0 ? "text-emerald-400" : places < 0 ? "text-red-400" : "text-zinc-500";
  return (
    <span className={cn("font-mono text-xs font-semibold tabular-nums", tone)} title={describeDelta(delta, locale)}>
      <span aria-hidden="true">
        {places === null ? t("season.delta.new", locale) : places > 0 ? `▲${places}` : places < 0 ? `▼${-places}` : "–"}
      </span>
      <span className="sr-only">{describeDelta(delta, locale)}</span>
    </span>
  );
}

function PointsGained({ delta }: { delta: StandingDelta | undefined }) {
  const locale = useSlipstreamStore((s) => s.language);
  if (!delta) return null;
  const { pointsGained } = delta;
  return (
    <span
      className={cn(
        "font-mono text-xs tabular-nums",
        pointsGained > 0 ? "font-semibold text-zinc-200" : "text-zinc-600",
      )}
    >
      {pointsGained > 0 ? `+${formatPoints(pointsGained)}` : "0"}
      <span className="sr-only">{t("season.delta.pointsLast", locale)}</span>
    </span>
  );
}

/** Movement versus the round before `rounds[idx]`; empty when there is none (round 1). */
function roundDelta<T extends RankedRow>(
  snapshots: ReadonlyMap<number, Map<string, T>>,
  rounds: readonly number[],
  idx: number,
): { prevRound: number | null; delta: Map<string, StandingDelta> } {
  const round = rounds[idx];
  const prevRound = rounds[idx - 1];
  if (round == null || prevRound == null) return { prevRound: null, delta: new Map() };
  return {
    prevRound,
    delta: standingsDelta(
      rankSnapshot(snapshots.get(round), round),
      rankSnapshot(snapshots.get(prevRound), prevRound),
    ),
  };
}

function LineStyleBadge({ lineType, color }: { lineType: LineDashKind; color: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  if (lineType === "solid") {
    return (
      <span
        title={t("season.line.primary", locale)}
        className="inline-block h-[2.5px] w-3.5 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
    );
  }
  return (
    <span
      title={
        lineType === "dashed"
          ? t("season.line.second", locale)
          : t("season.line.third", locale)
      }
      className="inline-flex items-center gap-1 rounded bg-white/[0.05] px-1 py-0.5"
    >
      <span
        className="inline-block w-3.5 shrink-0"
        style={{
          borderTop: `2px ${lineType} ${color}`,
          height: 0,
        }}
      />
    </span>
  );
}

interface ChartControlHeaderProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  rounds: readonly number[];
  activeIdx: number;
  activeRound: number | null;
  activeRace: RaceSummary | null;
  isPlaying: boolean;
  isMidSeason: boolean;
  speed: PlaybackSpeed;
  onPlayToggle: () => void;
  onReset: () => void;
  onSpeedToggle: () => void;
  onScrub: (nextIdx: number) => void;
}

function ChartControlHeader({
  viewMode,
  onViewModeChange,
  rounds,
  activeIdx,
  activeRound,
  activeRace,
  isPlaying,
  isMidSeason,
  speed,
  onPlayToggle,
  onReset,
  onSpeedToggle,
  onScrub,
}: ChartControlHeaderProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const maxIdx = Math.max(0, rounds.length - 1);
  const canPlay = rounds.length > 1;
  const firstRound = rounds[0] ?? 1;
  const lastRound = rounds[maxIdx] ?? firstRound;
  const progressPct = maxIdx > 0 ? Math.round((activeIdx / maxIdx) * 100) : 100;
  const winnerColor = activeRace?.winnerTeamColor
    ? getConstructorColor(activeRace.winnerConstructorId, activeRace.winnerTeamColor)
    : null;

  return (
    <div className="mb-3 hidden space-y-2.5 sm:block">
      {/* Chart Header Bar: View Mode Switcher + Active Round Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
        <div
          role="group"
          aria-label={t("chart.mode", locale)}
          className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs"
        >
          <button
            type="button"
            onClick={() => onViewModeChange("trajectory")}
            aria-pressed={viewMode === "trajectory"}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
              viewMode === "trajectory"
                ? "bg-surface-elevated text-white ring-1 ring-white/10 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200",
            )}
          >
            <TrendingUp className="h-3.5 w-3.5 text-red-400" />
            {t("chart.trajectory", locale)}
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange("bar-race")}
            aria-pressed={viewMode === "bar-race"}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
              viewMode === "bar-race"
                ? "bg-surface-elevated text-white ring-1 ring-white/10 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200",
            )}
          >
            <BarChart3 className="h-3.5 w-3.5 text-amber-400" />
            {t("chart.barRace", locale)}
          </button>
        </div>

        {activeRound != null && (
          <div className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-xs tabular-nums text-zinc-200">
            <span
              className={cn(
                "h-1.5 w-1.5 shrink-0 rounded-full",
                isPlaying
                  ? "bg-red-500 animate-pulse"
                  : isMidSeason
                    ? "bg-amber-400"
                    : "bg-emerald-400",
              )}
            />
            <span className="font-bold text-white">
              R{String(activeRound).padStart(2, "0")}
            </span>
            {activeRace && (
              <>
                <span className="text-zinc-600">·</span>
                <span className="truncate max-w-[120px] sm:max-w-[165px] text-zinc-300">
                  {formatShortGpName(activeRace.shortName)}
                </span>
              </>
            )}
            {activeRace?.winnerDriverCode && (
              <>
                <span className="text-zinc-600">·</span>
                <span className="inline-flex shrink-0 items-center gap-1">
                  <span className="text-zinc-500">{t("chart.winner", locale)}</span>
                  {winnerColor && (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: winnerColor }}
                    />
                  )}
                  <span className="font-bold text-white">{activeRace.winnerDriverCode}</span>
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Compact Season Playback Control Bar */}
      {rounds.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-white/[0.07] bg-surface-sunken/85 px-2.5 py-2 sm:flex-row sm:items-center sm:gap-3 sm:px-3">
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onPlayToggle}
                disabled={!canPlay}
                aria-label={isPlaying ? t("chart.pauseAria", locale) : t("chart.playAria", locale)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40",
                  isPlaying
                    ? "border border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25"
                    : "bg-brand text-white hover:bg-[#ff1e17] shadow-[0_0_12px_rgba(225,6,0,0.28)]",
                )}
              >
                {isPlaying ? <Pause className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
                <span>{isPlaying ? t("chart.pause", locale) : t("chart.play", locale)}</span>
              </button>

              <button
                type="button"
                onClick={onReset}
                disabled={!isMidSeason && !isPlaying}
                title={t("chart.resetAria", locale)}
                aria-label={t("chart.resetAria", locale)}
                className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 font-mono text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.07] hover:text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-35"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">{t("chart.reset", locale)}</span>
              </button>

              <button
                type="button"
                onClick={onSpeedToggle}
                disabled={!canPlay}
                title={t("chart.speedTitle", locale, { speed: speed === "2x" ? t("chart.fastSpeed", locale) : t("chart.normalSpeed", locale) })}
                aria-label={t("chart.speedAria", locale, { speed })}
                className={cn(
                  "inline-flex min-w-[36px] items-center justify-center rounded-md border px-2 py-1 font-mono text-xs font-semibold tabular-nums transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40",
                  speed === "2x"
                    ? "border-amber-400/35 bg-amber-400/12 text-amber-300 hover:bg-amber-400/20"
                    : "border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:border-white/20 hover:text-white",
                )}
              >
                {speed === "2x" ? "2×" : "1×"}
              </button>
            </div>

            <span className="font-mono text-xs tabular-nums text-zinc-500 sm:hidden">
              {activeIdx + 1}/{rounds.length}
            </span>
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-500">
              R{String(firstRound).padStart(2, "0")}
            </span>
            <input
              type="range"
              min={0}
              max={maxIdx}
              step={1}
              value={activeIdx}
              disabled={!canPlay}
              onChange={(e) => onScrub(Number(e.target.value))}
              aria-label={t("chart.scrub", locale)}
              aria-valuemin={firstRound}
              aria-valuemax={lastRound}
              aria-valuenow={activeRound ?? lastRound}
              aria-valuetext={
                activeRound != null
                  ? `${t("chart.round", locale, { n: activeRound })}${activeRace ? ` ${formatShortGpName(activeRace.shortName)}` : ""}`
                  : undefined
              }
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/[0.09] accent-[#e10600] disabled:cursor-not-allowed disabled:opacity-40"
              style={{
                background: `linear-gradient(to right, #e10600 0%, #e10600 ${progressPct}%, rgba(255,255,255,0.09) ${progressPct}%, rgba(255,255,255,0.09) 100%)`,
              }}
            />
            <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-400">
              R{String(lastRound).padStart(2, "0")}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Round top of the points axis: hundreds today, tens for old seasons where the champion had about 30 points. */
function pointsAxisMax(rows: readonly { points: number }[]): number {
  const top = Math.max(1, ...rows.map((row) => row.points));
  const step = top > 100 ? 100 : 10;
  return Math.ceil(top / step) * step;
}

/** Points on a value x-axis, so playback can sit between two rounds. */
function toXY(values: Array<number | null>): Array<[number, number | null]> {
  return values.map((value, index) => [index, value]);
}

function readTooltipRows(rawParams: unknown): TooltipSeriesDatum[] {
  const rows = (Array.isArray(rawParams) ? rawParams : [rawParams]) as Array<
    Omit<TooltipSeriesDatum, "value"> & { value?: [number, number | null] }
  >;
  return rows.map((row) => ({ ...row, value: row.value?.[1] ?? undefined }));
}

export function ChampionshipProgression({ overview }: ChampionshipProgressionProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const {
    season,
    races,
    entrants,
    driverStandingsFinal,
    constructorStandingsFinal,
    driverProgression,
    constructorProgression,
  } = overview;

  // Old rules counted only the best results, and until 1978 only one car per team, so totals can be below the sum of all races.
  const droppedScores = useMemo(() => {
    const drivers = new Map<string, number>();
    const teams = new Map<string, number>();
    if (!hasLapData(season.year)) {
      for (const row of overview.resultsMatrix) {
        const sum = Object.values(row.rounds).reduce((total, cell) => total + cell.points, 0);
        drivers.set(row.driverId, sum);
        teams.set(row.constructorId, (teams.get(row.constructorId) ?? 0) + sum);
      }
    }
    return {
      drivers: driverStandingsFinal.some((row) => (drivers.get(row.driverId) ?? 0) > row.points + 0.01),
      teams: constructorStandingsFinal.some((row) => (teams.get(row.constructorId) ?? 0) > row.points + 0.01),
    };
  }, [season.year, overview.resultsMatrix, driverStandingsFinal, constructorStandingsFinal]);
  const engineNotes = constructorStandingsFinal.filter((row) => row.note);

  const isMobile = useIsMobile();
  const reducedMotion = usePrefersReducedMotion();

  const [activeTab, setActiveTab] = useState<string>("drivers");
  const [viewMode, setViewMode] = useState<ViewMode>("trajectory");
  const [showAllDrivers, setShowAllDrivers] = useState(false);
  const [hoveredDriverId, setHoveredDriverId] = useState<string | null>(null);
  const [pinnedDriverId, setPinnedDriverId] = useState<string | null>(null);
  const [hoveredConstructorId, setHoveredConstructorId] = useState<string | null>(null);
  const [pinnedConstructorId, setPinnedConstructorId] = useState<string | null>(null);
  const [instantUpdates, setInstantUpdates] = useState(false);

  // Playback state (null playbackIdx = resting at final round; NEVER auto-plays on mount)
  const [playbackIdx, setPlaybackIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>("1x");
  const [snapBarFrame, setSnapBarFrame] = useState(false);

  const stepMs = playbackSpeed === "2x" ? 320 : 650;

  // Reset local interactive focus and playback when season changes
  useEffect(() => {
    setHoveredDriverId(null);
    setPinnedDriverId(null);
    setHoveredConstructorId(null);
    setPinnedConstructorId(null);
    setInstantUpdates(false);
    setIsPlaying(false);
    setPlaybackIdx(null);
    setSnapBarFrame(false);
  }, [season.year]);

  const activeDriverFocusId = hoveredDriverId ?? pinnedDriverId;
  const activeConstructorFocusId = hoveredConstructorId ?? pinnedConstructorId;

  const driverAssets = useMemo(() => buildDriverAssetMaps(entrants), [entrants]);
  const constructorAssets = useMemo(() => buildConstructorAssetMap(entrants), [entrants]);

  const raceByRound = useMemo(() => {
    const map = new Map<number, RaceSummary>();
    for (const r of races) map.set(r.round, r);
    return map;
  }, [races]);

  // Rounds present in progression (sorted ascending)
  const driverRounds = useMemo(() => {
    const set = new Set<number>();
    for (const row of driverProgression) set.add(row.round);
    if (set.size === 0) {
      for (const r of races) set.add(r.round);
    }
    return [...set].sort((a, b) => a - b);
  }, [driverProgression, races]);

  const constructorRounds = useMemo(() => {
    const set = new Set<number>();
    for (const row of constructorProgression) set.add(row.round);
    if (set.size === 0) {
      for (const r of races) set.add(r.round);
    }
    return [...set].sort((a, b) => a - b);
  }, [constructorProgression, races]);

  const activeRounds = activeTab === "drivers" ? driverRounds : constructorRounds;
  const activeMaxIdx = Math.max(0, activeRounds.length - 1);
  const effectiveIdx =
    playbackIdx === null ? activeMaxIdx : Math.min(Math.max(0, playbackIdx), activeMaxIdx);

  // Per-tab clamped indices so both memos remain cleanly typed and in-bounds
  const driverMaxIdx = Math.max(0, driverRounds.length - 1);
  const driverEffectiveIdx =
    playbackIdx === null ? driverMaxIdx : Math.min(Math.max(0, playbackIdx), driverMaxIdx);
  const driverIsMidSeason = driverMaxIdx > 0 && driverEffectiveIdx < driverMaxIdx;
  const activeDriverRound = driverRounds[driverEffectiveIdx] ?? null;
  const activeDriverRace =
    activeDriverRound != null ? raceByRound.get(activeDriverRound) ?? null : null;

  const constructorMaxIdx = Math.max(0, constructorRounds.length - 1);
  const constructorEffectiveIdx =
    playbackIdx === null
      ? constructorMaxIdx
      : Math.min(Math.max(0, playbackIdx), constructorMaxIdx);
  const constructorIsMidSeason = constructorMaxIdx > 0 && constructorEffectiveIdx < constructorMaxIdx;
  const activeConstructorRound = constructorRounds[constructorEffectiveIdx] ?? null;
  const activeConstructorRace =
    activeConstructorRound != null ? raceByRound.get(activeConstructorRound) ?? null : null;

  // Playback timer loop (setTimeout chain avoids nested state setters and adapts instantly to speed changes)
  useEffect(() => {
    if (!isPlaying) return;
    if (effectiveIdx >= activeMaxIdx || activeMaxIdx <= 0) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSnapBarFrame(false);
      setPlaybackIdx((prev) => {
        const cur = prev === null ? activeMaxIdx : prev;
        const next = cur + 1;
        return next >= activeMaxIdx ? null : next;
      });
    }, stepMs);
    return () => window.clearTimeout(timer);
  }, [isPlaying, effectiveIdx, activeMaxIdx, stepMs]);

  const handlePlayToggle = useCallback(() => {
    if (activeMaxIdx <= 0) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (effectiveIdx >= activeMaxIdx) {
      setSnapBarFrame(true);
      setPlaybackIdx(0);
      setIsPlaying(true);
    } else {
      setSnapBarFrame(false);
      setIsPlaying(true);
    }
  }, [activeMaxIdx, effectiveIdx, isPlaying]);

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    setSnapBarFrame(false);
    setPlaybackIdx(null);
  }, []);

  const handleSpeedToggle = useCallback(() => {
    setPlaybackSpeed((prev) => (prev === "1x" ? "2x" : "1x"));
  }, []);

  const handleScrub = useCallback(
    (nextIdx: number) => {
      setIsPlaying(false);
      setSnapBarFrame(false);
      const clamped = Math.min(Math.max(0, nextIdx), activeMaxIdx);
      setPlaybackIdx(clamped >= activeMaxIdx ? null : clamped);
    },
    [activeMaxIdx],
  );

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setSnapBarFrame(false);
    setViewMode(mode);
  }, []);

  // Precompute canonical sorted final lists once per season (fixed index order for ECharts realtimeSort)
  const sortedFinalDrivers = useMemo(
    () => [...driverStandingsFinal].sort((a, b) => a.position - b.position),
    [driverStandingsFinal],
  );

  const sortedFinalConstructors = useMemo(
    () => [...constructorStandingsFinal].sort((a, b) => a.position - b.position),
    [constructorStandingsFinal],
  );

  // Precompute per-round cumulative standings snapshots for O(1) lookup during scrubbing & 2x playback
  const driverSnapshotByRound = useMemo(() => {
    const rawByRound = new Map<number, Map<string, DriverStandingRound>>();
    for (const row of driverProgression) {
      let m = rawByRound.get(row.round);
      if (!m) {
        m = new Map<string, DriverStandingRound>();
        rawByRound.set(row.round, m);
      }
      m.set(row.driverId, row);
    }

    const snapshots = new Map<number, Map<string, DriverStandingRound>>();
    const carry = new Map<string, DriverStandingRound>();
    for (const round of driverRounds) {
      const roundRows = rawByRound.get(round);
      if (roundRows) {
        for (const [driverId, row] of roundRows) {
          carry.set(driverId, row);
        }
      }
      snapshots.set(round, new Map(carry));
    }
    return snapshots;
  }, [driverProgression, driverRounds]);

  const constructorSnapshotByRound = useMemo(() => {
    const rawByRound = new Map<number, Map<string, ConstructorStandingRound>>();
    for (const row of constructorProgression) {
      let m = rawByRound.get(row.round);
      if (!m) {
        m = new Map<string, ConstructorStandingRound>();
        rawByRound.set(row.round, m);
      }
      m.set(row.constructorId, row);
    }

    const snapshots = new Map<number, Map<string, ConstructorStandingRound>>();
    const carry = new Map<string, ConstructorStandingRound>();
    for (const round of constructorRounds) {
      const roundRows = rawByRound.get(round);
      if (roundRows) {
        for (const [constructorId, row] of roundRows) {
          carry.set(constructorId, row);
        }
      }
      snapshots.set(round, new Map(carry));
    }
    return snapshots;
  }, [constructorProgression, constructorRounds]);

  // Assign deterministic teammate line styles across the entire sorted driver grid
  const driverLineStyleMap = useMemo(() => {
    const seenByTeam = new Map<string, number>();
    const map = new Map<string, LineDashKind>();
    for (const drv of sortedFinalDrivers) {
      const count = seenByTeam.get(drv.constructorId) ?? 0;
      seenByTeam.set(drv.constructorId, count + 1);
      map.set(drv.driverId, count === 0 ? "solid" : count === 1 ? "dashed" : "dotted");
    }
    return map;
  }, [sortedFinalDrivers]);

  const focusedDriverMeta = useMemo(
    () =>
      activeDriverFocusId
        ? sortedFinalDrivers.find((d) => d.driverId === activeDriverFocusId) ?? null
        : null,
    [sortedFinalDrivers, activeDriverFocusId],
  );

  const focusedConstructorMeta = useMemo(
    () =>
      activeConstructorFocusId
        ? sortedFinalConstructors.find((c) => c.constructorId === activeConstructorFocusId) ?? null
        : null,
    [sortedFinalConstructors, activeConstructorFocusId],
  );

  // =========================================================================
  // 1. Drivers Trajectory Line Chart Option (with progressive playback reveal)
  // =========================================================================
  const chartRef = useRef<ECharts | null>(null);
  // Points per entrant per round, for the in-between frames of playback.
  const nextPoints = useMemo(() => {
    const map = new Map<string, Map<number, number>>();
    const add = (id: string, round: number, points: number) => {
      const rounds = map.get(id) ?? new Map<number, number>();
      map.set(id, rounds.set(round, points));
    };
    if (activeTab === "drivers") {
      for (const row of driverProgression) add(row.driverId, row.round, row.points);
    } else {
      for (const row of constructorProgression) add(row.constructorId, row.round, row.points);
    }
    return map;
  }, [activeTab, driverProgression, constructorProgression]);
  const handleChartReady = useCallback((chart: ECharts) => {
    chartRef.current = chart;
  }, []);

  const driverTrajectoryOption = useMemo<EChartsOption>(() => {
    const baseVisible = showAllDrivers ? sortedFinalDrivers : sortedFinalDrivers.slice(0, 8);
    const visibleDrivers = [...baseVisible];

    // If user hovers/pins a P9+ driver while in Top 8 mode, inject their line cleanly
    if (
      activeDriverFocusId &&
      !visibleDrivers.some((d) => d.driverId === activeDriverFocusId)
    ) {
      const extra = sortedFinalDrivers.find((d) => d.driverId === activeDriverFocusId);
      if (extra) visibleDrivers.push(extra);
    }

    const visibleIds = new Set(visibleDrivers.map((d) => d.driverId));
    const top8Ids = new Set(sortedFinalDrivers.slice(0, 8).map((d) => d.driverId));

    // Group progression points by driverId -> round -> points
    const pointsByDriver = new Map<string, Map<number, number>>();
    for (const row of driverProgression) {
      if (!visibleIds.has(row.driverId)) continue;
      let rMap = pointsByDriver.get(row.driverId);
      if (!rMap) {
        rMap = new Map<number, number>();
        pointsByDriver.set(row.driverId, rMap);
      }
      rMap.set(row.round, row.points);
    }

    const lineTypeByCode = new Map<string, LineDashKind>();
    const fullNameByCode = new Map<string, string>();
    const focusedCode = focusedDriverMeta?.driverCode ?? null;
    const hasFocus = Boolean(activeDriverFocusId);

    const activeRoundRace =
      activeDriverRound != null ? raceByRound.get(activeDriverRound) ?? null : null;
    const markLineLabel =
      activeDriverRound != null
        ? `R${String(activeDriverRound).padStart(2, "0")}${activeRoundRace ? ` · ${getRoundShortCode(activeRoundRace)}` : ""}`
        : "";

    const series = visibleDrivers.map((drv, seriesIdx) => {
      const lineType = driverLineStyleMap.get(drv.driverId) ?? "solid";
      const color = getConstructorColor(drv.constructorId, drv.teamColor);
      const isFocused = drv.driverId === activeDriverFocusId;
      const isDimmed = hasFocus && !isFocused;
      const showEndLabel = isFocused || (!hasFocus && top8Ids.has(drv.driverId));

      lineTypeByCode.set(drv.driverCode, lineType);
      fullNameByCode.set(drv.driverCode, drv.driverName);

      // Emit null before a driver's first recorded round AND after playbackIdx (locking full X-axis)
      const rMap = pointsByDriver.get(drv.driverId);
      let hasStarted = false;
      let carry = 0;
      const data = driverRounds.map((round, roundIdx) => {
        if (roundIdx > driverEffectiveIdx) return null;
        if (rMap && rMap.has(round)) {
          hasStarted = true;
          carry = rMap.get(round) ?? carry;
          return carry;
        }
        return hasStarted ? carry : null;
      });

      const nonNullCount = data.reduce<number>((acc, v) => (v != null ? acc + 1 : acc), 0);

      return {
        id: drv.driverId,
        name: drv.driverCode,
        type: "line",
        data: toXY(data),
        full: data,
        smooth: false,
        connectNulls: false,
        showSymbol: driverRounds.length <= 8 || isFocused || nonNullCount === 1,
        symbol: "circle",
        symbolSize: isFocused ? 5.5 : 4.5,
        color,
        z: isFocused ? 12 : isDimmed ? 1 : 4,
        itemStyle: {
          color,
          opacity: isDimmed ? 0.14 : 1,
        },
        lineStyle: {
          color,
          width: isFocused ? 3 : lineType === "solid" ? 2.2 : 1.9,
          type: lineType,
          opacity: isDimmed ? 0.14 : 1,
        },
        areaStyle: {
          opacity: isFocused ? 1 : 0,
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: hexToRgba(color, 0.24) },
              { offset: 1, color: hexToRgba(color, 0.0) },
            ],
          },
        },
        endLabel: showEndLabel
          ? {
              show: true,
              formatter: "{a}",
              distance: 8,
              fontFamily: '"Chakra Petch", sans-serif',
              fontSize: 10,
              fontWeight: 600,
              color: "inherit",
            }
          : { show: false },
        labelLayout: {
          moveOverlap: "shiftY",
        },
        emphasis: {
          focus: "series",
          lineStyle: { width: 3.2, opacity: 1 },
        },
        ...(seriesIdx === 0
          ? {
              markLine: {
                silent: true,
                symbol: ["none", "none"],
                animation: false,
                lineStyle: {
                  color: "rgba(225, 6, 0, 0.55)",
                  width: 1.5,
                  type: "dashed",
                },
                label: {
                  show: true,
                  position: "insideEndTop",
                  formatter: markLineLabel,
                  color: "#fca5a5",
                  backgroundColor: "rgba(14, 16, 22, 0.92)",
                  borderColor: "rgba(225, 6, 0, 0.35)",
                  borderWidth: 1,
                  borderRadius: 4,
                  padding: [2, 6],
                  fontFamily: '"Chakra Petch", sans-serif',
                  fontSize: 10,
                  fontWeight: 600,
                },
                data: driverIsMidSeason ? [{ xAxis: driverEffectiveIdx }] : [],
              },
            }
          : { markLine: { data: [] } }),
      };
    });

    const xLabels = driverRounds.map((round) => {
      const race = raceByRound.get(round);
      return race ? getRoundShortCode(race) : `R${round}`;
    });

    return {
      backgroundColor: "transparent",
      animation: !instantUpdates && !driverIsMidSeason && !isPlaying && !reducedMotion,
      animationDuration: reducedMotion ? 0 : 380,
      grid: isMobile
        ? {
            top: 24,
            left: 36,
            right: 44,
            bottom: 26,
          }
        : {
            top: 26,
            left: 46,
            right: 64,
            bottom: 28,
          },
      legend: { show: false },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.96)",
        borderColor: "rgba(255, 255, 255, 0.14)",
        borderWidth: 1,
        padding: [10, 12],
        textStyle: { color: "#f4f4f6", fontSize: 12 },
        axisPointer: {
          type: "line",
          lineStyle: { color: "rgba(255,255,255,0.22)", type: "dashed" },
        },
        formatter: (rawParams: unknown) => {
          const list = readTooltipRows(rawParams);
          if (list.length === 0) return "";
          const idx = list[0].dataIndex ?? 0;
          const round = driverRounds[idx];
          const race = raceByRound.get(round);
          const headerTitle = race
            ? `R${String(round).padStart(2, "0")} · ${escapeHtml(formatShortGpName(race.shortName))}`
            : `Round ${round}`;

          const sorted = [...list]
            .filter((item) => typeof item.value === "number")
            .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

          if (sorted.length === 0) return "";

          const leaderPts = sorted[0]?.value ?? 0;
          const top8 = sorted.slice(0, 8);
          const focusedOutsideTop8 =
            focusedCode && !top8.some((i) => i.seriesName === focusedCode)
              ? sorted.find((i) => i.seriesName === focusedCode) ?? null
              : null;

          const renderRow = (item: TooltipSeriesDatum, rank: number, highlighted: boolean) => {
            const code = item.seriesName ?? "";
            const pts = item.value ?? 0;
            const gap = rank === 0 ? t("chart.leaderTag", locale) : `-${formatPoints(leaderPts - pts)}`;
            const lineType = lineTypeByCode.get(code) ?? "solid";
            const swatchStyle =
              lineType === "solid"
                ? `background:${item.color ?? "#71717a"};height:3px;`
                : `border-top:2px ${lineType} ${item.color ?? "#71717a"};height:0px;`;

            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;line-height:1.6;font-family:'Chakra Petch',sans-serif;font-size:11px;${highlighted ? "background:rgba(255,255,255,0.06);margin:0 -6px;padding:1px 6px;border-radius:4px;" : ""}">
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span style="display:inline-block;width:12px;${swatchStyle}"></span>
                <strong style="color:#f4f4f6;">${escapeHtml(code)}</strong>
                <span style="color:#71717a;font-family:'Chakra Petch',sans-serif;font-size:10px;">${escapeHtml(getSurname(fullNameByCode.get(code) ?? ""))}</span>
              </span>
              <span style="display:inline-flex;align-items:center;gap:8px;">
                <strong style="color:#ffffff;">${formatPoints(pts)}</strong>
                <span style="color:${rank === 0 ? "#34d399" : "#71717a"};min-width:34px;text-align:right;font-size:10px;">${gap}</span>
              </span>
            </div>`;
          };

          const rowsHtml = top8
            .map((item, rank) => renderRow(item, rank, item.seriesName === focusedCode))
            .join("");

          const extraFocusedHtml = focusedOutsideTop8
            ? `<div style="margin-top:4px;padding-top:4px;border-top:1px dashed rgba(255,255,255,0.12);">${renderRow(
                focusedOutsideTop8,
                sorted.indexOf(focusedOutsideTop8),
                true,
              )}</div>`
            : "";

          const overflowCount =
            sorted.length - top8.length - (focusedOutsideTop8 ? 1 : 0);
          const overflowNote =
            overflowCount > 0
              ? `<div style="margin-top:4px;color:#71717a;font-size:10px;">+${overflowCount} ${t("chart.moreClassified", locale)}</div>`
              : "";

          return `<div style="min-width:210px;">
            <div style="margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);font-weight:600;font-size:11px;color:#e4e4e7;letter-spacing:0.02em;">${headerTitle}</div>
            ${rowsHtml}
            ${extraFocusedHtml}
            ${overflowNote}
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        min: 0,
        max: Math.max(1, xLabels.length - 1),
        interval: 1,
        splitLine: { show: false },
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#8b93a7",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          margin: 10,
          formatter: (value: number) => xLabels[value] ?? "",
          hideOverlap: true,
        },
      },
      yAxis: {
        type: "value",
        // Fixed to the final total, so the axis stays still during playback.
        max: pointsAxisMax(sortedFinalDrivers),
        name: t("chart.pointsAxis", locale),
        nameTextStyle: {
          color: "#71717a",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          padding: isMobile ? [0, 12, 0, 0] : [0, 22, 0, 0],
        },
        splitLine: {
          lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
        },
        axisLabel: {
          color: "#8b93a7",
          fontSize: isMobile ? 9.5 : 10.5,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      series,
    };
  }, [locale,
    sortedFinalDrivers,
    driverProgression,
    driverRounds,
    driverEffectiveIdx,
    driverIsMidSeason,
    activeDriverRound,
    raceByRound,
    showAllDrivers,
    activeDriverFocusId,
    focusedDriverMeta,
    driverLineStyleMap,
    instantUpdates,
    isPlaying,
    reducedMotion,
    isMobile,
  ]);

  // =========================================================================
  // 2. Drivers Bar Race Option (Apache ECharts 6 realtimeSort)
  // =========================================================================
  const driverBarRaceOption = useMemo<EChartsOption>(() => {
    const count = sortedFinalDrivers.length;
    const snapshot =
      activeDriverRound != null ? driverSnapshotByRound.get(activeDriverRound) : undefined;
    const hasFocus = Boolean(activeDriverFocusId);

    // Compute leader points for accurate tooltip gap as of activeDriverRound
    let leaderPts = 0;
    const tooltipMeta = sortedFinalDrivers.map((drv) => {
      const snap = snapshot?.get(drv.driverId);
      const pts = snap?.points ?? 0;
      if (pts > leaderPts) leaderPts = pts;
      const color = getConstructorColor(
        snap?.constructorId ?? drv.constructorId,
        snap?.teamColor ?? drv.teamColor,
      );
      return {
        driverId: drv.driverId,
        driverCode: drv.driverCode,
        driverName: drv.driverName,
        teamName: snap?.teamName ?? drv.teamName,
        color,
        points: pts,
        wins: snap?.wins ?? 0,
        position: snap?.position ?? null,
      };
    });

    // Keep yAxis.data and series[0].data in FIXED canonical order so ECharts realtimeSort smoothly overtakes!
    const yCategories = sortedFinalDrivers.map((d) => `${d.driverName} (${d.driverCode})`);
    const barData = tooltipMeta.map((meta) => {
      const isFocused = meta.driverId === activeDriverFocusId;
      const isDimmed = hasFocus && !isFocused;
      return {
        value: meta.points,
        itemStyle: {
          color: isDimmed ? hexToRgba(meta.color, 0.2) : meta.color,
          borderRadius: [0, 5, 5, 0],
          shadowBlur: isFocused ? 12 : 0,
          shadowColor: isFocused ? hexToRgba(meta.color, 0.5) : "transparent",
        },
        label: {
          color: isDimmed ? "#52525b" : isFocused ? "#ffffff" : "#e4e4e7",
        },
      };
    });

    const race = activeDriverRound != null ? raceByRound.get(activeDriverRound) ?? null : null;
    const roundCode = race ? getRoundShortCode(race) : "";
    const watermarkPrimary =
      activeDriverRound != null
        ? `R${String(activeDriverRound).padStart(2, "0")}${roundCode ? ` · ${roundCode}` : ""}`
        : "";
    const watermarkSub = race
      ? `${formatShortGpName(race.shortName).toUpperCase()}${race.winnerDriverCode ? ` · ${t("chart.winTag", locale)}: ${race.winnerDriverCode}` : ""}`
      : "";

    const disableTween = reducedMotion || snapBarFrame;
    const visibleSlotsMax =
      count > 0
        ? !showAllDrivers
          ? Math.min(9, count - 1)
          : Math.min(19, count - 1)
        : 0;

    return {
      backgroundColor: "transparent",
      animationDuration: 0,
      animationDurationUpdate: disableTween ? 0 : stepMs,
      animationEasing: "linear",
      animationEasingUpdate: "linear",
      grid: isMobile
        ? {
            top: 14,
            left: 42,
            right: 64,
            bottom: 24,
          }
        : {
            top: 16,
            left: 52,
            right: 78,
            bottom: 26,
          },
      legend: { show: false },
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.96)",
        borderColor: "rgba(255, 255, 255, 0.14)",
        borderWidth: 1,
        padding: [9, 12],
        textStyle: { color: "#f4f4f6", fontSize: 11.5 },
        formatter: (raw: unknown) => {
          const item = raw as BarTooltipDatum;
          const idx = item.dataIndex ?? -1;
          const meta = tooltipMeta[idx];
          if (!meta) return "";
          const gap =
            meta.points >= leaderPts && leaderPts > 0
              ? t("chart.leaderTag", locale)
              : leaderPts > 0
                ? `-${formatPoints(leaderPts - meta.points)}`
                : "0";
          const roundHeader =
            activeDriverRound != null
              ? `R${String(activeDriverRound).padStart(2, "0")}${race ? ` · ${escapeHtml(formatShortGpName(race.shortName))}` : ""}`
              : t("chart.standings", locale);

          return `<div style="min-width:190px;">
            <div style="margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);font-family:'Chakra Petch',sans-serif;font-size:10px;color:#a1a1aa;">${roundHeader}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span style="display:inline-block;width:3px;height:14px;border-radius:2px;background:${meta.color};"></span>
                <span>
                  <strong style="font-family:'Chakra Petch',sans-serif;color:#ffffff;">${escapeHtml(meta.driverCode)}</strong>
                  <span style="margin-left:5px;color:#d4d4d8;">${escapeHtml(meta.driverName)}</span>
                </span>
              </span>
            </div>
            <div style="margin-top:5px;display:flex;align-items:center;justify-content:space-between;gap:12px;font-family:'Chakra Petch',sans-serif;font-size:11px;">
              <span style="color:#a1a1aa;">${escapeHtml(meta.teamName)}</span>
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <strong style="color:#ffffff;">${formatPoints(meta.points)} ${t("chart.pts", locale)}</strong>
                <span style="color:${gap === "LDR" ? "#34d399" : "#71717a"};font-size:10px;">${gap}</span>
              </span>
            </div>
            <div style="margin-top:3px;font-family:'Chakra Petch',sans-serif;font-size:10px;color:#71717a;">
              ${meta.position != null ? `P${meta.position}` : t("chart.unclassified", locale)} · ${meta.wins} ${meta.wins === 1 ? t("chart.win", locale) : t("chart.wins", locale)}
            </div>
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        min: 0,
        max: leaderPts > 0 ? "dataMax" : 25,
        splitNumber: isMobile ? 3 : 5,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: {
          lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
        },
        axisLabel: {
          color: "#8b93a7",
          fontSize: isMobile ? 9.5 : 10.5,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        max: visibleSlotsMax,
        data: yCategories,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.09)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#e4e4e7",
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: isMobile ? 10 : 11,
          fontWeight: 600,
          margin: 10,
        },
        animationDuration: disableTween ? 0 : 300,
        animationDurationUpdate: disableTween ? 0 : 300,
      },
      graphic: [
        {
          id: "round-watermark",
          type: "text",
          right: isMobile ? 14 : 24,
          bottom: isMobile ? 34 : 40,
          silent: true,
          z: 1,
          style: {
            text: watermarkPrimary,
            font: isMobile
              ? "700 28px 'Chakra Petch', sans-serif"
              : "700 46px 'Chakra Petch', sans-serif",
            fill: "#ffffff14",
            textAlign: "right",
            textVerticalAlign: "bottom",
          },
        },
        {
          id: "round-watermark-sub",
          type: "text",
          right: isMobile ? 14 : 24,
          bottom: isMobile ? 18 : 22,
          silent: true,
          z: 1,
          style: {
            text: watermarkSub,
            font: isMobile
              ? "600 9.5px 'Chakra Petch', sans-serif"
              : "600 11px 'Chakra Petch', sans-serif",
            fill: "rgba(255, 255, 255, 0.16)",
            textAlign: "right",
            textVerticalAlign: "bottom",
          },
        },
      ],
      series: [
        {
          id: "championship-bar-race",
          name: t("chart.wdcPoints", locale),
          type: "bar",
          realtimeSort: true,
          barMaxWidth: showAllDrivers ? 18 : 22,
          z: 3,
          label: {
            show: true,
            position: "right",
            distance: 6,
            valueAnimation: !disableTween,
            formatter: `{c} ${t("chart.pts", locale)}`,
            color: "#e4e4e7",
            fontFamily: '"Chakra Petch", sans-serif',
            fontSize: isMobile ? 10 : 11,
            fontWeight: 600,
          },
          itemStyle: {
            borderRadius: [0, 5, 5, 0],
          },
          data: barData,
        },
      ],
    };
  }, [locale,
    sortedFinalDrivers,
    driverSnapshotByRound,
    activeDriverRound,
    activeDriverFocusId,
    raceByRound,
    showAllDrivers,
    stepMs,
    reducedMotion,
    snapBarFrame,
    isMobile,
  ]);

  // =========================================================================
  // 3. Constructors Trajectory Line Chart Option (with progressive reveal)
  // =========================================================================
  const constructorTrajectoryOption = useMemo<EChartsOption>(() => {
    const top8Ids = new Set(sortedFinalConstructors.slice(0, 8).map((c) => c.constructorId));

    const pointsByConstructor = new Map<string, Map<number, number>>();
    for (const row of constructorProgression) {
      let rMap = pointsByConstructor.get(row.constructorId);
      if (!rMap) {
        rMap = new Map<number, number>();
        pointsByConstructor.set(row.constructorId, rMap);
      }
      rMap.set(row.round, row.points);
    }

    const hasFocus = Boolean(activeConstructorFocusId);
    const focusedSeriesName = focusedConstructorMeta
      ? formatAxisTeamName(focusedConstructorMeta.teamName)
      : null;

    const activeRoundRace =
      activeConstructorRound != null ? raceByRound.get(activeConstructorRound) ?? null : null;
    const markLineLabel =
      activeConstructorRound != null
        ? `R${String(activeConstructorRound).padStart(2, "0")}${activeRoundRace ? ` · ${getRoundShortCode(activeRoundRace)}` : ""}`
        : "";

    const series = sortedFinalConstructors.map((team, seriesIdx) => {
      const color = getConstructorColor(team.constructorId, team.teamColor);
      const shortTeamName = formatAxisTeamName(team.teamName);
      const isFocused = team.constructorId === activeConstructorFocusId;
      const isDimmed = hasFocus && !isFocused;
      const showEndLabel =
        !isMobile && (isFocused || (!hasFocus && top8Ids.has(team.constructorId)));

      const rMap = pointsByConstructor.get(team.constructorId);
      let hasStarted = false;
      let carry = 0;
      const data = constructorRounds.map((round, roundIdx) => {
        if (roundIdx > constructorEffectiveIdx) return null;
        if (rMap && rMap.has(round)) {
          hasStarted = true;
          carry = rMap.get(round) ?? carry;
          return carry;
        }
        return hasStarted ? carry : null;
      });

      const nonNullCount = data.reduce<number>((acc, v) => (v != null ? acc + 1 : acc), 0);

      return {
        id: team.constructorId,
        name: shortTeamName,
        type: "line",
        data: toXY(data),
        full: data,
        smooth: false,
        connectNulls: false,
        showSymbol: constructorRounds.length <= 8 || isFocused || nonNullCount === 1,
        symbol: "circle",
        symbolSize: isFocused ? 5.5 : 4.5,
        color,
        z: isFocused ? 12 : isDimmed ? 1 : 4,
        itemStyle: {
          color,
          opacity: isDimmed ? 0.14 : 1,
        },
        lineStyle: {
          color,
          width: isFocused ? 3.2 : 2.3,
          opacity: isDimmed ? 0.14 : 1,
        },
        areaStyle: {
          opacity: isFocused ? 1 : 0,
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: hexToRgba(color, 0.24) },
              { offset: 1, color: hexToRgba(color, 0.0) },
            ],
          },
        },
        endLabel: showEndLabel
          ? {
              show: true,
              formatter: "{a}",
              distance: 8,
              fontFamily: '"Chakra Petch", sans-serif',
              fontSize: 10,
              fontWeight: 600,
              color: "inherit",
            }
          : { show: false },
        labelLayout: {
          moveOverlap: "shiftY",
        },
        emphasis: {
          focus: "series",
          lineStyle: { width: 3.4, opacity: 1 },
        },
        ...(seriesIdx === 0
          ? {
              markLine: {
                silent: true,
                symbol: ["none", "none"],
                animation: false,
                lineStyle: {
                  color: "rgba(225, 6, 0, 0.55)",
                  width: 1.5,
                  type: "dashed",
                },
                label: {
                  show: true,
                  position: "insideEndTop",
                  formatter: markLineLabel,
                  color: "#fca5a5",
                  backgroundColor: "rgba(14, 16, 22, 0.92)",
                  borderColor: "rgba(225, 6, 0, 0.35)",
                  borderWidth: 1,
                  borderRadius: 4,
                  padding: [2, 6],
                  fontFamily: '"Chakra Petch", sans-serif',
                  fontSize: 10,
                  fontWeight: 600,
                },
                data: constructorIsMidSeason ? [{ xAxis: constructorEffectiveIdx }] : [],
              },
            }
          : { markLine: { data: [] } }),
      };
    });

    const xLabels = constructorRounds.map((round) => {
      const race = raceByRound.get(round);
      return race ? getRoundShortCode(race) : `R${round}`;
    });

    return {
      backgroundColor: "transparent",
      animation: !instantUpdates && !constructorIsMidSeason && !isPlaying && !reducedMotion,
      animationDuration: reducedMotion ? 0 : 380,
      grid: isMobile
        ? {
            top: 24,
            left: 38,
            right: 14,
            bottom: 26,
          }
        : {
            top: 26,
            left: 48,
            right: 92,
            bottom: 28,
          },
      legend: { show: false },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.96)",
        borderColor: "rgba(255, 255, 255, 0.14)",
        borderWidth: 1,
        padding: [10, 12],
        textStyle: { color: "#f4f4f6", fontSize: 12 },
        axisPointer: {
          type: "line",
          lineStyle: { color: "rgba(255,255,255,0.22)", type: "dashed" },
        },
        formatter: (rawParams: unknown) => {
          const list = readTooltipRows(rawParams);
          if (list.length === 0) return "";
          const idx = list[0].dataIndex ?? 0;
          const round = constructorRounds[idx];
          const race = raceByRound.get(round);
          const headerTitle = race
            ? `R${String(round).padStart(2, "0")} · ${escapeHtml(formatShortGpName(race.shortName))}`
            : `Round ${round}`;

          const sorted = [...list]
            .filter((item) => typeof item.value === "number")
            .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

          if (sorted.length === 0) return "";

          const leaderPts = sorted[0]?.value ?? 0;
          const top8 = sorted.slice(0, 8);
          const focusedOutsideTop8 =
            focusedSeriesName && !top8.some((i) => i.seriesName === focusedSeriesName)
              ? sorted.find((i) => i.seriesName === focusedSeriesName) ?? null
              : null;

          const renderRow = (item: TooltipSeriesDatum, rank: number, highlighted: boolean) => {
            const name = item.seriesName ?? "";
            const pts = item.value ?? 0;
            const gap = rank === 0 ? t("chart.leaderTag", locale) : `-${formatPoints(leaderPts - pts)}`;
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;line-height:1.6;font-size:11px;${highlighted ? "background:rgba(255,255,255,0.06);margin:0 -6px;padding:1px 6px;border-radius:4px;" : ""}">
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span style="display:inline-block;width:10px;height:3px;border-radius:2px;background:${item.color ?? "#71717a"};"></span>
                <span style="color:#f4f4f6;font-weight:500;">${escapeHtml(name)}</span>
              </span>
              <span style="display:inline-flex;align-items:center;gap:8px;font-family:'Chakra Petch',sans-serif;">
                <strong style="color:#ffffff;">${formatPoints(pts)}</strong>
                <span style="color:${rank === 0 ? "#34d399" : "#71717a"};min-width:36px;text-align:right;font-size:10px;">${gap}</span>
              </span>
            </div>`;
          };

          const rowsHtml = top8
            .map((item, rank) => renderRow(item, rank, item.seriesName === focusedSeriesName))
            .join("");

          const extraFocusedHtml = focusedOutsideTop8
            ? `<div style="margin-top:4px;padding-top:4px;border-top:1px dashed rgba(255,255,255,0.12);">${renderRow(
                focusedOutsideTop8,
                sorted.indexOf(focusedOutsideTop8),
                true,
              )}</div>`
            : "";

          const overflowCount =
            sorted.length - top8.length - (focusedOutsideTop8 ? 1 : 0);
          const overflowNote =
            overflowCount > 0
              ? `<div style="margin-top:4px;color:#71717a;font-size:10px;">+${overflowCount} ${t("chart.moreTeams", locale)}</div>`
              : "";

          return `<div style="min-width:215px;">
            <div style="margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);font-weight:600;font-size:11px;color:#e4e4e7;">${headerTitle}</div>
            ${rowsHtml}
            ${extraFocusedHtml}
            ${overflowNote}
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        min: 0,
        max: Math.max(1, xLabels.length - 1),
        interval: 1,
        splitLine: { show: false },
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#8b93a7",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          margin: 10,
          formatter: (value: number) => xLabels[value] ?? "",
          hideOverlap: true,
        },
      },
      yAxis: {
        type: "value",
        // Fixed to the final total, so the axis stays still during playback.
        max: pointsAxisMax(sortedFinalConstructors),
        name: t("chart.pointsAxis", locale),
        nameTextStyle: {
          color: "#71717a",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          padding: isMobile ? [0, 12, 0, 0] : [0, 22, 0, 0],
        },
        splitLine: {
          lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
        },
        axisLabel: {
          color: "#8b93a7",
          fontSize: isMobile ? 9.5 : 10.5,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      series,
    };
  }, [locale,
    sortedFinalConstructors,
    constructorProgression,
    constructorRounds,
    constructorEffectiveIdx,
    constructorIsMidSeason,
    activeConstructorRound,
    raceByRound,
    activeConstructorFocusId,
    focusedConstructorMeta,
    instantUpdates,
    isPlaying,
    reducedMotion,
    isMobile,
  ]);

  // =========================================================================
  // 4. Constructors Bar Race Option (Apache ECharts 6 realtimeSort)
  // =========================================================================
  const constructorBarRaceOption = useMemo<EChartsOption>(() => {
    const count = sortedFinalConstructors.length;
    const snapshot =
      activeConstructorRound != null
        ? constructorSnapshotByRound.get(activeConstructorRound)
        : undefined;
    const hasFocus = Boolean(activeConstructorFocusId);

    let leaderPts = 0;
    const tooltipMeta = sortedFinalConstructors.map((team) => {
      const snap = snapshot?.get(team.constructorId);
      const pts = snap?.points ?? 0;
      if (pts > leaderPts) leaderPts = pts;
      const color = getConstructorColor(team.constructorId, snap?.teamColor ?? team.teamColor);
      return {
        constructorId: team.constructorId,
        shortName: formatAxisTeamName(team.teamName),
        teamName: snap?.teamName ?? team.teamName,
        color,
        points: pts,
        wins: snap?.wins ?? 0,
        position: snap?.position ?? null,
      };
    });

    const yCategories = tooltipMeta.map((m) => m.shortName);
    const barData = tooltipMeta.map((meta) => {
      const isFocused = meta.constructorId === activeConstructorFocusId;
      const isDimmed = hasFocus && !isFocused;
      return {
        value: meta.points,
        itemStyle: {
          color: isDimmed ? hexToRgba(meta.color, 0.2) : meta.color,
          borderRadius: [0, 5, 5, 0],
          shadowBlur: isFocused ? 12 : 0,
          shadowColor: isFocused ? hexToRgba(meta.color, 0.5) : "transparent",
        },
        label: {
          color: isDimmed ? "#52525b" : isFocused ? "#ffffff" : "#e4e4e7",
        },
      };
    });

    const race =
      activeConstructorRound != null ? raceByRound.get(activeConstructorRound) ?? null : null;
    const roundCode = race ? getRoundShortCode(race) : "";
    const watermarkPrimary =
      activeConstructorRound != null
        ? `R${String(activeConstructorRound).padStart(2, "0")}${roundCode ? ` · ${roundCode}` : ""}`
        : "";
    const watermarkSub = race
      ? `${formatShortGpName(race.shortName).toUpperCase()}${race.winnerDriverCode ? ` · ${t("chart.winTag", locale)}: ${race.winnerDriverCode}` : ""}`
      : "";

    const disableTween = reducedMotion || snapBarFrame;

    return {
      backgroundColor: "transparent",
      animationDuration: 0,
      animationDurationUpdate: disableTween ? 0 : stepMs,
      animationEasing: "linear",
      animationEasingUpdate: "linear",
      grid: isMobile
        ? {
            top: 14,
            left: 84,
            right: 64,
            bottom: 24,
          }
        : {
            top: 16,
            left: 112,
            right: 80,
            bottom: 26,
          },
      legend: { show: false },
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.96)",
        borderColor: "rgba(255, 255, 255, 0.14)",
        borderWidth: 1,
        padding: [9, 12],
        textStyle: { color: "#f4f4f6", fontSize: 11.5 },
        formatter: (raw: unknown) => {
          const item = raw as BarTooltipDatum;
          const idx = item.dataIndex ?? -1;
          const meta = tooltipMeta[idx];
          if (!meta) return "";
          const gap =
            meta.points >= leaderPts && leaderPts > 0
              ? t("chart.leaderTag", locale)
              : leaderPts > 0
                ? `-${formatPoints(leaderPts - meta.points)}`
                : "0";
          const roundHeader =
            activeConstructorRound != null
              ? `R${String(activeConstructorRound).padStart(2, "0")}${race ? ` · ${escapeHtml(formatShortGpName(race.shortName))}` : ""}`
              : t("chart.standings", locale);

          return `<div style="min-width:195px;">
            <div style="margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);font-family:'Chakra Petch',sans-serif;font-size:10px;color:#a1a1aa;">${roundHeader}</div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="display:inline-block;width:3px;height:14px;border-radius:2px;background:${meta.color};"></span>
              <strong style="color:#ffffff;">${escapeHtml(meta.teamName)}</strong>
            </div>
            <div style="margin-top:5px;display:flex;align-items:center;justify-content:space-between;gap:12px;font-family:'Chakra Petch',sans-serif;font-size:11px;">
              <span style="color:#71717a;">${meta.position != null ? `P${meta.position}` : t("chart.unclassified", locale)} · ${meta.wins} ${meta.wins === 1 ? t("chart.win", locale) : t("chart.wins", locale)}</span>
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <strong style="color:#ffffff;">${formatPoints(meta.points)} ${t("chart.pts", locale)}</strong>
                <span style="color:${gap === "LDR" ? "#34d399" : "#71717a"};font-size:10px;">${gap}</span>
              </span>
            </div>
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        min: 0,
        max: leaderPts > 0 ? "dataMax" : 44,
        splitNumber: isMobile ? 3 : 5,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: {
          lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
        },
        axisLabel: {
          color: "#8b93a7",
          fontSize: isMobile ? 9.5 : 10.5,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        max: Math.max(0, count - 1),
        data: yCategories,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.09)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#e4e4e7",
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: isMobile ? 9.5 : 11,
          fontWeight: 600,
          margin: 10,
          width: isMobile ? 74 : 102,
          overflow: "truncate",
        },
        animationDuration: disableTween ? 0 : 300,
        animationDurationUpdate: disableTween ? 0 : 300,
      },
      graphic: [
        {
          id: "round-watermark",
          type: "text",
          right: isMobile ? 14 : 24,
          bottom: isMobile ? 34 : 40,
          silent: true,
          z: 1,
          style: {
            text: watermarkPrimary,
            font: isMobile
              ? "700 28px 'Chakra Petch', sans-serif"
              : "700 46px 'Chakra Petch', sans-serif",
            fill: "#ffffff14",
            textAlign: "right",
            textVerticalAlign: "bottom",
          },
        },
        {
          id: "round-watermark-sub",
          type: "text",
          right: isMobile ? 14 : 24,
          bottom: isMobile ? 18 : 22,
          silent: true,
          z: 1,
          style: {
            text: watermarkSub,
            font: isMobile
              ? "600 9.5px 'Chakra Petch', sans-serif"
              : "600 11px 'Chakra Petch', sans-serif",
            fill: "rgba(255, 255, 255, 0.16)",
            textAlign: "right",
            textVerticalAlign: "bottom",
          },
        },
      ],
      series: [
        {
          id: "championship-bar-race",
          name: t("chart.wccPoints", locale),
          type: "bar",
          realtimeSort: true,
          barMaxWidth: 22,
          z: 3,
          label: {
            show: true,
            position: "right",
            distance: 6,
            valueAnimation: !disableTween,
            formatter: `{c} ${t("chart.pts", locale)}`,
            color: "#e4e4e7",
            fontFamily: '"Chakra Petch", sans-serif',
            fontSize: isMobile ? 10 : 11,
            fontWeight: 600,
          },
          itemStyle: {
            borderRadius: [0, 5, 5, 0],
          },
          data: barData,
        },
      ],
    };
  }, [locale,
    sortedFinalConstructors,
    constructorSnapshotByRound,
    activeConstructorRound,
    activeConstructorFocusId,
    raceByRound,
    stepMs,
    reducedMotion,
    snapBarFrame,
    isMobile,
  ]);

  // =========================================================================
  // Live Synced Standings Table Data (as of activeRound during playback/scrub)
  // =========================================================================
  // During playback, grow each line toward the next round every frame. Only the
  // chart is touched, so React renders once per round.
  const trajectoryOption =
    activeTab === "drivers" ? driverTrajectoryOption : constructorTrajectoryOption;
  useEffect(() => {
    if (!isPlaying || viewMode !== "trajectory" || reducedMotion) return;
    if (effectiveIdx >= activeMaxIdx) return;
    const series = trajectoryOption.series as Array<{ id: string; full: Array<number | null> }>;
    const start = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const t = Math.min(1, (now - start) / stepMs);
      const chart = chartRef.current;
      if (chart && !chart.isDisposed()) {
        chart.setOption({
          series: series.map(({ id, full }) => {
            const data = toXY(full.map((v, i) => (i <= effectiveIdx ? v : null)));
            const from = full[effectiveIdx];
            const next = activeRounds[effectiveIdx + 1];
            const to = nextPoints.get(id)?.get(next) ?? from;
            if (from != null && to != null) {
              data[effectiveIdx + 1] = [effectiveIdx + t, from + (to - from) * t];
            }
            return { id, data };
          }),
        });
      }
      if (t < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, viewMode, reducedMotion, effectiveIdx, activeMaxIdx, activeRounds, stepMs, trajectoryOption, nextPoints]);

  const driverMove = useMemo(
    () => roundDelta(driverSnapshotByRound, driverRounds, driverEffectiveIdx),
    [driverSnapshotByRound, driverRounds, driverEffectiveIdx],
  );
  const constructorMove = useMemo(
    () => roundDelta(constructorSnapshotByRound, constructorRounds, constructorEffectiveIdx),
    [constructorSnapshotByRound, constructorRounds, constructorEffectiveIdx],
  );
  const moveNote = (prevRound: number | null) => {
    if (prevRound == null) return null;
    const gp = raceByRound.get(prevRound);
    return `${t("season.champ.moveVs", locale, { n: prevRound })}${gp ? ` (${formatShortGpName(gp.shortName)})` : ""}`;
  };

  const driverTableData = useMemo<DriverStandingTableRow[]>(() => {
    let sourceRows: DriverStandingRound[];
    if (!driverIsMidSeason || activeDriverRound == null) {
      sourceRows = sortedFinalDrivers;
    } else {
      const snapshot = driverSnapshotByRound.get(activeDriverRound);
      if (!snapshot || snapshot.size === 0) {
        sourceRows = sortedFinalDrivers;
      } else {
        const rows = Array.from(snapshot.values());
        const allExactRound = rows.every((r) => r.round === activeDriverRound);
        sourceRows = allExactRound
          ? [...rows].sort((a, b) => a.position - b.position)
          : [...rows]
              .sort((a, b) => b.points - a.points || b.wins - a.wins || a.position - b.position)
              .map((row, idx) => ({ ...row, position: idx + 1 }));
      }
    }

    const leaderPts = sourceRows[0]?.points ?? 0;
    return sourceRows.map((d) => ({
      ...d,
      gapToLeader: Math.max(0, leaderPts - d.points),
      lineType: driverLineStyleMap.get(d.driverId) ?? "solid",
    }));
  }, [
    driverIsMidSeason,
    activeDriverRound,
    sortedFinalDrivers,
    driverSnapshotByRound,
    driverLineStyleMap,
  ]);

  const constructorTableData = useMemo<ConstructorStandingTableRow[]>(() => {
    let sourceRows: ConstructorStandingRound[];
    if (!constructorIsMidSeason || activeConstructorRound == null) {
      sourceRows = sortedFinalConstructors;
    } else {
      const snapshot = constructorSnapshotByRound.get(activeConstructorRound);
      if (!snapshot || snapshot.size === 0) {
        sourceRows = sortedFinalConstructors;
      } else {
        const rows = Array.from(snapshot.values());
        const allExactRound = rows.every((r) => r.round === activeConstructorRound);
        sourceRows = allExactRound
          ? [...rows].sort((a, b) => a.position - b.position)
          : [...rows]
              .sort((a, b) => b.points - a.points || b.wins - a.wins || a.position - b.position)
              .map((row, idx) => ({ ...row, position: idx + 1 }));
      }
    }

    const leaderPts = sourceRows[0]?.points ?? 0;
    return sourceRows.map((c) => ({
      ...c,
      gapToLeader: Math.max(0, leaderPts - c.points),
    }));
  }, [
    constructorIsMidSeason,
    activeConstructorRound,
    sortedFinalConstructors,
    constructorSnapshotByRound,
  ]);

  // Text summary, "Explain" finding and table of numbers for the WDC chart, all from driverTableData.
  const driverRoundLabel =
    activeDriverRound != null
      ? `R${String(activeDriverRound).padStart(2, "0")}${activeDriverRace ? ` ${formatShortGpName(activeDriverRace.shortName)}` : ""}`
      : null;
  const driverExplain = useMemo(
    () =>
      explainDriverStandings(
        driverTableData.map((row) => ({ code: row.driverCode, points: row.points })),
        driverRoundLabel,
        locale,
      ),
    [driverTableData, driverRoundLabel, locale],
  );
  const driverNumbers = useMemo(
    () => ({
      caption: `${t("chart.driverCaption", locale)}${driverRoundLabel ? `, ${driverRoundLabel}` : ""}`,
      headers: ["Pos", t("season.table.driver", locale), t("season.table.pts", locale)],
      rows: driverTableData.map((row) => [
        String(row.position),
        row.driverCode,
        formatPoints(row.points),
      ]),
    }),
    [driverTableData, driverRoundLabel, locale],
  );

  // 4 Breathing Columns for Drivers: #, Driver (Avatar + Code + Name + Dashed Badge), W, Pts/Gap
  const driverColumns = useMemo<ColumnDef<DriverStandingTableRow, unknown>[]>(
    () => [
      {
        accessorKey: "position",
        header: "#",
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono text-xs font-semibold tabular-nums",
              row.original.position === 1
                ? "text-amber-300"
                : row.original.position === 2
                  ? "text-slate-200"
                  : row.original.position === 3
                    ? "text-orange-300"
                    : "text-zinc-500",
            )}
          >
            {row.original.position}
          </span>
        ),
      },
      {
        accessorKey: "driverName",
        header: t("season.table.driver", locale),
        cell: ({ row }) => {
          const color = getConstructorColor(row.original.constructorId, row.original.teamColor);
          const asset =
            driverAssets.byId.get(row.original.driverId) ??
            driverAssets.byCode.get(row.original.driverCode.toUpperCase());
          return (
            <div className="flex items-center gap-2 min-w-0">
              <Link
                to={`/drivers/${row.original.driverId}`}
                onClick={(e) => e.stopPropagation()}
                title={t("season.dossier", locale, { name: row.original.driverName })}
                className="group/drv flex min-w-0 items-center gap-2 rounded py-0.5 transition hover:text-white"
              >
                <DriverAvatar
                  key={`${season.year}-tbl-${row.original.driverId}`}
                  year={season.year}
                  code={row.original.driverCode}
                  name={row.original.driverName}
                  teamColor={color}
                  driverImagePath={asset?.driverImagePath}
                  headshotUrl={asset?.headshotUrl}
                  size="xs"
                  className="transition-transform group-hover/drv:scale-105"
                />
                <div className="flex min-w-0 flex-col leading-tight">
                  {/* Full name first, then the code: the table is where each driver's code is first shown on this page. */}
                  <span className="max-w-[132px] xl:max-w-[120px] 2xl:max-w-[132px] truncate text-xs text-zinc-400 group-hover/drv:text-zinc-200 group-hover/drv:underline underline-offset-2">
                    {row.original.driverName}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
                      {row.original.driverCode}
                    </span>
                    <LineStyleBadge lineType={row.original.lineType} color={color} />
                    <ArrowUpRight className="h-2.5 w-2.5 shrink-0 text-zinc-500 opacity-0 transition-opacity group-hover/drv:opacity-100 group-hover/drv:text-red-400" />
                  </div>
                </div>
              </Link>
            </div>
          );
        },
      },
      {
        accessorKey: "wins",
        header: t("season.table.wins", locale),
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              row.original.wins > 0 ? "font-semibold text-zinc-200" : "text-zinc-600",
            )}
          >
            {row.original.wins}
          </span>
        ),
      },
      ...(driverMove.delta.size > 0
        ? ([
            {
              id: "move",
              header: () => <span title={t("season.table.moved", locale)}>±</span>,
              enableSorting: false,
              cell: ({ row }) => <PlaceChange delta={driverMove.delta.get(row.original.driverId)} />,
            },
            {
              id: "gained",
              // Longer names in old seasons would push the points column out of the side panel.
              meta: hasLapData(season.year) ? undefined : { className: "xl:hidden 2xl:table-cell" },
              header: () => <span title={t("season.table.ptsGained", locale)}>{t("season.table.ptsPlus", locale)}</span>,
              enableSorting: false,
              cell: ({ row }) => <PointsGained delta={driverMove.delta.get(row.original.driverId)} />,
            },
          ] satisfies ColumnDef<DriverStandingTableRow, unknown>[])
        : []),
      {
        accessorKey: "points",
        header: () => <span className="block w-full text-right">{t("season.table.pts", locale)}</span>,
        cell: ({ row }) => (
          <div className="flex flex-col items-end leading-tight font-mono tabular-nums">
            <span className="text-xs font-bold text-white">
              {formatPoints(row.original.points)}
            </span>
            {row.original.position === 1 || row.original.gapToLeader === 0 ? (
              <span className="text-xs font-semibold text-emerald-400">{t("chart.leaderTag", locale)}</span>
            ) : (
              <span className="text-xs text-zinc-500">
                -{formatPoints(row.original.gapToLeader)}
              </span>
            )}
          </div>
        ),
      },
    ],
    [driverAssets, season.year, driverMove, locale],
  );

  // 4 Breathing Columns for Constructors: #, Team (Bar + Name + Tiny Car), W, Pts/Gap
  const constructorColumns = useMemo<ColumnDef<ConstructorStandingTableRow, unknown>[]>(
    () => [
      {
        accessorKey: "position",
        header: "#",
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono text-xs font-semibold tabular-nums",
              row.original.position === 1
                ? "text-amber-300"
                : row.original.position === 2
                  ? "text-slate-200"
                  : row.original.position === 3
                    ? "text-orange-300"
                    : "text-zinc-500",
            )}
          >
            {row.original.position}
          </span>
        ),
      },
      {
        accessorKey: "teamName",
        header: t("season.table.constructor", locale),
        cell: ({ row }) => {
          const color = getConstructorColor(row.original.constructorId, row.original.teamColor);
          const asset = constructorAssets.get(row.original.constructorId);
          return (
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-4 w-1 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
              />
              <div className="flex min-w-0 flex-col leading-tight">
                <Link
                  to={`/constructors/${encodeURIComponent(row.original.constructorId)}?year=${season.year}`}
                  onClick={(event) => event.stopPropagation()}
                  className="max-w-[140px] truncate text-xs font-semibold text-zinc-100 hover:underline"
                >
                  {row.original.teamName}
                </Link>
                {asset?.carImagePath && (
                  <div className="mt-0.5 w-16 opacity-80">
                    <TeamCarRender
                      key={`${season.year}-tbl-car-${row.original.constructorId}`}
                      year={season.year}
                      teamName={row.original.teamName}
                      carImagePath={asset.carImagePath}
                      className="max-h-3.5 w-full object-contain object-left"
                    />
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "wins",
        header: t("season.table.wins", locale),
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              row.original.wins > 0 ? "font-semibold text-zinc-200" : "text-zinc-600",
            )}
          >
            {row.original.wins}
          </span>
        ),
      },
      ...(constructorMove.delta.size > 0
        ? ([
            {
              id: "move",
              header: () => <span title={t("season.table.moved", locale)}>±</span>,
              enableSorting: false,
              cell: ({ row }) => (
                <PlaceChange delta={constructorMove.delta.get(row.original.constructorId)} />
              ),
            },
            {
              id: "gained",
              // Longer names in old seasons would push the points column out of the side panel.
              meta: hasLapData(season.year) ? undefined : { className: "xl:hidden 2xl:table-cell" },
              header: () => <span title={t("season.table.ptsGained", locale)}>{t("season.table.ptsPlus", locale)}</span>,
              enableSorting: false,
              cell: ({ row }) => (
                <PointsGained delta={constructorMove.delta.get(row.original.constructorId)} />
              ),
            },
          ] satisfies ColumnDef<ConstructorStandingTableRow, unknown>[])
        : []),
      {
        accessorKey: "points",
        header: () => <span className="block w-full text-right">{t("season.table.pts", locale)}</span>,
        cell: ({ row }) => (
          <div className="flex flex-col items-end leading-tight font-mono tabular-nums">
            <span className="text-xs font-bold text-white">
              {formatPoints(row.original.points)}
            </span>
            {row.original.position === 1 || row.original.gapToLeader === 0 ? (
              <span className="text-xs font-semibold text-emerald-400">{t("chart.leaderTag", locale)}</span>
            ) : (
              <span className="text-xs text-zinc-500">
                -{formatPoints(row.original.gapToLeader)}
              </span>
            )}
          </div>
        ),
      },
    ],
    [constructorAssets, season.year, constructorMove, locale],
  );

  const driverChartHeight =
    viewMode === "bar-race" && showAllDrivers
      ? isMobile
        ? 460
        : 540
      : isMobile
        ? 330
        : 440;

  const constructorChartHeight = isMobile ? 330 : 440;

  return (
    <section id="championship-progression" className="space-y-3.5">
      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          setActiveTab(String(next));
          setInstantUpdates(false);
          setIsPlaying(false);
          setSnapBarFrame(false);
        }}
        className="gap-3.5"
      >
        {/* Crisp Editorial Section Header Directly on Canvas */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-red-400" />
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                {t("season.champ.title", locale)}
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              {isMobile
                ? t("season.champ.mobile", locale)
                : viewMode === "bar-race"
                ? t("season.champ.bar", locale)
                : t("season.champ.trajectory", locale)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "drivers" && pinnedDriverId && focusedDriverMeta && (
              <div className="inline-flex items-center gap-1">
                <Link
                  to={`/drivers/${pinnedDriverId}`}
                  className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/12 px-2 py-1 font-mono text-xs font-medium text-red-200 transition hover:border-red-500/50 hover:bg-red-500/20 hover:text-white"
                >
                  {focusedDriverMeta.driverCode} Profile
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setPinnedDriverId(null);
                    setHoveredDriverId(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 font-mono text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] cursor-pointer"
                >
                  Unpin
                  <X className="h-3 w-3 text-zinc-400" />
                </button>
              </div>
            )}
            {activeTab === "constructors" && pinnedConstructorId && focusedConstructorMeta && (
              <button
                type="button"
                onClick={() => {
                  setPinnedConstructorId(null);
                  setHoveredConstructorId(null);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 font-mono text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] cursor-pointer"
              >
                Pinned: {formatAxisTeamName(focusedConstructorMeta.teamName)}
                <X className="h-3 w-3 text-zinc-400" />
              </button>
            )}

            {activeTab === "drivers" && (
              <div className="hidden items-center rounded-lg border border-white/[0.08] bg-surface-raised p-0.5 text-xs sm:inline-flex">
                <button
                  type="button"
                  onClick={() => setShowAllDrivers(false)}
                  className={cn(
                    "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                    !showAllDrivers
                      ? "bg-surface-elevated text-zinc-100 ring-1 ring-white/10"
                      : "text-zinc-400 hover:text-zinc-200",
                  )}
                >
                  {viewMode === "bar-race" ? "Top 10" : "Top 8"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllDrivers(true)}
                  className={cn(
                    "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                    showAllDrivers
                      ? "bg-surface-elevated text-zinc-100 ring-1 ring-white/10"
                      : "text-zinc-400 hover:text-zinc-200",
                  )}
                >
                  {t("season.cal.all", locale, { n: driverStandingsFinal.length })}
                </button>
              </div>
            )}

            <TabsList>
              <TabsTrigger value="drivers">
                <Users className="h-3.5 w-3.5 text-red-400" />
                {t("season.champ.driversTab", locale)}
              </TabsTrigger>
              <TabsTrigger value="constructors">
                <Building2 className="h-3.5 w-3.5 text-emerald-400" />
                Constructors (WCC)
              </TabsTrigger>
            </TabsList>
          </div>
        </div>

        {/* Drivers Workspace */}
        <TabsContent value="drivers">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-3 sm:p-4 xl:col-span-8">
              <ChartControlHeader
                viewMode={viewMode}
                onViewModeChange={handleViewModeChange}
                rounds={driverRounds}
                activeIdx={driverEffectiveIdx}
                activeRound={activeDriverRound}
                activeRace={activeDriverRace}
                isPlaying={isPlaying}
                isMidSeason={driverIsMidSeason}
                speed={playbackSpeed}
                onPlayToggle={handlePlayToggle}
                onReset={handleReset}
                onSpeedToggle={handleSpeedToggle}
                onScrub={handleScrub}
              />

              {driverProgression.length > 0 ? (
                <EChartBox
                  key={`${season.year}-drivers-${viewMode}`}
                  option={viewMode === "bar-race" ? driverBarRaceOption : driverTrajectoryOption}
                  notMerge={false}
                  replaceMerge={viewMode === "trajectory" ? "series" : undefined}
                  onChartReady={handleChartReady}
                  height={driverChartHeight}
                  exportName={`slipstream-${season.year}-wdc-${viewMode}`}
                  summary={driverExplain.summary}
                  explain={driverExplain}
                  dataTable={driverNumbers}
                />
              ) : (
                <div className="flex h-[320px] sm:h-[360px] items-center justify-center text-xs text-zinc-500">
                  Driver championship progression data not yet available.
                </div>
              )}
            </div>

            <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 xl:col-span-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-300">
                    {t("season.champ.wdc", locale)}
                  </span>
                  {driverIsMidSeason && activeDriverRound != null && (
                    <span className="inline-flex items-center rounded border border-red-500/30 bg-red-500/12 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-red-300">
                      As of R{String(activeDriverRound).padStart(2, "0")}
                    </span>
                  )}
                </div>
                {driverIsMidSeason ? (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="font-mono text-xs font-medium text-zinc-300 underline decoration-white/25 underline-offset-2 transition hover:text-white hover:decoration-white/60 cursor-pointer"
                  >
                    {t("chart.jumpFinal", locale)}
                  </button>
                ) : (
                  <span className="hidden font-mono text-xs text-zinc-500 sm:inline">
                    {t("chart.hoverPin", locale)}
                  </span>
                )}
              </div>
              <p className="border-b border-white/[0.06] px-3.5 py-1.5 text-xs text-zinc-400">
                {t("season.champ.explainDrivers", locale)}
              </p>
              {moveNote(driverMove.prevRound) && (
                <p className="border-b border-white/[0.06] px-3.5 py-1.5 font-mono text-xs text-zinc-400">
                  {moveNote(driverMove.prevRound)}
                </p>
              )}
              <DataTable
                data={driverTableData}
                columns={driverColumns}
                initialSorting={[{ id: "position", desc: false }]}
                compact
                borderless
                maxHeight={viewMode === "bar-race" && showAllDrivers ? "610px" : "515px"}
                onRowHover={(row) => {
                  setInstantUpdates(true);
                  setHoveredDriverId(row ? row.driverId : null);
                }}
                onRowClick={(row) => {
                  setInstantUpdates(true);
                  if (pinnedDriverId === row.driverId) {
                    setPinnedDriverId(null);
                    setHoveredDriverId(null);
                  } else {
                    setPinnedDriverId(row.driverId);
                  }
                }}
                getRowClassName={(row) =>
                  cn(
                    row.driverId === activeDriverFocusId && "bg-white/[0.07]",
                    activeDriverFocusId &&
                      row.driverId !== activeDriverFocusId &&
                      "opacity-65 hover:opacity-100",
                  )
                }
                emptyMessage={t("season.table.noDrivers", locale)}
              />
            </div>
          </div>
          {droppedScores.drivers && (
            <p className="mt-3 text-xs text-zinc-400">
              The {season.year} rules did not count every result, so a total can be lower than all points a driver scored.
            </p>
          )}
        </TabsContent>

        {/* Constructors Workspace */}
        <TabsContent value="constructors">
          {season.year < FIRST_CONSTRUCTORS_SEASON ? (
            <p className="rounded-xl border border-white/[0.08] bg-surface-raised/95 px-5 py-10 text-center text-sm text-zinc-400">
              The constructors’ championship started in {FIRST_CONSTRUCTORS_SEASON}, so {season.year} has no team standings.
            </p>
          ) : (
          <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-3 sm:p-4 xl:col-span-8">
              <ChartControlHeader
                viewMode={viewMode}
                onViewModeChange={handleViewModeChange}
                rounds={constructorRounds}
                activeIdx={constructorEffectiveIdx}
                activeRound={activeConstructorRound}
                activeRace={activeConstructorRace}
                isPlaying={isPlaying}
                isMidSeason={constructorIsMidSeason}
                speed={playbackSpeed}
                onPlayToggle={handlePlayToggle}
                onReset={handleReset}
                onSpeedToggle={handleSpeedToggle}
                onScrub={handleScrub}
              />

              {constructorProgression.length > 0 ? (
                <EChartBox
                  key={`${season.year}-constructors-${viewMode}`}
                  option={
                    viewMode === "bar-race"
                      ? constructorBarRaceOption
                      : constructorTrajectoryOption
                  }
                  notMerge={false}
                  replaceMerge={viewMode === "trajectory" ? "series" : undefined}
                  onChartReady={handleChartReady}
                  height={constructorChartHeight}
                  exportName={`slipstream-${season.year}-wcc-${viewMode}`}
                />
              ) : (
                <div className="flex h-[320px] sm:h-[360px] items-center justify-center text-xs text-zinc-500">
                  Constructor championship progression data not yet available.
                </div>
              )}
            </div>

            <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 xl:col-span-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-300">
                    WCC Standings
                  </span>
                  {constructorIsMidSeason && activeConstructorRound != null && (
                    <span className="inline-flex items-center rounded border border-red-500/30 bg-red-500/12 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-red-300">
                      As of R{String(activeConstructorRound).padStart(2, "0")}
                    </span>
                  )}
                </div>
                {constructorIsMidSeason ? (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="font-mono text-xs font-medium text-zinc-300 underline decoration-white/25 underline-offset-2 transition hover:text-white hover:decoration-white/60 cursor-pointer"
                  >
                    {t("chart.jumpFinal", locale)}
                  </button>
                ) : (
                  <span className="hidden font-mono text-xs text-zinc-500 sm:inline">
                    {t("chart.hoverPin", locale)}
                  </span>
                )}
              </div>
              <p className="border-b border-white/[0.06] px-3.5 py-1.5 text-xs text-zinc-400">
                The team with the most points from its drivers wins the Constructors’ title, under that season’s rules.
              </p>
              {moveNote(constructorMove.prevRound) && (
                <p className="border-b border-white/[0.06] px-3.5 py-1.5 font-mono text-xs text-zinc-400">
                  {moveNote(constructorMove.prevRound)}
                </p>
              )}
              <DataTable
                data={constructorTableData}
                columns={constructorColumns}
                initialSorting={[{ id: "position", desc: false }]}
                compact
                borderless
                maxHeight="515px"
                onRowHover={(row) => {
                  setInstantUpdates(true);
                  setHoveredConstructorId(row ? row.constructorId : null);
                }}
                onRowClick={(row) => {
                  setInstantUpdates(true);
                  if (pinnedConstructorId === row.constructorId) {
                    setPinnedConstructorId(null);
                    setHoveredConstructorId(null);
                  } else {
                    setPinnedConstructorId(row.constructorId);
                  }
                }}
                getRowClassName={(row) =>
                  cn(
                    row.constructorId === activeConstructorFocusId && "bg-white/[0.07]",
                    activeConstructorFocusId &&
                      row.constructorId !== activeConstructorFocusId &&
                      "opacity-65 hover:opacity-100",
                  )
                }
                emptyMessage={t("season.table.noConstructors", locale)}
              />
            </div>
          </div>
          {(droppedScores.teams || engineNotes.length > 0) && (
            <div className="mt-3 space-y-1 text-xs text-zinc-400">
              {droppedScores.teams && <p>The {season.year} rules did not count every result, so a total can be lower than all points the team’s drivers scored.</p>}
              {engineNotes.map((row) => (
                <p key={row.constructorId}>
                  <span className="font-semibold text-zinc-200">{row.teamName}:</span> {row.note}
                </p>
              ))}
            </div>
          )}
          </>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
