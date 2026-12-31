import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useStore, type StoreApi } from "zustand";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  ListOrdered,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Sunset,
  Swords,
  Volume2,
  VolumeX,
  X,
} from "@/components/ui/icons";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { ReuiSelect } from "@/components/ui/select";
import type { CircuitSeasonRaceOption } from "@shared/types";
import { cornerExitGap, keyMoments, lapKey, lapLabel, timedGaps } from "@/lib/nightflight-duel";
import { RENDER_QUALITY, type RenderQuality } from "@/lib/nightflight-quality";
import { battleDelta, GAP_STRIP_M, gapStripBehindPct } from "@/lib/nightflight-track";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import {
  SECTOR_NEON_HEX,
  type BuiltCircuit3D,
  type CircuitCorner3D,
  type NightFlightAtmosphere,
  type NightFlightAudioMode,
  type NightFlightCameraMode,
  type NightFlightDriverLap,
  type NightFlightFrameSnapshot,
  type NightFlightLapEntry,
  type NightFlightLayers,
  type NightFlightLineup,
} from "@/lib/nightflight-types";
import { formatNumber, sessionTitle, t, type Locale, type MessageKey } from "@/lib/i18n";
import { cn, formatLapTime } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { NightFlightMiniMap } from "./NightFlightMiniMap";

/** Live frame data, kept out of React state so 24 updates a second only touch the few widgets that show it. */
export type SnapshotStore = StoreApi<NightFlightFrameSnapshot>;

export interface NightFlightHudProps {
  year: number;
  yearOptions: ComboboxOption[];
  onSelectYear: (year: number) => void;
  round: number;
  roundOptions: ComboboxOption[];
  onSelectRound: (round: number) => void;
  sessionName: string;
  circuit: BuiltCircuit3D;
  /** Every classified lap of this session; telemetry loads when one is picked. */
  entries: NightFlightLapEntry[];
  activeLap: NightFlightDriverLap | null;
  /** The driver picked last, while that lap is still loading. */
  pendingKey: string | null;
  onSelectDriver: (code: string) => void;
  lineup: NightFlightLineup;
  onLineupChange: (lineup: NightFlightLineup) => void;
  rivals: NightFlightDriverLap[];
  isDuel: boolean;
  opponentNote: string | null;
  isLoadingOpponents: boolean;
  /** Other seasons at this circuit, and the classified laps of the one now in the duel. */
  circuitRaces: CircuitSeasonRaceOption[];
  rivalSeason: number | null;
  rivalSeasonEntries: NightFlightLapEntry[];
  /** Takes a lap key such as "2024-VER". */
  onSelectRival: (key: string) => void;
  cameraMode: NightFlightCameraMode;
  onCameraModeChange: (cam: NightFlightCameraMode) => void;
  /** The race's own light. Only this one is offered. */
  atmosphere: NightFlightAtmosphere;
  audioMode: NightFlightAudioMode;
  onAudioModeChange: (audio: NightFlightAudioMode) => void;
  layers: NightFlightLayers;
  onToggleLayer: (key: keyof NightFlightLayers) => void;
  isPaused: boolean;
  onTogglePause: () => void;
  playbackSpeed: number;
  onPlaybackSpeedChange: (speed: number) => void;
  isRecording: boolean;
  onToggleRecording: () => void;
  renderQuality: RenderQuality;
  onRenderQualityChange: (quality: RenderQuality) => void;
  snapshotStore: SnapshotStore;
  onPrevRound: () => void;
  canPrevRound: boolean;
  onTopView: () => void;
  onResetView: () => void;
  onSeekProgress: (p: number) => void;
  onSeekTime: (timeSec: number) => void;
  onJumpCorner: (delta: -1 | 1) => void;
  onToggleFullscreen: () => void;
  isFullscreen: boolean;
  onExit: () => void;
  rootRef: RefObject<HTMLDivElement | null>;
}

// ---------------------------------------------------------------------------
// Constants & Pure Helpers
// ---------------------------------------------------------------------------

// No backdrop blur anywhere in this HUD: over a live canvas the browser has to redo it every frame.
// Breakpoints are container queries (@2xl, @5xl, @7xl) because the sidebar takes part of the window.
const PANEL = "rounded-xl border border-white/10 bg-surface-sunken/92 shadow-[0_10px_28px_rgba(0,0,0,0.45)]";
const ICON_BUTTON =
  "inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30 @5xl:h-8 @5xl:min-w-8";

// 5 emerald -> 5 crimson -> 5 violet, like the lights on the steering wheel
const RPM_LED_COLORS = Array.from({ length: 15 }, (_, i) => (i < 5 ? "#10b981" : i < 10 ? "#ef4444" : "#a855f7"));

// Labels and hints are message keys; `labelled` turns them into text for the active language.
const LINEUP_OPTIONS: ReadonlyArray<{ id: NightFlightLineup; label: MessageKey; hint: MessageKey }> = [
  { id: "solo", label: "hud.lineup.solo", hint: "hud.lineup.solo.hint" },
  { id: "battle", label: "hud.lineup.battle", hint: "hud.lineup.battle.hint" },
  { id: "teammates", label: "hud.lineup.teammates", hint: "hud.lineup.teammates.hint" },
  { id: "seasons", label: "hud.lineup.seasons", hint: "hud.lineup.seasons.hint" },
  { id: "poles", label: "hud.lineup.poles", hint: "hud.lineup.poles.hint" },
  { id: "all", label: "hud.lineup.all", hint: "hud.lineup.all.hint" },
];

const ATMOSPHERE_OPTIONS: ReadonlyArray<{ id: NightFlightAtmosphere; label: MessageKey; Icon: typeof Moon }> = [
  { id: "daylight", label: "hud.atmo.daylight", Icon: Sun },
  { id: "dusk", label: "hud.atmo.dusk", Icon: Sunset },
  { id: "midnight", label: "hud.atmo.midnight", Icon: Moon },
];

const AUDIO_OPTIONS: ReadonlyArray<{ id: NightFlightAudioMode; label: MessageKey }> = [
  { id: "off", label: "hud.audio.off" },
  { id: "v6", label: "hud.audio.v6" },
  { id: "v8", label: "hud.audio.v8" },
  { id: "v10", label: "hud.audio.v10" },
  { id: "surge", label: "hud.audio.surge" },
];

const CAMERA_OPTIONS: ReadonlyArray<{ id: NightFlightCameraMode; label: MessageKey }> = [
  { id: "orbit", label: "hud.cam.orbit" },
  { id: "chase", label: "hud.cam.chase" },
  { id: "tcam", label: "hud.cam.tcam" },
  { id: "cockpit", label: "hud.cam.cockpit" },
  { id: "heli", label: "hud.cam.heli" },
];

/** The options with their label (and hint) in the reader's language. */
function labelled<O extends { label: MessageKey; hint?: MessageKey }>(options: ReadonlyArray<O>, locale: Locale) {
  return options.map((o) => ({ ...o, label: t(o.label, locale), hint: o.hint ? t(o.hint, locale) : undefined }));
}

const PLAYBACK_SPEEDS = [0.5, 1, 1.5] as const;

