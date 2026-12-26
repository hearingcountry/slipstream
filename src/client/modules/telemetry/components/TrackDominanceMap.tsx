import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Compass, Flag, Pause, Play, Wind } from "@/components/ui/icons";
import type { TiCornersRaw } from "@shared/types";
import {
  resolveCanonicalCornerDistance,
  rotatePoint,
  sampleAlignedDriverAtDistance,
  sampleDriverAtTime,
  toFiniteNumber,
  type AlignedTelemetryBundle,
  type TrackDominanceResult,
} from "@/lib/telemetry-math";
import {
  useSlipstreamStore,
  type TelemetrySyncMode,
  type TrackColorMode,
} from "@/store/useSlipstreamStore";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, localizeTimeText } from "@/lib/utils";
import { DEFAULT_LOCALE, formatNumber, t, type Locale, type MessageKey } from "@/lib/i18n";

function formatReplayClock(sec: number, locale: Locale = DEFAULT_LOCALE): string {
  if (!Number.isFinite(sec) || sec <= 0) return localizeTimeText("0:00.0", locale);
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return localizeTimeText(`${mins}:${rem.toFixed(1).padStart(4, "0")}`, locale);
}

export interface TrackDominanceMapProps {
  aligned: AlignedTelemetryBundle | null;
  dominance: TrackDominanceResult | null;
  corners: TiCornersRaw | null;
  loading?: boolean;
  raceName?: string;
  circuitName?: string;
  sessionName?: string;
  showStraightModeZones: boolean;
  showCornerNumbers: boolean;
  headerSwitcher?: ReactNode;
}

interface SvgPoint {
  x: number;
  y: number;
}

interface ProjectedTrackVertex {
  x: number;
  y: number;
  distance: number;
  miniSectorIndex: number;
}

interface ColoredTrackSegment {
  key: string;
  dPath: string;
  color: string;
}

interface ProjectedCornerMarker {
  cornerNumber: number;
  label: string;
  distance: number;
  trackX: number;
  trackY: number;
  labelX: number;
  labelY: number;
}

interface ProjectedSectorSplit {
  label: string;
  x: number;
  y: number;
  nx: number;
  ny: number;
  labelX: number;
  labelY: number;
}

interface ProjectedStraightModeZone {
  zoneNumber: number;
  dPath: string;
  labelX: number;
  labelY: number;
}

interface ProjectedOvertakePoint {
  x: number;
  y: number;
  index: number;
}

interface TrackGeometry {
  viewWidth: number;
  viewHeight: number;
  rotationDeg: number;
  toSvg: (rawX: number, rawY: number) => SvgPoint;
  trackVertices: ProjectedTrackVertex[];
  fullTrackPath: string;
  pitLanePath: string | null;
  startFinish: {
    x: number;
    y: number;
    nx: number;
    ny: number;
    tx: number;
    ty: number;
  } | null;
  sectorSplits: ProjectedSectorSplit[];
  cornerMarkers: ProjectedCornerMarker[];
  straightModeZones: ProjectedStraightModeZone[];
  overtakeActivations: ProjectedOvertakePoint[];
  overtakeDetections: ProjectedOvertakePoint[];
  maxDistance: number;
  usesHighResCenterline: boolean;
}

const GEAR_COLORS: Record<number, string> = {
  1: "#ef4444",
  2: "#f97316",
  3: "#f59e0b",
  4: "#eab308",
  5: "#84cc16",
  6: "#22c55e",
  7: "#06b6d4",
  8: "#818cf8",
};

const PEDAL_COLORS = {
  brake: "#ef4444",
  coast: "#f59e0b",
  full: "#10b981",
} as const;

const TRACK_MODE_TABS: Array<{ id: TrackColorMode; label: MessageKey }> = [
  { id: "dominance", label: "lab.charts.map.dominance" },
  { id: "speed", label: "lab.charts.map.speed" },
  { id: "gear", label: "lab.charts.map.gear" },
  { id: "pedals", label: "lab.charts.map.pedals" },
];

const REPLAY_SPEEDS = [0.5, 1, 2] as const;

function speedToHexColor(kph: number): string {
  const stops: Array<{ kph: number; rgb: [number, number, number] }> = [
    { kph: 85, rgb: [59, 130, 246] },   // blue
    { kph: 150, rgb: [6, 182, 212] },   // cyan
    { kph: 215, rgb: [34, 197, 94] },   // emerald
    { kph: 275, rgb: [234, 179, 8] },   // yellow
    { kph: 330, rgb: [239, 68, 68] },   // red
  ];
  if (kph <= stops[0].kph) return "#3b82f6";
  const last = stops[stops.length - 1];
  if (kph >= last.kph) return "#ef4444";

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (kph >= a.kph && kph <= b.kph) {
      const frac = (kph - a.kph) / Math.max(b.kph - a.kph, 1);
      const r = Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * frac);
      const g = Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * frac);
      const bl = Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * frac);
      return `rgb(${r},${g},${bl})`;
    }
  }
  return "#22c55e";
}

function buildPolylinePath(pts: SvgPoint[], close = false): string {
  if (pts.length === 0) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  }
  if (close) d += " Z";
  return d;
}

function findNearestIndex(points: Array<{ x: number; y: number }>, targetX: number, targetY: number): number {
  let bestIdx = 0;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - targetX;
    const dy = points[i].y - targetY;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function extractValidPairs(xs?: number[], ys?: number[]): Array<{ x: number; y: number }> {
  if (!xs || !ys) return [];
  const len = Math.min(xs.length, ys.length);
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < len; i++) {
    const x = toFiniteNumber(xs[i]);
    const y = toFiniteNumber(ys[i]);
    if (x != null && y != null) {
      out.push({ x, y });
    }
  }
  return out;
}

