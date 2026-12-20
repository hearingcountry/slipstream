import { memo, useId, useMemo } from "react";
import {
  SECTOR_NEON_HEX,
  type BuiltCircuit3D,
  type MiniMapCarDot,
} from "@/lib/nightflight-types";
import { cn } from "@/lib/utils";

export interface NightFlightMiniMapProps {
  circuit: BuiltCircuit3D;
  carDots: MiniMapCarDot[];
  activeSector?: 1 | 2 | 3;
  className?: string;
}

const VB_W = 212;
const VB_H = 128;
const PAD = 16;
const MAX_SAMPLE_POINTS = 220;

interface MiniMapGeometry {
  fullPath: string;
  sectorPaths: Record<1 | 2 | 3, string>;
  pitPath: string | null;
  startMarker: {
    x: number;
    y: number;
    angleDeg: number;
  };
  scale: number;
  offsetX: number;
  offsetY: number;
}

function buildMiniMapGeometry(circuit: BuiltCircuit3D): MiniMapGeometry | null {
  const frames = circuit.frames;
  if (!frames || frames.length < 2) return null;

  let minX = circuit.bounds?.minX;
  let maxX = circuit.bounds?.maxX;
  let minZ = circuit.bounds?.minZ;
  let maxZ = circuit.bounds?.maxZ;

  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(minZ) ||
    !Number.isFinite(maxZ) ||
    maxX <= minX ||
    maxZ <= minZ
  ) {
    minX = Infinity;
    maxX = -Infinity;
    minZ = Infinity;
    maxZ = -Infinity;
    for (let i = 0; i < frames.length; i++) {
      const [x, , z] = frames[i].pos;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((VB_W - PAD * 2) / spanX, (VB_H - PAD * 2) / spanZ);
  const offsetX = (VB_W - spanX * scale) * 0.5 - minX * scale;
  const offsetY = (VB_H - spanZ * scale) * 0.5 - minZ * scale;

  const projectX = (x: number) => x * scale + offsetX;
  const projectY = (z: number) => z * scale + offsetY;

  // Downsample track spline while preserving sector transitions cleanly
  const stride = Math.max(1, Math.floor(frames.length / MAX_SAMPLE_POINTS));
  const sampled: Array<{ sx: number; sy: number; sector: 1 | 2 | 3 }> = [];

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const isBoundary =
      i === 0 ||
      i === frames.length - 1 ||
      f.sector !== frames[i - 1].sector;
    if (isBoundary || i % stride === 0) {
      sampled.push({
        sx: projectX(f.pos[0]),
        sy: projectY(f.pos[2]),
        sector: f.sector,
      });
    }
  }

  if (sampled.length < 2) return null;

  const fullParts: string[] = new Array(sampled.length);
  for (let i = 0; i < sampled.length; i++) {
    const pt = sampled[i];
    fullParts[i] = `${i === 0 ? "M" : "L"}${pt.sx.toFixed(1)} ${pt.sy.toFixed(1)}`;
  }
  const fullPath = `${fullParts.join(" ")} Z`;

  // Contiguous sector paths so sector boundaries join with zero gaps
  const sectorChunks: Record<1 | 2 | 3, string[]> = { 1: [], 2: [], 3: [] };
  let activeSegSector: 1 | 2 | 3 | null = null;
  let activeCoords: string[] = [];

  const flushSegment = () => {
    if (activeSegSector != null && activeCoords.length >= 2) {
      sectorChunks[activeSegSector].push(
        `M${activeCoords[0]} L${activeCoords.slice(1).join(" L")}`,
      );
    }
    activeCoords = [];
  };

  for (let i = 0; i < sampled.length; i++) {
    const curr = sampled[i];
    const next = sampled[(i + 1) % sampled.length];
    const sec = curr.sector;

    if (sec !== activeSegSector) {
      flushSegment();
      activeSegSector = sec;
      activeCoords.push(`${curr.sx.toFixed(1)} ${curr.sy.toFixed(1)}`);
    }
    activeCoords.push(`${next.sx.toFixed(1)} ${next.sy.toFixed(1)}`);
  }
  flushSegment();

  const sectorPaths: Record<1 | 2 | 3, string> = {
    1: sectorChunks[1].join(" "),
    2: sectorChunks[2].join(" "),
    3: sectorChunks[3].join(" "),
  };

  // Optional pit lane dashed hairline
  let pitPath: string | null = null;
  if (circuit.pitLanePoints && circuit.pitLanePoints.length >= 2) {
    const pitStride = Math.max(1, Math.floor(circuit.pitLanePoints.length / 40));
    const pitParts: string[] = [];
    for (let i = 0; i < circuit.pitLanePoints.length; i++) {
      if (i === 0 || i === circuit.pitLanePoints.length - 1 || i % pitStride === 0) {
        const p = circuit.pitLanePoints[i];
        pitParts.push(
          `${pitParts.length === 0 ? "M" : "L"}${projectX(p[0]).toFixed(1)} ${projectY(p[2]).toFixed(1)}`,
        );
      }
    }
    if (pitParts.length >= 2) {
      pitPath = pitParts.join(" ");
    }
  }

  // Start/Finish frame position + tangent angle so checkered strip aligns perpendicular to track
  const f0 = frames[0];
  const sfX = projectX(f0.pos[0]);
  const sfY = projectY(f0.pos[2]);
  const angleDeg = (Math.atan2(f0.tangent[2], f0.tangent[0]) * 180) / Math.PI;

  return {
    fullPath,
    sectorPaths,
    pitPath,
    startMarker: {
      x: sfX,
      y: sfY,
      angleDeg,
    },
    scale,
    offsetX,
    offsetY,
  };
}

