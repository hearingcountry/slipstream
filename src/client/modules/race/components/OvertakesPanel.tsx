import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "@/lib/echarts";
import { ArrowRightLeft, Flame, MapPin, Zap } from "@/components/ui/icons";
import type { TiCornersRaw } from "@shared/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { EChartBox } from "@/components/charts/EChartBox";
import { cn } from "@/lib/utils";
import { sessionTitle, t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import {
  buildCategoryMarkAreaData,
  isRaceLikeSession,
  summarizeOvertakeEvents,
  toNum,
  type DriverMeta,
  type ParsedOvertakesResult,
  type TrackStatusBand,
} from "./race-utils";
import { ReplayLapLink } from "./ReplayLapLink";

interface OvertakesPanelProps {
  parsedOvertakes: ParsedOvertakesResult;
  corners: TiCornersRaw | null;
  driverMap: Map<string, DriverMeta>;
  year: number;
  trackStatusBands: TrackStatusBand[];
  totalLaps: number;
  activeSession: string;
  loading?: boolean;
}

const FEED_COLLAPSED_ROWS = 10;

type LeaderboardSort = "net" | "made" | "lost";

interface HotspotPin {
  miniSector: number;
  count: number;
  sharePct: number;
  cx: number;
  cy: number;
  radius: number;
  color: string;
}

export function OvertakesPanel({
  parsedOvertakes,
  corners,
  driverMap,
  year,
  trackStatusBands,
  totalLaps,
  activeSession,
  loading = false,
}: OvertakesPanelProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const session = sessionTitle(activeSession, locale);
  const [excludeLap1, setExcludeLap1] = useState(false);
  const [sortBy, setSortBy] = useState<LeaderboardSort>("net");
  const [hoveredHotspot, setHoveredHotspot] = useState<HotspotPin | null>(null);
  const [showAllPasses, setShowAllPasses] = useState(false);

  // New race or session: collapse the feed again.
  useEffect(() => setShowAllPasses(false), [parsedOvertakes]);

  const lap1Count = useMemo(
    () => parsedOvertakes.events.filter((e) => e.lap === 1).length,
    [parsedOvertakes.events],
  );

  const activeStats = useMemo(() => {
    if (!excludeLap1) return parsedOvertakes;
    const filtered = parsedOvertakes.events.filter((ev) => ev.lap !== 1);
    return summarizeOvertakeEvents(filtered);
  }, [parsedOvertakes, excludeLap1]);

  const peakLap = useMemo(() => {
    let bestLap: number | null = null;
    let bestCount = 0;
    for (const [lap, count] of activeStats.perLap.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestLap = lap;
      }
    }
    return bestLap != null ? { lap: bestLap, count: bestCount } : null;
  }, [activeStats.perLap]);

  const sortedLeaderboard = useMemo(() => {
    const list = [...activeStats.netLeaderboard];
    if (sortBy === "made") {
      list.sort(
        (a, b) =>
          b.made - a.made || b.net - a.net || a.driverCode.localeCompare(b.driverCode),
      );
    } else if (sortBy === "lost") {
      list.sort(
        (a, b) =>
          b.lost - a.lost || a.net - b.net || a.driverCode.localeCompare(b.driverCode),
      );
    } else {
      list.sort(
        (a, b) =>
          b.net - a.net || b.made - a.made || a.driverCode.localeCompare(b.driverCode),
      );
    }
    return list;
  }, [activeStats.netLeaderboard, sortBy]);

  const maxMadeOrLost = useMemo(() => {
    let maxVal = 1;
    for (const row of sortedLeaderboard) {
      if (row.made > maxVal) maxVal = row.made;
      if (row.lost > maxVal) maxVal = row.lost;
    }
    return maxVal;
  }, [sortedLeaderboard]);

  // Build Circuit Overtake Hotspot Mini-Map geometry (TrackX/Y + MiniSectorIndex)
  const hotspotMap = useMemo(() => {
    const rawX = corners?.TrackX;
    const rawY = corners?.TrackY;
    if (!Array.isArray(rawX) || !Array.isArray(rawY) || rawX.length < 20 || rawY.length < 20) {
      return null;
    }

    const n = Math.min(rawX.length, rawY.length);
    const rotDeg = toNum(corners?.Rotation) ?? 0;
    const rad = (rotDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);

    const pts: Array<{ x: number; y: number }> = [];
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < n; i++) {
      const ox = toNum(rawX[i]);
      const oy = toNum(rawY[i]);
      if (ox == null || oy == null) continue;
      const rx = ox * cosR - oy * sinR;
      const ry = -(ox * sinR + oy * cosR);
      pts.push({ x: rx, y: ry });
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }

    if (pts.length < 20) return null;

    const svgW = 280;
    const svgH = 200;
    const pad = 22;
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const scale = Math.min((svgW - pad * 2) / spanX, (svgH - pad * 2) / spanY);
    const offsetX = (svgW - spanX * scale) / 2;
    const offsetY = (svgH - spanY * scale) / 2;

    const project = (pt: { x: number; y: number }) => ({
      sx: offsetX + (pt.x - minX) * scale,
      sy: offsetY + (pt.y - minY) * scale,
    });

    // Subsample track outline cleanly to ~220 points for crisp lightweight SVG
    const step = Math.max(1, Math.floor(pts.length / 220));
    const pathParts: string[] = [];
    for (let i = 0; i < pts.length; i += step) {
      const { sx, sy } = project(pts[i]);
      pathParts.push(`${i === 0 ? "M" : "L"}${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
    pathParts.push("Z");

    const startFinish = project(pts[0]);

    // Group track sample indices by MiniSectorIndex
    const miniIdxArr = Array.isArray(corners?.MiniSectorIndex)
      ? corners.MiniSectorIndex
      : null;
    const samplesByMini = new Map<number, number[]>();
    if (miniIdxArr && miniIdxArr.length > 0) {
      const len = Math.min(pts.length, miniIdxArr.length);
      for (let i = 0; i < len; i++) {
        const mVal = toNum(miniIdxArr[i]);
        if (mVal == null) continue;
        const mKey = Math.round(mVal);
        const arr = samplesByMini.get(mKey) ?? [];
        arr.push(i);
        samplesByMini.set(mKey, arr);
      }
    }

    const totalActivePasses = Math.max(1, activeStats.events.length);
    const entries = [...activeStats.perMiniSector.entries()].filter(([, c]) => c > 0);
    const maxCount = entries.reduce((m, [, c]) => (c > m ? c : m), 1);
    const maxMiniKey = entries.reduce((m, [k]) => (k > m ? k : m), 24);

    const pins: HotspotPin[] = [];
    for (const [m, count] of entries) {
      let sampleIdx: number | null = null;
      const direct = samplesByMini.get(m);
      if (direct && direct.length > 0) {
        sampleIdx = direct[Math.floor(direct.length / 2)];
      } else {
        const plusOne = samplesByMini.get(m + 1);
        const minusOne = samplesByMini.get(m - 1);
        if (plusOne && plusOne.length > 0) {
          sampleIdx = plusOne[Math.floor(plusOne.length / 2)];
        } else if (minusOne && minusOne.length > 0) {
          sampleIdx = minusOne[Math.floor(minusOne.length / 2)];
        } else {
          // Proportional loop fallback around circuit
          const frac = Math.max(0, Math.min(0.99, m / Math.max(24, maxMiniKey + 1)));
          sampleIdx = Math.floor(frac * pts.length);
        }
      }

      if (sampleIdx == null || !pts[sampleIdx]) continue;
      const { sx, sy } = project(pts[sampleIdx]);
      const ratio = count / maxCount;
      const radius = 4.5 + ratio * 7.5;
      const color =
        ratio >= 0.7 ? "#ef4444" : ratio >= 0.4 ? "#f59e0b" : "#10b981";

      pins.push({
        miniSector: m,
        count,
        sharePct: (count / totalActivePasses) * 100,
        cx: sx,
        cy: sy,
        radius,
        color,
      });
    }

    // Draw smallest pins first, hottest pins on top
    pins.sort((a, b) => a.count - b.count);

    return {
      pathD: pathParts.join(" "),
      startFinish,
      pins,
      topZone: pins.length > 0 ? pins[pins.length - 1] : null,
      circuitLabel: corners?.CircuitName ?? null,
    };
  }, [corners, activeStats.perMiniSector, activeStats.events.length]);

  const barOption = useMemo<EChartsOption>(() => {
    if (activeStats.events.length === 0) return {};

    const maxLapInEvents = activeStats.events.reduce(
      (max, e) => (e.lap != null && e.lap > max ? e.lap : max),
      0,
    );
    const lapCount = Math.max(totalLaps, maxLapInEvents, 1);
    const categories = Array.from({ length: lapCount }, (_, i) => String(i + 1));
    const counts = categories.map((l) => activeStats.perLap.get(Number(l)) ?? 0);

    const markAreaData = buildCategoryMarkAreaData(trackStatusBands, lapCount, 9);

    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params)
            ? (params as Array<{ axisValue?: string; value?: number }>)
            : [];
          const p = arr[0];
          if (!p) return "";
          return `<div style="font-family:'Chakra Petch',sans-serif;">
            <span style="color:#8b92a5;">Lap ${p.axisValue}:</span>
            <span style="font-weight:700;color:#4ade80;margin-left:6px;">${t("ot.passes", locale, { n: p.value ?? 0 })}</span>
          </div>`;
        },
      },
      grid: { left: 36, right: 16, top: 24, bottom: 32 },
      xAxis: {
        type: "category",
        data: categories,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#8b92a5",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          interval: Math.max(0, Math.floor(categories.length / 14) - 1),
        },
        name: "Lap",
        nameLocation: "middle",
        nameGap: 20,
        nameTextStyle: { color: "#71717a", fontSize: 10 },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      series: [
        {
          name: t("race.overtakes", locale),
          type: "bar",
          data: counts,
          barMaxWidth: 16,
          itemStyle: {
            color: "#10b981",
            borderRadius: [3, 3, 0, 0],
          },
          ...(markAreaData.length > 0
            ? { markArea: { silent: true, data: markAreaData } }
            : {}),
        },
      ],
    };
  }, [activeStats, totalLaps, trackStatusBands, locale]);

  const totalSectorPasses =
    activeStats.perSector.s1 +
    activeStats.perSector.s2 +
    activeStats.perSector.s3 +
    activeStats.perSector.start;

  const sectorPills = [
    { id: "S1", label: t("rc.sector", locale, { n: 1 }), count: activeStats.perSector.s1, accent: "text-red-300 border-red-500/25 bg-red-500/10" },
    { id: "S2", label: t("rc.sector", locale, { n: 2 }), count: activeStats.perSector.s2, accent: "text-sky-300 border-sky-500/25 bg-sky-500/10" },
    { id: "S3", label: t("rc.sector", locale, { n: 3 }), count: activeStats.perSector.s3, accent: "text-amber-300 border-amber-500/25 bg-amber-500/10" },
  ];

  const hasAnyOvertakes = parsedOvertakes.events.length > 0;

  return (
    <Card>
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-emerald-400" />
            <CardTitle>{t("ot.title", locale)}</CardTitle>
          </div>
          <CardDescription>
            {t("ot.descMain", locale, { n: activeStats.events.length })}
            {peakLap ? t("ot.descPeak", locale, { lap: peakLap.lap, count: peakLap.count }) : ""}
            {parsedOvertakes.pitUndercutEvents.length > 0 ? t("ot.descPit", locale, { n: parsedOvertakes.pitUndercutEvents.length }) : "."}
          </CardDescription>
        </div>

        {/* Exclude Lap 1 Toggle */}
        {hasAnyOvertakes && (
          <div className="flex flex-wrap items-center gap-3">
            <Switch
              checked={excludeLap1}
              onCheckedChange={setExcludeLap1}
              label={`${t("ot.excludeLap1", locale)}${lap1Count > 0 ? ` (${lap1Count})` : ""}`}
            />
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        {!loading && !hasAnyOvertakes ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-surface-sunken px-6 py-12 text-center">
            <Zap className="h-6 w-6 text-zinc-600" />
            <p className="text-sm font-medium text-zinc-300">
              {t("ot.none", locale, { session })}
            </p>
            <p className="text-xs text-zinc-500">
              {isRaceLikeSession(activeSession)
                ? t("ot.unavailable", locale, { year, session })
                : t("ot.computed", locale)}
            </p>
          </div>
        ) : (
          <>
            {/* Where on the lap the passes happened */}
            {totalSectorPasses > 0 && (
              <p className="text-sm text-zinc-400">
                <span className="text-zinc-300">{t("ot.where", locale)}</span>
                {sectorPills
                  .map((sector) => `${sector.label} ${sector.count} (${Math.round((sector.count / totalSectorPasses) * 100)}%)`)
                  .join(" · ")}
                {activeStats.perSector.start > 0 ? ` · ${t("ot.raceStart", locale, { n: activeStats.perSector.start })}` : ""}
              </p>
            )}

            {/* Top Visual Row: Lap-by-Lap Bar Chart + Wave 2 Circuit Hotspot Mini-Map */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div
                className={cn(
                  "rounded-xl border border-white/[0.06] bg-surface-sunken p-3",
                  hotspotMap ? "xl:col-span-8" : "xl:col-span-12",
                )}
              >
                <div className="mb-1.5 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-zinc-200">
                    {t("ot.perLap", locale)} {excludeLap1 ? t("ot.lapsRacing", locale) : t("ot.allLaps", locale)}
                  </span>
                  <span className="font-mono text-xs text-zinc-500">
                    {t("ot.total", locale, { n: activeStats.events.length })}
                  </span>
                </div>
                {activeStats.events.length === 0 ? (
                  <div className="flex h-[220px] items-center justify-center text-xs text-zinc-500">
                    {t("ot.lap1Only", locale)}
                  </div>
                ) : (
                  <EChartBox
                    option={barOption}
                    height={220}
                    loading={loading}
                    exportName={`overtakes-per-lap-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
                  />
                )}
              </div>

              {/* Wave 2: Circuit Overtake Hotspot Mini-Map */}
              {hotspotMap && (
                <div className="flex flex-col justify-between rounded-xl border border-white/[0.06] bg-surface-sunken p-3 xl:col-span-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <Flame className="h-3.5 w-3.5 text-orange-400" />
                      {t("ot.hotspot", locale)}
                    </span>
                    <span className="font-mono text-xs text-zinc-400">
                      {hoveredHotspot
                        ? t("ot.hotspotCount", locale, { n: hoveredHotspot.count, pct: hoveredHotspot.sharePct.toFixed(0) })
                        : hotspotMap.topZone
                          ? t("ot.busiest", locale, { n: hotspotMap.topZone.count })
                          : t("ot.noPins", locale)}
                    </span>
                  </div>

                  <div className="relative flex flex-1 items-center justify-center py-1">
                    <svg
                      viewBox="0 0 280 200"
                      className="h-[188px] w-full max-w-[300px] select-none"
                      role="img"
                      aria-label={t("ot.mapAria", locale)}
                    >
                      {/* Base Circuit Track Outline */}
                      <path
                        d={hotspotMap.pathD}
                        fill="none"
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth={5.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={hotspotMap.pathD}
                        fill="none"
                        stroke="rgba(255,255,255,0.34)"
                        strokeWidth={1.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />

                      {/* Start/Finish Marker */}
                      <circle
                        cx={hotspotMap.startFinish.sx}
                        cy={hotspotMap.startFinish.sy}
                        r={3}
                        fill="#ffffff"
                        stroke="#08090c"
                        strokeWidth={1.2}
                      >
                        <title>{t("ot.startFinish", locale)}</title>
                      </circle>

                      {/* Overtake Density Pins by Mini-Sector */}
                      {hotspotMap.pins.map((pin) => {
                        const isHovered = hoveredHotspot?.miniSector === pin.miniSector;
                        return (
                          <g
                            key={pin.miniSector}
                            className="cursor-pointer"
                            onPointerEnter={(e) => {
                              if (e.pointerType === "mouse") setHoveredHotspot(pin);
                            }}
                            onPointerLeave={(e) => {
                              if (e.pointerType === "mouse") setHoveredHotspot(null);
                            }}
                            onClick={() =>
                              setHoveredHotspot((prev) =>
                                prev?.miniSector === pin.miniSector ? null : pin,
                              )
                            }
                          >
                            <circle
                              cx={pin.cx}
                              cy={pin.cy}
                              r={pin.radius + (isHovered ? 5 : 3.5)}
                              fill={pin.color}
                              fillOpacity={isHovered ? 0.34 : 0.2}
                            />
                            <circle
                              cx={pin.cx}
                              cy={pin.cy}
                              r={isHovered ? pin.radius + 1.2 : pin.radius}
                              fill={pin.color}
                              fillOpacity={0.92}
                              stroke="#08090c"
                              strokeWidth={1.2}
                            />
                            {pin.radius >= 7 && (
                              <text
                                x={pin.cx}
                                y={pin.cy + 0.5}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fill="#08090c"
                                fontSize={8}
                                fontWeight={800}
                                fontFamily='"Chakra Petch", sans-serif'
                                style={{ pointerEvents: "none" }}
                              >
                                {pin.count}
                              </text>
                            )}
                            <title>
                              {t("ot.pinTitle", locale, { n: pin.miniSector, count: pin.count, pct: pin.sharePct.toFixed(1) })}
                            </title>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-zinc-500" />
                      {t("ot.zones", locale, { n: hotspotMap.pins.length })}
                    </span>
                    <span className="inline-flex items-center gap-2 font-mono">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        {t("ot.low", locale)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-amber-500" />
                        {t("ot.mid", locale)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-red-500" />
                        {t("ot.hot", locale)}
                      </span>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Row: Made / Lost / Net Leaderboard + Event Ticker */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Made / Lost / Net Leaderboard */}
              <div className="space-y-3 rounded-xl border border-white/[0.06] bg-surface-sunken p-3 sm:p-4 xl:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-100">
                    {t("ot.board", locale)}
                  </span>
                  <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs font-mono">
                    {(["net", "made", "lost"] as LeaderboardSort[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSortBy(mode)}
                        className={cn(
                          "inline-flex min-h-6 items-center rounded px-2 py-0.5 transition cursor-pointer",
                          sortBy === mode
                            ? "bg-surface-elevated text-white"
                            : "text-zinc-500 hover:text-zinc-200",
                        )}
                      >
                        {t(`ot.sort.${mode}`, locale)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-[272px] overflow-y-auto pr-1 space-y-1.5">
                  <div className="grid grid-cols-[1fr_42px_42px_42px] sm:grid-cols-[1fr_54px_54px_54px] items-center px-2 pb-1 text-xs text-zinc-500 border-b border-white/[0.06]">
                    <span>{t("ot.col.driver", locale)}</span>
                    <span className="text-right text-emerald-400/80">{t("ot.col.made", locale)}</span>
                    <span className="text-right text-amber-400/80">{t("ot.col.lost", locale)}</span>
                    <span className="text-right text-zinc-300">{t("ot.col.net", locale)}</span>
                  </div>
                  {sortedLeaderboard.map((row) => {
                    const meta = driverMap.get(row.driverCode);
                    const color = meta?.teamColor ?? "#71717a";
                    const madePct = Math.round((row.made / maxMadeOrLost) * 100);
                    const lostPct = Math.round((row.lost / maxMadeOrLost) * 100);
                    const netColor =
                      row.net > 0
                        ? "text-emerald-300"
                        : row.net < 0
                          ? "text-rose-400"
                          : "text-zinc-400";

                    return (
                      <div
                        key={row.driverCode}
                        className="rounded-lg border border-white/[0.04] bg-[#0e1017] px-2 py-1.5 hover:border-white/[0.1]"
                      >
                        <div className="grid grid-cols-[1fr_42px_42px_42px] sm:grid-cols-[1fr_54px_54px_54px] items-center text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <DriverAvatar
                              year={year}
                              code={row.driverCode}
                              name={meta?.fullName}
                              teamColor={color}
                              driverImagePath={meta?.driverImagePath}
                              headshotUrl={meta?.headshotUrl}
                              size="xs"
                            />
                            <span className="font-mono font-bold text-zinc-100">
                              {row.driverCode}
                            </span>
                            <span className="hidden truncate text-xs text-zinc-400 sm:inline">
                              {meta?.shortName ?? ""}
                            </span>
                          </div>
                          <span className="text-right font-mono font-semibold tabular-nums text-emerald-300">
                            +{row.made}
                          </span>
                          <span className="text-right font-mono font-semibold tabular-nums text-amber-300">
                            −{row.lost}
                          </span>
                          <span
                            className={cn(
                              "text-right font-mono font-bold tabular-nums",
                              netColor,
                            )}
                          >
                            {row.net > 0 ? `+${row.net}` : row.net}
                          </span>
                        </div>
                        {/* Dual micro progress bars */}
                        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                          <div className="h-1 overflow-hidden rounded-full bg-white/[0.05]">
                            <div
                              className="h-full rounded-full bg-emerald-400/80"
                              style={{ width: `${madePct}%` }}
                            />
                          </div>
                          <div className="h-1 overflow-hidden rounded-full bg-white/[0.05]">
                            <div
                              className="h-full rounded-full bg-amber-400/75"
                              style={{ width: `${lostPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pass Event Ticker */}
              <div className="space-y-2.5 rounded-xl border border-white/[0.06] bg-surface-sunken p-3 sm:p-4 xl:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">
                    {t("ot.feed", locale)}
                  </span>
                  <span className="font-mono text-xs text-zinc-500">
                    {t("ot.events", locale, { n: activeStats.events.length })}
                  </span>
                </div>
                <div className={cn("overflow-y-auto rounded-lg border border-white/[0.06] bg-surface-sunken divide-y divide-white/[0.04]", showAllPasses && "max-h-[272px]")}>
                  {(showAllPasses ? activeStats.events : activeStats.events.slice(0, FEED_COLLAPSED_ROWS)).map((ev) => {
                    const attMeta = driverMap.get(ev.overtaker);
                    const defMeta = driverMap.get(ev.overtaken);
                    return (
                      <div
                        key={ev.index}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-white/[0.025]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {ev.lap != null && ev.lap >= 1 ? (
                            <ReplayLapLink lap={ev.lap}>L{ev.lap}</ReplayLapLink>
                          ) : (
                            <span className="w-8 shrink-0 font-mono text-xs tabular-nums text-zinc-500">
                              {ev.lap != null ? `L${ev.lap}` : "—"}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-zinc-100">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: attMeta?.teamColor ?? "#10b981" }}
                            />
                            {ev.overtaker}
                          </span>
                          <span className="text-xs text-emerald-400">{t("ot.passed", locale)}</span>
                          <span className="inline-flex items-center gap-1.5 font-mono text-zinc-300">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: defMeta?.teamColor ?? "#9ca3af" }}
                            />
                            {ev.overtaken}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {ev.sector != null && ev.sector >= 1 && ev.sector <= 3 && (
                            <span className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-xs text-zinc-400">
                              S{ev.sector}
                            </span>
                          )}
                          {ev.position != null && (
                            <Badge variant="mono" className="py-0 text-xs">
                              P{Math.round(ev.position)}
                            </Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {activeStats.events.length > FEED_COLLAPSED_ROWS && (
                  <button
                    type="button"
                    onClick={() => setShowAllPasses((v) => !v)}
                    aria-expanded={showAllPasses}
                    className="inline-flex min-h-6 cursor-pointer items-center text-xs font-medium text-zinc-300 underline-offset-2 hover:text-white hover:underline"
                  >
                    {showAllPasses ? t("ot.fewer", locale) : t("ot.all", locale, { n: activeStats.events.length })}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