function computeBounds(pts: Array<{ x: number; y: number }>) {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

// ============================================================================
// React.memo Static Track Layer (NEVER re-renders on 60fps hover / replay!)
// ============================================================================

interface StaticTrackLayerProps {
  geometry: TrackGeometry;
  coloredSegments: ColoredTrackSegment[];
  fallbackColor: string;
  showStraightModeZones: boolean;
  showCornerNumbers: boolean;
}

const StaticTrackLayer = memo(function StaticTrackLayer({
  geometry,
  coloredSegments,
  fallbackColor,
  showStraightModeZones,
  showCornerNumbers,
}: StaticTrackLayerProps) {
  return (
    <g>
      {/* Pit Lane dashed zinc trace */}
      {geometry.pitLanePath && (
        <path
          d={geometry.pitLanePath}
          fill="none"
          stroke="#52525b"
          strokeWidth={2.2}
          strokeDasharray="4 4"
          strokeLinecap="round"
          opacity={0.72}
        />
      )}

      {/* Base dark asphalt casing */}
      <path
        d={geometry.fullTrackPath}
        fill="none"
        stroke="#181c27"
        strokeWidth={12.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={geometry.fullTrackPath}
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth={13.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.42}
      />

      {/* 2026 Straight Mode Active Aero Zones (safe polyline segments only) */}
      {showStraightModeZones &&
        geometry.straightModeZones.map((zone) => (
          <g key={`sm-${zone.zoneNumber}-${zone.labelX.toFixed(0)}`}>
            <path
              d={zone.dPath}
              fill="none"
              stroke="#22D3EE"
              strokeWidth={13.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.14}
            />
            <path
              d={zone.dPath}
              fill="none"
              stroke="#22D3EE"
              strokeWidth={2}
              strokeDasharray="6 5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.85}
            />
          </g>
        ))}

      {/* Active Color-Mode Track Segments (Dominance / Speed / Gear / Pedals) */}
      {coloredSegments.length > 0 ? (
        coloredSegments.map((seg) => (
          <g key={seg.key}>
            <path
              d={seg.dPath}
              fill="none"
              stroke={seg.color}
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.2}
            />
            <path
              d={seg.dPath}
              fill="none"
              stroke={seg.color}
              strokeWidth={4.3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ))
      ) : (
        <path
          d={geometry.fullTrackPath}
          fill="none"
          stroke={fallbackColor}
          strokeWidth={4.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Official S1 / S2 Sector Split Markers */}
      {geometry.sectorSplits.map((split) => (
        <g key={`sec-${split.label}`}>
          <line
            x1={split.x - split.nx * 9}
            y1={split.y - split.ny * 9}
            x2={split.x + split.nx * 9}
            y2={split.y + split.ny * 9}
            stroke="#c084fc"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <rect
            x={split.labelX - 11}
            y={split.labelY - 7.5}
            width={22}
            height={15}
            rx={3.5}
            fill="#140b1f"
            stroke="#a855f7"
            strokeWidth={1}
            opacity={0.94}
          />
          <text
            x={split.labelX}
            y={split.labelY + 3.2}
            textAnchor="middle"
            fill="#e9d5ff"
            fontSize={8.5}
            fontWeight={700}
            fontFamily='"Chakra Petch", sans-serif'
          >
            {split.label}
          </text>
        </g>
      ))}

      {/* 2026 Straight Mode Badges & Overtake Markers */}
      {showStraightModeZones && (
        <g>
          {geometry.straightModeZones.map((zone) => (
            <g key={`sm-badge-${zone.zoneNumber}-${zone.labelX.toFixed(0)}`}>
              <rect
                x={zone.labelX - 14}
                y={zone.labelY - 8}
                width={28}
                height={16}
                rx={3.5}
                fill="#071921"
                stroke="#22D3EE"
                strokeWidth={1}
                opacity={0.94}
              />
              <text
                x={zone.labelX}
                y={zone.labelY + 3.2}
                textAnchor="middle"
                fill="#67E8F9"
                fontSize={8.5}
                fontWeight={700}
                fontFamily='"Chakra Petch", sans-serif'
              >
                SM{zone.zoneNumber}
              </text>
            </g>
          ))}

          {geometry.overtakeDetections.map((pt) => (
            <circle
              key={`ot-det-${pt.index}`}
              cx={pt.x}
              cy={pt.y}
              r={3.5}
              fill="#08090c"
              stroke="#38BDF8"
              strokeWidth={1.5}
            />
          ))}

          {geometry.overtakeActivations.map((pt) => (
            <g key={`ot-act-${pt.index}`} transform={`translate(${pt.x}, ${pt.y})`}>
              <polygon
                points="0,-6 6,0 0,6 -6,0"
                fill="#22D3EE"
                stroke="#08090c"
                strokeWidth={1.4}
              />
              <text
                x={8.5}
                y={3}
                fill="#67E8F9"
                fontSize={8}
                fontWeight={700}
                fontFamily='"Chakra Petch", sans-serif'
              >
                OT
              </text>
            </g>
          ))}
        </g>
      )}

      {/* Start / Finish Checkered Bar & Travel Direction Arrow */}
      {geometry.startFinish && (
        <g>
          <line
            x1={geometry.startFinish.x - geometry.startFinish.nx * 11}
            y1={geometry.startFinish.y - geometry.startFinish.ny * 11}
            x2={geometry.startFinish.x + geometry.startFinish.nx * 11}
            y2={geometry.startFinish.y + geometry.startFinish.ny * 11}
            stroke="#ffffff"
            strokeWidth={3.6}
            strokeLinecap="round"
          />
          <line
            x1={geometry.startFinish.x - geometry.startFinish.nx * 11}
            y1={geometry.startFinish.y - geometry.startFinish.ny * 11}
            x2={geometry.startFinish.x + geometry.startFinish.nx * 11}
            y2={geometry.startFinish.y + geometry.startFinish.ny * 11}
            stroke="#e10600"
            strokeWidth={3.6}
            strokeDasharray="3.5 3.5"
            strokeLinecap="butt"
          />
          <g
            transform={`translate(${geometry.startFinish.x + geometry.startFinish.tx * 16}, ${
              geometry.startFinish.y + geometry.startFinish.ty * 16
            }) rotate(${(Math.atan2(geometry.startFinish.ty, geometry.startFinish.tx) * 180) / Math.PI})`}
          >
            <polygon points="5,0 -3.5,-3.8 -1.5,0 -3.5,3.8" fill="#ffffff" opacity={0.92} />
          </g>
        </g>
      )}

      {/* Crisp Corner Number Badges (fontSize 9.5 in fitted viewBox) */}
      {showCornerNumbers &&
        geometry.cornerMarkers.map((corner) => (
          <g key={`corner-${corner.cornerNumber}-${Math.round(corner.distance)}`}>
            <line
              x1={corner.trackX}
              y1={corner.trackY}
              x2={corner.labelX}
              y2={corner.labelY}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={0.9}
            />
            <circle
              cx={corner.labelX}
              cy={corner.labelY}
              r={9.5}
              fill="#0b0d13"
              stroke="rgba(255,255,255,0.26)"
              strokeWidth={1}
            />
            <text
              x={corner.labelX}
              y={corner.labelY + 3.4}
              textAnchor="middle"
              fill="#e4e4e7"
              fontSize={corner.label.length > 3 ? 8 : 9.5}
              fontWeight={700}
              fontFamily='"Chakra Petch", sans-serif'
            >
              {corner.label.replace(/^T/, "")}
            </text>
          </g>
        ))}
    </g>
  );
});

// ============================================================================
// Zero-Render 60fps Car Cursor Layer (Imperative SVG Refs + Store Subscribe)
// ============================================================================

interface LiveCarCursorLayerProps {
  aligned: AlignedTelemetryBundle | null;
  geometry: TrackGeometry;
  syncMode: TelemetrySyncMode;
  showCornerNumbers: boolean;
}

const LiveCarCursorLayer = memo(function LiveCarCursorLayer({
  aligned,
  geometry,
  syncMode,
  showCornerNumbers,
}: LiveCarCursorLayerProps) {
  const layerGroupRef = useRef<SVGGElement | null>(null);
  const cursorRingRef = useRef<SVGGElement | null>(null);
  const nearCornerGroupRef = useRef<SVGGElement | null>(null);
  const nearCornerTextRef = useRef<SVGTextElement | null>(null);
  const lastNearCornerLabelRef = useRef<string>("");
  const carGroupRefs = useRef<Record<string, SVGGElement | null>>({});

  const drivers = aligned?.drivers ?? [];

  useEffect(() => {
    lastNearCornerLabelRef.current = "";

    const hideAll = () => {
      if (layerGroupRef.current) layerGroupRef.current.style.display = "none";
      if (cursorRingRef.current) cursorRingRef.current.style.display = "none";
      if (nearCornerGroupRef.current) nearCornerGroupRef.current.style.display = "none";
      for (const el of Object.values(carGroupRefs.current)) {
        if (el) el.style.display = "none";
      }
    };

    const updateCursor = (
      hoverDistance: number | null,
      activeSyncMode: TelemetrySyncMode,
    ) => {
      if (hoverDistance == null || !aligned || aligned.drivers.length === 0) {
        hideAll();
        return;
      }

      if (layerGroupRef.current) {
        layerGroupRef.current.style.display = "inline";
      }

      const clampedDist = Math.max(0, Math.min(aligned.maxDistance, hoverDistance));
      const refDriver = aligned.drivers[0];
      const refSample = sampleAlignedDriverAtDistance(refDriver, clampedDist);

      // Update reference track cursor ring + each driver's car marker imperatively by slotId
      for (let idx = 0; idx < aligned.drivers.length; idx++) {
        const drv = aligned.drivers[idx];
        const sample =
          idx === 0
            ? refSample
            : activeSyncMode === "time"
              ? sampleDriverAtTime(drv, refSample.time)
              : sampleAlignedDriverAtDistance(drv, clampedDist);

        const svgPos = geometry.toSvg(sample.x, sample.y);
        const isValidPos = Number.isFinite(svgPos.x) && Number.isFinite(svgPos.y);
        const carEl = carGroupRefs.current[drv.slotId];

        if (idx === 0 && cursorRingRef.current) {
          if (isValidPos) {
            cursorRingRef.current.setAttribute(
              "transform",
              `translate(${svgPos.x.toFixed(2)}, ${svgPos.y.toFixed(2)})`,
            );
            cursorRingRef.current.style.display = "inline";
          } else {
            cursorRingRef.current.style.display = "none";
          }
        }

        if (carEl) {
          if (isValidPos) {
            carEl.setAttribute(
              "transform",
              `translate(${svgPos.x.toFixed(2)}, ${svgPos.y.toFixed(2)})`,
            );
            carEl.style.display = "inline";
          } else {
            carEl.style.display = "none";
          }
        }
      }

      // Highlight nearest corner badge dynamically without touching StaticTrackLayer
      if (nearCornerGroupRef.current) {
        let nearCorner: ProjectedCornerMarker | null = null;
        if (showCornerNumbers) {
          let bestDiff = 85;
          for (let i = 0; i < geometry.cornerMarkers.length; i++) {
            const c = geometry.cornerMarkers[i];
            const diff = Math.abs(c.distance - clampedDist);
            if (diff < bestDiff) {
              bestDiff = diff;
              nearCorner = c;
            }
          }
        }

        if (nearCorner) {
          nearCornerGroupRef.current.setAttribute(
            "transform",
            `translate(${nearCorner.labelX.toFixed(2)}, ${nearCorner.labelY.toFixed(2)})`,
          );
          nearCornerGroupRef.current.style.display = "inline";
          if (
            nearCornerTextRef.current &&
            lastNearCornerLabelRef.current !== nearCorner.label
          ) {
            lastNearCornerLabelRef.current = nearCorner.label;
            nearCornerTextRef.current.textContent = nearCorner.label.replace(/^T/, "");
            nearCornerTextRef.current.setAttribute(
              "font-size",
              nearCorner.label.length > 3 ? "8" : "9.5",
            );
          }
        } else {
          nearCornerGroupRef.current.style.display = "none";
        }
      }
    };

    const initial = useSlipstreamStore.getState();
    updateCursor(initial.hoverDistance, syncMode);

    const unsubscribe = useSlipstreamStore.subscribe((state, prev) => {
      if (
        state.hoverDistance === prev.hoverDistance &&
        state.telemetrySyncMode === prev.telemetrySyncMode
      ) {
        return;
      }
      updateCursor(state.hoverDistance, state.telemetrySyncMode);
    });

    return unsubscribe;
  }, [aligned, geometry, syncMode, showCornerNumbers]);

  if (drivers.length === 0) {
    return null;
  }

  return (
    <g ref={layerGroupRef} className="pointer-events-none" style={{ display: "none" }}>
      {/* Nearest corner dynamic highlight badge */}
      {showCornerNumbers && (
        <g ref={nearCornerGroupRef} style={{ display: "none" }}>
          <circle
            cx={0}
            cy={0}
            r={10.5}
            fill="#e10600"
            stroke="#ffffff"
            strokeWidth={1.4}
          />
          <text
            ref={nearCornerTextRef}
            x={0}
            y={3.5}
            textAnchor="middle"
            fill="#ffffff"
            fontSize={9.5}
            fontWeight={700}
            fontFamily='"Chakra Petch", sans-serif'
          />
        </g>
      )}

      {/* Active track distance cursor ring (anchors REF car during Dist & Ghost Race Time sync) */}
      <g ref={cursorRingRef} style={{ display: "none" }}>
        <circle
          cx={0}
          cy={0}
          r={14}
          fill="none"
          stroke="rgba(255,255,255,0.34)"
          strokeWidth={1.1}
          strokeDasharray="3 3"
        />
      </g>

      {/* Fixed per-driver <g> nodes rendered in reverse order so Driver 1 (REF) always stays crisp on top */}
      {[...drivers].reverse().map((drv, revIdx) => {
        const idx = drivers.length - 1 - revIdx;
        const tagOffsetY = idx === 0 ? -15 : idx === 1 ? 21 : -30;
        const tagWidth = Math.max(32, Math.round(drv.displayCode.length * 5.8 + 10));
        return (
          <g
            key={`car-dot-${drv.slotId}`}
            ref={(el) => {
              if (el) {
                carGroupRefs.current[drv.slotId] = el;
              } else {
                delete carGroupRefs.current[drv.slotId];
              }
            }}
            style={{ display: "none" }}
          >
            <circle cx={0} cy={0} r={10.5} fill={drv.traceColor} opacity={0.22} />
            <circle cx={0} cy={0} r={7.5} fill={drv.traceColor} opacity={0.35} />
            <circle
              cx={0}
              cy={0}
              r={5.4}
              fill={drv.traceColor}
              stroke="#ffffff"
              strokeWidth={1.9}
            />
            <g transform={`translate(0, ${tagOffsetY})`}>
              <rect
                x={-tagWidth / 2}
                y={-7.5}
                width={tagWidth}
                height={14}
                rx={3.5}
                fill="#08090c"
                stroke={drv.traceColor}
                strokeWidth={1.1}
                opacity={0.94}
              />
              <text
                x={0}
                y={2.7}
                textAnchor="middle"
                fill="#f4f4f6"
                fontSize={8.2}
                fontWeight={700}
                fontFamily='"Chakra Petch", sans-serif'
              >
                {drv.displayCode}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
});

// ============================================================================
// Main TrackDominanceMap Component
// ============================================================================

export function TrackDominanceMap({
  aligned,
  dominance,
  corners,
  loading = false,
  raceName,
  circuitName,
  sessionName,
  showStraightModeZones,
  showCornerNumbers,
  headerSwitcher,
}: TrackDominanceMapProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pointerRafRef = useRef<number>(0);
  const pendingPointerDistRef = useRef<number | null>(null);
  const isSvgDraggingRef = useRef(false);
  const isScrubbingBarRef = useRef(false);

  // Ghost Car Lap Replay state
  const [isPlaying, setIsPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<number>(1);
  const replayElapsedRef = useRef<number>(0);
  const replayTimerLabelRef = useRef<HTMLSpanElement | null>(null);
  const replayBarFillRef = useRef<HTMLDivElement | null>(null);

  const trackColorMode = useSlipstreamStore((s) => s.trackColorMode);
  const setTrackColorMode = useSlipstreamStore((s) => s.setTrackColorMode);
  const telemetrySyncMode = useSlipstreamStore((s) => s.telemetrySyncMode);
  const setTelemetrySyncMode = useSlipstreamStore((s) => s.setTelemetrySyncMode);
  const setHoverDistance = useSlipstreamStore((s) => s.setHoverDistance);

  const refDriver = aligned?.drivers[0] ?? null;
  const lapDurationSec = useMemo(() => {
    if (!refDriver || refDriver.time.length === 0) return 0;
    return refDriver.time[refDriver.time.length - 1] ?? 0;
  }, [refDriver]);

  // Stop replay cleanly when round/circuit/drivers/lap/session change
  const replayResetKey = `${raceName ?? ""}:${sessionName ?? ""}:${Math.round(aligned?.maxDistance ?? 0)}:${aligned?.drivers.map((d) => `${d.slotId}-${d.lapNumber}`).join("|") ?? ""}`;
  useEffect(() => {
    setIsPlaying(false);
    replayElapsedRef.current = 0;
  }, [replayResetKey]);

  // 60fps requestAnimationFrame Ghost Car Lap Replay loop
  useEffect(() => {
    if (!isPlaying || !refDriver || lapDurationSec <= 1) return;

    // Start from current hoverDistance's elapsed time if user scrubbed mid-lap
    const currentHover = useSlipstreamStore.getState().hoverDistance;
    if (currentHover != null && currentHover > 10 && currentHover < (aligned?.maxDistance ?? 0) - 20) {
      replayElapsedRef.current = sampleAlignedDriverAtDistance(refDriver, currentHover).time;
    } else if (replayElapsedRef.current >= lapDurationSec - 0.1) {
      replayElapsedRef.current = 0;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      let nextT = replayElapsedRef.current + dtSec * replaySpeed;
      if (nextT >= lapDurationSec) {
        nextT = nextT % lapDurationSec;
      }
      replayElapsedRef.current = nextT;

      const d1Pt = sampleDriverAtTime(refDriver, nextT);
      setHoverDistance(Math.round(d1Pt.distance));
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, replaySpeed, refDriver, lapDurationSec, aligned?.maxDistance, setHoverDistance]);

  // Imperatively sync replay progress bar & elapsed time readout via store subscribe (zero 60Hz re-renders)
  useEffect(() => {
    const updateProgressDom = (dist: number | null) => {
      if (!refDriver || lapDurationSec <= 0) return;
      const ratio =
        dist != null && aligned && aligned.maxDistance > 0
          ? Math.max(0, Math.min(1, dist / aligned.maxDistance))
          : 0;
      if (replayBarFillRef.current) {
        replayBarFillRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      if (replayTimerLabelRef.current) {
        if (dist == null) {
          replayTimerLabelRef.current.textContent = `${formatReplayClock(0, locale)} / ${formatReplayClock(lapDurationSec, locale)}`;
        } else {
          const sampleT = sampleAlignedDriverAtDistance(refDriver, dist).time;
          replayTimerLabelRef.current.textContent = `${formatReplayClock(sampleT, locale)} / ${formatReplayClock(lapDurationSec, locale)}`;
        }
      }
    };

    updateProgressDom(useSlipstreamStore.getState().hoverDistance);
    const unsubscribe = useSlipstreamStore.subscribe((state, prev) => {
      if (state.hoverDistance === prev.hoverDistance) return;
      updateProgressDom(state.hoverDistance);
    });
    return unsubscribe;
  }, [refDriver, lapDurationSec, aligned, locale]);

  // Compute tightly fitted auto-aspect SVG circuit geometry
  const geometry = useMemo<TrackGeometry | null>(() => {
    const rawCenterline = extractValidPairs(corners?.TrackX, corners?.TrackY);
    const refTelPoints: Array<{ x: number; y: number }> = [];
    if (refDriver) {
      for (let i = 0; i < refDriver.x.length; i++) {
        if (Number.isFinite(refDriver.x[i]) && Number.isFinite(refDriver.y[i])) {
          refTelPoints.push({ x: refDriver.x[i], y: refDriver.y[i] });
        }
      }
    }

    let usesHighResCenterline = rawCenterline.length >= 20;
    if (usesHighResCenterline && refTelPoints.length >= 20) {
      const tb = computeBounds(rawCenterline);
      const rb = computeBounds(refTelPoints);
      const tSpan = Math.max(tb.maxX - tb.minX, tb.maxY - tb.minY, 1);
      const rSpan = Math.max(rb.maxX - rb.minX, rb.maxY - rb.minY, 1);
      const ratio = tSpan / rSpan;
      if (ratio < 0.5 || ratio > 2.0) {
        usesHighResCenterline = false;
      }
    }

    const basePoints = usesHighResCenterline ? rawCenterline : refTelPoints;
    if (basePoints.length < 5) return null;

    const rotationDeg = toFiniteNumber(corners?.Rotation) ?? 0;
    const maxDistance = aligned?.maxDistance ?? 5000;
    const miniSectorCount = dominance?.miniSectorCount ?? 24;

    // Orient centerline so index 0 aligns with Start/Finish and direction matches racing direction
    let orderedRaw = basePoints.slice();
    if (usesHighResCenterline && refTelPoints.length >= 20) {
      const startIdx = findNearestIndex(orderedRaw, refTelPoints[0].x, refTelPoints[0].y);
      orderedRaw = [...orderedRaw.slice(startIdx), ...orderedRaw.slice(0, startIdx)];

      const checkA = Math.min(refTelPoints.length - 1, Math.floor(refTelPoints.length * 0.08));
      const checkB = Math.min(refTelPoints.length - 1, Math.floor(refTelPoints.length * 0.18));
      const idxA = Math.min(orderedRaw.length - 1, Math.floor(orderedRaw.length * 0.08));
      const idxB = Math.min(orderedRaw.length - 1, Math.floor(orderedRaw.length * 0.18));
      const revIdxA = Math.max(0, orderedRaw.length - 1 - idxA);
      const revIdxB = Math.max(0, orderedRaw.length - 1 - idxB);

      const fwdErr =
        Math.hypot(orderedRaw[idxA].x - refTelPoints[checkA].x, orderedRaw[idxA].y - refTelPoints[checkA].y) +
        Math.hypot(orderedRaw[idxB].x - refTelPoints[checkB].x, orderedRaw[idxB].y - refTelPoints[checkB].y);
      const revErr =
        Math.hypot(orderedRaw[revIdxA].x - refTelPoints[checkA].x, orderedRaw[revIdxA].y - refTelPoints[checkA].y) +
        Math.hypot(orderedRaw[revIdxB].x - refTelPoints[checkB].x, orderedRaw[revIdxB].y - refTelPoints[checkB].y);

      if (revErr < fwdErr) {
        const firstPt = orderedRaw[0];
        orderedRaw = [firstPt, ...orderedRaw.slice(1).reverse()];
      }
    }

    // Rotate into upright broadcast orientation & fit auto-aspect viewBox tightly!
    const rotatedTrack = orderedRaw.map((p) => rotatePoint(p.x, p.y, rotationDeg));
    const bounds = computeBounds(rotatedTrack);
    const spanX = Math.max(bounds.maxX - bounds.minX, 1);
    const spanY = Math.max(bounds.maxY - bounds.minY, 1);

    const INNER_MAX = 470;
    const PAD = 38;
    const scale = INNER_MAX / Math.max(spanX, spanY);
    const contentW = spanX * scale;
    const contentH = spanY * scale;
    const viewW = Math.max(280, Math.round(contentW + PAD * 2));
    const viewH = Math.max(220, Math.round(contentH + PAD * 2));
    const offsetX = (viewW - contentW) / 2;
    const offsetY = (viewH - contentH) / 2;

    const toSvg = (rawX: number, rawY: number): SvgPoint => {
      const rot = rotatePoint(rawX, rawY, rotationDeg);
      return {
        x: offsetX + (rot.x - bounds.minX) * scale,
        y: viewH - (offsetY + (rot.y - bounds.minY) * scale),
      };
    };

    const cumLen = new Array<number>(orderedRaw.length).fill(0);
    for (let i = 1; i < orderedRaw.length; i++) {
      cumLen[i] =
        cumLen[i - 1] +
        Math.hypot(orderedRaw[i].x - orderedRaw[i - 1].x, orderedRaw[i].y - orderedRaw[i - 1].y);
    }
    const closingSeg = Math.hypot(
      orderedRaw[0].x - orderedRaw[orderedRaw.length - 1].x,
      orderedRaw[0].y - orderedRaw[orderedRaw.length - 1].y,
    );
    const totalArc = Math.max(cumLen[orderedRaw.length - 1] + (usesHighResCenterline ? closingSeg : 0), 1);

    const trackVertices: ProjectedTrackVertex[] = orderedRaw.map((rawPt, idx) => {
      const svgPt = toSvg(rawPt.x, rawPt.y);
      const distance =
        !usesHighResCenterline && refDriver && idx < refDriver.distances.length
          ? refDriver.distances[idx]
          : (cumLen[idx] / totalArc) * maxDistance;
      const msIdx = Math.min(
        miniSectorCount - 1,
        Math.max(0, Math.floor((distance / Math.max(maxDistance, 1)) * miniSectorCount)),
      );
      return {
        x: svgPt.x,
        y: svgPt.y,
        distance,
        miniSectorIndex: msIdx,
      };
    });

    const fullTrackPath = buildPolylinePath(trackVertices, usesHighResCenterline);

    const rawPitLane = extractValidPairs(corners?.PitLaneX, corners?.PitLaneY);
    const pitLanePath =
      rawPitLane.length >= 2
        ? buildPolylinePath(
            rawPitLane.map((p) => toSvg(p.x, p.y)),
            false,
          )
        : null;

    let startFinish: TrackGeometry["startFinish"] = null;
    if (trackVertices.length >= 3) {
      const p0 = trackVertices[0];
      const pNext = trackVertices[Math.min(3, trackVertices.length - 1)];
      const dx = pNext.x - p0.x;
      const dy = pNext.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      const tx = dx / len;
      const ty = dy / len;
      startFinish = { x: p0.x, y: p0.y, tx, ty, nx: -ty, ny: tx };
    }

    let centroidX = 0;
    let centroidY = 0;
    for (const v of trackVertices) {
      centroidX += v.x;
      centroidY += v.y;
    }
    centroidX /= trackVertices.length;
    centroidY /= trackVertices.length;

    // Official S1 / S2 Sector Split Markers from corners.SectorX / SectorY
    const sectorSplits: ProjectedSectorSplit[] = [];
    const rawSectors = extractValidPairs(corners?.SectorX, corners?.SectorY);
    if (rawSectors.length > 0 && trackVertices.length >= 10) {
      const snappedSectors: Array<{ idx: number; dist: number; svg: SvgPoint }> = [];
      for (const pt of rawSectors) {
        const svgPt = toSvg(pt.x, pt.y);
        const nearIdx = findNearestIndex(trackVertices, svgPt.x, svgPt.y);
        const v = trackVertices[nearIdx];
        const snapDist = Math.hypot(v.x - svgPt.x, v.y - svgPt.y);
        if (snapDist > 36) continue;
        // Skip Start/Finish line duplicates
        if (v.distance < maxDistance * 0.06 || v.distance > maxDistance * 0.94) continue;
        snappedSectors.push({ idx: nearIdx, dist: v.distance, svg: { x: v.x, y: v.y } });
      }
      snappedSectors.sort((a, b) => a.dist - b.dist);

      snappedSectors.slice(0, 2).forEach((sec, sIdx) => {
        const prevIdx = (sec.idx - 2 + trackVertices.length) % trackVertices.length;
        const nextIdx = (sec.idx + 2) % trackVertices.length;
        const tx = trackVertices[nextIdx].x - trackVertices[prevIdx].x;
        const ty = trackVertices[nextIdx].y - trackVertices[prevIdx].y;
        const tLen = Math.hypot(tx, ty) || 1;
        let nx = -ty / tLen;
        let ny = tx / tLen;
        // Place sector pill inward so it stays clear of outward corner numbers
        if (nx * (centroidX - sec.svg.x) + ny * (centroidY - sec.svg.y) < 0) {
          nx = -nx;
          ny = -ny;
        }
        sectorSplits.push({
          label: `S${sIdx + 1}`,
          x: sec.svg.x,
          y: sec.svg.y,
          nx,
          ny,
          labelX: Math.max(18, Math.min(viewW - 18, sec.svg.x + nx * 18)),
          labelY: Math.max(14, Math.min(viewH - 14, sec.svg.y + ny * 18)),
        });
      });
    }

    // Corner markers with outward normal offset + anti-overlap repulsion
    const cornerMarkers: ProjectedCornerMarker[] = [];
    if (corners?.CornerNumber && corners?.X && corners?.Y) {
      const cLen = Math.min(corners.CornerNumber.length, corners.X.length, corners.Y.length);
      for (let i = 0; i < cLen; i++) {
        const cNum = toFiniteNumber(corners.CornerNumber[i]);
        const cx = toFiniteNumber(corners.X[i]);
        const cy = toFiniteNumber(corners.Y[i]);
        if (cNum == null || cx == null || cy == null) continue;

        const svgPt = toSvg(cx, cy);
        const nearIdx = findNearestIndex(trackVertices, svgPt.x, svgPt.y);
        const prevIdx = (nearIdx - 2 + trackVertices.length) % trackVertices.length;
        const nextIdx = (nearIdx + 2) % trackVertices.length;
        const tx = trackVertices[nextIdx].x - trackVertices[prevIdx].x;
        const ty = trackVertices[nextIdx].y - trackVertices[prevIdx].y;
        const tLen = Math.hypot(tx, ty) || 1;
        let nx = -ty / tLen;
        let ny = tx / tLen;

        if (nx * (svgPt.x - centroidX) + ny * (svgPt.y - centroidY) < 0) {
          nx = -nx;
          ny = -ny;
        }

        const letterRaw = corners.CornerLetter?.[i];
        const letter =
          letterRaw && String(letterRaw).trim() !== "" && String(letterRaw).trim() !== "None"
            ? String(letterRaw).trim()
            : "";
        const labelRaw = corners.CornerLabel?.[i];
        let label = `${Math.round(cNum)}${letter}`;
        if (labelRaw && String(labelRaw).trim() !== "" && String(labelRaw).trim() !== "None") {
          label = String(labelRaw).trim().replace(/^T/i, "");
        }

        const cDist =
          resolveCanonicalCornerDistance(corners, i, maxDistance) ??
          trackVertices[nearIdx].distance;
        const offsetDist = 21;

        cornerMarkers.push({
          cornerNumber: Math.round(cNum),
          label: `T${label}`,
          distance: cDist,
          trackX: svgPt.x,
          trackY: svgPt.y,
          labelX: Math.max(14, Math.min(viewW - 14, svgPt.x + nx * offsetDist)),
          labelY: Math.max(14, Math.min(viewH - 14, svgPt.y + ny * offsetDist)),
        });
      }

      for (let iter = 0; iter < 6; iter++) {
        for (let a = 0; a < cornerMarkers.length; a++) {
          for (let b = a + 1; b < cornerMarkers.length; b++) {
            const dx = cornerMarkers[b].labelX - cornerMarkers[a].labelX;
            const dy = cornerMarkers[b].labelY - cornerMarkers[a].labelY;
            const dist = Math.hypot(dx, dy);
            const minSep = 22;
            if (dist < minSep && dist > 0.01) {
              const push = (minSep - dist) * 0.5;
              const ux = dx / dist;
              const uy = dy / dist;
              cornerMarkers[a].labelX = Math.max(14, Math.min(viewW - 14, cornerMarkers[a].labelX - ux * push));
              cornerMarkers[a].labelY = Math.max(14, Math.min(viewH - 14, cornerMarkers[a].labelY - uy * push));
              cornerMarkers[b].labelX = Math.max(14, Math.min(viewW - 14, cornerMarkers[b].labelX + ux * push));
              cornerMarkers[b].labelY = Math.max(14, Math.min(viewH - 14, cornerMarkers[b].labelY + uy * push));
            }
          }
        }
      }
    }

    // Safe 2026 Straight Mode Zones mapping (NEVER draws chord-line shortcuts across corners!)
    const straightModeZones: ProjectedStraightModeZone[] = [];
    if (
      corners?.StraightModeStartX &&
      corners?.StraightModeStartY &&
      corners?.StraightModeEndX &&
      corners?.StraightModeEndY
    ) {
      const zCount = Math.min(
        corners.StraightModeStartX.length,
        corners.StraightModeStartY.length,
        corners.StraightModeEndX.length,
        corners.StraightModeEndY.length,
      );
      const nVerts = trackVertices.length;
      for (let z = 0; z < zCount; z++) {
        const sx = toFiniteNumber(corners.StraightModeStartX[z]);
        const sy = toFiniteNumber(corners.StraightModeStartY[z]);
        const ex = toFiniteNumber(corners.StraightModeEndX[z]);
        const ey = toFiniteNumber(corners.StraightModeEndY[z]);
        if (sx == null || sy == null || ex == null || ey == null) continue;

        const startSvg = toSvg(sx, sy);
        const endSvg = toSvg(ex, ey);
        const startIdx = findNearestIndex(trackVertices, startSvg.x, startSvg.y);
        const endIdx = findNearestIndex(trackVertices, endSvg.x, endSvg.y);

        // Reject zones whose endpoints don't sit on the track centerline
        const startErr = Math.hypot(
          trackVertices[startIdx].x - startSvg.x,
          trackVertices[startIdx].y - startSvg.y,
        );
        const endErr = Math.hypot(
          trackVertices[endIdx].x - endSvg.x,
          trackVertices[endIdx].y - endSvg.y,
        );
        if (startErr > 36 || endErr > 36) continue;

        const fwdSteps = (endIdx - startIdx + nVerts) % nVerts;
        // Skip degenerate or over-long zones instead of drawing chord-line shortcuts
        if (fwdSteps < 2 || fwdSteps > nVerts * 0.45) continue;

        const zonePts: SvgPoint[] = [];
        let hasJump = false;
        for (let step = 0; step <= fwdSteps; step++) {
          const v = trackVertices[(startIdx + step) % nVerts];
          if (zonePts.length > 0) {
            const prev = zonePts[zonePts.length - 1];
            if (Math.hypot(v.x - prev.x, v.y - prev.y) > 48) {
              hasJump = true;
              break;
            }
          }
          zonePts.push({ x: v.x, y: v.y });
        }
        if (hasJump || zonePts.length < 2) continue;

        const midIdx = Math.floor(zonePts.length / 2);
        const midPt = zonePts[midIdx];
        const pPrev = zonePts[Math.max(0, midIdx - 1)];
        const pNext = zonePts[Math.min(zonePts.length - 1, midIdx + 1)];
        const dx = pNext.x - pPrev.x;
        const dy = pNext.y - pPrev.y;
        const len = Math.hypot(dx, dy) || 1;
        let nx = -dy / len;
        let ny = dx / len;
        if (nx * (centroidX - midPt.x) + ny * (centroidY - midPt.y) < 0) {
          nx = -nx;
          ny = -ny;
        }

        const zoneNum = toFiniteNumber(corners.StraightModeZoneNumber?.[z]) ?? z + 1;
        straightModeZones.push({
          zoneNumber: Math.round(zoneNum),
          dPath: buildPolylinePath(zonePts, false),
          labelX: Math.max(20, Math.min(viewW - 20, midPt.x + nx * 16)),
          labelY: Math.max(14, Math.min(viewH - 14, midPt.y + ny * 16)),
        });
      }
    }

    const overtakeActivations = extractValidPairs(
      corners?.OvertakeActivationX,
      corners?.OvertakeActivationY,
    ).map((pt, index) => ({ ...toSvg(pt.x, pt.y), index }));

    const overtakeDetections = extractValidPairs(
      corners?.OvertakeDetectionX,
      corners?.OvertakeDetectionY,
    ).map((pt, index) => ({ ...toSvg(pt.x, pt.y), index }));

    return {
      viewWidth: viewW,
      viewHeight: viewH,
      rotationDeg,
      toSvg,
      trackVertices,
      fullTrackPath,
      pitLanePath,
      startFinish,
      sectorSplits,
      cornerMarkers,
      straightModeZones,
      overtakeActivations,
      overtakeDetections,
      maxDistance,
      usesHighResCenterline,
    };
  }, [aligned, dominance?.miniSectorCount, corners, refDriver]);

  // Compute colored track segments for the active TrackColorMode (Dominance / Speed / Gear / Pedals)
  const coloredSegments = useMemo<ColoredTrackSegment[]>(() => {
    if (!geometry || geometry.trackVertices.length < 2) return [];
    const verts = geometry.trackVertices;

    if (trackColorMode === "dominance" && dominance && dominance.miniSectors.length > 0) {
      const segs: ColoredTrackSegment[] = [];
      for (let s = 0; s < dominance.miniSectors.length; s++) {
        const ms = dominance.miniSectors[s];
        const segPts: SvgPoint[] = [];
        for (let i = 0; i < verts.length; i++) {
          if (verts[i].miniSectorIndex === s) {
            if (segPts.length === 0 && i > 0) {
              segPts.push({ x: verts[i - 1].x, y: verts[i - 1].y });
            }
            segPts.push({ x: verts[i].x, y: verts[i].y });
          }
        }
        if (s === dominance.miniSectors.length - 1 && geometry.usesHighResCenterline && verts.length > 1) {
          segPts.push({ x: verts[0].x, y: verts[0].y });
        }
        if (segPts.length >= 2) {
          segs.push({
            key: `dom-${s}`,
            dPath: buildPolylinePath(segPts, false),
            color: ms.winnerColor,
          });
        }
      }
      return segs;
    }

    if (!refDriver) return [];

    // Helper: group consecutive centerline vertices by discrete bucket/color
    const buildGroupedSegments = (getColor: (v: ProjectedTrackVertex) => string): ColoredTrackSegment[] => {
      const segs: ColoredTrackSegment[] = [];
      let curColor = getColor(verts[0]);
      let curPts: SvgPoint[] = [{ x: verts[0].x, y: verts[0].y }];

      for (let i = 1; i < verts.length; i++) {
        const nextColor = getColor(verts[i]);
        const pt = { x: verts[i].x, y: verts[i].y };
        if (nextColor === curColor) {
          curPts.push(pt);
        } else {
          curPts.push(pt);
          if (curPts.length >= 2) {
            segs.push({
              key: `${trackColorMode}-${segs.length}`,
              dPath: buildPolylinePath(curPts, false),
              color: curColor,
            });
          }
          curColor = nextColor;
          curPts = [pt];
        }
      }
      if (geometry.usesHighResCenterline && verts.length > 1) {
        curPts.push({ x: verts[0].x, y: verts[0].y });
      }
      if (curPts.length >= 2) {
        segs.push({
          key: `${trackColorMode}-${segs.length}`,
          dPath: buildPolylinePath(curPts, false),
          color: curColor,
        });
      }
      return segs;
    };

    if (trackColorMode === "speed") {
      // Quantize speed to 15 km/h steps for smooth gradient with compact SVG path count
      return buildGroupedSegments((v) => {
        const s = sampleAlignedDriverAtDistance(refDriver, v.distance);
        const bucket = Math.round(s.speed / 15) * 15;
        return speedToHexColor(bucket);
      });
    }

    if (trackColorMode === "gear") {
      return buildGroupedSegments((v) => {
        const s = sampleAlignedDriverAtDistance(refDriver, v.distance);
        return GEAR_COLORS[s.gear] ?? "#71717a";
      });
    }

    // pedals (Brake Red / Coast Amber / Full Throttle Emerald for Driver 1)
    return buildGroupedSegments((v) => {
      const s = sampleAlignedDriverAtDistance(refDriver, v.distance);
      if (s.brake > 0) return PEDAL_COLORS.brake;
      if (s.throttle >= 90) return PEDAL_COLORS.full;
      return PEDAL_COLORS.coast;
    });
  }, [geometry, dominance, trackColorMode, refDriver]);

  const findNearestTrackDistance = useCallback(
    (e: PointerEvent<SVGSVGElement>): number | null => {
      const svg = svgRef.current;
      if (!svg || !geometry || geometry.trackVertices.length === 0) return null;

      const ctm = svg.getScreenCTM();
      if (!ctm) return null;

      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const svgCoords = pt.matrixTransform(ctm.inverse());

      const hitRadius = e.pointerType === "touch" ? 56 : 44;
      let bestIdx = -1;
      let bestDistSq = hitRadius * hitRadius;
      for (let i = 0; i < geometry.trackVertices.length; i++) {
        const v = geometry.trackVertices[i];
        const dx = v.x - svgCoords.x;
        const dy = v.y - svgCoords.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }

      return bestIdx >= 0 ? Math.round(geometry.trackVertices[bestIdx].distance) : null;
    },
    [geometry],
  );

  const handleSvgPointerDown = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const dist = findNearestTrackDistance(e);
      if (dist == null) return;

      // Pause auto-replay if user takes manual scrub control
      if (isPlaying) setIsPlaying(false);
      isSvgDraggingRef.current = true;

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture unsupported
      }

      if (pointerRafRef.current) {
        cancelAnimationFrame(pointerRafRef.current);
        pointerRafRef.current = 0;
      }
      pendingPointerDistRef.current = null;
      setHoverDistance(dist);
    },
    [findNearestTrackDistance, isPlaying, setHoverDistance],
  );

  const handleSvgPointerMove = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      if (e.pointerType !== "mouse" && !isSvgDraggingRef.current) return;

      const dist = findNearestTrackDistance(e);
      if (dist == null) return;

      // Pause auto-replay if user takes manual scrub control
      if (isPlaying) setIsPlaying(false);

      pendingPointerDistRef.current = dist;
      if (!pointerRafRef.current) {
        pointerRafRef.current = requestAnimationFrame(() => {
          pointerRafRef.current = 0;
          if (pendingPointerDistRef.current != null) {
            setHoverDistance(pendingPointerDistRef.current);
          }
        });
      }
    },
    [findNearestTrackDistance, isPlaying, setHoverDistance],
  );

  const handleSvgPointerUpOrCancel = useCallback((e: PointerEvent<SVGSVGElement>) => {
    isSvgDraggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleSvgPointerLeave = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      // Keep mobile touch inspection pinned cleanly after lifting a finger
      if (e.pointerType !== "mouse") return;
      isSvgDraggingRef.current = false;
      if (pointerRafRef.current) {
        cancelAnimationFrame(pointerRafRef.current);
        pointerRafRef.current = 0;
      }
      pendingPointerDistRef.current = null;
      if (!isPlaying) {
        setHoverDistance(null);
      }
    },
    [isPlaying, setHoverDistance],
  );

  const scrubReplayBarAtClientX = useCallback(
    (el: HTMLDivElement, clientX: number) => {
      if (!aligned || !refDriver || aligned.maxDistance <= 0) return;
      const rect = el.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
      const targetDist = Math.round(pct * aligned.maxDistance);
      replayElapsedRef.current = sampleAlignedDriverAtDistance(refDriver, targetDist).time;
      setHoverDistance(targetDist);
    },
    [aligned, refDriver, setHoverDistance],
  );

  const handleScrubberPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      isScrubbingBarRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      scrubReplayBarAtClientX(e.currentTarget, e.clientX);
    },
    [scrubReplayBarAtClientX],
  );

  const handleScrubberPointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!isScrubbingBarRef.current) return;
      scrubReplayBarAtClientX(e.currentTarget, e.clientX);
    },
    [scrubReplayBarAtClientX],
  );

  const handleScrubberPointerUp = useCallback((e: PointerEvent<HTMLDivElement>) => {
    isScrubbingBarRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    return () => {
      if (pointerRafRef.current) cancelAnimationFrame(pointerRafRef.current);
    };
  }, []);

  const pitLossNormal = toFiniteNumber(corners?.PitLossNormal);
  const pitLossVsc = toFiniteNumber(corners?.PitLossVSC);
  const pitLossSc = toFiniteNumber(corners?.PitLossSC);

  return (
    <Card className="overflow-hidden">
      {/* Compact Sticky Rail Header with Rail Switcher + Circuit Badges */}
      <CardHeader className="flex-row items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          {headerSwitcher ?? (
            <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-zinc-100 truncate">
              <Compass className="h-3.5 w-3.5 shrink-0 text-red-400" />
              {t("lab.charts.map.title", locale)}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {geometry && geometry.straightModeZones.length > 0 && showStraightModeZones && (
            <Badge className="border-cyan-400/35 bg-cyan-500/12 px-1.5 py-0 text-xs text-cyan-300">
              <Wind className="h-2.5 w-2.5" />
              {geometry.straightModeZones.length} SM
            </Badge>
          )}
          {aligned && (
            <Badge variant="mono" className="px-1.5 py-0 text-xs">
              {formatNumber(aligned.maxDistance / 1000, 2, locale)} km
            </Badge>
          )}
        </div>
      </CardHeader>

      {/* Track Color Mode Pills */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-surface-sunken px-3 py-1.5">
        <div className="inline-flex items-center rounded-md border border-white/[0.08] bg-surface-raised p-0.5">
          {TRACK_MODE_TABS.map((tab) => {
            const active = trackColorMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTrackColorMode(tab.id)}
                className={cn(
                  "min-h-6 min-w-6 rounded px-2 py-0.5 font-mono text-xs font-semibold transition cursor-pointer",
                  active
                    ? "bg-brand text-white shadow-sm"
                    : "text-zinc-400 hover:text-zinc-100",
                )}
              >
                {t(tab.label, locale)}
              </button>
            );
          })}
        </div>

        {trackColorMode !== "dominance" && refDriver && (
          <span className="font-mono text-xs text-zinc-500 truncate">
            {t("lab.charts.map.trace", locale, { code: refDriver.displayCode })}
          </span>
        )}
      </div>

      <CardContent className="p-0">
        {/* Auto-Aspect Interactive 2D Circuit SVG Canvas */}
        <div className="relative flex items-center justify-center bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.03),transparent_68%)] px-2.5 py-2">
          {loading && !geometry ? (
            <div className="flex h-[280px] w-full items-center justify-center p-2">
              <Skeleton className="h-full w-full rounded-xl" />
            </div>
          ) : !geometry ? (
            <div className="flex h-[260px] flex-col items-center justify-center gap-2 text-xs text-zinc-500">
              <Compass className="h-6 w-6 opacity-40" />
              <span>{t("lab.charts.map.empty", locale)}</span>
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${geometry.viewWidth} ${geometry.viewHeight}`}
              className="h-auto w-full max-h-[285px] xl:max-h-[305px] select-none touch-pan-y cursor-crosshair"
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUpOrCancel}
              onPointerCancel={handleSvgPointerUpOrCancel}
              onPointerLeave={handleSvgPointerLeave}
              role="img"
              aria-label={t("lab.charts.map.ariaMap", locale, { name: circuitName ?? raceName ?? t("lab.charts.map.circuit", locale) })}
            >
              <StaticTrackLayer
                geometry={geometry}
                coloredSegments={coloredSegments}
                fallbackColor={refDriver?.traceColor ?? "#e10600"}
                showStraightModeZones={showStraightModeZones}
                showCornerNumbers={showCornerNumbers}
              />
              <LiveCarCursorLayer
                aligned={aligned}
                geometry={geometry}
                syncMode={telemetrySyncMode}
                showCornerNumbers={showCornerNumbers}
              />
            </svg>
          )}

          {/* Subtle S/F + Pit badge */}
          {geometry && (
            <div className="pointer-events-none absolute left-3 top-2 flex items-center gap-1 text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1 rounded border border-white/[0.06] bg-surface-sunken/85 px-1.5 py-0.5">
                <Flag className="h-2.5 w-2.5 text-red-400" />
                S/F
              </span>
              {geometry.sectorSplits.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded border border-purple-500/25 bg-[#140b1f]/85 px-1.5 py-0.5 text-purple-300">
                  S1/S2
                </span>
              )}
            </div>
          )}
        </div>

        {/* 60fps Ghost Car Lap Replay Bar (Fixed Height, Zero Layout Bounce) */}
        {aligned && refDriver && lapDurationSec > 1 && (
          <div className="border-t border-white/[0.07] bg-surface-sunken px-3 py-2 space-y-2.5">
            {/* Play is a plain 24 px button, not data-touch-target: the 44 px ::after plus Chrome's own tap widening made a tap 14 px past its edge start or stop the replay. shortcut: Play, the speed and Dist/Time chips stay at 24-30 px, upgrade when a finger test asks for more. */}
            <div className="flex min-h-11 items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className={cn(
                    "inline-flex h-6 items-center gap-1 rounded-md border px-2 font-mono text-xs font-semibold transition cursor-pointer",
                    isPlaying
                      ? "border-red-500/50 bg-brand text-white"
                      : "border-white/12 bg-surface-raised text-zinc-200 hover:border-white/25",
                  )}
                  title={isPlaying ? t("lab.charts.map.pauseTitle", locale) : t("lab.charts.map.playTitle", locale)}
                >
                  {isPlaying ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
                  {isPlaying ? t("lab.charts.map.pause", locale) : t("lab.charts.map.replay", locale)}
                </button>

                {/* Speed Selector: 0.5x | 1x | 2x */}
                <div className="inline-flex items-center rounded border border-white/[0.08] bg-surface-raised p-0.5">
                  {REPLAY_SPEEDS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setReplaySpeed(spd)}
                      className={cn(
                        "min-h-6 min-w-6 rounded px-1.5 py-1 font-mono text-xs font-semibold transition cursor-pointer",
                        replaySpeed === spd
                          ? "bg-white/14 text-white"
                          : "text-zinc-500 hover:text-zinc-300",
                      )}
                    >
                      {localizeTimeText(String(spd), locale)}×
                    </button>
                  ))}
                </div>
              </div>

              {/* Sync Mode: Distance vs Time (Ghost Race!) */}
              <div
                className="inline-flex items-center rounded border border-white/[0.08] bg-surface-raised p-0.5"
                title={t("lab.charts.map.syncTitle", locale)}
              >
                {(["distance", "time"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTelemetrySyncMode(mode)}
                    className={cn(
                      "min-h-6 min-w-6 rounded px-1.5 py-1 font-mono text-xs font-semibold transition cursor-pointer",
                      telemetrySyncMode === mode
                        ? mode === "time"
                          ? "bg-emerald-500/25 text-emerald-300"
                          : "bg-white/14 text-white"
                        : "text-zinc-500 hover:text-zinc-300",
                    )}
                  >
                    {mode === "distance" ? t("lab.charts.map.syncDist", locale) : t("lab.charts.map.syncTime", locale)}
                  </button>
                ))}
              </div>
            </div>

            {/* Touch-friendly replay scrubber (h-7 hit target wrapping h-1.5 bar) + imperatively updated elapsed time */}
            <div className="flex items-center gap-2">
              <div
                role="slider"
                aria-label={t("lab.charts.map.scrubber", locale)}
                aria-valuemin={0}
                aria-valuemax={Math.round(aligned.maxDistance)}
                tabIndex={0}
                onPointerDown={handleScrubberPointerDown}
                onPointerMove={handleScrubberPointerMove}
                onPointerUp={handleScrubberPointerUp}
                onPointerCancel={handleScrubberPointerUp}
                className="flex h-7 flex-1 cursor-pointer items-center touch-none select-none"
              >
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    ref={replayBarFillRef}
                    className="h-full w-full origin-left rounded-full bg-brand will-change-transform"
                    style={{ transform: "scaleX(0)" }}
                  />
                </div>
              </div>
              <span
                ref={replayTimerLabelRef}
                className="shrink-0 font-mono text-xs text-zinc-400 tabular-nums"
              >
                {formatReplayClock(0, locale)} / {formatReplayClock(lapDurationSec, locale)}
              </span>
            </div>
          </div>
        )}

        {/* Fixed-Height Color Mode Legend / Dominance Split Footer (ZERO Hover Bounce!) */}
        <div className="border-t border-white/[0.07] bg-surface-raised px-3 py-2.5 space-y-2">
          {trackColorMode === "speed" ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-xs text-zinc-400">
                <span>{t("lab.charts.map.heatmap", locale)}</span>
                <span>85 → 330+ km/h</span>
              </div>
              <div
                className="h-2 w-full rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, #3b82f6 0%, #06b6d4 28%, #22c55e 52%, #eab308 78%, #ef4444 100%)",
                }}
              />
            </div>
          ) : trackColorMode === "gear" ? (
            <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-xs">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((g) => (
                <span
                  key={`g-leg-${g}`}
                  className="inline-flex items-center gap-1 rounded bg-white/[0.04] px-1.5 py-0.5 text-zinc-300"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: GEAR_COLORS[g] }}
                  />
                  G{g}
                </span>
              ))}
            </div>
          ) : trackColorMode === "pedals" ? (
            <div className="flex items-center justify-between gap-2 font-mono text-xs">
              <span className="inline-flex items-center gap-1.5 text-red-300">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                {t("lab.charts.kpi.braking", locale)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                {t("lab.charts.map.coast", locale)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {t("lab.charts.kpi.fullThrottle", locale)}
              </span>
            </div>
          ) : dominance && dominance.driverSummaries.length > 0 ? (
            <>
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-400">
                <span>{t("lab.charts.map.miniSector", locale)}</span>
                <span className="font-mono text-zinc-500 tabular-nums">
                  {t("lab.charts.map.sectors", locale, { n: dominance.miniSectorCount })}
                </span>
              </div>

              <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                {dominance.driverSummaries.map((sum) =>
                  sum.sharePct > 0 ? (
                    <div
                      key={`bar-${sum.slotId}`}
                      style={{ width: `${sum.sharePct}%`, backgroundColor: sum.traceColor }}
                      className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
                      title={`${sum.displayCode}: ${sum.sectorsWon}/${sum.totalSectors} (${sum.sharePct.toFixed(0)}%)`}
                    />
                  ) : null,
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {dominance.driverSummaries.map((sum) => (
                    <div
                      key={`legend-${sum.slotId}`}
                      className="inline-flex items-center gap-1 rounded border border-white/[0.08] bg-surface-raised px-1.5 py-0.5 font-mono text-xs tabular-nums"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: sum.traceColor }}
                      />
                      <span className="font-bold text-zinc-100">{sum.displayCode}</span>
                      <span className="text-zinc-300">{sum.sharePct.toFixed(0)}%</span>
                      <span className="text-zinc-500">
                        ({sum.sectorsWon}/{sum.totalSectors})
                      </span>
                    </div>
                  ))}
                </div>

                {pitLossNormal != null && (
                  <span className="font-mono text-xs text-zinc-500 tabular-nums">
                    Pit {formatNumber(pitLossNormal, 1, locale)}s
                    {pitLossVsc != null ? ` · VSC ${formatNumber(pitLossVsc, 1, locale)}s` : ""}
                    {pitLossSc != null ? ` · SC ${formatNumber(pitLossSc, 1, locale)}s` : ""}
                  </span>
                )}
              </div>
            </>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