interface StaticTrackLayerProps {
  geometry: MiniMapGeometry;
  glowFilterId: string;
}

const StaticTrackLayer = memo(function StaticTrackLayer({
  geometry,
  glowFilterId,
}: StaticTrackLayerProps) {
  const { startMarker } = geometry;

  return (
    <g>
      {/* Subtle Pit-Wall Blueprint Grid */}
      <g stroke="rgba(255,255,255,0.038)" strokeWidth={0.65}>
        {[32, 64, 96].map((y) => (
          <line key={`hy-${y}`} x1={6} y1={y} x2={VB_W - 6} y2={y} />
        ))}
        {[42, 84, 126, 168].map((x) => (
          <line key={`vx-${x}`} x1={x} y1={6} x2={x} y2={VB_H - 6} />
        ))}
      </g>

      {/* Pit Lane Hairline */}
      {geometry.pitPath && (
        <path
          d={geometry.pitPath}
          fill="none"
          stroke="rgba(255,255,255,0.24)"
          strokeWidth={1.15}
          strokeDasharray="2.4 2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Road Surface Underlay */}
      <path
        d={geometry.fullPath}
        fill="none"
        stroke="rgba(4, 6, 11, 0.92)"
        strokeWidth={6.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Sector Soft Glow */}
      <g filter={`url(#${glowFilterId})`} opacity={0.58}>
        {([1, 2, 3] as const).map(
          (sec) =>
            geometry.sectorPaths[sec] && (
              <path
                key={`glow-${sec}`}
                d={geometry.sectorPaths[sec]}
                fill="none"
                stroke={SECTOR_NEON_HEX[sec]}
                strokeWidth={3.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ),
        )}
      </g>

      {/* Crisp Sector Strokes */}
      {([1, 2, 3] as const).map(
        (sec) =>
          geometry.sectorPaths[sec] && (
            <path
              key={`core-${sec}`}
              d={geometry.sectorPaths[sec]}
              fill="none"
              stroke={SECTOR_NEON_HEX[sec]}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ),
      )}

      {/* Checkered Start / Finish Line Marker */}
      <g
        transform={`translate(${startMarker.x.toFixed(1)}, ${startMarker.y.toFixed(1)}) rotate(${startMarker.angleDeg.toFixed(1)})`}
      >
        <rect
          x={-2.6}
          y={-6.4}
          width={5.2}
          height={12.8}
          rx={0.7}
          fill="#06080f"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth={0.7}
        />
        {/* 2x4 Checkered Grid */}
        <rect x={-2.0} y={-5.8} width={2.0} height={2.9} fill="#ffffff" />
        <rect x={0.0} y={-2.9} width={2.0} height={2.9} fill="#ffffff" />
        <rect x={-2.0} y={0.0} width={2.0} height={2.9} fill="#ffffff" />
        <rect x={0.0} y={2.9} width={2.0} height={2.9} fill="#ffffff" />
      </g>
    </g>
  );
});

export const NightFlightMiniMap = memo(function NightFlightMiniMap({
  circuit,
  carDots,
  activeSector,
  className,
}: NightFlightMiniMapProps) {
  const uid = useId();
  const glowFilterId = `sp-mm-glow-${uid.replace(/:/g, "")}`;

  const geometry = useMemo(() => buildMiniMapGeometry(circuit), [circuit]);

  // Render rivals first, primary driver on top
  const sortedDots = useMemo(() => {
    if (carDots.length <= 1) return carDots;
    return [...carDots].sort((a, b) => Number(a.isPrimary) - Number(b.isPrimary));
  }, [carDots]);

  if (!geometry) return null;

  const { scale, offsetX, offsetY } = geometry;
  const activeSectorHex = activeSector ? SECTOR_NEON_HEX[activeSector] : "#e10600";

  return (
    <div
      className={cn(
        "relative w-[224px] overflow-hidden rounded-lg border border-white/[0.1] border-t-2 border-t-[#e10600] bg-[#090c12]/88 backdrop-blur-xl shadow-[0_14px_36px_rgba(0,0,0,0.72)]",
        className,
      )}
    >
      {/* Pit-Wall Map Header */}
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.02] px-2.5 py-1">
        <div className="flex items-center gap-1.5">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{
              backgroundColor: activeSectorHex,
              boxShadow: `0 0 8px ${activeSectorHex}`,
            }}
          />
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.16em] text-zinc-200">
            SECTOR MAP
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[9.5px] font-semibold tracking-wider text-zinc-400">
          {([1, 2, 3] as const).map((sec) => (
            <span
              key={sec}
              className={cn(
                "inline-flex items-center gap-0.5 transition-opacity",
                activeSector === sec ? "text-white opacity-100" : "opacity-55",
              )}
            >
              <span
                className="h-[2px] w-2 rounded-xs"
                style={{ backgroundColor: SECTOR_NEON_HEX[sec] }}
              />
              S{sec}
            </span>
          ))}
        </div>
      </div>

      {/* Circuit Vector Viewport */}
      <div className="px-1.5 py-1">
        <svg
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="block h-[116px] w-full overflow-visible"
          aria-label="Slipstream 2D sector track map"
        >
          <defs>
            <filter
              id={glowFilterId}
              x="-30%"
              y="-30%"
              width="160%"
              height="160%"
            >
              <feGaussianBlur stdDeviation="2.2" result="blur" />
            </filter>
          </defs>

          <StaticTrackLayer geometry={geometry} glowFilterId={glowFilterId} />

          {/* Live Telemetry Car Dots */}
          <g>
            {sortedDots.map((dot) => {
              const cx = dot.x * scale + offsetX;
              const cy = dot.z * scale + offsetY;
              const fill = dot.teamColor || "#ffffff";

              if (dot.isPrimary) {
                return (
                  <g
                    key={`mm-pri-${dot.driverCode}`}
                    transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
                  >
                    {/* Team ambient glow */}
                    <circle r={9.2} fill={fill} opacity={0.28} />
                    {/* Crisp white targeting crosshair ticks */}
                    <g stroke="#ffffff" strokeWidth={1.15} strokeLinecap="round" opacity={0.9}>
                      <line x1={0} y1={-9.5} x2={0} y2={-6.4} />
                      <line x1={0} y1={6.4} x2={0} y2={9.5} />
                      <line x1={-9.5} y1={0} x2={-6.4} y2={0} />
                      <line x1={6.4} y1={0} x2={9.5} y2={0} />
                    </g>
                    {/* Crisp white halo */}
                    <circle
                      r={5.5}
                      fill="rgba(5, 7, 13, 0.8)"
                      stroke="#ffffff"
                      strokeWidth={1.65}
                    />
                    {/* Team core */}
                    <circle r={3.0} fill={fill} />
                  </g>
                );
              }

              return (
                <g
                  key={`mm-riv-${dot.driverCode}`}
                  transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
                >
                  <circle r={5.4} fill={fill} opacity={0.22} />
                  <circle
                    r={3.2}
                    fill={fill}
                    stroke="#06080f"
                    strokeWidth={1.1}
                    opacity={0.95}
                  />
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Compact Footer Metric Strip */}
      <div className="flex items-center justify-between border-t border-white/[0.06] bg-white/[0.015] px-2.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.12em] text-zinc-500">
        <span className="tabular-nums">{circuit.corners.length} TURNS</span>
        <span className="tabular-nums text-zinc-400">
          {(circuit.totalLengthM / 1000).toFixed(3)} KM
        </span>
      </div>
    </div>
  );
});
