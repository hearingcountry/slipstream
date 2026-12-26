import { useId, useMemo } from "react";
import { Compass, MapPin } from "@/components/ui/icons";
import type { CircuitAtlasEntry } from "@shared/types";
import { prepareCircuitSvg } from "@/lib/svg-utils";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { formatCoords, hexToRgba } from "./atlas-utils";

interface GeoJsonCircuitPreviewProps {
  entry: CircuitAtlasEntry;
  geoJson: GeoJSON.FeatureCollection | null;
  geoJsonLoading?: boolean;
  accentColor?: string;
  className?: string;
}

interface ProjectedCircuitGeometry {
  pathD: string;
  startX: number;
  startY: number;
  barX1: number;
  barY1: number;
  barX2: number;
  barY2: number;
  labelX: number;
  labelY: number;
  pointCount: number;
}

const VB_W = 340;
const VB_H = 188;
const PAD = 24;

function normalizeGeoId(raw: unknown): string | null {
  if (raw == null) return null;
  const str = String(raw).trim().toLowerCase().replace(/\.geojson$/i, "");
  return str.length > 0 ? str : null;
}

function findMatchingCircuitFeature(
  geoJson: GeoJSON.FeatureCollection | null,
  bacingerId: string | null,
): GeoJSON.Feature | null {
  if (!geoJson || !Array.isArray(geoJson.features) || !bacingerId) return null;
  const target = normalizeGeoId(bacingerId);
  if (!target) return null;

  for (const feature of geoJson.features) {
    if (!feature || !feature.geometry) continue;
    const props = (feature.properties ?? {}) as Record<string, unknown>;
    const candidates = [
      props.id,
      props.ID,
      props.circuitId,
      props.circuit_id,
      feature.id,
    ];
    for (const c of candidates) {
      if (normalizeGeoId(c) === target) {
        return feature;
      }
    }
  }
  return null;
}

function extractCoordinateLines(geometry: GeoJSON.Geometry): Array<Array<[number, number]>> {
  const toPairs = (ring: readonly GeoJSON.Position[]): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (const pos of ring) {
      if (
        Array.isArray(pos) &&
        pos.length >= 2 &&
        Number.isFinite(pos[0]) &&
        Number.isFinite(pos[1])
      ) {
        out.push([pos[0], pos[1]]);
      }
    }
    return out;
  };

  if (geometry.type === "LineString") {
    const line = toPairs(geometry.coordinates);
    return line.length >= 2 ? [line] : [];
  }
  if (geometry.type === "MultiLineString") {
    return geometry.coordinates.map(toPairs).filter((l) => l.length >= 2);
  }
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map(toPairs).filter((l) => l.length >= 2);
  }
  return [];
}

