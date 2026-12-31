import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { useSearchParams } from "react-router";
import {
  AlertTriangle,
  Crosshair,
  Flag,
  Pause,
  Play,
  RadioTower,
  RotateCcw,
  Tag,
  X,
  Zap,
} from "@/components/ui/icons";
import type {
  RaceDetailResponse,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiRcmRaw,
} from "@shared/types";
import { COMPOUND_COLORS } from "@shared/f1-constants";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { useIsMobile, usePrefersReducedMotion } from "@/hooks/useViewport";
import { drawCanvasWatermark } from "@/lib/watermark";
import { cn } from "@/lib/utils";
import { compoundName, formatNumber, rcmBadge, sessionTitle, t, type Locale } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { useRoundReveal } from "@/store/useRoundReveal";
import { isFinalLapReached } from "@/lib/spoiler-free";
import {
  isRaceLikeSession,
  type DriverMeta,
  type ParsedLap,
  type ParsedOvertakesResult,
  type ParsedRcmRow,
  type TrackStatusBand,
} from "./race-utils";
import {
  buildRaceReplayModel,
  formatReplayRaceClock,
  sampleRaceStateAtTime,
  type RaceReplayModel,
  type ReplayTrackStatusCode,
  type SampledCarState,
  type SampledRaceState,
} from "./race-replay-engine";
import { parseReplayLap } from "./ReplayLapLink";

// ============================================================
// Props & Constants
// ============================================================

export interface RaceReplayConsoleProps {
  raceDetail: RaceDetailResponse;
  sessionBundle: SessionLapsBundleResponse | null;
  corners: TiCornersRaw | null;
  parsedLaps: ParsedLap[];
  driverMap: Map<string, DriverMeta>;
  parsedOvertakes: ParsedOvertakesResult;
  rcm: TiRcmRaw | null;
  trackStatusBands?: TrackStatusBand[];
  activeSession: string;
  year: number;
  loading?: boolean;
  hasRaceSession?: boolean;
  onJumpToRace?: () => void;
}

const SPEED_OPTIONS = [1, 5, 10, 20] as const;
type ReplaySpeed = (typeof SPEED_OPTIONS)[number];

const TOWER_ROW_HEIGHT = 28;
const UI_SYNC_INTERVAL_MS = 170; // ~5.8 Hz Timing Tower updates during 60fps canvas playback

const RCM_BADGE_CLASS: Record<ParsedRcmRow["badgeType"], string> = {
  RED: "border-red-500/45 bg-red-500/20 text-red-200",
  "DOUBLE YELLOW": "border-amber-400/50 bg-amber-400/20 text-amber-200",
  YELLOW: "border-yellow-500/40 bg-yellow-500/15 text-yellow-200",
  "SC/VSC": "border-orange-500/45 bg-orange-500/20 text-orange-200",
  CHEQUERED: "border-zinc-300/35 bg-white/15 text-white",
  CLEAR: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  PENALTY: "border-rose-500/45 bg-rose-500/20 text-rose-200",
  INVESTIGATION: "border-purple-500/40 bg-purple-500/15 text-purple-200",
  "TRACK LIMITS": "border-sky-500/35 bg-sky-500/15 text-sky-200",
  BLUE: "border-blue-500/40 bg-blue-500/15 text-blue-200",
  INFO: "border-white/10 bg-white/[0.06] text-zinc-300",
};

const TAG_CANDIDATE_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, -15],
  [0, 16],
  [23, -9],
  [-23, -9],
  [24, 10],
  [-24, 10],
  [0, -28],
  [0, 29],
  [35, 0],
  [-35, 0],
];

// ============================================================
// Canvas Transform & Offscreen Static Track Renderer
// ============================================================

interface CanvasTransform {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  minX: number;
  minY: number;
}

interface OffscreenTrackCache {
  canvas: HTMLCanvasElement;
  trackPath: Path2D;
  transform: CanvasTransform;
  dpr: number;
}

function createCanvasTransform(
  model: RaceReplayModel,
  width: number,
  height: number,
  isMobile: boolean,
): CanvasTransform {
  const { minX, maxX, minY, maxY } = model.track.contentBounds;
  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);
  const padX = isMobile ? 22 : 40;
  const padY = isMobile ? 22 : 34;
  const availW = Math.max(40, width - padX * 2);
  const availH = Math.max(40, height - padY * 2);
  const scale = Math.min(availW / spanX, availH / spanY);
  const contentW = spanX * scale;
  const contentH = spanY * scale;

  return {
    width,
    height,
    scale,
    offsetX: (width - contentW) / 2,
    offsetY: (height - contentH) / 2,
    minX,
    minY,
  };
}