const LAYER_ITEMS: ReadonlyArray<{ key: keyof NightFlightLayers; label: MessageKey; hotkey?: string }> = [
  { key: "turnNumbers", label: "hud.layer.turnNumbers" },
  { key: "pitLane", label: "hud.layer.pitLane", hotkey: "P" },
  { key: "straightModeZones", label: "hud.layer.aero" },
  { key: "architecture", label: "hud.layer.architecture" },
  { key: "racingLine", label: "hud.layer.speedTrail" },
];

function formatLapHundredths(seconds: number, locale: Locale): string {
  if (!Number.isFinite(seconds)) return locale === "id" ? "0:00,00" : "0:00.00";
  if (seconds < 0) return `-${formatNumber(-seconds, 2, locale)}`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const secs = formatNumber(rem, 2, locale).padStart(5, "0");
  return `${mins}:${secs}`;
}

function formatRecordingTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function normalizeSectorBoundaries(bounds: [number, number]): [number, number] {
  const b0 = Number.isFinite(bounds[0]) ? bounds[0] : 0.333;
  const b1 = Number.isFinite(bounds[1]) ? bounds[1] : 0.666;
  const s1 = Math.max(0.08, Math.min(0.84, b0));
  const s2 = Math.max(s1 + 0.08, Math.min(0.94, b1));
  return [s1, s2];
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

// ---------------------------------------------------------------------------
// Micro Components
// ---------------------------------------------------------------------------

function KeyCap({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center justify-center rounded-[3px] border border-white/15 bg-white/[0.06] px-1 py-[1px] font-mono text-[11px] font-bold leading-none tracking-wider text-zinc-400",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

function TurnDirectionGlyph({
  direction,
  className,
}: {
  direction: "Left" | "Right" | "Chicane";
  className?: string;
}) {
  if (direction === "Left") {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={cn("h-3.5 w-3.5", className)} aria-hidden="true">
        <path
          d="M14 17V9.5C14 7.57 12.43 6 10.5 6H4.5M4.5 6L8 2.5M4.5 6L8 9.5"
          stroke="currentColor"
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (direction === "Right") {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={cn("h-3.5 w-3.5", className)} aria-hidden="true">
        <path
          d="M6 17V9.5C6 7.57 7.57 6 9.5 6H15.5M15.5 6L12 2.5M15.5 6L12 9.5"
          stroke="currentColor"
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn("h-3.5 w-3.5", className)} aria-hidden="true">
      <path
        d="M6 17V13C6 11.9 6.9 11 8 11H12C13.1 11 14 10.1 14 9V4M14 4L11 7M14 4L17 7"
        stroke="currentColor"
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  isDisabled,
  className,
}: {
  label: string;
  options: ReadonlyArray<{ id: T; label: string; hint?: string; Icon?: typeof Moon }>;
  value: T | null;
  onChange: (id: T) => void;
  isDisabled?: (id: T) => boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex items-stretch gap-0.5", className)}>
      {options.map(({ id, label: text, hint, Icon }) => (
        <button
          key={id}
          type="button"
          title={hint}
          aria-pressed={value === id}
          disabled={isDisabled?.(id)}
          onClick={() => onChange(id)}
          className={cn(
            "inline-flex min-h-11 min-w-0 flex-auto cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35 @5xl:min-h-7 @5xl:px-2.5",
            value === id ? "bg-brand text-white" : "text-zinc-400 hover:bg-white/[0.07] hover:text-white",
          )}
        >
          {Icon && <Icon aria-hidden="true" className="size-3.5" />}
          {text}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Driver List
// ---------------------------------------------------------------------------

interface DriverListProps {
  sessionName: string;
  entries: NightFlightLapEntry[];
  activeKey: string | null;
  rivalKey: string | null;
  pendingKey: string | null;
  onClose: () => void;
  onSelectDriver: (code: string) => void;
  onSelectRival: (key: string) => void;
}

const DriverList = memo(function DriverList({
  sessionName, entries, activeKey, rivalKey, pendingKey, onClose, onSelectDriver, onSelectRival,
}: DriverListProps) {
  const locale = useSlipstreamStore((s) => s.language);
  return (
    <aside
      aria-label={t("hud.drivers", locale)}
      className={cn(PANEL, "pointer-events-auto flex max-h-full w-full flex-col overflow-hidden short:w-[300px] @5xl:w-[244px]")}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] pl-3">
        <p className="truncate text-xs font-semibold text-zinc-300">{t("hud.order", locale, { session: sessionTitle(sessionName || "Qualifying", locale) })}</p>
        <button type="button" onClick={onClose} aria-label={t("hud.list.hide", locale)} title={`${t("hud.list.hide", locale)} (D)`} className={ICON_BUTTON}>
          <ChevronLeft className="hidden size-4 @5xl:block" />
          <X className="size-4 @5xl:hidden" />
        </button>
      </div>

      {entries.length === 0 ? (
        <p className="px-3 py-4 text-xs text-zinc-400">{t("hud.list.empty", locale)}</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
          {entries.map((drv) => {
            const isActive = drv.key === activeKey, isRival = drv.key === rivalKey;
            return (
              <li key={drv.key} className={cn("flex items-center rounded-lg", isActive ? "bg-white/10" : "hover:bg-white/[0.05]")}>
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelectDriver(drv.driverCode)}
                  className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 text-left @5xl:min-h-9"
                >
                  <span className={cn("w-6 shrink-0 text-xs font-semibold tabular-nums", isActive ? "text-white" : "text-zinc-500")}>
                    P{drv.rank}
                  </span>
                  <span className="h-6 w-[3px] shrink-0 rounded-full" style={{ backgroundColor: drv.teamColor || "#ffffff" }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white @5xl:text-[13px]">
                    {drv.surname || drv.driverCode}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-zinc-400" title={t("hud.list.lapTitle", locale, { n: drv.lapNumber, time: formatLapTime(drv.lapTimeSec, locale) })}>
                    {drv.key === pendingKey ? t("hud.loading", locale) : drv.gapToPoleSec > 0 ? `+${formatNumber(drv.gapToPoleSec, 3, locale)}` : formatLapTime(drv.lapTimeSec, locale)}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isActive}
                  aria-pressed={isRival}
                  onClick={() => onSelectRival(drv.key)}
                  aria-label={t("hud.list.battle", locale, { name: drv.driverName })}
                  title={isActive ? undefined : t("hud.list.battle", locale, { name: drv.driverCode })}
                  className={cn(
                    "mr-0.5 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors disabled:invisible @5xl:size-8",
                    isRival ? "bg-brand text-white" : "text-zinc-500 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Swords aria-hidden="true" className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
});

// ---------------------------------------------------------------------------
// Battle Panel
// ---------------------------------------------------------------------------

const DELTA_W = 240;
const DELTA_H = 44;

/** "VER", or "VER 25" once the two laps come from different seasons. */
const duelLabels = (driver: NightFlightDriverLap, rival: NightFlightDriverLap) => {
  const withSeason = driver.season !== rival.season;
  return [lapLabel(driver, withSeason), lapLabel(rival, withSeason)] as const;
};

// The live numbers redraw with every snapshot; the header and its opponent picker must not, or the open list jitters
const BattleLive = memo(function BattleLive({
  driver, rival, corners, snapshotStore, onSeekProgress,
}: {
  driver: NightFlightDriverLap;
  rival: NightFlightDriverLap;
  corners: CircuitCorner3D[];
  snapshotStore: SnapshotStore;
  onSeekProgress: (progress: number) => void;
}) {
  const locale = useSlipstreamStore((s) => s.language);
  const snapshot = useStore(snapshotStore);
  const live = snapshot.rival?.key === rival.key ? snapshot.rival : null;
  const [driverLabel, rivalLabel] = duelLabels(driver, rival);
  const f2 = (v: number) => formatNumber(v, 2, locale);

  const chart = useMemo(() => {
    const delta = battleDelta(driver, rival);
    const peak = Math.max(0.05, ...delta.map(Math.abs));
    const points = delta.map((d, i) =>
      `${((i / (delta.length - 1)) * DELTA_W).toFixed(1)} ${(DELTA_H / 2 - (d / peak) * (DELTA_H / 2 - 3)).toFixed(1)}`);
    // Dots sit where the gap is a difference of official times; the same y as the curve, so html dots avoid the svg's stretched circles
    const marks = timedGaps(driver, rival).map((g) => ({
      ...g, left: g.progress * 100, top: ((DELTA_H / 2 - (g.gapSec / peak) * (DELTA_H / 2 - 3)) / DELTA_H) * 100,
    }));
    return { line: `M${points.join("L")}`, area: `M0 ${DELTA_H / 2}L${points.join("L")}L${DELTA_W} ${DELTA_H / 2}Z`, marks };
  }, [driver, rival]);
  const moments = useMemo(() => keyMoments(driver, rival, corners), [driver, rival, corners]);

  const sectors = [[driver.s1Sec, rival.s1Sec], [driver.s2Sec, rival.s2Sec], [driver.s3Sec, rival.s3Sec]] as const;
  const ahead = (live?.gapSec ?? 0) >= 0;
  // Gaps read off GPS positions are estimates; the one at a corner exit is a mid-lap value, so it is one too
  const exit = snapshot.lapTimeSec >= 0 ? cornerExitGap(driver, rival, corners, snapshot.progress) : null;
  const exitShown = exit ? f2(Math.abs(exit.gapSec)) : "";

  return (
    <>
      <div className="mt-1.5 flex items-end justify-between gap-2">
        {snapshot.lapTimeSec < 0 ? (
          <div>
            <p className="text-xs font-semibold text-zinc-300">{t("hud.runUpLine", locale)}</p>
            <p className="whitespace-nowrap leading-tight text-zinc-400">
              <span className="text-2xl font-bold tabular-nums text-white @5xl:text-3xl">{formatNumber(-snapshot.lapTimeSec, 1, locale)}</span>
              <span className="ml-1 text-xs">{t("hud.sToGo", locale)}</span>
            </p>
          </div>
        ) : (
          <div>
            <p className={cn("flex flex-wrap items-center gap-1.5 text-xs font-semibold", ahead ? "text-emerald-400" : "text-rose-400")}>
              {t("hud.aheadBy", locale, { who: ahead ? driverLabel : rivalLabel })}
              {live && <DataOriginBadge origin="estimated" />}
            </p>
            <p className="whitespace-nowrap leading-tight text-zinc-400">
              <span className="text-2xl font-bold tabular-nums text-white @5xl:text-3xl">{live ? f2(Math.abs(live.gapSec)) : f2(0)}</span>
              <span className="ml-1 text-xs tabular-nums">s · {live ? Math.abs(Math.round(live.gapM)) : 0} m</span>
            </p>
          </div>
        )}
        <dl className="grid grid-cols-[auto_auto] gap-x-2 text-right text-xs tabular-nums text-zinc-400">
          <dt className="flex items-center justify-end gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: driver.teamColor }} />{driverLabel}</dt><dd className="font-semibold text-white">{Math.round(snapshot.speedKph)} km/h</dd>
          <dt className="flex items-center justify-end gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: rival.teamColor }} />{rivalLabel}</dt><dd className="font-semibold text-white">{live ? Math.round(live.speedKph) : "–"} km/h</dd>
        </dl>
      </div>

      {live && snapshot.lapTimeSec >= 0 && (
        <div className="mt-2 short:hidden">
          <div className="flex items-center gap-2 text-xs tabular-nums text-zinc-400">
            <div className="relative h-3 flex-1" role="img" aria-label={t("hud.gapStrip", locale, { m: Math.round(Math.abs(live.gapM)) })}>
              <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/25" />
              <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${gapStripBehindPct(live.gapM)}%`, backgroundColor: ahead ? rival.teamColor : driver.teamColor }} />
              <span className="absolute right-0 top-1/2 size-2.5 translate-x-1/2 -translate-y-1/2 rounded-full" style={{ backgroundColor: ahead ? driver.teamColor : rival.teamColor }} />
            </div>
            <span className="whitespace-nowrap font-semibold text-zinc-200">{f2(Math.abs(live.gapSec))} s</span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-zinc-400">
            {t("hud.gapNote", locale, { len: GAP_STRIP_M })}
          </p>
        </div>
      )}

      {exit && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs leading-snug text-zinc-300">
          <span>
            {exitShown === f2(0)
              ? t("hud.exitLevel", locale, { corner: exit.corner.label })
              : t("hud.exitAhead", locale, { corner: exit.corner.label, who: exit.gapSec >= 0 ? driverLabel : rivalLabel, gap: exitShown })}
          </span>
          <DataOriginBadge origin="estimated" />
        </p>
      )}

      <div className="relative mt-2 short:hidden">
        <svg
          viewBox={`0 0 ${DELTA_W} ${DELTA_H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={t("duel.chart.aria", locale, { ahead: driverLabel, behind: rivalLabel, n: chart.marks.length })}
          className="block h-9 w-full @5xl:h-12"
        >
          <defs>
            <clipPath id="battle-ahead"><rect width={DELTA_W} height={DELTA_H / 2} /></clipPath>
            <clipPath id="battle-behind"><rect y={DELTA_H / 2} width={DELTA_W} height={DELTA_H / 2} /></clipPath>
          </defs>
          <path d={chart.area} clipPath="url(#battle-ahead)" fill="#34d399" fillOpacity={0.3} />
          <path d={chart.area} clipPath="url(#battle-behind)" fill="#fb7185" fillOpacity={0.3} />
          <line x1={0} x2={DELTA_W} y1={DELTA_H / 2} y2={DELTA_H / 2} stroke="#fff" strokeOpacity={0.25} vectorEffect="non-scaling-stroke" />
          <path d={chart.line} fill="none" stroke="#e4e4e7" strokeWidth={1.5} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
          <line
            x1={snapshot.progress * DELTA_W} x2={snapshot.progress * DELTA_W} y1={0} y2={DELTA_H}
            stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke"
          />
        </svg>
        {chart.marks.map((m) => (
          <span
            key={m.point} aria-hidden="true"
            className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-zinc-900 bg-white"
            style={{ left: `${m.left}%`, top: `${m.top}%` }}
          />
        ))}
      </div>

      <div className="mt-1.5 short:hidden">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-snug text-zinc-400">
          <DataOriginBadge origin="calculated" />
          <span>{t("duel.timed.legend", locale)}</span>
        </p>
        <ul className="mt-1 space-y-0.5 text-xs tabular-nums text-zinc-300">
          {chart.marks.map((m) => {
            const sec = formatNumber(Math.abs(m.gapSec), 2, locale);
            return (
              <li key={m.point} className="flex flex-wrap justify-between gap-x-2">
                <span className="text-zinc-400">{t(`duel.timed.${m.point}` as MessageKey, locale)}</span>
                <span>{sec === formatNumber(0, 2, locale) ? t("duel.timed.level", locale) : t("duel.timed.ahead", locale, { who: m.gapSec >= 0 ? driverLabel : rivalLabel, sec })}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <dl className="mt-2 hidden grid-cols-3 gap-1.5 text-center @5xl:grid">
        {sectors.map(([mine, theirs], i) => {
          const diff = mine != null && theirs != null ? theirs - mine : null;
          return (
            <div key={i} className="rounded-lg bg-white/[0.05] py-1">
              <dt className="text-[11px] text-zinc-400">{t("hud.sector", locale, { n: i + 1 })}</dt>
              <dd className={cn("text-xs font-semibold tabular-nums", diff == null ? "text-zinc-500" : diff >= 0 ? "text-emerald-400" : "text-rose-400")}>
                {diff == null ? "–" : `${diff >= 0 ? driverLabel : rivalLabel} ${formatNumber(Math.abs(diff), 3, locale)}`}
              </dd>
            </div>
          );
        })}
      </dl>

      {moments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5 short:hidden">
          {moments.map((m) => {
            const isDriver = m.gainer === "driver";
            const who = isDriver ? driverLabel : rivalLabel;
            const sec = formatNumber(Math.abs(m.gainSec), 2, locale);
            return (
              <button
                key={m.progress}
                type="button"
                onClick={() => onSeekProgress(m.progress)}
                title={`${m.label} · ${who} ${sec}s`}
                className={cn(
                  "inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold tabular-nums transition-colors",
                  isDriver
                    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300 hover:bg-emerald-400/20"
                    : "border-rose-400/25 bg-rose-400/10 text-rose-300 hover:bg-rose-400/20",
                )}
              >
                <span className="text-white">{m.label}</span>
                <span>{who} {sec}s</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
});

interface OpponentPanelProps extends Pick<
  NightFlightHudProps,
  "lineup" | "entries" | "rivals" | "isDuel" | "opponentNote" | "isLoadingOpponents" | "circuitRaces" | "rivalSeason" | "rivalSeasonEntries"
  | "onSelectRival" | "onSeekProgress" | "snapshotStore"
> {
  driver: NightFlightDriverLap;
  corners: CircuitCorner3D[];
  onClose: () => void;
  container: RefObject<HTMLElement | null>;
}

const PICKER = "border-white/12 bg-white/[0.05] text-sm font-semibold";
const PANEL_TITLE: Partial<Record<NightFlightLineup, MessageKey>> = {
  battle: "hud.lineup.battle", teammates: "hud.lineup.teammates", seasons: "hud.panel.seasons", poles: "hud.panel.poles",
};

/** Who the selected car is up against: a duel with its live gap, or the pole laps of every season. */
const OpponentPanel = memo(function OpponentPanel({
  driver, corners, lineup, entries, rivals, isDuel, opponentNote, isLoadingOpponents, circuitRaces, rivalSeason, rivalSeasonEntries,
  onSelectRival, onSeekProgress, onClose, snapshotStore, container,
}: OpponentPanelProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const rival = isDuel ? rivals[0] ?? null : null;
  const panelTitle = PANEL_TITLE[lineup] ? t(PANEL_TITLE[lineup], locale) : undefined;
  const isSeasons = lineup === "seasons";
  const options = useMemo<ComboboxOption[]>(
    () => (isSeasons ? rivalSeasonEntries : entries.filter((d) => d.key !== driver.key)).map((d) => ({
      value: d.key, label: d.surname, sublabel: `P${d.rank} · ${d.teamName}`,
      keywords: `${d.driverCode} ${d.driverName}`, dotColor: d.teamColor,
    })),
    [isSeasons, rivalSeasonEntries, entries, driver.key],
  );
  const seasonOptions = useMemo<ComboboxOption[]>(
    () => circuitRaces.map((r) => ({ value: String(r.seasonYear), label: String(r.seasonYear), sublabel: r.poleDriverCode ? t("hud.pole", locale, { code: r.poleDriverCode }) : undefined }))
      .sort((a, b) => Number(b.value) - Number(a.value)),
    [circuitRaces, locale],
  );
  const poles = useMemo(() => (lineup === "poles" ? [driver, ...rivals].sort((a, b) => a.lapTimeSec - b.lapTimeSec) : []), [lineup, driver, rivals]);

  return (
    <section
      aria-label={panelTitle}
      className={cn(PANEL, "pointer-events-auto w-full p-2.5 short:ml-auto short:w-[300px] @5xl:p-3", isSeasons ? "@5xl:w-[400px]" : "@5xl:w-[300px]")}
    >
      <div className="flex items-center gap-2">
        {isDuel ? (
          <>
            <span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-white">
              <span className="h-4 w-[3px] rounded-full" style={{ backgroundColor: driver.teamColor }} />
              {lapLabel(driver, isSeasons)}
            </span>
            <span className="shrink-0 text-xs text-zinc-500">{t("hud.vs", locale)}</span>
            {isSeasons && (
              <Combobox
                ariaLabel={t("hud.opp.season", locale)}
                value={rivalSeason == null ? "" : String(rivalSeason)}
                onValueChange={(year) => onSelectRival(lapKey(Number(year), driver.driverCode))}
                options={seasonOptions}
                placeholder={t("hud.opp.year", locale)}
                searchPlaceholder={t("hud.opp.searchSeason", locale)}
                container={container}
                className={cn(PICKER, "w-[5.5rem] shrink-0")}
              />
            )}
            {lineup === "teammates" ? (
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-bold text-white">
                {rival && <span className="h-4 w-[3px] shrink-0 rounded-full" style={{ backgroundColor: rival.teamColor }} />}
                <span className="truncate">{rival?.surname ?? ""}</span>
              </span>
            ) : (
              <Combobox
                ariaLabel={t("hud.opp.label", locale)}
                value={rival?.key ?? ""}
                onValueChange={onSelectRival}
                options={options}
                placeholder={isLoadingOpponents ? t("hud.loading", locale) : t("hud.opp.pick", locale)}
                searchPlaceholder={t("hud.opp.searchDriver", locale)}
                container={container}
                className={cn(PICKER, "flex-1")}
              />
            )}
          </>
        ) : (
          <p className="flex-1 text-sm font-bold text-white">{panelTitle}</p>
        )}
        <button type="button" onClick={onClose} aria-label={t("hud.opp.back", locale)} title={t("hud.opp.back", locale)} className={cn(ICON_BUTTON, "-mr-1")}>
          <X className="size-4" />
        </button>
      </div>

      {rival && <BattleLive driver={driver} rival={rival} corners={corners} snapshotStore={snapshotStore} onSeekProgress={onSeekProgress} />}

      {poles.length > 1 && (
        <ol className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums @5xl:grid-cols-1">
          {poles.map((lap) => (
            <li key={lap.key} className="flex items-center gap-2">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: lap.teamColor }} />
              <span className={cn("flex-1 font-semibold", lap === driver ? "text-white" : "text-zinc-300")}>{lapLabel(lap, true)}</span>
              <span className="text-zinc-400">{formatLapTime(lap.lapTimeSec, locale)}</span>
            </li>
          ))}
        </ol>
      )}
      {(opponentNote || isLoadingOpponents) && (
        <p role="status" className="mt-1.5 text-xs leading-snug text-zinc-300">{isLoadingOpponents ? t("hud.opp.loadingLaps", locale) : opponentNote}</p>
      )}
    </section>
  );
});

// ---------------------------------------------------------------------------
// Telemetry Dock (onboard cameras)
// ---------------------------------------------------------------------------

interface TelemetryDockProps {
  year: number;
  circuit: BuiltCircuit3D;
  activeLap: NightFlightDriverLap | null;
  /** The other season of a duel is on track too, so the car needs its year. */
  showSeason: boolean;
  snapshotStore: SnapshotStore;
  isPaused: boolean;
  onTogglePause: () => void;
  playbackSpeed: number;
  onPlaybackSpeedChange: (speed: number) => void;
  onSeekProgress: (p: number) => void;
  onSeekTime: (timeSec: number) => void;
  onJumpCorner: (delta: -1 | 1) => void;
}

function PedalBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-11 shrink-0 text-[11px] text-zinc-400 @2xl:w-14 @2xl:text-xs">{label}</span>
      <div role="img" aria-label={`${label} ${value}%`} className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full origin-left rounded-full" style={{ transform: `scaleX(${value / 100})`, backgroundColor: color }} />
      </div>
    </div>
  );
}

/** Width of the grey stretch before the start line on the progress bar. */
const RUN_UP_SHARE = 0.1;

const TelemetryDock = memo(function TelemetryDock({
  year, circuit, activeLap, showSeason, snapshotStore, isPaused, onTogglePause, playbackSpeed, onPlaybackSpeedChange, onSeekProgress, onSeekTime,
  onJumpCorner,
}: TelemetryDockProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const snapshot = useStore(snapshotStore);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const [s1End, s2End] = useMemo(() => normalizeSectorBoundaries(circuit.sectorBoundaries), [circuit.sectorBoundaries]);
  const { runUpSec, lapTimeSec } = snapshot, inRunUp = lapTimeSec < 0;
  const runShare = runUpSec > 0 ? RUN_UP_SHARE : 0;
  const segments = [
    ...(runShare ? [{ width: runShare, color: "#a1a1aa" }] : []),
    ...[s1End, s2End - s1End, 1 - s2End].map((w, i) => ({ width: w * (1 - runShare), color: SECTOR_NEON_HEX[(i + 1) as 1 | 2 | 3] })),
  ];
  const position = Math.max(0, Math.min(1, inRunUp ? runShare * (1 + lapTimeSec / runUpSec) : runShare + (1 - runShare) * snapshot.progress));

  const seekTo = (share: number) => {
    if (share < runShare) onSeekTime(-runUpSec * (1 - Math.max(0, share) / runShare));
    // Stop short of 1: that is the start line again
    else onSeekProgress(Math.min(0.999, (share - runShare) / (1 - runShare)));
  };
  const seekFromClientX = (clientX: number) => {
    const rect = scrubberRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0) seekTo(Math.max(0, (clientX - rect.left) / rect.width));
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) seekFromClientX(e.clientX);
  };
  const onPointerEnd = () => { draggingRef.current = false; };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.05 : 0.015;
    const target = e.key === "ArrowLeft" ? position - step
      : e.key === "ArrowRight" ? position + step
      : e.key === "Home" ? 0
      : e.key === "End" ? 0.995
      : null;
    if (target == null) return;
    e.preventDefault();
    e.stopPropagation();
    seekTo(Math.max(0, target));
  };

  const speed = Math.max(0, Math.round(snapshot.speedKph));
  const progressPct = position * 100;
  // The lights cover the V6 working band, 5,200 to 12,400 rpm
  const litLeds = Math.max(0, Math.min(15, Math.round(((snapshot.rpm - 5200) / 7200) * 15)));
  const nextSpeed = PLAYBACK_SPEEDS[(PLAYBACK_SPEEDS.findIndex((s) => s === playbackSpeed) + 1) % PLAYBACK_SPEEDS.length];

  return (
    <section aria-label={t("hud.live", locale)} className={cn(PANEL, "pointer-events-auto w-full max-w-[720px] overflow-hidden")}>
      <div className="flex gap-1 px-2.5 pt-2 short:hidden" aria-hidden="true">
        {RPM_LED_COLORS.map((color, i) => (
          <span key={i} className="h-1 flex-1 rounded-full" style={{ backgroundColor: i < litLeds ? color : "rgba(255,255,255,0.09)" }} />
        ))}
      </div>

      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 short:py-1 @2xl:gap-5 @2xl:px-4">
        <div className="flex items-center gap-2.5">
          <p className="w-[3.4rem] text-right leading-none @2xl:w-[4.6rem]">
            <span className="block text-3xl font-bold tabular-nums tracking-tight text-white @2xl:text-[42px]">{speed}</span>
            <span className="text-[11px] text-zinc-400">km/h</span>
          </p>
          <p className="grid size-11 place-items-center rounded-lg border border-white/15 leading-none @2xl:size-13">
            <span className="sr-only">{t("hud.gear", locale)}</span>
            <span className="text-xl font-bold tabular-nums text-white @2xl:text-2xl">{snapshot.gear > 0 ? snapshot.gear : "N"}</span>
          </p>
        </div>

        <div className="space-y-2">
          <PedalBar label={t("hud.throttle", locale)} value={Math.round(snapshot.throttle)} color="#34d399" />
          <PedalBar label={t("hud.brake", locale)} value={Math.round(snapshot.brake)} color="#ef4444" />
          <p className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span className="flex min-w-0 items-center gap-1">
              {snapshot.nextCorner && (
                <>
                  <TurnDirectionGlyph direction={snapshot.nextCorner.direction} className="shrink-0 text-zinc-200" />
                  <span className="truncate tabular-nums">
                    {t("hud.cornerIn", locale, { corner: snapshot.nextCorner.label, m: Math.round(snapshot.nextCorner.distanceM) })}
                  </span>
                </>
              )}
            </span>
            <span className={cn("hidden shrink-0 @2xl:inline", snapshot.drsActive ? "font-semibold text-cyan-300" : "text-zinc-500")}>
              {t(snapshot.drsActive ? "hud.aeroOpen" : "hud.aeroClosed", locale, { name: year >= 2026 ? t("hud.activeAero", locale) : "DRS" })}
            </span>
          </p>
        </div>

        <div className="text-right">
          <p className="flex items-center justify-end gap-1.5 text-xs font-semibold text-white">
            <span className="size-2 rounded-full" style={{ backgroundColor: activeLap?.teamColor }} />
            {activeLap && lapLabel(activeLap, showSeason)}
          </p>
          <p className="text-base font-bold tabular-nums text-white @2xl:text-lg">{formatLapHundredths(lapTimeSec, locale)}</p>
          <p className="text-[11px] font-semibold" style={{ color: inRunUp ? "#a1a1aa" : SECTOR_NEON_HEX[snapshot.sector] }}>
            {inRunUp ? t("hud.runUp", locale) : t("hud.sector", locale, { n: snapshot.sector })}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 border-t border-white/[0.08] px-1.5 @2xl:gap-1.5 @2xl:px-2">
        <button
          type="button" onClick={onTogglePause} className={cn(ICON_BUTTON, isPaused && "bg-brand text-white hover:bg-brand/85")}
          aria-label={isPaused ? t("hud.play", locale) : t("hud.pause", locale)} title={isPaused ? t("hud.playKey", locale) : t("hud.pauseKey", locale)}
        >
          {isPaused ? <Play className="size-4" /> : <Pause className="size-4" />}
        </button>
        <button type="button" onClick={() => onJumpCorner(-1)} aria-label={t("hud.prevCorner", locale)} title={`${t("hud.prevCorner", locale)} (←)`} className={ICON_BUTTON}>
          <ChevronLeft className="size-4" />
        </button>

        <div
          ref={scrubberRef}
          role="slider"
          tabIndex={0}
          aria-label={t("hud.position", locale)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressPct)}
          aria-valuetext={inRunUp ? t("hud.runUpStart", locale) : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onKeyDown}
          className="relative mx-1.5 flex h-11 flex-1 cursor-pointer touch-none items-center rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none @5xl:h-9"
        >
          <div className="relative flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full">
            {segments.map(({ width, color }, i) => (
              <span key={i} className="h-full opacity-40" style={{ width: `${width * 100}%`, backgroundColor: color }} />
            ))}
            <div className="absolute inset-0 flex gap-0.5" style={{ clipPath: `inset(0 ${(100 - progressPct).toFixed(2)}% 0 0)` }}>
              {segments.map(({ width, color }, i) => (
                <span key={i} className="h-full" style={{ width: `${width * 100}%`, backgroundColor: color }} />
              ))}
            </div>
          </div>
          <span className="pointer-events-none absolute size-3.5 -translate-x-1/2 rounded-full bg-white shadow" style={{ left: `${progressPct}%` }} />
        </div>

        <button type="button" onClick={() => onJumpCorner(1)} aria-label={t("hud.nextCorner", locale)} title={`${t("hud.nextCorner", locale)} (→)`} className={ICON_BUTTON}>
          <ChevronRight className="size-4" />
        </button>
        <button
          type="button" onClick={() => onPlaybackSpeedChange(nextSpeed)} className={cn(ICON_BUTTON, "tabular-nums")}
          aria-label={t("hud.speedAria", locale, { a: formatNumber(playbackSpeed, playbackSpeed % 1 ? 1 : 0, locale), b: formatNumber(nextSpeed, nextSpeed % 1 ? 1 : 0, locale) })} title={t("hud.speed", locale)}
        >
          {formatNumber(playbackSpeed, playbackSpeed % 1 ? 1 : 0, locale)}×
        </button>
      </div>
    </section>
  );
});

// ---------------------------------------------------------------------------
// Circuit Bar (overview camera)
// ---------------------------------------------------------------------------

interface CircuitBarProps {
  circuit: BuiltCircuit3D;
  isPaused: boolean;
  onTopView: () => void;
  onResetView: () => void;
  onTogglePause: () => void;
}

const CircuitBar = memo(function CircuitBar({ circuit, isPaused, onTopView, onResetView, onTogglePause }: CircuitBarProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const straight = Math.round(circuit.longestStraight.lengthM);
  const stats: Array<[string, string]> = [
    [t("hud.fact.length", locale), `${formatNumber(circuit.totalLengthM / 1000, 3, locale)} km`],
    [t("hud.fact.turns", locale), String(circuit.corners.length)],
    [t("hud.fact.straight", locale), `${locale === "en" ? straight.toLocaleString("en-US") : formatNumber(straight, 0, locale)} m`],
    [t("hud.fact.top", locale), `${Math.round(circuit.maxSpeedKph)} km/h`],
    [t("hud.fact.elevation", locale), `${Math.round(circuit.elevationSwingM)} m`],
  ];
  const action = cn(ICON_BUTTON, "flex-1 bg-white/[0.06] px-3");
  return (
    <section
      aria-label={t("hud.facts", locale)}
      className={cn(PANEL, "pointer-events-auto flex w-full max-w-[860px] flex-col gap-2.5 p-3 @5xl:w-auto @5xl:flex-row @5xl:items-center @5xl:gap-5")}
    >
      <dl className="hidden justify-between gap-3 @5xl:flex @5xl:gap-5">
        {stats.map(([label, value], i) => (
          <div key={label} className={cn(i === 2 && "hidden @2xl:block", i === 4 && "hidden @7xl:block")}>
            <dt className="whitespace-nowrap text-[11px] text-zinc-400">{label}</dt>
            <dd className="whitespace-nowrap text-sm font-bold tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-1.5">
        <button type="button" onClick={onTopView} title={`${t("hud.viewTop", locale)} (T)`} className={action}>
          <Compass className="size-4" /> {t("hud.top", locale)}
        </button>
        <button type="button" onClick={onResetView} title={`${t("hud.resetView", locale)} (R)`} className={action}>
          <RotateCcw className="size-4" /> {t("hud.reset", locale)}
        </button>
        <button type="button" onClick={onTogglePause} title={isPaused ? t("hud.playKey", locale) : t("hud.pauseKey", locale)} className={action}>
          {isPaused ? <Play className="size-4" /> : <Pause className="size-4" />} {isPaused ? t("hud.play", locale) : t("hud.pause", locale)}
        </button>
      </div>
    </section>
  );
});

const LiveMiniMap = memo(function LiveMiniMap({ circuit, snapshotStore }: { circuit: BuiltCircuit3D; snapshotStore: SnapshotStore }) {
  const snapshot = useStore(snapshotStore);
  return <NightFlightMiniMap circuit={circuit} carDots={snapshot.carDots} activeSector={snapshot.lapTimeSec < 0 ? undefined : snapshot.sector} />;
});

// ---------------------------------------------------------------------------
// Main HUD Component
// ---------------------------------------------------------------------------

// The panels stack under 1024px of page, and the open sidebar takes about 250 more: there the list would cover the car
const isStacked = () => window.innerWidth < 1280;

export const NightFlightHud = memo(function NightFlightHud(props: NightFlightHudProps) {
  const {
    year, yearOptions, onSelectYear, round, roundOptions, onSelectRound, sessionName, circuit, entries, activeLap, pendingKey, onSelectDriver,
    lineup, onLineupChange, rivals, isDuel, onSelectRival, cameraMode, onCameraModeChange, atmosphere,
    audioMode, onAudioModeChange, layers, onToggleLayer, isRecording, onToggleRecording, snapshotStore,
    renderQuality, onRenderQualityChange, onPrevRound, canPrevRound, onToggleFullscreen, isFullscreen, onExit, rootRef,
  } = props;

  const locale = useSlipstreamStore((s) => s.language);
  const [listOpen, setListOpen] = useState(() => !isStacked());
  const [hudHidden, setHudHidden] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  // The big play button is there until the lap has been started once
  const [hasPlayed, setHasPlayed] = useState(false);
  if (!props.isPaused && !hasPlayed) setHasPlayed(true);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isRecording) { setRecSeconds(0); return; }
    const id = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Close on an outside press, or on Escape before the page takes it as "exit"
  useEffect(() => {
    if (!settingsOpen) return;
    const onPress = (ev: PointerEvent) => {
      const target = ev.target as Node;
      if (!settingsRef.current?.contains(target) && !settingsButtonRef.current?.contains(target)) setSettingsOpen(false);
    };
    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      setSettingsOpen(false);
      settingsButtonRef.current?.focus();
    };
    window.addEventListener("pointerdown", onPress);
    window.addEventListener("keydown", onEscape, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", onPress);
      window.removeEventListener("keydown", onEscape, { capture: true });
    };
  }, [settingsOpen]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat || isEditableTarget(ev.target)) return;
      const key = ev.key.toLowerCase();
      if (key === "h") { ev.preventDefault(); setHudHidden((v) => !v); }
      else if (key === "d") { ev.preventDefault(); setListOpen((v) => !v); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const followsCar = cameraMode !== "orbit";
  const showSeason = rivals.some((r) => r.season !== activeLap?.season);
  const pickDriver = useCallback((code: string) => {
    onSelectDriver(code);
    if (isStacked()) setListOpen(false);
  }, [onSelectDriver]);
  const pickRival = useCallback((key: string) => {
    onSelectRival(key);
    if (isStacked()) setListOpen(false);
  }, [onSelectRival]);
  const backToSolo = useCallback(() => onLineupChange("solo"), [onLineupChange]);
  const closeList = useCallback(() => setListOpen(false), []);

  if (hudHidden) {
    return (
      <div className="pointer-events-none absolute inset-0 z-20 flex items-start justify-end p-3">
        <button type="button" onClick={() => setHudHidden(false)} title={`${t("hud.showControls", locale)} (H)`} className={cn(PANEL, ICON_BUTTON, "pointer-events-auto px-3")}>
          <Eye className="size-4" /> {t("hud.showControls", locale)}
        </button>
      </div>
    );
  }

  // Seasons and poles compare qualifying laps, which a round without qualifying data cannot do
  const lineups = labelled(LINEUP_OPTIONS, locale).filter((o) => sessionName === "Qualifying" || (o.id !== "seasons" && o.id !== "poles"));
  const driverButton = (
    <button
      type="button"
      onClick={() => setListOpen((v) => !v)}
      aria-expanded={listOpen}
      title={`${t("hud.drivers", locale)} (D)`}
      className={cn(ICON_BUTTON, "px-3 text-white")}
    >
      <ListOrdered aria-hidden="true" className="hidden size-4 text-zinc-400 @5xl:block" />
      <span className="size-2 rounded-full" style={{ backgroundColor: activeLap?.teamColor }} />
      {activeLap?.driverCode ?? t("hud.drivers", locale)}
      <ChevronDown aria-hidden="true" className="size-3.5 text-zinc-400" />
    </button>
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col gap-2 overflow-hidden p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] @5xl:p-3">
      {/* Top bar */}
      <div className="flex shrink-0 flex-col gap-2 short:flex-row">
        <header className={cn(PANEL, "pointer-events-auto flex min-w-0 shrink-0 items-center gap-1 p-1 short:flex-1 @5xl:gap-1.5")}>
          <button type="button" onClick={onExit} aria-label={t("hud.backWeekend", locale)} title={`${t("hud.back", locale)} (Esc)`} className={ICON_BUTTON}>
            <ArrowLeft className="size-4" />
            <span className="hidden @5xl:inline">{t("hud.back", locale)}</span>
          </button>
          <button type="button" onClick={onPrevRound} disabled={!canPrevRound} aria-label={t("hud.prevRound", locale)} className={cn(ICON_BUTTON, "hidden @5xl:inline-flex")}>
            <ChevronLeft className="size-4" />
          </button>
          <Combobox
            ariaLabel={t("hud.season", locale)}
            value={String(year)}
            onValueChange={(v) => onSelectYear(Number(v))}
            options={yearOptions}
            placeholder={String(year)}
            container={rootRef}
            className="h-8 w-20 shrink-0 border-white/12 bg-white/[0.05] text-[11px] font-semibold @5xl:w-24"
          />
          <Combobox
            ariaLabel={t("hud.circuit", locale)}
            value={String(round)}
            onValueChange={(v) => onSelectRound(Number(v))}
            options={roundOptions}
            placeholder={t("hud.roundPlaceholder", locale, { year, round })}
            searchPlaceholder={t("hud.searchRace", locale)}
            container={rootRef}
            className="h-8 flex-1 border-white/12 bg-white/[0.05] text-[11px] font-semibold @5xl:w-56 @5xl:flex-none"
          />

          <Segmented
            label={t("hud.cars", locale)}
            options={lineups}
            value={lineup}
            onChange={onLineupChange}
            isDisabled={(id) => id !== "solo" && !activeLap}
            className="hidden @5xl:flex"
          />
          <div className="hidden flex-1 @5xl:block" />

          {isRecording && (
            <button type="button" onClick={onToggleRecording} aria-label={t("hud.recStop", locale)} className={cn(ICON_BUTTON, "bg-red-600 tabular-nums text-white hover:bg-red-500")}>
              <span className="size-2 rounded-full bg-white" /> {formatRecordingTimer(recSeconds)}
            </button>
          )}
          <button
            type="button"
            onClick={() => onAudioModeChange(audioMode === "off" ? "v6" : "off")}
            aria-label={audioMode === "off" ? t("hud.soundOn", locale) : t("hud.soundOff", locale)}
            title={`${t("hud.engine", locale)} (M)`}
            className={cn(ICON_BUTTON, audioMode !== "off" && "text-white")}
          >
            {audioMode === "off" ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            <span className="hidden @5xl:inline">{labelled(AUDIO_OPTIONS, locale).find((o) => o.id === audioMode)?.label}</span>
          </button>
          <button type="button" onClick={onToggleFullscreen} aria-label={isFullscreen ? t("hud.fullscreenExit", locale) : t("hud.fullscreen", locale)} title={isFullscreen ? t("hud.fullscreenExit", locale) : t("hud.fullscreen", locale)} className={cn(ICON_BUTTON, "hidden @5xl:inline-flex")}>
            {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
          <button
            ref={settingsButtonRef}
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-expanded={settingsOpen}
            aria-haspopup="dialog"
            aria-label={t("hud.settings", locale)}
            title={t("hud.settings", locale)}
            className={cn(ICON_BUTTON, settingsOpen && "bg-white/12 text-white")}
          >
            <SlidersHorizontal className="size-4" />
            <span className="hidden @7xl:inline">{t("hud.settingsShort", locale)}</span>
          </button>
        </header>

        {/* Phone and tablet: driver and lineup get their own row */}
        <div className={cn(PANEL, "pointer-events-auto flex shrink-0 items-center gap-1 p-1 short:flex-1 @5xl:hidden")}>
          {driverButton}
          <ReuiSelect
            ariaLabel={t("hud.cars", locale)}
            value={lineup}
            onValueChange={(id) => onLineupChange(id as NightFlightLineup)}
            options={lineups.map((o) => ({ value: o.id, label: o.label, sublabel: o.hint ?? "" }))}
            disabled={!activeLap}
            align="end"
            className="h-8 min-h-8 flex-1 border-white/12 bg-white/[0.05] text-[11px] font-semibold"
          />
        </div>
      </div>

      {/* Middle: drivers left, battle right */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 @5xl:flex-row @5xl:items-start @5xl:justify-between">
        {listOpen ? (
          <DriverList
            sessionName={sessionName}
            entries={entries}
            activeKey={activeLap?.key ?? null}
            rivalKey={isDuel ? rivals[0]?.key ?? null : null}
            pendingKey={pendingKey}
            onClose={closeList}
            onSelectDriver={pickDriver}
            onSelectRival={pickRival}
          />
        ) : (
          <div className={cn(PANEL, "pointer-events-auto hidden p-1 @5xl:block")}>{driverButton}</div>
        )}
        {(isDuel || lineup === "poles") && activeLap && (
          <div className={cn("w-full @5xl:block @5xl:w-auto", listOpen && "hidden")}>
            <OpponentPanel
              driver={activeLap}
              corners={circuit.corners}
              lineup={lineup}
              entries={entries}
              rivals={rivals}
              isDuel={isDuel}
              opponentNote={props.opponentNote}
              isLoadingOpponents={props.isLoadingOpponents}
              circuitRaces={props.circuitRaces}
              rivalSeason={props.rivalSeason}
              rivalSeasonEntries={props.rivalSeasonEntries}
              onSelectRival={onSelectRival}
              onSeekProgress={props.onSeekProgress}
              onClose={backToSolo}
              snapshotStore={snapshotStore}
              container={rootRef}
            />
          </div>
        )}
      </div>

      {followsCar && !hasPlayed && (
        <button
          type="button"
          onClick={props.onTogglePause}
          className="pointer-events-auto inline-flex h-12 shrink-0 cursor-pointer items-center gap-2 self-center rounded-full bg-brand px-6 text-sm font-bold text-white shadow-[0_10px_28px_rgba(0,0,0,0.55)] transition-colors hover:bg-brand/85"
        >
          <Play aria-hidden="true" className="size-5" /> {t("hud.playLap", locale)}
        </button>
      )}

      {/* Bottom: camera strip, then telemetry or circuit facts */}
      <div className="flex shrink-0 flex-col items-center gap-2 short:flex-row short:items-end @5xl:flex-row @5xl:items-end @5xl:justify-between">
        <div className="flex w-full flex-col items-end gap-2 short:order-2 short:w-auto @5xl:order-2 @5xl:w-auto">
          {followsCar && (
            <div className="pointer-events-auto hidden @5xl:block short:hidden!">
              <LiveMiniMap circuit={circuit} snapshotStore={snapshotStore} />
            </div>
          )}
          <div className={cn(PANEL, "pointer-events-auto w-full p-1 @5xl:w-auto")}>
            <Segmented
              label={t("hud.camera", locale)}
              options={labelled(CAMERA_OPTIONS, locale)}
              value={cameraMode}
              onChange={onCameraModeChange}
              isDisabled={(id) => id !== "orbit" && !activeLap}
            />
          </div>
        </div>
        <div className="flex w-full min-w-0 justify-center short:order-1 short:flex-1 @5xl:order-1 @5xl:flex-1">
          {followsCar ? (
            <TelemetryDock
              year={year}
              circuit={circuit}
              activeLap={activeLap}
              showSeason={showSeason}
              snapshotStore={snapshotStore}
              isPaused={props.isPaused}
              onTogglePause={props.onTogglePause}
              playbackSpeed={props.playbackSpeed}
              onPlaybackSpeedChange={props.onPlaybackSpeedChange}
              onSeekProgress={props.onSeekProgress}
              onSeekTime={props.onSeekTime}
              onJumpCorner={props.onJumpCorner}
            />
          ) : (
            <CircuitBar
              circuit={circuit}
              isPaused={props.isPaused}
              onTopView={props.onTopView}
              onResetView={props.onResetView}
              onTogglePause={props.onTogglePause}
            />
          )}
        </div>
      </div>

      {/* Settings: bottom sheet on phones, popover on wide screens */}
      {settingsOpen && (
        <div
          ref={settingsRef}
          role="dialog"
          aria-label={t("hud.settings", locale)}
          className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 max-h-[80%] overflow-y-auto overscroll-contain rounded-t-2xl border border-white/12 bg-surface-raised p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl shadow-black/70 @5xl:inset-x-auto @5xl:top-[68px] @5xl:right-3 @5xl:bottom-auto @5xl:w-80 @5xl:rounded-xl"
        >
          <div className="-mt-2 -mr-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">{t("hud.settings", locale)}</h2>
            <button type="button" onClick={() => setSettingsOpen(false)} aria-label={t("hud.settingsClose", locale)} className={ICON_BUTTON}>
              <X className="size-4" />
            </button>
          </div>

          <SettingsGroup title={t("hud.light", locale)}>
            <Segmented label={t("hud.light", locale)} options={labelled(ATMOSPHERE_OPTIONS, locale).filter((o) => o.id === atmosphere)} value={atmosphere} onChange={() => undefined} className="rounded-lg bg-white/[0.05] p-0.5" />
            <p className="mt-1.5 text-xs text-white/45">{t("hud.lightNote", locale, { name: t(`hud.atmo.${atmosphere}`, locale) })}</p>
          </SettingsGroup>
          <SettingsGroup title={t("hud.engine", locale)}>
            <Segmented label={t("hud.engine", locale)} options={labelled(AUDIO_OPTIONS, locale)} value={audioMode} onChange={onAudioModeChange} className="rounded-lg bg-white/[0.05] p-0.5" />
          </SettingsGroup>
          <SettingsGroup title={t("hud.quality", locale)}>
            <Segmented
              label={t("hud.quality", locale)}
              options={(Object.keys(RENDER_QUALITY) as RenderQuality[]).map((id) => ({ id, label: t(`hud.quality.${id}`, locale) }))}
              value={renderQuality}
              onChange={onRenderQualityChange}
              className="rounded-lg bg-white/[0.05] p-0.5"
            />
            <p className="mt-1.5 text-xs text-white/45">{t("hud.qualityNote", locale)}</p>
          </SettingsGroup>
          <SettingsGroup title={t("hud.show", locale)}>
            {LAYER_ITEMS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={layers[item.key]}
                onClick={() => onToggleLayer(item.key)}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-lg px-1 text-sm text-zinc-200 hover:text-white @5xl:min-h-9"
              >
                <span className="flex items-center gap-2">
                  {t(item.label, locale)}
                  {item.hotkey && <KeyCap className="hidden @5xl:inline-flex">{item.hotkey}</KeyCap>}
                </span>
                <span className={cn("flex h-5 w-9 items-center rounded-full p-0.5 transition-colors", layers[item.key] ? "bg-brand" : "bg-white/15")}>
                  <span className={cn("size-4 rounded-full bg-white transition-transform", layers[item.key] && "translate-x-4")} />
                </span>
              </button>
            ))}
          </SettingsGroup>

          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => { setSettingsOpen(false); onToggleRecording(); }} className={cn(ICON_BUTTON, "flex-1 bg-white/[0.07]")}>
              <span className="size-2 rounded-full bg-brand" /> {isRecording ? t("hud.recStopShort", locale) : t("hud.rec", locale)}
            </button>
            <button type="button" onClick={() => { setSettingsOpen(false); setHudHidden(true); }} className={cn(ICON_BUTTON, "flex-1 bg-white/[0.07]")}>
              <EyeOff className="size-4" /> {t("hud.hideControls", locale)}
            </button>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
            {t("hud.credits", locale)}
          </p>
        </div>
      )}
    </div>
  );
});

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-xs text-zinc-400">{title}</p>
      {children}
    </div>
  );
}