function projectGeoJsonLines(
  lines: Array<Array<[number, number]>>,
): ProjectedCircuitGeometry | null {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let pointCount = 0;

  for (const line of lines) {
    for (const [lon, lat] of line) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      pointCount += 1;
    }
  }

  if (pointCount < 2 || !Number.isFinite(minLon) || !Number.isFinite(minLat)) {
    return null;
  }

  // Cosine-latitude aspect ratio correction for accurate real-world circuit proportions
  const meanLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.15, Math.cos((meanLat * Math.PI) / 180));

  const spanX = (maxLon - minLon) * cosLat;
  const spanY = maxLat - minLat;
  const safeSpanX = Math.max(spanX, 1e-6);
  const safeSpanY = Math.max(spanY, 1e-6);

  const availW = VB_W - PAD * 2;
  const availH = VB_H - PAD * 2;
  const scale = Math.min(availW / safeSpanX, availH / safeSpanY);

  const offsetX = (VB_W - spanX * scale) / 2;
  const offsetY = (VB_H - spanY * scale) / 2;

  const projectedLines = lines.map((line) =>
    line.map(([lon, lat]): [number, number] => [
      offsetX + (lon - minLon) * cosLat * scale,
      offsetY + (maxLat - lat) * scale,
    ]),
  );

  const pathD = projectedLines
    .map((line) =>
      line
        .map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`)
        .join(" "),
    )
    .join(" ");

  // Start / Finish position + perpendicular gantry bar orientation
  const firstLine = projectedLines[0];
  const [startX, startY] = firstLine[0];
  let refPt = firstLine[Math.min(1, firstLine.length - 1)];
  for (let i = 1; i < firstLine.length; i++) {
    const dist = Math.hypot(firstLine[i][0] - startX, firstLine[i][1] - startY);
    if (dist >= 2.5) {
      refPt = firstLine[i];
      break;
    }
  }

  const dx = refPt[0] - startX;
  const dy = refPt[1] - startY;
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular normal vector
  const nx = -dy / len;
  const ny = dx / len;

  const halfBar = 7.5;
  const barX1 = startX - nx * halfBar;
  const barY1 = startY - ny * halfBar;
  const barX2 = startX + nx * halfBar;
  const barY2 = startY + ny * halfBar;

  // Place "S/F" label cleanly offset away from center if possible, clamped within bounds
  const dirSign = startY < VB_H * 0.35 ? 1 : -1;
  const rawLabelX = startX + nx * 16 * dirSign;
  const rawLabelY = startY + ny * 16 * dirSign;
  const labelX = Math.max(22, Math.min(VB_W - 22, rawLabelX));
  const labelY = Math.max(16, Math.min(VB_H - 12, rawLabelY));

  return {
    pathD,
    startX,
    startY,
    barX1,
    barY1,
    barX2,
    barY2,
    labelX,
    labelY,
    pointCount,
  };
}

export function GeoJsonCircuitPreview({
  entry,
  geoJson,
  geoJsonLoading = false,
  accentColor = "#e10600",
  className,
}: GeoJsonCircuitPreviewProps) {
  const glowFilterId = useId();
  const locale = useSlipstreamStore((s) => s.language);

  const projectedGeo = useMemo(() => {
    const feature = findMatchingCircuitFeature(geoJson, entry.bacingerId);
    if (!feature || !feature.geometry) return null;
    const lines = extractCoordinateLines(feature.geometry);
    if (lines.length === 0) return null;
    return projectGeoJsonLines(lines);
  }, [geoJson, entry.bacingerId]);

  const fallbackSvg = useMemo(
    () => (projectedGeo ? null : prepareCircuitSvg(entry.svgMarkup, 12)),
    [projectedGeo, entry.svgMarkup],
  );

  const coordsLabel = formatCoords(entry.latitude, entry.longitude, locale);

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-white/[0.08] bg-surface-sunken",
        className,
      )}
    >
      {/* Subtle tactical blueprint grid & ambient accent glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 75% 70% at 50% 50%, ${hexToRgba(accentColor, 0.14)}, transparent 72%)`,
        }}
        aria-hidden="true"
      />

      {/* Top Overlay Micro-Labels */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-3 pt-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-zinc-400">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{
              backgroundColor: projectedGeo ? "#22D3EE" : accentColor,
            }}
          />
          {projectedGeo
            ? t("atlas.preview.layout", locale)
            : geoJsonLoading && entry.bacingerId
              ? t("atlas.preview.loadingLayout", locale)
              : t("atlas.preview.blueprint", locale)}
        </span>
        {coordsLabel && (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-zinc-500">
            <MapPin className="h-2.5 w-2.5 text-zinc-500" />
            {coordsLabel}
          </span>
        )}
      </div>

      {/* Vector Viewport */}
      <div className="relative flex h-[178px] w-full items-center justify-center px-3 pb-3 pt-1">
        {projectedGeo ? (
          <div
            key={`${entry.circuitId}-geo`}
            className="h-full w-full"
          >
            <svg
              viewBox={`0 0 ${VB_W} ${VB_H}`}
              preserveAspectRatio="xMidYMid meet"
              className="h-full w-full overflow-visible"
              role="img"
              aria-label={t("atlas.preview.svgLabel", locale, { name: entry.name })}
            >
              <defs>
                <filter
                  id={glowFilterId}
                  x="-20%"
                  y="-20%"
                  width="140%"
                  height="140%"
                >
                  <feGaussianBlur stdDeviation="3.2" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Soft outer racing-line halo */}
              <path
                d={projectedGeo.pathD}
                pathLength={100}
                fill="none"
                stroke={hexToRgba(accentColor, 0.42)}
                strokeWidth={7.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                filter={`url(#${glowFilterId})`}
              />

              {/* Dark track asphalt casing */}
              <path
                d={projectedGeo.pathD}
                pathLength={100}
                fill="none"
                stroke="#0f131d"
                strokeWidth={5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Crisp illuminated racing-line vector */}
              <path
                d={projectedGeo.pathD}
                pathLength={100}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Start / Finish Gantry Bar */}
              <line
                x1={projectedGeo.barX1}
                y1={projectedGeo.barY1}
                x2={projectedGeo.barX2}
                y2={projectedGeo.barY2}
                stroke="#e10600"
                strokeWidth={2.4}
                strokeLinecap="round"
              />
              {/* Start / Finish Beacon Dot */}
              <circle
                cx={projectedGeo.startX}
                cy={projectedGeo.startY}
                r={5.5}
                fill="rgba(225, 6, 0, 0.25)"
              />
              <circle
                cx={projectedGeo.startX}
                cy={projectedGeo.startY}
                r={2.8}
                fill="#e10600"
                stroke="#ffffff"
                strokeWidth={1.1}
              />

              {/* Micro S/F Marker Tag */}
              <text
                x={projectedGeo.labelX}
                y={projectedGeo.labelY}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#fca5a5"
                fontSize={9}
                fontWeight={700}
                fontFamily='"Chakra Petch", sans-serif'
              >
                S/F
              </text>
            </svg>
          </div>
        ) : fallbackSvg ? (
          <div
            key={`${entry.circuitId}-svg`}
            className="flex h-full w-full items-center justify-center p-2 text-zinc-200 [&_svg]:h-full [&_svg]:max-h-[146px] [&_svg]:w-full [&_svg]:drop-shadow-[0_0_10px_rgba(225,6,0,0.28)]"
            dangerouslySetInnerHTML={{ __html: fallbackSvg }}
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 text-center text-zinc-500">
            <Compass className="h-6 w-6 opacity-50" />
            <span className="font-mono text-xs">
              {t("atlas.preview.unavailable", locale)}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Micro-Caption */}
      <div className="relative z-10 flex items-center justify-between gap-2 border-t border-white/[0.05] bg-surface-sunken/80 px-3 py-1.5 text-xs font-mono text-zinc-500">
        <span className="inline-flex items-center gap-1.5">
          {projectedGeo ? (
            <>
              <span className="h-2 w-2 rounded-full bg-brand ring-2 ring-brand/30" />
              <span className="text-zinc-400">{t("atlas.preview.startFinish", locale)}</span>
            </>
          ) : (
            <span className="text-zinc-400">{t("atlas.preview.outline", locale)}</span>
          )}
        </span>
        <span className="truncate text-zinc-500">
          {entry.bacingerId ? `ID: ${entry.bacingerId}` : entry.circuitId}
        </span>
      </div>
    </div>
  );
}