function projectNorm(
  tf: CanvasTransform,
  nx: number,
  ny: number,
): { x: number; y: number } {
  return {
    x: tf.offsetX + (nx - tf.minX) * tf.scale,
    y: tf.offsetY + (ny - tf.minY) * tf.scale,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function buildOffscreenTrackCache(
  model: RaceReplayModel,
  width: number,
  height: number,
  dpr: number,
  isMobile: boolean,
): OffscreenTrackCache {
  const offscreen = document.createElement("canvas");
  offscreen.width = Math.max(1, Math.round(width * dpr));
  offscreen.height = Math.max(1, Math.round(height * dpr));

  const tf = createCanvasTransform(model, width, height, isMobile);
  const ctx = offscreen.getContext("2d");

  const trackPath = new Path2D();
  const trackPts = model.track.points;
  for (let i = 0; i < trackPts.length; i++) {
    const pt = projectNorm(tf, trackPts[i].x, trackPts[i].y);
    if (i === 0) trackPath.moveTo(pt.x, pt.y);
    else trackPath.lineTo(pt.x, pt.y);
  }
  trackPath.closePath();

  if (!ctx) {
    return { canvas: offscreen, trackPath, transform: tf, dpr };
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // 1. Subtle pit-wall background radial glow & telemetry dot grid
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.65,
  );
  bgGrad.addColorStop(0, "rgba(26, 32, 46, 0.34)");
  bgGrad.addColorStop(1, "rgba(8, 9, 12, 0)");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "rgba(255, 255, 255, 0.032)";
  const gridStep = isMobile ? 28 : 30;
  for (let gx = gridStep / 2; gx < width; gx += gridStep) {
    for (let gy = gridStep / 2; gy < height; gy += gridStep) {
      ctx.fillRect(gx, gy, 1.2, 1.2);
    }
  }

  // 2. Pit Lane dashed trace
  if (model.track.pitLane && model.track.pitLane.points.length >= 2) {
    const pitPts = model.track.pitLane.points;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < pitPts.length; i++) {
      const p = projectNorm(tf, pitPts[i].x, pitPts[i].y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(10, 12, 18, 0.9)";
    ctx.lineWidth = isMobile ? 5 : 6;
    ctx.stroke();

    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.58)";
    ctx.lineWidth = isMobile ? 1.8 : 2.2;
    ctx.stroke();
    ctx.restore();
  }

  // 3. Main Circuit Asphalt (shadow casing + border + dark asphalt + centerline)
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Soft outer drop shadow
  ctx.strokeStyle = "rgba(0, 0, 0, 0.65)";
  ctx.lineWidth = isMobile ? 13 : 16.5;
  ctx.stroke(trackPath);

  // Outer kerb rim
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = isMobile ? 10.2 : 13;
  ctx.stroke(trackPath);

  // Dark asphalt ribbon
  ctx.strokeStyle = "#171b26";
  ctx.lineWidth = isMobile ? 8.2 : 10.6;
  ctx.stroke(trackPath);

  // Center racing guide
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1.2;
  ctx.stroke(trackPath);
  ctx.restore();

  // 4. Sector 1 & Sector 2 perpendicular tick markers
  ctx.save();
  for (const sec of model.track.sectorMarkers) {
    const p = projectNorm(tf, sec.x, sec.y);
    const tickHalf = isMobile ? 6 : 8;
    ctx.beginPath();
    ctx.moveTo(p.x - sec.nx * tickHalf, p.y - sec.ny * tickHalf);
    ctx.lineTo(p.x + sec.nx * tickHalf, p.y + sec.ny * tickHalf);
    ctx.strokeStyle = "rgba(192, 132, 252, 0.65)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.stroke();

    if (!isMobile) {
      const lx = Math.max(14, Math.min(width - 14, p.x + sec.nx * 16));
      const ly = Math.max(12, Math.min(height - 12, p.y + sec.ny * 16));
      ctx.font = "700 8.5px 'Geist', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(216, 180, 254, 0.72)";
      ctx.fillText(sec.label, lx, ly);
    }
  }
  ctx.restore();

  // 5. Start / Finish checkered marker + direction chevron
  {
    const sf = model.track.startFinish;
    const sfPt = projectNorm(tf, sf.x, sf.y);
    const angle = Math.atan2(sf.ny, sf.nx);
    const barHalf = isMobile ? 8 : 10;
    const sqSize = isMobile ? 3.2 : 3.6;

    ctx.save();
    ctx.translate(sfPt.x, sfPt.y);
    ctx.rotate(angle);
    // Crisp 2-row checkered strip perpendicular to racing line
    const cols = Math.max(4, Math.round((barHalf * 2) / sqSize));
    const startX = -(cols * sqSize) / 2;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? "#ffffff" : "#0b0d12";
        ctx.fillRect(
          startX + col * sqSize,
          -sqSize + row * sqSize,
          sqSize,
          sqSize,
        );
      }
    }
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 0.8;
    ctx.strokeRect(startX, -sqSize, cols * sqSize, sqSize * 2);
    ctx.restore();

    // Direction chevron ahead of Start/Finish
    const dirDist = isMobile ? 13 : 16;
    const cx = sfPt.x + sf.tx * dirDist;
    const cy = sfPt.y + sf.ty * dirDist;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(sf.ty, sf.tx));
    ctx.beginPath();
    ctx.moveTo(4.5, 0);
    ctx.lineTo(-3, -3.5);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-3, 3.5);
    ctx.closePath();
    ctx.fillStyle = "rgba(225, 6, 0, 0.9)";
    ctx.fill();
    ctx.restore();
  }

  // 6. Corner Numbers (T1..Tn) with outward offset + anti-overlap repulsion
  if (model.track.corners.length > 0) {
    const labelOffset = isMobile ? 14 : 19;
    const cornerLabels = model.track.corners.map((c) => {
      const p = projectNorm(tf, c.trackX, c.trackY);
      return {
        text: isMobile ? String(c.cornerNumber) : c.label,
        x: p.x + c.nx * labelOffset,
        y: p.y + c.ny * labelOffset,
      };
    });

    // Lightweight pairwise repulsion so adjacent chicanes never collide
    const minDist = isMobile ? 14 : 18;
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < cornerLabels.length; i++) {
        for (let j = i + 1; j < cornerLabels.length; j++) {
          const dx = cornerLabels[j].x - cornerLabels[i].x;
          const dy = cornerLabels[j].y - cornerLabels[i].y;
          const dist = Math.hypot(dx, dy);
          if (dist < minDist && dist > 0.01) {
            const push = (minDist - dist) * 0.45;
            const ux = dx / dist;
            const uy = dy / dist;
            cornerLabels[i].x -= ux * push;
            cornerLabels[i].y -= uy * push;
            cornerLabels[j].x += ux * push;
            cornerLabels[j].y += uy * push;
          }
        }
      }
    }

    ctx.save();
    ctx.font = isMobile
      ? "600 8px 'Geist', sans-serif"
      : "600 9px 'Geist', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const c of cornerLabels) {
      const lx = Math.max(12, Math.min(width - 12, c.x));
      const ly = Math.max(10, Math.min(height - 10, c.y));
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(8, 9, 12, 0.88)";
      ctx.strokeText(c.text, lx, ly);
      ctx.fillStyle = "rgba(161, 161, 170, 0.72)";
      ctx.fillText(c.text, lx, ly);
    }
    ctx.restore();
  }

  return { canvas: offscreen, trackPath, transform: tf, dpr };
}

// ============================================================
// Foreground 60fps Canvas Frame Drawer
// ============================================================

