import { Pause, Play, RotateCcw, TrendingUp, BarChart3 } from "@/components/ui/icons";
import type { RaceSummary } from "@shared/types";
import { getConstructorColor } from "@shared/f1-constants";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { describeDelta, type StandingDelta } from "@/modules/season/lib/standings-delta";
import type { LineDashKind } from "@/modules/season/lib/championship-progression";
import { formatPoints, formatShortGpName } from "./season-helpers";

/** Small pieces of the championship chart card: movement cells, line-style badge and the playback header. */

export type ViewMode = "trajectory" | "bar-race";
export type PlaybackSpeed = "1x" | "2x";

/** Places moved versus the previous round. Arrow + number + hidden sentence, so colour is never the only cue. */
export function PlaceChange({ delta }: { delta: StandingDelta | undefined }) {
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

export function PointsGained({ delta }: { delta: StandingDelta | undefined }) {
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

export function LineStyleBadge({ lineType, color }: { lineType: LineDashKind; color: string }) {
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

export function ChartControlHeader({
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
