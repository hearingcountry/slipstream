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
} from "react";
import { Link } from "react-router";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Layers,
  ListOrdered,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from "@/components/ui/icons";
import {
  SECTOR_NEON_HEX,
  type BuiltCircuit3D,
  type NightFlightAtmosphere,
  type NightFlightAudioMode,
  type NightFlightCameraMode,
  type NightFlightDriverLap,
  type NightFlightFrameSnapshot,
  type NightFlightLayers,
  type NightFlightMode,
} from "@/lib/nightflight-types";
import { cn, formatLapTime } from "@/lib/utils";
import { NightFlightMiniMap } from "./NightFlightMiniMap";

export interface NightFlightHudProps {
  year: number;
  round: number;
  totalRounds: number;
  raceName: string;
  raceDateLabel: string;
  circuitLocation: string;
  sessionName: string;
  circuit: BuiltCircuit3D;
  driverLaps: NightFlightDriverLap[];
  activeDriverCode: string;
  onSelectDriver: (code: string) => void;
  visibleRivalCodes: Set<string>;
  onToggleRivalCode: (code: string) => void;
  mode: NightFlightMode;
  onModeChange: (mode: NightFlightMode) => void;
  cameraMode: NightFlightCameraMode;
  onCameraModeChange: (cam: NightFlightCameraMode) => void;
  atmosphere: NightFlightAtmosphere;
  onAtmosphereChange: (atm: NightFlightAtmosphere) => void;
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
  snapshot: NightFlightFrameSnapshot;
  onPrevRound: () => void;
  onNextRound: () => void;
  canPrevRound: boolean;
  canNextRound: boolean;
  onTopView: () => void;
  onResetView: () => void;
  onSeekProgress: (p: number) => void;
  onJumpCorner: (delta: -1 | 1) => void;
  onToggleFullscreen: () => void;
  isFullscreen: boolean;
  onExit: () => void;
}

// ---------------------------------------------------------------------------
// Constants & Pure Helpers
// ---------------------------------------------------------------------------

// 15-LED horizontal F1 steering-wheel RPM shift light strip (5 emerald -> 5 crimson -> 5 violet)
const RPM_SHIFT_LEDS = Array.from({ length: 15 }, (_, idx) => ({
  idx,
  color: idx < 5 ? "#10b981" : idx < 10 ? "#ef4444" : "#a855f7",
  glow:
    idx < 5
      ? "0 0 8px rgba(16, 185, 129, 0.72)"
      : idx < 10
        ? "0 0 8px rgba(239, 68, 68, 0.78)"
        : "0 0 10px rgba(168, 85, 247, 0.88)",
}));

const ATMOSPHERE_OPTIONS: ReadonlyArray<{
  id: NightFlightAtmosphere;
  label: string;
  Icon: typeof Moon;
  activeClass: string;
}> = [
  {
    id: "midnight",
    label: "MIDNIGHT",
    Icon: Moon,
    activeClass: "bg-white/14 text-white border-white/25",
  },
  {
    id: "dusk",
    label: "DUSK",
    Icon: Sunset,
    activeClass: "bg-amber-500/22 text-amber-200 border-amber-400/45",
  },
  {
    id: "daylight",
    label: "DAYLIGHT",
    Icon: Sun,
    activeClass: "bg-sky-500/22 text-sky-100 border-sky-400/45",
  },
];

const AUDIO_OPTIONS: ReadonlyArray<{
  id: NightFlightAudioMode;
  label: string;
  activeClass: string;
}> = [
  {
    id: "engine",
    label: "V6",
    activeClass: "bg-[#e10600]/28 text-red-100 border-[#e10600]/60",
  },
  {
    id: "surge",
    label: "AMBIENT",
    activeClass: "bg-sky-500/24 text-sky-100 border-sky-400/50",
  },
  {
    id: "off",
    label: "OFF",
    activeClass: "bg-white/12 text-zinc-100 border-white/20",
  },
];

const CAMERA_PILLS: ReadonlyArray<{
  id: NightFlightCameraMode;
  label: string;
}> = [
  { id: "orbit", label: "ORBIT" },
  { id: "tcam", label: "T-CAM" },
  { id: "cockpit", label: "COCKPIT" },
  { id: "chase", label: "CHASE" },
  { id: "heli", label: "HELI" },
];

const PLAYBACK_SPEEDS = [0.5, 1, 1.5] as const;

const LAYER_ITEMS: ReadonlyArray<{
  key: keyof NightFlightLayers;
  label: string;
  hotkey?: string;
}> = [
  { key: "turnNumbers", label: "Turn Numbers" },
  { key: "pitLane", label: "Pit Lane", hotkey: "P" },
  { key: "straightModeZones", label: "Aero Zones" },
  { key: "qualifyingTop10", label: "Top 10 Pack" },
  { key: "architecture", label: "Architecture" },
  { key: "racingLine", label: "Speed Line" },
];

function formatLapHundredths(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00.00";
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const secs = rem.toFixed(2).padStart(5, "0");
  return `${mins}:${secs}`;
}

function formatSplitShort(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const rem = seconds - mins * 60;
    return `${mins}:${rem.toFixed(2).padStart(5, "0")}`;
  }
  return seconds.toFixed(2);
}

function formatGapShort(gapSec: number): string {
  if (!Number.isFinite(gapSec) || gapSec <= 0) return "0.000";
  return `+${gapSec.toFixed(3)}`;
}

function formatRecordingTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatShortGpLabel(raceName: string): string {
  return raceName
    .replace(/\bGrand Prix\b/gi, "GP")
    .trim()
    .toUpperCase();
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
        "inline-flex items-center justify-center rounded-[3px] border border-white/15 bg-white/[0.06] px-1 py-[1px] font-mono text-[9.5px] font-bold leading-none tracking-wider text-zinc-400",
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

// ---------------------------------------------------------------------------
// ZONE B: Left Collapsible F1 Broadcast Timing Tower
// ---------------------------------------------------------------------------

interface TimingTowerProps {
  open: boolean;
  onToggleOpen: () => void;
  sessionName: string;
  driverLaps: NightFlightDriverLap[];
  activeDriverCode: string;
  visibleRivalCodes: Set<string>;
  mode: NightFlightMode;
  onSelectDriver: (code: string) => void;
  onModeChange: (mode: NightFlightMode) => void;
  onToggleRivalCode: (code: string) => void;
}

const TimingTower = memo(function TimingTower({
  open,
  onToggleOpen,
  sessionName,
  driverLaps,
  activeDriverCode,
  visibleRivalCodes,
  mode,
  onSelectDriver,
  onModeChange,
  onToggleRivalCode,
}: TimingTowerProps) {
  const activeDriver = useMemo(
    () => driverLaps.find((d) => d.driverCode === activeDriverCode) ?? driverLaps[0] ?? null,
    [driverLaps, activeDriverCode],
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={false}
        title="Expand timing tower (D)"
        className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-white/[0.11] border-l-2 border-l-[#e10600] bg-[#090c12]/88 px-2.5 py-1.5 backdrop-blur-xl shadow-[0_10px_28px_rgba(0,0,0,0.62)] transition hover:border-white/25 hover:bg-[#0f1420]/92 cursor-pointer"
      >
        <ListOrdered className="h-3.5 w-3.5 text-[#e10600]" />
        <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-white">
          GRID
        </span>
        {activeDriver && (
          <span className="inline-flex items-center gap-1 border-l border-white/12 pl-2 font-mono text-[10px] font-bold text-zinc-200">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeDriver.teamColor || "#ffffff" }}
            />
            {activeDriver.driverCode}
          </span>
        )}
        <KeyCap>D</KeyCap>
      </button>
    );
  }

  return (
    <aside
      aria-label="F1 Broadcast Timing Tower"
      className="pointer-events-auto flex max-h-full w-[228px] flex-col overflow-hidden rounded-lg border border-white/[0.1] border-t-2 border-t-[#e10600] bg-[#090c12]/88 backdrop-blur-xl shadow-[0_14px_38px_rgba(0,0,0,0.72)]"
    >
      {/* Tower Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.025] px-2.5 py-1.5">
        <div className="min-w-0">
          <p className="truncate font-display text-[10px] font-bold uppercase tracking-[0.15em] text-zinc-200">
            {(sessionName || "QUALIFYING").toUpperCase()} ORDER · TOP {driverLaps.length}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          title="Collapse timing tower (D)"
          aria-label="Collapse timing tower"
          className="inline-flex h-6 items-center gap-1 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 text-zinc-400 transition hover:border-white/20 hover:text-white cursor-pointer"
        >
          <KeyCap className="border-0 bg-transparent px-0">D</KeyCap>
          <ChevronLeft className="h-3 w-3" />
        </button>
      </div>

      {/* Ladder Rows */}
      {driverLaps.length === 0 ? (
        <div className="px-3 py-4 text-center font-mono text-[10.5px] uppercase tracking-wider text-zinc-500">
          No Session Telemetry Laps
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-white/[0.045]">
          {driverLaps.map((drv) => {
            const isSelected = drv.driverCode === activeDriverCode;
            const isGhostVisible = isSelected || visibleRivalCodes.has(drv.driverCode);
            const isPole = drv.rank === 1;

            return (
              <div
                key={drv.driverCode}
                className={cn(
                  "group flex items-center gap-1.5 px-2 py-1.5 transition-colors",
                  isSelected
                    ? "bg-white/[0.095]"
                    : "hover:bg-white/[0.045]",
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectDriver(drv.driverCode);
                    if (mode !== "onboard") {
                      onModeChange("onboard");
                    }
                  }}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer"
                >
                  {/* Position */}
                  <span
                    className={cn(
                      "w-[28px] shrink-0 font-mono text-[9.5px] font-bold uppercase tracking-wider tabular-nums",
                      isPole ? "text-amber-400" : isSelected ? "text-white" : "text-zinc-500",
                    )}
                  >
                    {isPole ? "POLE" : `P${drv.rank}`}
                  </span>

                  {/* Team Vertical Bar */}
                  <span
                    className="h-6 w-[3px] shrink-0 rounded-[1px]"
                    style={{
                      backgroundColor: drv.teamColor || "#ffffff",
                      boxShadow: isSelected
                        ? `0 0 8px ${drv.teamColor || "#ffffff"}`
                        : "none",
                    }}
                  />

                  {/* Code + Surname Stack */}
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex items-center gap-1">
                      <span className="font-display text-[11.5px] font-bold tracking-wider text-white">
                        {drv.driverCode}
                      </span>
                      {isSelected && mode === "onboard" && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#e10600] shadow-[0_0_6px_#e10600]" />
                      )}
                    </div>
                    <p className="truncate text-[9.5px] font-medium uppercase tracking-wider text-zinc-400">
                      {drv.surname || drv.driverName}
                    </p>
                  </div>

                  {/* Lap Time or Gap */}
                  <span
                    className={cn(
                      "shrink-0 font-mono text-[10.5px] font-semibold tabular-nums",
                      isPole ? "text-zinc-100" : "text-zinc-400",
                    )}
                    title={`Lap ${drv.lapNumber}: ${formatLapTime(drv.lapTimeSec)}`}
                  >
                    {isPole || drv.gapToPoleSec <= 0
                      ? formatLapTime(drv.lapTimeSec)
                      : formatGapShort(drv.gapToPoleSec)}
                  </span>
                </button>

                {/* Subtle Ghost Visibility Eye Toggle */}
                <button
                  type="button"
                  disabled={isSelected}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isSelected) onToggleRivalCode(drv.driverCode);
                  }}
                  title={
                    isSelected
                      ? `${drv.driverCode} active focus`
                      : isGhostVisible
                        ? `Hide ${drv.driverCode} on track`
                        : `Show ${drv.driverCode} on track`
                  }
                  aria-label={
                    isGhostVisible
                      ? `Hide ${drv.driverCode} ghost car`
                      : `Show ${drv.driverCode} ghost car`
                  }
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded transition",
                    isSelected
                      ? "text-zinc-300/60 cursor-default"
                      : isGhostVisible
                        ? "text-zinc-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                        : "text-zinc-600 hover:bg-white/[0.06] hover:text-zinc-300 cursor-pointer",
                  )}
                >
                  {isGhostVisible ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
});

// ---------------------------------------------------------------------------
// ZONE C: Onboard Horizontal Slipstream Telemetry Dock + Interactive Scrubber
// ---------------------------------------------------------------------------

interface OnboardTelemetryDockProps {
  year: number;
  circuit: BuiltCircuit3D;
  activeDriver: NightFlightDriverLap | null;
  snapshot: NightFlightFrameSnapshot;
  isPaused: boolean;
  onTogglePause: () => void;
  playbackSpeed: number;
  onPlaybackSpeedChange: (speed: number) => void;
  onSeekProgress: (p: number) => void;
  onJumpCorner: (delta: -1 | 1) => void;
}

const OnboardTelemetryDock = memo(function OnboardTelemetryDock({
  year,
  circuit,
  activeDriver,
  snapshot,
  isPaused,
  onTogglePause,
  playbackSpeed,
  onPlaybackSpeedChange,
  onSeekProgress,
  onJumpCorner,
}: OnboardTelemetryDockProps) {
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const [s1End, s2End] = useMemo(
    () => normalizeSectorBoundaries(circuit.sectorBoundaries),
    [circuit.sectorBoundaries],
  );

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const el = scrubberRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const p = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onSeekProgress(p);
    },
    [onSeekProgress],
  );

  const handleScrubberPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      draggingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      seekFromClientX(e.clientX);
    },
    [seekFromClientX],
  );

  const handleScrubberPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      seekFromClientX(e.clientX);
    },
    [seekFromClientX],
  );

  const handleScrubberPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // noop
    }
  }, []);

  const handleScrubberKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 0.05 : 0.015;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        onSeekProgress(Math.max(0, snapshot.progress - step));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        onSeekProgress(Math.min(1, snapshot.progress + step));
      } else if (e.key === "Home") {
        e.preventDefault();
        onSeekProgress(0);
      } else if (e.key === "End") {
        e.preventDefault();
        onSeekProgress(0.995);
      }
    },
    [onSeekProgress, snapshot.progress],
  );

  const speedInt = Math.max(0, Math.round(snapshot.speedKph));
  const rpmInt = Math.max(0, Math.round(snapshot.rpm));
  const throttlePct = Math.max(0, Math.min(100, Math.round(snapshot.throttle)));
  const brakePct = Math.max(0, Math.min(100, Math.round(snapshot.brake)));
  const gearLabel = snapshot.gear > 0 ? `G${Math.min(8, Math.round(snapshot.gear))}` : "N";
  const aeroLabel = year >= 2026 ? "ACTIVE AERO" : "DRS";
  const progressPct = Math.max(0, Math.min(100, snapshot.progress * 100));

  // Calibrate 15-LED strip across F1 V6 turbo-hybrid operating band (5,200 .. 12,400 RPM)
  const litLeds = Math.max(
    0,
    Math.min(15, Math.round(((rpmInt - 5200) / (12400 - 5200)) * 15)),
  );
  const atRedline = litLeds >= 14;
  const activeSectorHex = SECTOR_NEON_HEX[snapshot.sector];

  return (
    <section
      aria-label="Onboard Telemetry Dock"
      className="pointer-events-auto w-full max-w-[740px] overflow-hidden rounded-lg border border-white/[0.11] bg-[#090c12]/90 backdrop-blur-xl shadow-[0_18px_48px_rgba(0,0,0,0.8)]"
    >
      {/* Top Edge: 15-LED Horizontal RPM Shift Light Strip */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#05070c]/85 px-3 py-1.5">
        {/* Driver Tag */}
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="h-3 w-[3px] rounded-[1px]"
            style={{ backgroundColor: activeDriver?.teamColor || "#e10600" }}
          />
          <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.14em] text-white">
            {activeDriver
              ? `${activeDriver.rank === 1 ? "POLE" : `P${activeDriver.rank}`} ${activeDriver.driverCode}`
              : "ONBOARD"}
          </span>
        </div>

        {/* 15 Shift Light LEDs */}
        <div
          className="flex flex-1 items-center justify-center gap-1 sm:gap-1.5"
          aria-label={`Engine RPM shift lights: ${rpmInt} RPM`}
        >
          {RPM_SHIFT_LEDS.map((led) => {
            const isLit = led.idx < litLeds;
            return (
              <span
                key={led.idx}
                className={cn(
                  "h-[6px] w-full max-w-[20px] rounded-[1.5px] transition-opacity duration-75",
                  atRedline && isLit && "animate-pulse",
                )}
                style={{
                  backgroundColor: isLit ? led.color : "rgba(255,255,255,0.08)",
                  boxShadow: isLit ? led.glow : "none",
                }}
              />
            );
          })}
        </div>

        {/* Live Sector Tag */}
        <div className="flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{
              backgroundColor: activeSectorHex,
              boxShadow: `0 0 8px ${activeSectorHex}`,
            }}
          />
          <span style={{ color: activeSectorHex }}>S{snapshot.sector}</span>
        </div>
      </div>

      {/* Main 3-Column Horizontal Telemetry Readout */}
      <div className="grid grid-cols-1 gap-2.5 px-3.5 py-2.5 sm:grid-cols-[1.02fr_auto_1.08fr] sm:items-center sm:gap-4">
        {/* Column 1: Pedals & Aero */}
        <div className="flex flex-col gap-1.5">
          {/* Throttle Bar */}
          <div className="flex items-center gap-2">
            <span className="w-7 shrink-0 font-mono text-[9.5px] font-bold tracking-wider text-emerald-400">
              THR
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-[2px] bg-white/[0.07]">
              <div
                className="h-full rounded-[2px] bg-emerald-400 transition-[width] duration-75"
                style={{
                  width: `${throttlePct}%`,
                  boxShadow: throttlePct > 8 ? "0 0 10px rgba(16,185,129,0.55)" : "none",
                }}
              />
            </div>
            <span className="w-8 shrink-0 text-right font-mono text-[10px] font-semibold tabular-nums text-zinc-200">
              {throttlePct}%
            </span>
          </div>

          {/* Brake Bar */}
          <div className="flex items-center gap-2">
            <span className="w-7 shrink-0 font-mono text-[9.5px] font-bold tracking-wider text-red-400">
              BRK
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-[2px] bg-white/[0.07]">
              <div
                className="h-full rounded-[2px] bg-[#ef4444] transition-[width] duration-75"
                style={{
                  width: `${brakePct}%`,
                  boxShadow: brakePct > 5 ? "0 0 10px rgba(239,68,68,0.65)" : "none",
                }}
              />
            </div>
            <span className="w-8 shrink-0 text-right font-mono text-[10px] font-semibold tabular-nums text-zinc-200">
              {brakePct}%
            </span>
          </div>

          {/* Active Aero / DRS Status Badge */}
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-display text-[9.5px] font-bold uppercase tracking-[0.16em] transition-all",
                snapshot.drsActive
                  ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.35)]"
                  : "border-white/[0.08] bg-white/[0.03] text-zinc-500",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  snapshot.drsActive
                    ? "bg-cyan-300 shadow-[0_0_8px_#67e8f9]"
                    : "bg-zinc-600",
                )}
              />
              {aeroLabel}
            </span>
            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500">
              {snapshot.drsActive ? "OPEN" : "CLOSED"}
            </span>
          </div>
        </div>

        {/* Column 2: Speed & Gearbox Hero */}
        <div className="flex items-center justify-between gap-3 border-y border-white/[0.07] py-2 sm:justify-center sm:border-x sm:border-y-0 sm:px-5 sm:py-0">
          <div className="flex flex-col items-start sm:items-end">
            <div className="flex items-baseline gap-1.5 leading-none">
              <span className="font-mono text-[38px] sm:text-[42px] font-bold leading-none tracking-tight tabular-nums text-white">
                {speedInt}
              </span>
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                KM/H
              </span>
            </div>
            <span className="mt-1 font-mono text-[10.5px] font-semibold tracking-wider tabular-nums text-zinc-400">
              {rpmInt.toLocaleString("en-US")} RPM
            </span>
          </div>

          {/* Sharp Framed Gear Box */}
          <div
            className={cn(
              "flex h-[52px] min-w-[50px] flex-col items-center justify-center rounded-md border bg-[#05070c] px-2 transition-colors",
              atRedline
                ? "border-t-2 border-white/20 border-t-[#e10600] shadow-[0_0_16px_rgba(225,6,0,0.28)]"
                : "border-white/[0.14]",
            )}
          >
            <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-zinc-500">
              GEAR
            </span>
            <span className="font-display text-[22px] font-bold leading-none tabular-nums text-white">
              {gearLabel}
            </span>
          </div>
        </div>

        {/* Column 3: Timing & Corner Ahead */}
        <div className="flex flex-col gap-1.5">
          {/* Lap Clock + S1 / S2 Splits */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                LAP
              </span>
              <span className="font-mono text-[14px] font-bold tabular-nums text-white">
                {formatLapHundredths(snapshot.lapTimeSec)}
              </span>
            </div>

            <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span style={{ color: SECTOR_NEON_HEX[1] }} className="font-bold">
                  S1
                </span>
                <span className={snapshot.s1TimeSec != null ? "text-zinc-200" : "text-zinc-600"}>
                  {formatSplitShort(snapshot.s1TimeSec)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span style={{ color: SECTOR_NEON_HEX[2] }} className="font-bold">
                  S2
                </span>
                <span className={snapshot.s2TimeSec != null ? "text-zinc-200" : "text-zinc-600"}>
                  {formatSplitShort(snapshot.s2TimeSec)}
                </span>
              </span>
            </div>
          </div>

          {/* Next Corner + Prev/Next Corner Jump Buttons */}
          <div className="flex items-center justify-between gap-2 rounded-md border border-white/[0.07] bg-white/[0.025] px-2 py-1">
            <div className="flex min-w-0 items-center gap-1.5">
              {snapshot.nextCorner ? (
                <>
                  <TurnDirectionGlyph
                    direction={snapshot.nextCorner.direction}
                    className="shrink-0 text-[#e10600]"
                  />
                  <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.11em] text-zinc-100 tabular-nums">
                    NEXT {snapshot.nextCorner.label.toUpperCase()}{" "}
                    {snapshot.nextCorner.direction.toUpperCase()} ·{" "}
                    {Math.round(snapshot.nextCorner.distanceM)}M
                  </span>
                </>
              ) : (
                <span className="truncate font-display text-[10.5px] font-bold uppercase tracking-[0.12em] text-zinc-400">
                  MAIN STRAIGHT
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onJumpCorner(-1)}
                title="Previous corner (ArrowLeft)"
                aria-label="Jump to previous corner"
                className="flex h-7 w-7 items-center justify-center rounded border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onJumpCorner(1)}
                title="Next corner (ArrowRight)"
                aria-label="Jump to next corner"
                className="flex h-7 w-7 items-center justify-center rounded border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Edge: Docked Interactive Sector-Colored Lap Scrubber */}
      <div className="flex items-center gap-2.5 border-t border-white/[0.08] bg-[#05070c]/88 px-3 py-1.5">
        {/* Play / Pause */}
        <button
          type="button"
          onClick={onTogglePause}
          title={isPaused ? "Resume lap playback (Space)" : "Pause lap playback (Space)"}
          aria-label={isPaused ? "Play" : "Pause"}
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition cursor-pointer",
            isPaused
              ? "border-[#e10600]/65 bg-[#e10600]/22 text-white shadow-[0_0_12px_rgba(225,6,0,0.35)]"
              : "border-white/12 bg-white/[0.05] text-zinc-100 hover:border-white/28 hover:bg-white/10",
          )}
        >
          {isPaused ? <Play className="h-3.5 w-3.5 translate-x-[1px]" /> : <Pause className="h-3.5 w-3.5" />}
        </button>

        {/* Interactive Sector Slider */}
        <div
          ref={scrubberRef}
          role="slider"
          tabIndex={0}
          aria-label="Lap telemetry progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressPct)}
          onPointerDown={handleScrubberPointerDown}
          onPointerMove={handleScrubberPointerMove}
          onPointerUp={handleScrubberPointerUp}
          onPointerCancel={handleScrubberPointerUp}
          onKeyDown={handleScrubberKeyDown}
          className="group relative flex h-8 flex-1 touch-none items-center cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600]"
        >
          {/* 3-Sector Base Track */}
          <div className="relative flex h-[6px] w-full overflow-hidden rounded-[2px] bg-white/10">
            <div
              className="h-full opacity-45"
              style={{
                width: `${s1End * 100}%`,
                backgroundColor: SECTOR_NEON_HEX[1],
              }}
            />
            <div
              className="h-full opacity-45"
              style={{
                width: `${(s2End - s1End) * 100}%`,
                backgroundColor: SECTOR_NEON_HEX[2],
              }}
            />
            <div
              className="h-full opacity-45"
              style={{
                width: `${(1 - s2End) * 100}%`,
                backgroundColor: SECTOR_NEON_HEX[3],
              }}
            />

            {/* Elapsed Vivid Sector Overlay (clip-path for pixel-exact alignment at any progress) */}
            <div
              className="pointer-events-none absolute inset-0 flex h-full"
              style={{ clipPath: `inset(0 ${(100 - progressPct).toFixed(3)}% 0 0)` }}
            >
              <div style={{ width: `${s1End * 100}%`, backgroundColor: SECTOR_NEON_HEX[1] }} />
              <div style={{ width: `${(s2End - s1End) * 100}%`, backgroundColor: SECTOR_NEON_HEX[2] }} />
              <div style={{ width: `${(1 - s2End) * 100}%`, backgroundColor: SECTOR_NEON_HEX[3] }} />
            </div>
          </div>

          {/* Clickable Corner Tick Markers */}
          {circuit.corners.map((corner) => {
            const leftPct = Math.max(0.5, Math.min(99.5, corner.progress * 100));
            return (
              <button
                key={`tick-${corner.number}-${corner.letter}`}
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSeekProgress(corner.progress);
                }}
                title={`${corner.label} · ${corner.direction}`}
                aria-label={`Jump to ${corner.label}`}
                style={{ left: `${leftPct}%` }}
                className="absolute top-1/2 h-3.5 w-2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer group/tick"
              >
                <span className="h-2.5 w-[1.5px] bg-white/30 transition-all group-hover/tick:h-4 group-hover/tick:bg-white" />
              </button>
            );
          })}

          {/* Crisp Playhead Needle */}
          <div
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${progressPct}%` }}
          >
            <div className="h-4 w-[3px] rounded-[1px] bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]" />
          </div>
        </div>

        {/* Playback Speed Selector (0.5x | 1x | 1.5x) */}
        <div className="inline-flex shrink-0 items-center rounded border border-white/10 bg-white/[0.03] p-0.5">
          {PLAYBACK_SPEEDS.map((spd) => {
            const active = Math.abs(playbackSpeed - spd) < 0.01;
            return (
              <button
                key={spd}
                type="button"
                onClick={() => onPlaybackSpeedChange(spd)}
                className={cn(
                  "rounded-[3px] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums transition cursor-pointer",
                  active
                    ? "bg-[#e10600] text-white"
                    : "text-zinc-400 hover:text-white",
                )}
              >
                {spd}×
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
});

// ---------------------------------------------------------------------------
// ZONE C (CIRCUIT Mode): Compact Horizontal Circuit Spec & Control Bar
// ---------------------------------------------------------------------------

interface CircuitSpecBarProps {
  circuit: BuiltCircuit3D;
  isPaused: boolean;
  onTopView: () => void;
  onResetView: () => void;
  onTogglePause: () => void;
}

const CircuitSpecBar = memo(function CircuitSpecBar({
  circuit,
  isPaused,
  onTopView,
  onResetView,
  onTogglePause,
}: CircuitSpecBarProps) {
  return (
    <section
      aria-label="Circuit Specifications and View Controls"
      className="pointer-events-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-white/[0.1] border-t-2 border-t-[#e10600] bg-[#090c12]/88 px-3.5 py-2 backdrop-blur-xl shadow-[0_14px_38px_rgba(0,0,0,0.72)]"
    >
      {/* Telemetry Metrics */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.15em] text-zinc-500">
            LENGTH
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-white">
            {(circuit.totalLengthM / 1000).toFixed(3)} KM
          </span>
        </div>

        <span className="h-3.5 w-px bg-white/10" aria-hidden="true" />

        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.15em] text-zinc-500">
            TURNS
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-white">
            {circuit.corners.length}
          </span>
        </div>

        <span className="hidden h-3.5 w-px bg-white/10 sm:block" aria-hidden="true" />

        <div className="hidden items-baseline gap-1.5 sm:flex">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.15em] text-zinc-500">
            STRAIGHT
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-white">
            {Math.round(circuit.longestStraight.lengthM).toLocaleString("en-US")} M
          </span>
        </div>

        <span className="hidden h-3.5 w-px bg-white/10 md:block" aria-hidden="true" />

        <div className="hidden items-baseline gap-1.5 md:flex">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.15em] text-zinc-500">
            TOP SPEED
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-white">
            {Math.round(circuit.maxSpeedKph)} KM/H
          </span>
        </div>

        <span className="hidden h-3.5 w-px bg-white/10 xl:block" aria-hidden="true" />

        <div className="hidden items-baseline gap-1.5 xl:flex">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.15em] text-zinc-500">
            ELEV Δ
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-white">
            {Math.round(circuit.elevationSwingM)} M
          </span>
        </div>
      </div>

      {/* Divider + Orbit View Actions */}
      <div className="flex items-center gap-1.5 border-l border-white/12 pl-3">
        <button
          type="button"
          onClick={onTopView}
          title="Top-down orthographic overview (T)"
          className="inline-flex h-7 items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-2 font-display text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-200 transition hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <Compass className="h-3 w-3 text-zinc-400" />
          <span>TOP</span>
          <KeyCap className="hidden sm:inline-flex">T</KeyCap>
        </button>

        <button
          type="button"
          onClick={onResetView}
          title="Reset orbit camera (R)"
          className="inline-flex h-7 items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-2 font-display text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-200 transition hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <RotateCcw className="h-3 w-3 text-zinc-400" />
          <span>RESET</span>
          <KeyCap className="hidden sm:inline-flex">R</KeyCap>
        </button>

        <button
          type="button"
          onClick={onTogglePause}
          title={isPaused ? "Resume cars (Space)" : "Pause cars (Space)"}
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded border px-2 font-display text-[10px] font-bold uppercase tracking-[0.12em] transition cursor-pointer",
            isPaused
              ? "border-[#e10600]/65 bg-[#e10600]/22 text-white"
              : "border-white/10 bg-white/[0.04] text-zinc-200 hover:border-white/25 hover:bg-white/10 hover:text-white",
          )}
        >
          {isPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          <span>{isPaused ? "PLAY" : "PAUSE"}</span>
          <KeyCap className="hidden sm:inline-flex">SPC</KeyCap>
        </button>
      </div>
    </section>
  );
});

// ---------------------------------------------------------------------------
// Main HUD Component: Slipstream Pit-Wall 3D Studio
// ---------------------------------------------------------------------------

export const NightFlightHud = memo(function NightFlightHud({
  year,
  round,
  totalRounds,
  raceName,
  raceDateLabel,
  circuitLocation,
  sessionName,
  circuit,
  driverLaps,
  activeDriverCode,
  onSelectDriver,
  visibleRivalCodes,
  onToggleRivalCode,
  mode,
  onModeChange,
  cameraMode,
  onCameraModeChange,
  atmosphere,
  onAtmosphereChange,
  audioMode,
  onAudioModeChange,
  layers,
  onToggleLayer,
  isPaused,
  onTogglePause,
  playbackSpeed,
  onPlaybackSpeedChange,
  isRecording,
  onToggleRecording,
  snapshot,
  onPrevRound,
  onNextRound,
  canPrevRound,
  canNextRound,
  onTopView,
  onResetView,
  onSeekProgress,
  onJumpCorner,
  onToggleFullscreen,
  isFullscreen,
  onExit,
}: NightFlightHudProps) {
  // Timing Tower auto-collapsed on <768px mobile so 3D viewport stays wide open
  const [towerOpen, setTowerOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true,
  );
  const [zenHud, setZenHud] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);

  const layersPopoverRef = useRef<HTMLDivElement | null>(null);

  // Live recording timer (MM:SS)
  useEffect(() => {
    if (!isRecording) {
      setRecSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setRecSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Dismiss Layers popover on outside click or Escape key (before page Escape exit)
  useEffect(() => {
    if (!layersOpen) return;

    const handleOutside = (ev: PointerEvent) => {
      if (
        layersPopoverRef.current &&
        !layersPopoverRef.current.contains(ev.target as Node)
      ) {
        setLayersOpen(false);
      }
    };

    const handleEscape = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        setLayersOpen(false);
      }
    };

    window.addEventListener("pointerdown", handleOutside);
    window.addEventListener("keydown", handleEscape, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", handleOutside);
      window.removeEventListener("keydown", handleEscape, { capture: true });
    };
  }, [layersOpen]);

  // HUD-local hotkeys: [H] Zen HUD toggle & [D] Grid Timing Tower toggle
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat) return;
      if (isEditableTarget(ev.target)) return;

      const lower = ev.key.toLowerCase();
      if (lower === "h") {
        ev.preventDefault();
        setZenHud((prev) => !prev);
      } else if (lower === "d") {
        ev.preventDefault();
        setTowerOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeDriver = useMemo(
    () => driverLaps.find((d) => d.driverCode === activeDriverCode) ?? driverLaps[0] ?? null,
    [driverLaps, activeDriverCode],
  );

  const hasDrivers = driverLaps.length > 0;
  const specLabel = `${(sessionName || "QUALIFYING").toUpperCase()} · ${year} ${
    year >= 2026 ? "F226" : "F222"
  } SPEC`;
  const shortGpName = useMemo(() => formatShortGpLabel(raceName), [raceName]);
  const activeLayerCount = useMemo(
    () => LAYER_ITEMS.filter((item) => layers[item.key]).length,
    [layers],
  );

  const cycleAtmosphere = useCallback(() => {
    const order: NightFlightAtmosphere[] = ["midnight", "dusk", "daylight"];
    const next = order[(order.indexOf(atmosphere) + 1) % order.length];
    onAtmosphereChange(next);
  }, [atmosphere, onAtmosphereChange]);

  const cycleAudio = useCallback(() => {
    const order: NightFlightAudioMode[] = ["engine", "surge", "off"];
    const next = order[(order.indexOf(audioMode) + 1) % order.length];
    onAudioModeChange(next);
  }, [audioMode, onAudioModeChange]);

  const handleCameraPillClick = useCallback(
    (cam: NightFlightCameraMode) => {
      if (cam !== "orbit" && !hasDrivers) return;
      onCameraModeChange(cam);
    },
    [hasDrivers, onCameraModeChange],
  );

  // Zen HUD Mode: unobstructed 3D viewport with single restore pill
  if (zenHud) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-start justify-end px-3 py-3 sm:px-4 sm:py-3.5">
        <button
          type="button"
          onClick={() => setZenHud(false)}
          title="Show Pit-Wall HUD (H)"
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-white/15 border-t-2 border-t-[#e10600] bg-[#090c12]/85 px-2.5 py-1.5 font-display text-[10.5px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur-xl shadow-[0_10px_28px_rgba(0,0,0,0.65)] transition hover:border-white/30 cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5 text-[#e10600]" />
          <span>SHOW HUD</span>
          <KeyCap>H</KeyCap>
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between overflow-hidden px-3 py-3 sm:px-4 sm:py-3.5">
      {/* =====================================================================
          ZONE A — Top Unified Pit-Wall Command Bar
         ===================================================================== */}
      <header className="pointer-events-auto flex w-full shrink-0 items-center justify-between gap-2 rounded-lg border border-white/[0.1] border-t-2 border-t-[#e10600] bg-[#090c12]/88 px-2 py-1.5 backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.7)] sm:px-3">
        {/* Left: Brand Badge + Round Switcher + Mode Segmented Control */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div className="inline-flex shrink-0 items-center rounded-[5px] bg-[#e10600] px-2 py-1 font-display text-[10px] sm:text-[10.5px] font-bold uppercase tracking-[0.14em] text-white shadow-[0_0_14px_rgba(225,6,0,0.4)]">
            SLIPSTREAM 3D
          </div>

          {/* Round Switcher */}
          <div
            className="flex min-w-0 items-center rounded-md border border-white/[0.09] bg-white/[0.03]"
            title={`${year} Round ${round}/${totalRounds} · ${raceName}${
              circuitLocation ? ` (${circuitLocation})` : ""
            }${raceDateLabel ? ` · ${raceDateLabel}` : ""}`}
          >
            <button
              type="button"
              onClick={onPrevRound}
              disabled={!canPrevRound}
              aria-label="Previous round"
              className="flex h-7 w-6 shrink-0 items-center justify-center text-zinc-400 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="max-w-[112px] truncate px-1 font-display text-[10.5px] sm:max-w-[175px] md:max-w-[200px] xl:max-w-[160px] 2xl:max-w-[230px] sm:text-[11px] font-bold uppercase tracking-[0.08em] text-zinc-100 tabular-nums">
              {year} R{round} · {shortGpName}
            </span>
            <button
              type="button"
              onClick={onNextRound}
              disabled={!canNextRound}
              aria-label="Next round"
              className="flex h-7 w-6 shrink-0 items-center justify-center text-zinc-400 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Mode Segmented Switcher (CIRCUIT | ONBOARD) */}
          <div
            role="tablist"
            aria-label="3D Telemetry View Mode"
            className="inline-flex shrink-0 items-center rounded-md border border-white/[0.1] bg-[#05070c]/90 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "track"}
              onClick={() => onModeChange("track")}
              className={cn(
                "rounded-[4px] px-2 py-1 font-display text-[10px] font-bold uppercase tracking-[0.12em] transition cursor-pointer",
                mode === "track"
                  ? "bg-[#e10600] text-white shadow-[0_0_10px_rgba(225,6,0,0.45)]"
                  : "text-zinc-400 hover:text-white",
              )}
            >
              CIRCUIT
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "onboard"}
              disabled={!hasDrivers}
              title={
                hasDrivers
                  ? "Ride onboard with live telemetry"
                  : "No driver lap telemetry available for this round"
              }
              onClick={() => hasDrivers && onModeChange("onboard")}
              className={cn(
                "rounded-[4px] px-2 py-1 font-display text-[10px] font-bold uppercase tracking-[0.12em] transition",
                mode === "onboard"
                  ? "bg-[#e10600] text-white shadow-[0_0_10px_rgba(225,6,0,0.45)] cursor-pointer"
                  : hasDrivers
                    ? "text-zinc-400 hover:text-white cursor-pointer"
                    : "text-zinc-600 cursor-not-allowed",
              )}
            >
              ONBOARD
            </button>
          </div>
        </div>

        {/* Center (xl+): Session + 3D Car Spec Badge + Race Weekend Link */}
        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-zinc-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span>{specLabel}</span>
          </div>

          <Link
            to={`/${year}/race/${round}`}
            className="inline-flex items-center gap-1 rounded-md border border-white/[0.09] bg-white/[0.03] px-2 py-1 font-display text-[9.5px] font-bold uppercase tracking-[0.12em] text-zinc-300 transition hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
          >
            <span>RACE WEEKEND</span>
            <ArrowUpRight className="h-3 w-3 text-[#e10600]" />
          </Link>
        </div>

        {/* Right: Atmosphere + Audio + REC + Zen + Fullscreen + EXIT */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Atmosphere Segmented Control (lg+ full segmented, md compact cycle) */}
          <div
            role="group"
            aria-label="Scene Atmosphere"
            className="hidden items-center rounded-md border border-white/[0.09] bg-[#05070c]/85 p-0.5 lg:inline-flex"
          >
            {ATMOSPHERE_OPTIONS.map((opt) => {
              const active = atmosphere === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onAtmosphereChange(opt.id)}
                  className={cn(
                    "rounded-[4px] border border-transparent px-1.5 py-1 font-display text-[9.5px] font-bold uppercase tracking-[0.1em] transition cursor-pointer",
                    active ? opt.activeClass : "text-zinc-500 hover:text-zinc-200",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Compact Atmosphere Cycle Button on md..lg */}
          <button
            type="button"
            onClick={cycleAtmosphere}
            title={`Atmosphere: ${atmosphere.toUpperCase()} (click to cycle)`}
            className="hidden h-7 items-center gap-1 rounded-md border border-white/[0.09] bg-white/[0.04] px-2 font-display text-[9.5px] font-bold uppercase tracking-wider text-zinc-200 transition hover:border-white/25 hover:text-white md:inline-flex lg:hidden cursor-pointer"
          >
            {atmosphere === "midnight" ? (
              <Moon className="h-3 w-3 text-zinc-300" />
            ) : atmosphere === "dusk" ? (
              <Sunset className="h-3 w-3 text-amber-300" />
            ) : (
              <Sun className="h-3 w-3 text-sky-300" />
            )}
            <span>{atmosphere}</span>
          </button>

          {/* Audio Pill (lg+ segmented V6 | AMBIENT | OFF [M], <lg compact pill) */}
          <div
            role="group"
            aria-label="Telemetry Audio Mode"
            className="hidden items-center rounded-md border border-white/[0.09] bg-[#05070c]/85 p-0.5 lg:inline-flex"
          >
            {AUDIO_OPTIONS.map((opt) => {
              const active = audioMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onAudioModeChange(opt.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-[4px] border border-transparent px-1.5 py-1 font-display text-[9.5px] font-bold uppercase tracking-[0.1em] transition cursor-pointer",
                    active ? opt.activeClass : "text-zinc-500 hover:text-zinc-200",
                  )}
                >
                  <span>{opt.label}</span>
                  {opt.id === "off" && <KeyCap className="text-[9.5px]">M</KeyCap>}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={cycleAudio}
            title={`Audio: ${audioMode.toUpperCase()} (M to mute/unmute)`}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-md border px-2 font-display text-[9.5px] font-bold uppercase tracking-wider transition lg:hidden cursor-pointer",
              audioMode !== "off"
                ? "border-[#e10600]/55 bg-[#e10600]/20 text-red-100"
                : "border-white/[0.09] bg-white/[0.04] text-zinc-400 hover:text-white",
            )}
          >
            {audioMode === "off" ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {audioMode === "engine" ? "V6" : audioMode === "surge" ? "AMB" : "OFF"}
            </span>
          </button>

          {/* REC Button with Live MM:SS Timer */}
          <button
            type="button"
            onClick={onToggleRecording}
            title={isRecording ? "Stop & download 60fps 3D video clip" : "Record 60fps 3D clip"}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-[10px] font-bold uppercase tracking-wider tabular-nums transition cursor-pointer",
              isRecording
                ? "border-red-500/80 bg-red-600/30 text-red-100 shadow-[0_0_16px_rgba(239,68,68,0.45)]"
                : "border-white/[0.09] bg-white/[0.04] text-zinc-300 hover:border-red-500/45 hover:text-white",
            )}
          >
            <span
              className={cn(
                "h-2 w-2 rounded-full bg-[#e10600]",
                isRecording && "animate-pulse shadow-[0_0_8px_#ef4444]",
              )}
            />
            <span>{isRecording ? formatRecordingTimer(recSeconds) : "REC"}</span>
          </button>

          {/* Zen HUD Eye Toggle [H] */}
          <button
            type="button"
            onClick={() => setZenHud(true)}
            title="Zen HUD — hide overlays (H)"
            aria-label="Hide HUD"
            className="hidden h-7 items-center gap-1 rounded-md border border-white/[0.09] bg-white/[0.04] px-1.5 text-zinc-300 transition hover:border-white/25 hover:text-white sm:inline-flex cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" />
            <KeyCap className="hidden 2xl:inline-flex">H</KeyCap>
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            className="hidden h-7 w-7 items-center justify-center rounded-md border border-white/[0.09] bg-white/[0.04] text-zinc-300 transition hover:border-white/25 hover:text-white sm:inline-flex cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>

          {/* EXIT [ESC] */}
          <button
            type="button"
            onClick={onExit}
            title={mode === "onboard" ? "Return to Circuit overview (Esc)" : "Exit to Race Weekend (Esc)"}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/12 bg-white/[0.06] px-2 font-display text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-100 transition hover:border-[#e10600]/60 hover:bg-[#e10600]/22 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">EXIT</span>
            <KeyCap className="hidden 2xl:inline-flex">ESC</KeyCap>
          </button>
        </div>
      </header>

      {/* =====================================================================
          MIDDLE BAND — ZONE B (Left Collapsible Timing Tower) + Open 3D Canvas
         ===================================================================== */}
      <div className="pointer-events-none flex min-h-0 flex-1 items-start justify-between py-2.5">
        <TimingTower
          open={towerOpen}
          onToggleOpen={() => setTowerOpen((v) => !v)}
          sessionName={sessionName}
          driverLaps={driverLaps}
          activeDriverCode={activeDriverCode}
          visibleRivalCodes={visibleRivalCodes}
          mode={mode}
          onSelectDriver={onSelectDriver}
          onModeChange={onModeChange}
          onToggleRivalCode={onToggleRivalCode}
        />
      </div>

      {/* =====================================================================
          BOTTOM BAND — ZONE C (Telemetry Dock / Circuit Bar) + ZONE D (Camera & Layers & Map)
         ===================================================================== */}
      <div className="pointer-events-none flex w-full shrink-0 flex-col gap-2 lg:flex-row lg:items-end lg:justify-between lg:gap-3">
        {/* Left balance spacer on 2xl+ so Zone C aligns to visual viewport center */}
        <div className="hidden shrink-0 2xl:block 2xl:w-[320px]" aria-hidden="true" />

        {/* ZONE C: Center Telemetry Dock (ONBOARD) or Circuit Spec Bar (CIRCUIT) */}
        <div className="order-2 flex min-w-0 flex-1 justify-center lg:order-1">
          {mode === "onboard" ? (
            <OnboardTelemetryDock
              year={year}
              circuit={circuit}
              activeDriver={activeDriver}
              snapshot={snapshot}
              isPaused={isPaused}
              onTogglePause={onTogglePause}
              playbackSpeed={playbackSpeed}
              onPlaybackSpeedChange={onPlaybackSpeedChange}
              onSeekProgress={onSeekProgress}
              onJumpCorner={onJumpCorner}
            />
          ) : (
            <CircuitSpecBar
              circuit={circuit}
              isPaused={isPaused}
              onTopView={onTopView}
              onResetView={onResetView}
              onTogglePause={onTogglePause}
            />
          )}
        </div>

        {/* ZONE D: Bottom-Right Mini-Map (Onboard) + Horizontal Camera Strip + Layers Inspector */}
        <div className="order-1 flex shrink-0 flex-col items-end gap-2 lg:order-2">
          {mode === "onboard" && (
            <div className="pointer-events-auto hidden sm:block">
              <NightFlightMiniMap
                circuit={circuit}
                carDots={snapshot.carDots}
                activeSector={snapshot.sector}
              />
            </div>
          )}

          <div className="pointer-events-auto relative flex flex-wrap items-center justify-end gap-1.5">
            {/* Horizontal Camera Pill Strip */}
            <div
              role="group"
              aria-label="Camera Presets"
              className="inline-flex items-center gap-0.5 rounded-lg border border-white/[0.1] bg-[#090c12]/88 p-1 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.7)]"
            >
              {CAMERA_PILLS.map((cam) => {
                const isOrbit = cam.id === "orbit";
                const isActive = isOrbit
                  ? mode === "track" && cameraMode === "orbit"
                  : mode === "onboard" && cameraMode === cam.id;
                const isDisabled = !isOrbit && !hasDrivers;

                return (
                  <button
                    key={cam.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleCameraPillClick(cam.id)}
                    className={cn(
                      "rounded-[5px] px-2 py-1 font-display text-[10px] font-bold uppercase tracking-[0.11em] transition",
                      isActive
                        ? "bg-[#e10600] text-white shadow-[0_0_12px_rgba(225,6,0,0.45)] cursor-pointer"
                        : isDisabled
                          ? "text-zinc-600 cursor-not-allowed"
                          : "text-zinc-400 hover:bg-white/[0.06] hover:text-white cursor-pointer",
                    )}
                  >
                    {cam.label}
                  </button>
                );
              })}

              <span className="hidden items-center border-l border-white/10 pl-1.5 pr-1 sm:inline-flex">
                <KeyCap>C</KeyCap>
              </span>
            </div>

            {/* Scene Layers Button + Dismissible Popover */}
            <div ref={layersPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setLayersOpen((v) => !v)}
                aria-expanded={layersOpen}
                aria-haspopup="dialog"
                className={cn(
                  "inline-flex h-[34px] items-center gap-1.5 rounded-lg border px-2.5 font-display text-[10px] font-bold uppercase tracking-[0.12em] backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.7)] transition cursor-pointer",
                  layersOpen
                    ? "border-[#e10600]/70 bg-[#140a0d]/92 text-white"
                    : "border-white/[0.1] bg-[#090c12]/88 text-zinc-200 hover:border-white/25 hover:text-white",
                )}
              >
                <Layers className="h-3.5 w-3.5 text-[#e10600]" />
                <span>LAYERS</span>
              </button>

              {layersOpen && (
                <div
                  role="dialog"
                  aria-label="Scene Layers Inspector"
                  className="absolute right-0 bottom-full z-40 mb-2 w-[264px] overflow-hidden rounded-lg border border-white/[0.12] border-t-2 border-t-[#e10600] bg-[#090c12]/96 backdrop-blur-2xl shadow-[0_22px_56px_rgba(0,0,0,0.9)]"
                >
                  {/* Popover Header */}
                  <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.025] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.16em] text-white">
                        SCENE LAYERS
                      </span>
                      <span className="font-mono text-[9.5px] font-semibold tabular-nums text-zinc-500">
                        {activeLayerCount}/{LAYER_ITEMS.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLayersOpen(false)}
                      aria-label="Close layers inspector"
                      className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition hover:bg-white/[0.08] hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Layer Toggles */}
                  <div className="divide-y divide-white/[0.05] px-2 py-1">
                    {LAYER_ITEMS.map((item) => {
                      const enabled = layers[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          onClick={() => onToggleLayer(item.key)}
                          className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-2 text-left transition hover:bg-white/[0.04] cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "font-display text-[11px] font-semibold uppercase tracking-[0.1em]",
                                enabled ? "text-zinc-100" : "text-zinc-500",
                              )}
                            >
                              {item.label}
                            </span>
                            {item.hotkey && <KeyCap>{item.hotkey}</KeyCap>}
                          </div>

                          <span
                            className={cn(
                              "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors",
                              enabled
                                ? "border-[#e10600]/80 bg-[#e10600]/35"
                                : "border-white/15 bg-white/[0.06]",
                            )}
                          >
                            <span
                              className={cn(
                                "h-2.5 w-2.5 rounded-full transition-transform",
                                enabled
                                  ? "translate-x-3.5 bg-[#e10600] shadow-[0_0_8px_#e10600]"
                                  : "translate-x-0.5 bg-zinc-500",
                              )}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Mobile-only Atmosphere quick row (<md) */}
                  <div className="border-t border-white/[0.08] px-3 py-2 md:hidden">
                    <p className="mb-1.5 font-display text-[9.5px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                      ATMOSPHERE
                    </p>
                    <div className="grid grid-cols-3 gap-1">
                      {ATMOSPHERE_OPTIONS.map((opt) => {
                        const active = atmosphere === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onAtmosphereChange(opt.id)}
                            className={cn(
                              "rounded border py-1 font-display text-[9.5px] font-bold uppercase tracking-wider transition cursor-pointer",
                              active
                                ? opt.activeClass
                                : "border-white/10 bg-white/[0.03] text-zinc-400",
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* CC BY 4.0 3D Model Credit Footer */}
                  <div className="border-t border-white/[0.07] bg-[#05070c]/85 px-3 py-2 font-mono text-[9.5px] leading-relaxed text-zinc-500">
                    3D F226/F222: CarlosCG31 (CC BY 4.0) via interactive-f1 (MIT)
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