function drawReplayFrame(
  ctx: CanvasRenderingContext2D,
  cache: OffscreenTrackCache,
  state: SampledRaceState,
  options: {
    followedDriver: string | null;
    showTags: boolean;
    isMobile: boolean;
    prefersReducedMotion: boolean;
    nowMs: number;
  },
) {
  const { width, height } = cache.transform;
  const { followedDriver, showTags, isMobile, prefersReducedMotion, nowMs } =
    options;

  ctx.setTransform(cache.dpr, 0, 0, cache.dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // 1. Blit pre-rendered static circuit bitmap
  ctx.drawImage(cache.canvas, 0, 0, width, height);

  // 2. Pulsing Track-Status Ambient Halo during SC / VSC / Red Flag
  if (
    state.trackStatus === "4" ||
    state.trackStatus === "5" ||
    state.trackStatus === "6" ||
    state.trackStatus === "7"
  ) {
    const haloColor =
      state.trackStatus === "5"
        ? "#EF4444"
        : state.trackStatus === "4"
          ? "#F97316"
          : "#F59E0B";
    const pulse = prefersReducedMotion
      ? 0.65
      : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(nowMs * 0.0055));

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.globalAlpha = pulse * 0.28;
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = isMobile ? 15 : 19;
    ctx.stroke(cache.trackPath);

    ctx.globalAlpha = pulse * 0.72;
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = isMobile ? 1.8 : 2.3;
    ctx.stroke(cache.trackPath);
    ctx.restore();
  }

  // 3. Expanding Overtake Ping Rings
  if (state.activeOvertakes.length > 0) {
    ctx.save();
    for (const ot of state.activeOvertakes) {
      const pt = projectNorm(cache.transform, ot.x, ot.y);
      const p = ot.progress;
      const outerR = 7 + p * (isMobile ? 18 : 24);
      const outerAlpha = Math.max(0, (1 - p) * 0.85);

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, outerR, 0, Math.PI * 2);
      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 2;
      ctx.globalAlpha = outerAlpha;
      ctx.stroke();

      if (p < 0.75) {
        const innerP = p / 0.75;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5 + innerP * 14, 0, Math.PI * 2);
        ctx.strokeStyle = ot.overtakerColor;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = (1 - innerP) * 0.7;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Pre-project all car screen coordinates once
  const projectedCars: Array<{ car: SampledCarState; px: number; py: number }> =
    new Array(state.cars.length);
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    const p = projectNorm(cache.transform, car.x, car.y);
    projectedCars[i] = { car, px: p.x, py: p.y };
  }

  // 4. Draw Car Dots back-to-front (leaders & followed car always crisp on top)
  const baseR = isMobile ? 4.8 : 5.7;
  let followedEntry: { car: SampledCarState; px: number; py: number } | null =
    null;

  const drawSingleCarDot = (
    entry: { car: SampledCarState; px: number; py: number },
    isFollowed: boolean,
  ) => {
    const { car, px, py } = entry;
    if (car.retired) {
      if (car.retiredForSec > 25 && !isFollowed) return;
      const fade = isFollowed ? 0.55 : Math.max(0, 1 - car.retiredForSec / 25) * 0.35;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = car.teamColor;
      ctx.fill();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      return;
    }

    const r = isFollowed
      ? baseR + 1.5
      : car.isLeader
        ? baseR + 0.9
        : car.inPit
          ? baseR - 0.8
          : baseR;

    ctx.save();
    if (car.inPit && !isFollowed) {
      ctx.globalAlpha = 0.62;
    }

    // Followed driver bright spotlight ring
    if (isFollowed) {
      const pulseR = prefersReducedMotion
        ? r + 6.5
        : r + 5.5 + 2.2 * (0.5 + 0.5 * Math.sin(nowMs * 0.007));

      ctx.beginPath();
      ctx.arc(px, py, pulseR + 3, 0, Math.PI * 2);
      ctx.fillStyle = car.teamColor;
      ctx.globalAlpha = 0.22;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.92;
      ctx.stroke();

      ctx.globalAlpha = 1;
    } else if (car.isLeader) {
      ctx.beginPath();
      ctx.arc(px, py, r + 3.8, 0, Math.PI * 2);
      ctx.fillStyle = car.teamColor;
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Pit-lane cyan ring indicator
    if (car.inPit) {
      ctx.beginPath();
      ctx.arc(px, py, r + 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Main car body dot
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = car.teamColor;
    ctx.fill();

    // Crisp outer rim
    ctx.lineWidth = isFollowed ? 2.2 : 1.5;
    ctx.strokeStyle = isFollowed ? "#ffffff" : "#08090c";
    ctx.stroke();

    // Subtle white crown dot for Leader
    if (car.isLeader && !isFollowed) {
      ctx.beginPath();
      ctx.arc(px, py, 1.7, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }
    ctx.restore();
  };

  for (let i = projectedCars.length - 1; i >= 0; i--) {
    const entry = projectedCars[i];
    if (entry.car.driverCode === followedDriver) {
      followedEntry = entry;
      continue;
    }
    drawSingleCarDot(entry, false);
  }
  if (followedEntry) {
    drawSingleCarDot(followedEntry, true);
  }

  // 5. Crisp Anti-Collision 3-Letter Driver Tags (followed + leaders prioritized)
  if (showTags) {
    const tagW = isMobile ? 25 : 30;
    const tagH = isMobile ? 12 : 13.5;
    const placedBoxes: Array<{ x0: number; y0: number; x1: number; y1: number }> =
      [];

    const tagOrder: Array<{ car: SampledCarState; px: number; py: number }> = [];
    if (followedEntry && !followedEntry.car.retired) {
      tagOrder.push(followedEntry);
    }
    for (let i = 0; i < projectedCars.length; i++) {
      const entry = projectedCars[i];
      if (entry.car.retired) continue;
      if (entry.car.driverCode === followedDriver) continue;
      tagOrder.push(entry);
    }

    ctx.save();
    ctx.font = isMobile
      ? "700 7.8px 'Geist', sans-serif"
      : "700 8.6px 'Geist', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const entry of tagOrder) {
      const { car, px, py } = entry;
      const isFollowed = car.driverCode === followedDriver;

      let chosenX: number | null = null;
      let chosenY: number | null = null;

      for (const [ox, oy] of TAG_CANDIDATE_OFFSETS) {
        const bx = Math.max(3, Math.min(width - tagW - 3, px + ox - tagW / 2));
        const by = Math.max(3, Math.min(height - tagH - 3, py + oy - tagH / 2));
        const x1 = bx + tagW;
        const y1 = by + tagH;

        let overlaps = false;
        for (let k = 0; k < placedBoxes.length; k++) {
          const box = placedBoxes[k];
          if (bx < box.x1 + 2 && x1 + 2 > box.x0 && by < box.y1 + 2 && y1 + 2 > box.y0) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          chosenX = bx;
          chosenY = by;
          break;
        }
      }

      if (chosenX == null || chosenY == null) {
        if (!isFollowed) continue;
        chosenX = Math.max(3, Math.min(width - tagW - 3, px - tagW / 2));
        chosenY = Math.max(3, Math.min(height - tagH - 3, py - 17 - tagH / 2));
      }

      placedBoxes.push({
        x0: chosenX,
        y0: chosenY,
        x1: chosenX + tagW,
        y1: chosenY + tagH,
      });

      const cx = chosenX + tagW / 2;
      const cy = chosenY + tagH / 2;
      const leaderDist = Math.hypot(cx - px, cy - py);

      // Draw subtle hairline connector if tag was pushed farther from car dot
      if (leaderDist > 19) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(cx, cy);
        ctx.strokeStyle = isFollowed
          ? "rgba(255,255,255,0.65)"
          : "rgba(255,255,255,0.22)";
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      ctx.globalAlpha = car.inPit && !isFollowed ? 0.68 : 0.94;
      drawRoundedRectPath(ctx, chosenX, chosenY, tagW, tagH, 3.2);
      ctx.fillStyle = isFollowed ? "#141824" : "#090b10";
      ctx.fill();
      ctx.lineWidth = isFollowed ? 1.4 : 1;
      ctx.strokeStyle = isFollowed ? "#ffffff" : car.teamColor;
      ctx.stroke();

      ctx.fillStyle = isFollowed ? "#ffffff" : "#f4f4f6";
      ctx.fillText(car.driverCode, cx, cy + 0.5);
    }

    ctx.restore();
  }

  // 8. Slipstream signature — the replay is the app's flagship moving image,
  //    so every frame carries a discreet source mark.
  drawCanvasWatermark(ctx, width, height, {
    height: isMobile ? 13 : 16,
    opacity: 0.6,
    context: "Slipstream",
  });
}

// ============================================================
// Helper UI Formatters
// ============================================================

function formatTrackStatusMeta(code: ReplayTrackStatusCode, locale: Locale) {
  switch (code) {
    case "4":
      return {
        label: t("rp.status.sc", locale),
        short: "SC",
        pulse: true,
        dot: "bg-orange-400",
        pill: "border-orange-500/45 bg-orange-500/20 text-orange-200",
      };
    case "5":
      return {
        label: t("rp.status.red", locale),
        short: t("rp.status.redShort", locale),
        pulse: true,
        dot: "bg-red-500",
        pill: "border-red-500/50 bg-red-500/20 text-red-200",
      };
    case "6":
      return {
        label: t("rp.status.vsc", locale),
        short: "VSC",
        pulse: true,
        dot: "bg-amber-400",
        pill: "border-amber-500/45 bg-amber-500/20 text-amber-200",
      };
    case "7":
      return {
        label: t("rp.status.vscEnd", locale),
        short: "VSC",
        pulse: true,
        dot: "bg-amber-300",
        pill: "border-amber-400/40 bg-amber-400/15 text-amber-200",
      };
    case "2":
      return {
        label: t("rp.status.yellow", locale),
        short: t("rp.status.yellowShort", locale),
        pulse: false,
        dot: "bg-yellow-400",
        pill: "border-yellow-500/40 bg-yellow-500/15 text-yellow-200",
      };
    default:
      return {
        label: t("rp.status.green", locale),
        short: t("rp.status.greenShort", locale),
        pulse: false,
        dot: "bg-emerald-400",
        pill: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
      };
  }
}

function formatGapDisplay(car: SampledCarState, locale: Locale): {
  text: string;
  tone: "leader" | "attack" | "normal" | "lapped" | "out";
} {
  if (car.retired) return { text: t("rp.out", locale), tone: "out" };
  if (car.isLeader) return { text: t("rp.leader", locale), tone: "leader" };
  if (car.lapsDown > 0) return { text: `+${car.lapsDown}L`, tone: "lapped" };
  if (car.gapToLeaderSec == null || !Number.isFinite(car.gapToLeaderSec)) {
    return { text: "—", tone: "normal" };
  }
  const g = car.gapToLeaderSec;
  if (g < 1.0) {
    return { text: `+${formatNumber(g, 1, locale)}s`, tone: "attack" };
  }
  return { text: `+${formatNumber(g, 1, locale)}s`, tone: "normal" };
}

// ============================================================
// Main RaceReplayConsole Component
// ============================================================

export function RaceReplayConsole({
  raceDetail,
  sessionBundle,
  corners,
  parsedLaps,
  driverMap,
  parsedOvertakes,
  rcm,
  trackStatusBands,
  activeSession,
  year,
  loading = false,
  hasRaceSession = false,
  onJumpToRace,
}: RaceReplayConsoleProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const isMobile = useIsMobile();
  const prefersReducedMotion = usePrefersReducedMotion();
  const isRaceLike = isRaceLikeSession(activeSession);

  // Build pure TS physics & timeline replay model
  const model = useMemo<RaceReplayModel | null>(() => {
    if (!isRaceLike) return null;
    return buildRaceReplayModel({
      corners,
      parsedLaps,
      driverMap,
      sessionInfo: sessionBundle?.sessionInfo ?? null,
      parsedOvertakes,
      rcm,
      trackStatusBands,
      raceDetail,
      activeSession,
    });
  }, [
    isRaceLike,
    corners,
    parsedLaps,
    driverMap,
    sessionBundle?.sessionInfo,
    parsedOvertakes,
    rcm,
    trackStatusBands,
    raceDetail,
    activeSession,
  ]);

  // Playback & UI Controls state (never auto-play on mount or reduced motion)
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(10);
  const [showTags, setShowTags] = useState(true);
  const [followedDriver, setFollowedDriver] = useState<string | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{
    frac: number;
    lap: number;
    clock: string;
  } | null>(null);

  // Throttled UI state keyed to modelKey so model switches never flash "Unavailable"
  const initialState = useMemo<SampledRaceState | null>(
    () => (model ? sampleRaceStateAtTime(model, model.raceStartTime) : null),
    [model],
  );
  const modelKey = `${year}-${raceDetail.race.round}-${activeSession}-${model?.raceStartTime ?? 0}-${model?.drivers.length ?? 0}`;
  const [uiSnapshot, setUiSnapshot] = useState<{
    key: string;
    state: SampledRaceState;
  } | null>(null);

  const uiState =
    uiSnapshot && uiSnapshot.key === modelKey ? uiSnapshot.state : initialState;

  // P06.1: reaching the final lap reveals a hidden round, as the Reveal button does (DEC-009). No-op when already visible.
  const { visible: roundVisible, reveal: revealRound } = useRoundReveal(year, raceDetail.race.round);
  const finalLapReached = uiState != null && isFinalLapReached(uiState.leaderLap, uiState.totalLaps);
  useEffect(() => {
    if (finalLapReached && !roundVisible) revealRound();
  }, [finalLapReached, roundVisible, revealRound]);

  // Imperative 60fps refs (zero React re-renders per canvas frame, zero rAF restarts on toggle)
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenCacheRef = useRef<OffscreenTrackCache | null>(null);
  const currentSecRef = useRef<number>(model?.raceStartTime ?? 0);
  const latestSampleRef = useRef<SampledRaceState | null>(initialState);
  const prevRanksRef = useRef<Map<string, number>>(new Map());
  const isScrubbingRef = useRef<boolean>(false);
  const scrubberTrackRef = useRef<HTMLDivElement | null>(null);
  const scrubberFillRef = useRef<HTMLDivElement | null>(null);
  const scrubberThumbRef = useRef<HTMLDivElement | null>(null);
  const liveClockRef = useRef<HTMLSpanElement | null>(null);

  // Which `?lap=` the timeline was last positioned for (cleared whenever the timeline resets to lights-out).
  const appliedLapRef = useRef<{ model: RaceReplayModel; lap: number } | null>(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef<ReplaySpeed>(speed);
  speedRef.current = speed;
  const followedDriverRef = useRef<string | null>(followedDriver);
  followedDriverRef.current = followedDriver;
  const showTagsRef = useRef<boolean>(showTags);
  showTagsRef.current = showTags;
  const isMobileRef = useRef<boolean>(isMobile);
  isMobileRef.current = isMobile;
  const prefersReducedMotionRef = useRef<boolean>(prefersReducedMotion);
  prefersReducedMotionRef.current = prefersReducedMotion;

  // Track canvas CSS size cleanly via ResizeObserver
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: 460,
  });

  const hasReplayStage = !loading && isRaceLike && model != null && uiState != null;

  useEffect(() => {
    if (!hasReplayStage) return;
    const el = canvasWrapRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(240, Math.round(rect.height));
      setCanvasSize((prev) =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h },
      );
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasReplayStage, modelKey]);

  // Helper: imperatively sync scrubber bar + clock DOM at 60fps
  const syncScrubberDom = useCallback((sample: SampledRaceState) => {
    const pct = (sample.progressFrac * 100).toFixed(3);
    if (scrubberFillRef.current) {
      scrubberFillRef.current.style.transform = `scaleX(${sample.progressFrac.toFixed(4)})`;
    }
    if (scrubberThumbRef.current) {
      scrubberThumbRef.current.style.left = `${pct}%`;
    }
    if (liveClockRef.current) {
      liveClockRef.current.textContent = formatReplayRaceClock(sample.elapsedSec);
    }
  }, []);

  // Helper: render single immediate frame using latest refs (never forces offscreen rebuild)
  const renderImmediateAt = useCallback(
    (sessionSec: number, commitUi: boolean) => {
      if (!model) return;
      const sample = sampleRaceStateAtTime(
        model,
        sessionSec,
        prevRanksRef.current.size > 0 ? prevRanksRef.current : undefined,
      );
      currentSecRef.current = sample.sessionSec;
      latestSampleRef.current = sample;
      syncScrubberDom(sample);

      const canvas = canvasRef.current;
      const cache = offscreenCacheRef.current;
      if (canvas && cache) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          drawReplayFrame(ctx, cache, sample, {
            followedDriver: followedDriverRef.current,
            showTags: showTagsRef.current,
            isMobile: isMobileRef.current,
            prefersReducedMotion: prefersReducedMotionRef.current,
            nowMs: performance.now(),
          });
        }
      }

      if (commitUi) {
        const nextPrev = new Map<string, number>();
        for (const c of sample.cars) nextPrev.set(c.driverCode, c.rank);
        prevRanksRef.current = nextPrev;
        setUiSnapshot({ key: modelKey, state: sample });
      }
    },
    [model, modelKey, syncScrubberDom],
  );

  // Reset timeline cleanly when race round/year/session/model changes
  useEffect(() => {
    setIsPlaying(false);
    setFollowedDriver(null);
    appliedLapRef.current = null;
    prevRanksRef.current = new Map();
    if (!model || !initialState) {
      latestSampleRef.current = null;
      return;
    }
    currentSecRef.current = model.raceStartTime;
    latestSampleRef.current = initialState;
    syncScrubberDom(initialState);
  }, [modelKey, model, initialState, syncScrubberDom]);

  // `?lap=N` (from an event link or a shared URL): start paused at that lap.
  const [searchParams, setSearchParams] = useSearchParams();
  const urlLap = parseReplayLap(searchParams.get("lap"), model?.totalLaps ?? 0);
  useEffect(() => {
    if (!model || urlLap == null) return;
    const done = appliedLapRef.current;
    if (done?.model === model && done.lap === urlLap) return; // already there (we wrote it ourselves)
    appliedLapRef.current = { model, lap: urlLap };
    const marker = model.lapMarkers.reduce<(typeof model.lapMarkers)[number] | null>(
      (best, m) => (m.lap <= urlLap && (!best || m.lap > best.lap) ? m : best),
      null,
    );
    setIsPlaying(false);
    // +1s: sampling exactly on the marker can still report the previous lap
    const sec = marker ? Math.min(model.raceEndTime, marker.sessionSec + 1) : model.raceStartTime;
    renderImmediateAt(sec, true);
  }, [model, urlLap, renderImmediateAt]);

  // Write the lap back with replace-navigation, only when a seek ends or playback pauses (never per frame).
  const syncLapToUrl = useCallback(() => {
    const lap = latestSampleRef.current?.leaderLap;
    if (!lap || !model) return;
    appliedLapRef.current = { model, lap };
    setSearchParams(
      (prev) => {
        if (prev.get("lap") === String(lap)) return prev;
        const next = new URLSearchParams(prev);
        next.set("lap", String(lap));
        return next;
      },
      { replace: true },
    );
  }, [model, setSearchParams]);

  // Rebuild DPR-scaled Offscreen Static Track Canvas STRICTLY on resize, mobile breakpoint, or model change
  useEffect(() => {
    if (!hasReplayStage || !model || !canvasRef.current) {
      offscreenCacheRef.current = null;
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = canvasRef.current;
    canvas.width = Math.max(1, Math.round(canvasSize.width * dpr));
    canvas.height = Math.max(1, Math.round(canvasSize.height * dpr));

    offscreenCacheRef.current = buildOffscreenTrackCache(
      model,
      canvasSize.width,
      canvasSize.height,
      dpr,
      isMobile,
    );
    renderImmediateAt(currentSecRef.current, false);
  }, [hasReplayStage, model, canvasSize.width, canvasSize.height, isMobile, renderImmediateAt]);

  // Redraw foreground canvas immediately when visual toggles change while paused (offscreen bitmap untouched!)
  useEffect(() => {
    if (!model || isPlaying) return;
    renderImmediateAt(currentSecRef.current, false);
  }, [model, isPlaying, followedDriver, showTags, prefersReducedMotion, renderImmediateAt]);

  // Pause cleanly if browser tab goes hidden
  useEffect(() => {
    if (!isPlaying) return;
    const onVisChange = () => {
      if (document.visibilityState === "hidden") {
        setIsPlaying(false);
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, [isPlaying]);

  // 60fps requestAnimationFrame Loop (Canvas @ 60fps, Timing Tower throttled ~5.8Hz)
  useEffect(() => {
    if (!isPlaying || !model) return;

    // Restart from lights-out if Play is clicked at checkered flag
    if (currentSecRef.current >= model.raceEndTime - 0.5) {
      currentSecRef.current = model.raceStartTime;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiCommitTs = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      if (!isScrubbingRef.current) {
        const nextSec = Math.min(
          model.raceEndTime,
          currentSecRef.current + dtSec * speedRef.current,
        );
        currentSecRef.current = nextSec;
      }

      const sample = sampleRaceStateAtTime(
        model,
        currentSecRef.current,
        prevRanksRef.current.size > 0 ? prevRanksRef.current : undefined,
      );
      latestSampleRef.current = sample;
      syncScrubberDom(sample);

      const canvas = canvasRef.current;
      const cache = offscreenCacheRef.current;
      if (canvas && cache) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          drawReplayFrame(ctx, cache, sample, {
            followedDriver: followedDriverRef.current,
            showTags: showTagsRef.current,
            isMobile: isMobileRef.current,
            prefersReducedMotion: prefersReducedMotionRef.current,
            nowMs: now,
          });
        }
      }

      const reachedEnd = currentSecRef.current >= model.raceEndTime;

      if (reachedEnd || now - lastUiCommitTs >= UI_SYNC_INTERVAL_MS) {
        lastUiCommitTs = now;
        const nextPrev = new Map<string, number>();
        for (const c of sample.cars) nextPrev.set(c.driverCode, c.rank);
        prevRanksRef.current = nextPrev;
        setUiSnapshot({ key: modelKey, state: sample });
      }

      if (reachedEnd) {
        setIsPlaying(false);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, model, modelKey, syncScrubberDom]);

  // Scrubber helpers
  const fracFromClientX = useCallback((clientX: number): number => {
    const el = scrubberTrackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const lookupLapForSec = useCallback(
    (sessionSec: number): number => {
      if (!model || model.lapMarkers.length === 0) return 1;
      let lap = 1;
      for (let i = 0; i < model.lapMarkers.length; i++) {
        if (model.lapMarkers[i].sessionSec <= sessionSec) {
          lap = model.lapMarkers[i].lap;
        } else {
          break;
        }
      }
      return lap;
    },
    [model],
  );

  const seekToFrac = useCallback(
    (frac: number) => {
      if (!model) return;
      const clamped = Math.max(0, Math.min(1, frac));
      const targetSec = model.raceStartTime + clamped * model.raceDurationSec;
      renderImmediateAt(targetSec, true);
    },
    [model, renderImmediateAt],
  );

  const handleScrubPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      isScrubbingRef.current = true;
      const frac = fracFromClientX(e.clientX);
      seekToFrac(frac);
      if (model) {
        const sec = model.raceStartTime + frac * model.raceDurationSec;
        setHoverPreview({
          frac,
          lap: lookupLapForSec(sec),
          clock: formatReplayRaceClock(sec - model.raceStartTime),
        });
      }
    },
    [fracFromClientX, seekToFrac, model, lookupLapForSec],
  );

  const handleScrubPointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!model) return;
      const frac = fracFromClientX(e.clientX);
      const sec = model.raceStartTime + frac * model.raceDurationSec;
      setHoverPreview({
        frac,
        lap: lookupLapForSec(sec),
        clock: formatReplayRaceClock(sec - model.raceStartTime),
      });
      if (isScrubbingRef.current) {
        seekToFrac(frac);
      }
    },
    [model, fracFromClientX, lookupLapForSec, seekToFrac],
  );

  const handleScrubPointerUp = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (isScrubbingRef.current) {
        isScrubbingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        syncLapToUrl();
      }
    },
    [syncLapToUrl],
  );

  const handleScrubKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (!model) return;
      const stepSec = e.shiftKey ? 60 : 12;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        renderImmediateAt(
          Math.min(model.raceEndTime, currentSecRef.current + stepSec),
          true,
        );
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        renderImmediateAt(
          Math.max(model.raceStartTime, currentSecRef.current - stepSec),
          true,
        );
      } else if (e.key === "Home") {
        e.preventDefault();
        renderImmediateAt(model.raceStartTime, true);
      } else if (e.key === "End") {
        e.preventDefault();
        renderImmediateAt(model.raceEndTime, true);
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    },
    [model, renderImmediateAt],
  );

  const handleScrubKeyUp = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (!isPlayingRef.current && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        syncLapToUrl();
      }
    },
    [syncLapToUrl],
  );

  // Click directly on a car dot in the 2D canvas to toggle Follow Driver
  const handleCanvasClick = useCallback((e: MouseEvent<HTMLCanvasElement>) => {
    const cache = offscreenCacheRef.current;
    const sample = latestSampleRef.current;
    const canvas = canvasRef.current;
    if (!cache || !sample || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    let bestCode: string | null = null;
    let bestDist = 20; // 20px hit radius
    for (const car of sample.cars) {
      if (car.retired && car.retiredForSec > 25) continue;
      const pt = projectNorm(cache.transform, car.x, car.y);
      const d = Math.hypot(pt.x - clickX, pt.y - clickY);
      if (d < bestDist) {
        bestDist = d;
        bestCode = car.driverCode;
      }
    }

    if (bestCode) {
      setFollowedDriver((prev) => (prev === bestCode ? null : bestCode));
    }
  }, []);

  const handleReset = useCallback(() => {
    if (!model) return;
    setIsPlaying(false);
    prevRanksRef.current = new Map();
    renderImmediateAt(model.raceStartTime, true);
    syncLapToUrl();
  }, [model, renderImmediateAt, syncLapToUrl]);

  const handleTogglePlay = useCallback(() => {
    if (!model) return;
    setIsPlaying((prev) => {
      if (!prev && currentSecRef.current >= model.raceEndTime - 0.5) {
        currentSecRef.current = model.raceStartTime;
      }
      return !prev;
    });
    if (isPlayingRef.current) syncLapToUrl(); // pausing
  }, [model, syncLapToUrl]);

  // Derived maps for Timing Tower rendering
  const carMap = useMemo(() => {
    const m = new Map<string, SampledCarState>();
    if (uiState) {
      for (const c of uiState.cars) m.set(c.driverCode, c);
    }
    return m;
  }, [uiState]);

  const activeOvertakerSet = useMemo(() => {
    const s = new Set<string>();
    if (uiState) {
      for (const ot of uiState.activeOvertakes) s.add(ot.overtaker);
    }
    return s;
  }, [uiState]);

  // ============================================================
  // Loading & Graceful Guards
  // ============================================================

  if (loading) {
    return (
      <Card className="overflow-hidden border-white/[0.08] bg-surface-raised">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-8" />
              <Skeleton className="h-8 w-40" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-7 w-24" />
              <Skeleton className="h-7 w-24" />
              <Skeleton className="h-7 w-24" />
            </div>
          </div>
          <Skeleton className="h-6 w-full rounded-full" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Skeleton className="h-[360px] rounded-xl lg:col-span-7 xl:col-span-8 lg:h-[540px]" />
            <Skeleton className="h-[460px] rounded-xl lg:col-span-5 xl:col-span-4 lg:h-[540px]" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!isRaceLike) {
    return (
      <Card className="border-white/[0.08] bg-surface-raised">
        <CardContent className="flex flex-col items-center justify-center gap-4 px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-surface-raised text-red-400">
            <Play className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display text-base font-semibold text-white">
              {t("rp.needRace.title", locale)}
            </h3>
            <p className="max-w-md text-xs leading-relaxed text-zinc-400">
              {t("rp.needRace.body", locale, { session: sessionTitle(activeSession, locale) })}
            </p>
          </div>
          {hasRaceSession && onJumpToRace && (
            <Button size="sm" onClick={onJumpToRace}>
              <Play className="h-3.5 w-3.5" />
              {t("rp.needRace.button", locale)}
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  if (!model || !uiState) {
    return (
      <Card className="border-white/[0.08] bg-surface-raised">
        <CardContent className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
          <AlertTriangle className="h-7 w-7 text-amber-400/80" />
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-white">
              {t("rp.unavailable.title", locale)}
            </h3>
            <p className="max-w-md text-xs text-zinc-400">
              {t("rp.unavailable.body", locale, { race: raceDetail.race.shortName, session: sessionTitle(activeSession, locale) })}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ============================================================
  // Active Console Render
  // ============================================================

  const statusMeta = formatTrackStatusMeta(uiState.trackStatus, locale);
  const followedMeta = followedDriver ? driverMap.get(followedDriver) ?? null : null;
  const followedCar = followedDriver ? carMap.get(followedDriver) ?? null : null;
  const runningCount = uiState.cars.reduce((n, c) => n + (c.retired ? 0 : 1), 0);
  const towerHeight = model.stableDriverCodes.length * TOWER_ROW_HEIGHT;
  const latestOvertake =
    uiState.activeOvertakes.length > 0
      ? uiState.activeOvertakes[uiState.activeOvertakes.length - 1]
      : null;

  return (
    <Card className="overflow-hidden border-white/[0.08] bg-surface-raised">
      {/* Top Race Director Control Bar */}
      <div className="border-b border-white/[0.08] bg-surface-sunken px-3.5 py-3 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Playback Controls + Speed Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={isPlaying ? "secondary" : "default"}
              onClick={handleTogglePlay}
              className="h-11 min-w-[84px] gap-1.5 font-semibold sm:h-8"
              aria-label={isPlaying ? t("rp.pauseAria", locale) : t("rp.playAria", locale)}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{isPlaying ? t("rp.pause", locale) : t("rp.play", locale)}</span>
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={handleReset}
              className="h-11 px-3 sm:h-8 sm:px-2.5"
              title={t("rp.resetTitle", locale)}
              aria-label={t("rp.resetAria", locale)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("rp.reset", locale)}</span>
            </Button>

            {/* Speed Selector Pills */}
            <div
              className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5"
              role="group"
              aria-label={t("rp.speedAria", locale)}
            >
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSpeed(opt)}
                  className={cn(
                    "min-h-10 min-w-10 cursor-pointer rounded-md px-2 py-1 font-mono text-xs font-semibold tabular-nums transition sm:min-h-0 sm:min-w-0",
                    speed === opt
                      ? "bg-[#1d2230] text-white ring-1 ring-white/15"
                      : "text-zinc-400 hover:text-zinc-200",
                  )}
                >
                  {opt}×
                </button>
              ))}
            </div>
          </div>

          {/* Live Race Status Readout (Lap, Clock, Track Flag) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-surface-raised px-2.5 py-1 font-mono text-xs tabular-nums">
              <span className="text-xs font-semibold tracking-wider text-zinc-500">
                LAP
              </span>
              <span className="font-bold text-white">{uiState.leaderLap}</span>
              <span className="text-zinc-500">/</span>
              <span className="text-zinc-400">{uiState.totalLaps}</span>
            </div>

            <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-raised px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-zinc-200">
              <span ref={liveClockRef}>
                {formatReplayRaceClock(uiState.elapsedSec)}
              </span>
            </div>

            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold tracking-wide",
                statusMeta.pill,
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  statusMeta.dot,
                  statusMeta.pulse && !prefersReducedMotion && "animate-pulse",
                )}
              />
              {isMobile ? statusMeta.short : statusMeta.label}
            </span>
          </div>

          {/* Right Utility Toggles: Show Tags + Followed Driver Spotlight Pill */}
          <div className="flex items-center gap-1.5">
            {followedDriver && followedCar && (
              <button
                type="button"
                onClick={() => setFollowedDriver(null)}
                title={t("rp.clearFollow", locale)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/25 bg-white/[0.1] px-2 py-1 text-xs font-medium text-white transition hover:bg-white/[0.16]"
              >
                <DriverAvatar
                  year={year}
                  code={followedDriver}
                  name={followedMeta?.fullName}
                  teamColor={followedCar.teamColor}
                  driverImagePath={followedMeta?.driverImagePath}
                  headshotUrl={followedMeta?.headshotUrl}
                  size="xs"
                />
                <span className="font-mono font-bold">{followedDriver}</span>
                <span className="font-mono text-xs tabular-nums text-zinc-300">
                  {followedCar.retired ? t("rp.out", locale) : `P${followedCar.rank + 1}`}
                </span>
                <X className="h-3 w-3 text-zinc-400" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowTags((v) => !v)}
              aria-pressed={showTags}
              className={cn(
                "inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition sm:h-8",
                showTags
                  ? "border-white/15 bg-[#171b26] text-zinc-100"
                  : "border-white/[0.08] bg-surface-sunken text-zinc-500 hover:text-zinc-300",
              )}
            >
              <Tag className="h-3 w-3" />
              {t("rp.tags", locale)}
            </button>
          </div>
        </div>

        {/* Full-Race Touch-Friendly Scrubber with SC / VSC / RED Bands */}
        <div className="mt-3 space-y-1">
          <div
            ref={scrubberTrackRef}
            role="slider"
            tabIndex={0}
            aria-label={t("rp.scrubber", locale)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(uiState.progressFrac * 100)}
            aria-valuetext={t("rp.scrubberValue", locale, { lap: uiState.leaderLap, total: uiState.totalLaps, clock: formatReplayRaceClock(uiState.elapsedSec) })}
            onPointerDown={handleScrubPointerDown}
            onPointerMove={handleScrubPointerMove}
            onPointerUp={handleScrubPointerUp}
            onPointerCancel={handleScrubPointerUp}
            onPointerLeave={() => {
              if (!isScrubbingRef.current) setHoverPreview(null);
            }}
            onKeyDown={handleScrubKeyDown}
            onKeyUp={handleScrubKeyUp}
            className="group relative flex h-11 w-full cursor-pointer touch-none items-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 focus-visible:rounded-md sm:h-8"
          >
            {/* Hover / Drag Floating Time Preview */}
            {hoverPreview && (
              <div
                className="pointer-events-none absolute -top-6 z-20 -translate-x-1/2 rounded border border-white/15 bg-surface-sunken/95 px-1.5 py-0.5 font-mono text-xs tabular-nums text-zinc-200 shadow-lg whitespace-nowrap"
                style={{
                  left: `${Math.max(7, Math.min(93, hoverPreview.frac * 100))}%`,
                }}
              >
                L{hoverPreview.lap} · {hoverPreview.clock}
              </div>
            )}

            {/* Track Rail */}
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.09] ring-1 ring-inset ring-white/[0.06]">
              {/* SC / VSC / Red Flag painted timeline bands */}
              {model.scBandsFraction.map((band, idx) => {
                const leftPct = band.startFrac * 100;
                const widthPct = Math.max(0.7, (band.endFrac - band.startFrac) * 100);
                return (
                  <div
                    key={`${band.status}-${idx}`}
                    title={t("rp.periodTitle", locale, { label: band.shortLabel === "RED" ? t("rp.red", locale) : band.shortLabel })}
                    className="pointer-events-none absolute inset-y-0 z-10"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor: band.color,
                      opacity: band.status === "5" ? 0.78 : 0.62,
                    }}
                  />
                );
              })}

              {/* Imperative 60fps progress fill */}
              <div
                ref={scrubberFillRef}
                className="pointer-events-none absolute inset-0 origin-left bg-gradient-to-r from-brand to-[#ff4d47]"
                style={{
                  transform: `scaleX(${uiState.progressFrac.toFixed(4)})`,
                  willChange: "transform",
                }}
              />
            </div>

            {/* Imperative 60fps Playhead Thumb */}
            <div
              ref={scrubberThumbRef}
              className="pointer-events-none absolute top-1/2 z-20 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand shadow-[0_0_10px_rgba(225,6,0,0.7)] transition-transform group-hover:scale-115"
              style={{
                left: `${(uiState.progressFrac * 100).toFixed(3)}%`,
              }}
            />
          </div>

          {/* Scrubber Legend & SC Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-zinc-500 tabular-nums">
            <div className="flex items-center gap-3">
              <span>{t("rp.lightsOut", locale)}</span>
              {model.scBandsFraction.length > 0 && (
                <div className="flex items-center gap-2">
                  {model.scBandsFraction.some((b) => b.status === "4") && (
                    <span className="inline-flex items-center gap-1 text-orange-300/90">
                      <span className="h-1.5 w-2.5 rounded-xs bg-orange-500" />
                      SC
                    </span>
                  )}
                  {model.scBandsFraction.some((b) => b.status === "6") && (
                    <span className="inline-flex items-center gap-1 text-amber-300/90">
                      <span className="h-1.5 w-2.5 rounded-xs bg-amber-500" />
                      <GlossaryTerm term="VSC" />
                    </span>
                  )}
                  {model.scBandsFraction.some((b) => b.status === "5") && (
                    <span className="inline-flex items-center gap-1 text-red-300/90">
                      <span className="h-1.5 w-2.5 rounded-xs bg-red-500" />
                      {t("rp.red", locale)}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!isMobile && (
                <span className="text-zinc-600">{t("rp.keys", locale)}</span>
              )}
              <span>{t("rp.finish", locale)} {formatReplayRaceClock(model.raceDurationSec)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Responsive Pit-Wall Split Workspace */}
      <div className="grid grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: 60fps HTML5 2D Circuit Canvas + Docked RCM / Overtake Ticker */}
        <div className="flex flex-col bg-surface-sunken lg:col-span-7 xl:col-span-8">
          {/* Circuit Header Micro-Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Flag className="h-3.5 w-3.5 shrink-0 text-red-400" />
              <span className="truncate font-semibold text-zinc-200">
                {model.track.circuitName ?? raceDetail.race.circuitName}
              </span>
              <Badge variant="mono" className="hidden py-0 text-xs sm:inline-flex">
                {model.track.usesTrackTime ? t("rp.timedClock", locale) : t("rp.timedDistance", locale)}
              </Badge>
            </div>
            <span className="shrink-0 font-mono text-xs text-zinc-500">
              {followedDriver
                ? t("rp.following", locale, { code: followedDriver })
                : t("rp.clickFollow", locale)}
            </span>
          </div>

          {/* 60fps HTML5 Canvas Stage */}
          <div
            ref={canvasWrapRef}
            className="relative h-[300px] w-full flex-1 sm:h-[380px] lg:min-h-[500px]"
          >
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              className="block h-full w-full cursor-pointer"
              aria-label={t("rp.mapAria", locale, { circuit: raceDetail.race.circuitName })}
            />

            {/* Subtle Corner Telemetry Legend Overlay */}
            <div className="pointer-events-none absolute right-2.5 bottom-2.5 flex items-center gap-2 rounded-md border border-white/[0.08] bg-surface-sunken/85 px-2 py-1 font-mono text-xs text-zinc-400 backdrop-blur-xs">
              {model.track.pitLane && (
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-0.5 w-3 border-t border-dashed border-slate-400" />
                  PIT
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full border border-emerald-400 bg-emerald-500/30" />
                {t("rp.pass", locale)}
              </span>
            </div>
          </div>

          {/* Synced Mini Race Control & Live Overtake Ticker */}
          <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-surface-sunken px-3.5 py-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <RadioTower className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              {uiState.latestRcm ? (
                <>
                  <span
                    className={cn(
                      "shrink-0 rounded border px-1.5 py-0.5 font-mono text-xs font-bold tracking-wide",
                      RCM_BADGE_CLASS[uiState.latestRcm.badgeType],
                    )}
                  >
                    {rcmBadge(uiState.latestRcm.badgeType, locale)}
                  </span>
                  {uiState.latestRcm.lap != null && uiState.latestRcm.lap > 0 && (
                    <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-500">
                      L{uiState.latestRcm.lap}
                    </span>
                  )}
                  <span className="truncate text-xs text-zinc-200" title={uiState.latestRcm.message}>
                    {uiState.latestRcm.message}
                  </span>
                </>
              ) : (
                <span className="truncate text-xs text-zinc-500">
                  {t("rp.rcIdle", locale)}
                </span>
              )}
            </div>

            {latestOvertake && (
              <div className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-200 tabular-nums">
                <Zap className="h-3 w-3 text-emerald-400" />
                <span>{latestOvertake.overtaker}</span>
                <span className="text-emerald-400">↗</span>
                <span className="text-zinc-300">{latestOvertake.overtaken}</span>
                {latestOvertake.lap != null && (
                  <span className="text-emerald-300/75">L{latestOvertake.lap}</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Broadcast GPU Timing Tower */}
        <div className="flex flex-col bg-surface-sunken lg:col-span-5 xl:col-span-4">
          {/* Timing Tower Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold tracking-wider text-zinc-300">
                {t("rp.liveOrder", locale)}
              </span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs tabular-nums text-zinc-400">
                {runningCount}/{model.drivers.length}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-500">
              <Crosshair className="h-3 w-3" />
              {t("rp.gapToLead", locale)}
            </span>
          </div>

          {/* Fixed-Height GPU translate3d Row Container */}
          <div className="overflow-x-hidden px-1.5 py-1.5">
            <div
              className="relative w-full"
              style={{ height: towerHeight }}
              role="list"
              aria-label={t("rp.towerAria", locale)}
            >
              {model.stableDriverCodes.map((code) => {
                const car = carMap.get(code);
                if (!car) return null;

                const meta = driverMap.get(code);
                const compStyle =
                  COMPOUND_COLORS[car.compound] ?? COMPOUND_COLORS.UNKNOWN;
                const gap = formatGapDisplay(car, locale);
                const isFollowed = followedDriver === code;
                const isOvertaking = activeOvertakerSet.has(code);
                const posNum = car.rank + 1;

                const posColorClass = car.retired
                  ? "text-red-400/75"
                  : posNum === 1
                    ? "text-amber-300"
                    : posNum === 2
                      ? "text-zinc-100"
                      : posNum === 3
                        ? "text-amber-500"
                        : "text-zinc-400";

                return (
                  <button
                    key={code}
                    type="button"
                    role="listitem"
                    onClick={() =>
                      setFollowedDriver((prev) => (prev === code ? null : code))
                    }
                    title={t(isFollowed ? "rp.rowTitleOff" : "rp.rowTitle", locale, { name: meta?.fullName ?? code, team: meta?.teamName ?? "" })}
                    className={cn(
                      "absolute inset-x-0 top-0 flex w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-left select-none",
                      "hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40",
                      isFollowed
                        ? "z-10 bg-white/[0.11] ring-1 ring-inset ring-white/30"
                        : isOvertaking
                          ? "bg-emerald-500/[0.16] ring-1 ring-inset ring-emerald-400/35"
                          : car.retired
                            ? "opacity-50"
                            : posNum % 2 === 0
                              ? "bg-white/[0.015]"
                              : "bg-transparent",
                    )}
                    style={{
                      height: TOWER_ROW_HEIGHT,
                      transform: `translate3d(0, ${car.rank * TOWER_ROW_HEIGHT}px, 0)`,
                      transition: prefersReducedMotion
                        ? "none"
                        : "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease",
                      willChange: "transform",
                    }}
                  >
                    {/* Live Rank P# */}
                    <span
                      className={cn(
                        "w-6 shrink-0 text-right font-mono text-xs font-bold tabular-nums",
                        posColorClass,
                      )}
                    >
                      {car.retired ? "—" : posNum}
                    </span>

                    {/* Team Color Stripe */}
                    <span
                      className="h-3.5 w-[3px] shrink-0 rounded-full"
                      style={{ backgroundColor: car.teamColor }}
                    />

                    {/* 3-Letter Driver Code + Overtake Flash Icon */}
                    <span className="flex w-11 shrink-0 items-center gap-1 font-mono text-xs font-bold tracking-tight text-zinc-100">
                      <span>{code}</span>
                      {isOvertaking && (
                        <span className="text-xs text-emerald-400">▲</span>
                      )}
                    </span>

                    {/* Pirelli Tyre Compound Badge + Tyre Age */}
                    <span className="inline-flex w-12 shrink-0 items-center gap-1">
                      <span
                        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold leading-none"
                        style={{
                          backgroundColor: compStyle.bg,
                          color: compStyle.text,
                        }}
                        title={compoundName(car.compound, locale)}
                      >
                        {compStyle.short}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-zinc-500">
                        {car.tyreLife != null ? Math.round(car.tyreLife) : "—"}
                      </span>
                    </span>

                    {/* Status Pill: PIT / OUT / FIN */}
                    <span className="flex min-w-[30px] shrink-0 items-center">
                      {car.retired ? (
                        <span className="rounded border border-red-500/35 bg-red-500/15 px-1 py-0 font-mono text-xs font-bold text-red-300">
                          {t("rp.out", locale)}
                        </span>
                      ) : car.inPit ? (
                        <span className="rounded border border-sky-400/40 bg-sky-500/20 px-1 py-0 font-mono text-xs font-bold text-sky-200">
                          PIT
                        </span>
                      ) : car.finished && !car.isLeader ? (
                        <span className="rounded border border-white/15 bg-white/[0.08] px-1 py-0 font-mono text-xs font-semibold text-zinc-300">
                          FIN
                        </span>
                      ) : null}
                    </span>

                    {/* Live Gap to Leader */}
                    <span
                      className={cn(
                        "ml-auto shrink-0 font-mono text-xs tabular-nums",
                        gap.tone === "leader"
                          ? "font-bold text-emerald-400"
                          : gap.tone === "attack"
                            ? "font-semibold text-amber-300"
                            : gap.tone === "out"
                              ? "text-red-400/70"
                              : gap.tone === "lapped"
                                ? "text-zinc-500"
                                : "text-zinc-300",
                      )}
                    >
                      {gap.text}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
