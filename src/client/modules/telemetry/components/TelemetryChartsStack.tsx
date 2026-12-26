import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Download,
  RotateCcw,
} from "@/components/ui/icons";
import type { TiCornersRaw } from "@shared/types";
import {
  echarts,
  SLIPSTREAM_ECHARTS_THEME,
  type ECharts,
  type EChartsOption,
} from "@/lib/echarts";
import {
  computeStraightModeDistanceRanges,
  resolveCanonicalCornerDistance,
  sampleAlignedDriverAtDistance,
  toFiniteNumber,
  type AlignedTelemetryBundle,
} from "@/lib/telemetry-math";
import { chartWatermarkContext, stampWatermarkOnDataUrl } from "@/lib/watermark";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { useIsMobile } from "@/hooks/useViewport";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDelta, formatLapTime } from "@/lib/utils";
import { formatNumber, t, type Locale } from "@/lib/i18n";

export interface TelemetryChartsStackProps {
  aligned: AlignedTelemetryBundle | null;
  corners: TiCornersRaw | null;
  loading?: boolean;
  sessionName?: string;
  showStraightModeZones?: boolean;
  showCornerNumbers: boolean;
  showDirtyAirChannel?: boolean;
  showElevationCheck: boolean;
  /** Story mode: only the speed and delta lanes. */
  compact?: boolean;
}

interface CornerTick {
  label: string;
  distance: number;
}

interface DriverReadoutRefs {
  speed: HTMLSpanElement | null;
  delta: HTMLSpanElement | null;
  gear: HTMLSpanElement | null;
  throttle: HTMLSpanElement | null;
  brake: HTMLSpanElement | null;
  drs: HTMLSpanElement | null;
  gap: HTMLSpanElement | null;
}

const AXIS_FONT = '"Chakra Petch", sans-serif';
const GRID_LEFT = 52;
const GRID_RIGHT = 46;

function formatDistAxis(val: number, locale: Locale): string {
  if (val === 0) return "0m";
  if (val >= 1000) return `${formatNumber(val / 1000, 1, locale)}k`;
  return `${Math.round(val)}m`;
}

/** Whole meters: English keeps the grouped text, Indonesian has no thousands separator. */
const formatMeters = (m: number, locale: Locale) => (locale === "en" ? m.toLocaleString() : String(m));

export function TelemetryChartsStack({
  aligned,
  corners,
  loading = false,
  sessionName,
  showStraightModeZones = true,
  showCornerNumbers,
  showDirtyAirChannel = false,
  showElevationCheck,
  compact = false,
}: TelemetryChartsStackProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const [showRpmOverlay, setShowRpmOverlay] = useState(true);
  const [isZoomed, setIsZoomed] = useState(false);
  const isMobile = useIsMobile();
  const isZoomedRef = useRef(isZoomed);
  isZoomedRef.current = isZoomed;

  // Only subscribe to discrete store state (NEVER hoverDistance!) -> zero 60Hz React re-renders
  const telemetryZoomRange = useSlipstreamStore((s) => s.telemetryZoomRange);
  const setTelemetryZoomRange = useSlipstreamStore((s) => s.setTelemetryZoomRange);
  const setHoverDistance = useSlipstreamStore((s) => s.setHoverDistance);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const zoomPctRef = useRef<{ start: number; end: number }>({ start: 0, end: 100 });
  const lastChartHoverRef = useRef<number | null>(null);
  const isProgrammaticHoverRef = useRef(false);
  const pendingHoverRef = useRef<number | null>(null);
  const outboundRafRef = useRef<number>(0);

  // Imperative DOM refs for the Pinned Fixed-Height Live Readout Strip (38px, zero layout jump)
  const idleRowRef = useRef<HTMLDivElement | null>(null);
  const liveRowRef = useRef<HTMLDivElement | null>(null);
  const liveDistRef = useRef<HTMLSpanElement | null>(null);
  const liveCornerRef = useRef<HTMLSpanElement | null>(null);
  const driverReadoutRefs = useRef<Record<string, DriverReadoutRefs>>({});

  const drivers = aligned?.drivers ?? [];
  const refDriver = drivers[0] ?? null;
  const maxDistance = aligned?.maxDistance ?? 5000;

  const hasRpmData = useMemo(
    () => drivers.some((d) => d.stats.maxRpm != null && d.stats.maxRpm > 0),
    [drivers],
  );
  const hasElevationData = useMemo(() => drivers.some((d) => d.hasElevation), [drivers]);
  const hasDirtyAirData = useMemo(
    () => drivers.some((d) => d.hasDirtyAir && d.stats.minGapAheadM != null),
    [drivers],
  );

  const renderDirtyAirGrid = showDirtyAirChannel && hasDirtyAirData;
  const renderElevationGrid = showElevationCheck && hasElevationData;

  const gridLeft = isMobile ? 38 : GRID_LEFT;
  const gridRight = isMobile ? (showRpmOverlay && hasRpmData ? 32 : 12) : GRID_RIGHT;

  // Elevation alignment check QA metric
  const elevationQa = useMemo(() => {
    if (!hasElevationData || drivers.length < 2) return null;
    const refZ = drivers[0].z;
    const cmpZ = drivers[1].z;
    const n = Math.min(refZ.length, cmpZ.length);
    if (n < 10) return null;
    let absDiffSum = 0;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      absDiffSum += Math.abs(refZ[i] - cmpZ[i]);
      if (refZ[i] < minZ) minZ = refZ[i];
      if (refZ[i] > maxZ) maxZ = refZ[i];
    }
    const meanAbsDiff = absDiffSum / n;
    const span = Math.max(maxZ - minZ, 1);
    const isAligned = meanAbsDiff <= Math.max(2.5, span * 0.04);
    return { meanAbsDiff, isAligned };
  }, [drivers, hasElevationData]);

  // Corner ticks for vertical guide lines across all grids + T1..Tn labels on Speed grid
  const cornerTicks = useMemo<CornerTick[]>(() => {
    if (!corners?.CornerNumber || (!corners?.Distance && !corners?.MVDistance)) return [];
    const limit = aligned?.maxDistance ?? Number.POSITIVE_INFINITY;
    const len = corners.CornerNumber.length;
    const out: CornerTick[] = [];
    for (let i = 0; i < len; i++) {
      const cNum = toFiniteNumber(corners.CornerNumber[i]);
      const dist = resolveCanonicalCornerDistance(corners, i, limit);
      if (cNum == null || dist == null || dist < 0 || dist > limit) continue;
      const letterRaw = corners.CornerLetter?.[i];
      const letter =
        letterRaw && String(letterRaw).trim() !== "" && String(letterRaw).trim() !== "None"
          ? String(letterRaw).trim()
          : "";
      out.push({ label: `T${Math.round(cNum)}${letter}`, distance: dist });
    }
    out.sort((a, b) => a.distance - b.distance);
    return out;
  }, [corners, aligned?.maxDistance]);

  // Straight Mode 2026 bands mapped onto track distance for Speed grid markArea
  const straightModeRanges = useMemo(
    () => (showStraightModeZones ? computeStraightModeDistanceRanges(refDriver, corners) : []),
    [showStraightModeZones, refDriver, corners],
  );

  const setDriverReadoutRef = useCallback(
    <K extends keyof DriverReadoutRefs>(
      slotId: string,
      field: K,
      el: DriverReadoutRefs[K],
    ) => {
      if (!driverReadoutRefs.current[slotId]) {
        driverReadoutRefs.current[slotId] = {
          speed: null,
          delta: null,
          gear: null,
          throttle: null,
          brake: null,
          drs: null,
          gap: null,
        };
      }
      driverReadoutRefs.current[slotId][field] = el;
    },
    [],
  );

  // Keep latest aligned, cornerTicks, & straightModeRanges in refs for zero-re-render store subscriber
  const alignedRef = useRef(aligned);
  alignedRef.current = aligned;
  const cornerTicksRef = useRef(cornerTicks);
  cornerTicksRef.current = cornerTicks;
  const straightModeRangesRef = useRef(straightModeRanges);
  straightModeRangesRef.current = straightModeRanges;
  const showDirtyAirRef = useRef(showDirtyAirChannel);
  showDirtyAirRef.current = showDirtyAirChannel;

  // Build Speed-grid corner markLine with mobile ≥450m label thinning when unzoomed (keeps all dashed lines!)
  const buildTopCornerMarkLine = useCallback(
    (thinLabels: boolean) => {
      if (!showCornerNumbers || cornerTicks.length === 0) return undefined;
      let lastShownDist = Number.NEGATIVE_INFINITY;
      const data = cornerTicks.map((c) => {
        if (thinLabels) {
          if (c.distance - lastShownDist >= 450) {
            lastShownDist = c.distance;
            return { name: c.label, xAxis: c.distance };
          }
          return {
            name: c.label,
            xAxis: c.distance,
            label: { show: false },
          };
        }
        return { name: c.label, xAxis: c.distance };
      });

      return {
        silent: true,
        symbol: ["none", "none"],
        animation: false,
        lineStyle: {
          color: "rgba(255,255,255,0.085)",
          type: "dashed" as const,
          width: 1,
        },
        label: {
          show: true,
          position: "end" as const,
          color: "#8b93a7",
          fontSize: 9,
          fontFamily: AXIS_FONT,
          distance: 3,
          formatter: "{b}",
        },
        data,
      };
    },
    [showCornerNumbers, cornerTicks],
  );

  // Dynamic single-canvas height: 600px (610px on mobile for taller 28px touch slider); +88px per optional channel
  const canvasHeight = useMemo(() => {
    if (compact) return isMobile ? 360 : 350;
    let h = isMobile ? 610 : 600;
    if (renderDirtyAirGrid) h += 88;
    if (renderElevationGrid) h += 88;
    return h;
  }, [isMobile, renderDirtyAirGrid, renderElevationGrid, compact]);

  // Reset stored zoom when switching circuit / session distance scale
  const circuitKey = `${sessionName ?? ""}:${Math.round(maxDistance)}`;
  const prevCircuitKeyRef = useRef(circuitKey);
  useEffect(() => {
    if (prevCircuitKeyRef.current !== circuitKey) {
      prevCircuitKeyRef.current = circuitKey;
      zoomPctRef.current = { start: 0, end: 100 };
      setIsZoomed(false);
    }
  }, [circuitKey]);

  // Helper to imperatively update the fixed-height Live Readout Strip DOM without React re-renders
  const updateLiveReadoutDom = useCallback((dist: number | null) => {
    const idleEl = idleRowRef.current;
    const liveEl = liveRowRef.current;
    const currentAligned = alignedRef.current;

    if (dist == null || !currentAligned || currentAligned.drivers.length === 0) {
      if (idleEl) idleEl.style.display = "flex";
      if (liveEl) liveEl.style.display = "none";
      return;
    }

    if (idleEl) idleEl.style.display = "none";
    if (liveEl) liveEl.style.display = "flex";

    const clamped = Math.max(0, Math.min(currentAligned.maxDistance, dist));
    if (liveDistRef.current) {
      liveDistRef.current.textContent = `${formatMeters(Math.round(clamped), localeRef.current)}m`;
    }

    // Nearest corner within 85m
    let nearLabel = "";
    let bestDelta = 85;
    for (const c of cornerTicksRef.current) {
      const diff = Math.abs(c.distance - clamped);
      if (diff < bestDelta) {
        bestDelta = diff;
        nearLabel = c.label;
      }
    }
    if (liveCornerRef.current) {
      if (nearLabel) {
        liveCornerRef.current.textContent = nearLabel;
        liveCornerRef.current.style.display = "inline-flex";
      } else {
        liveCornerRef.current.style.display = "none";
      }
    }

    const inStraightModeZone = straightModeRangesRef.current.some(
      (z) => clamped >= z.dStart && clamped <= z.dEnd,
    );

    for (let i = 0; i < currentAligned.drivers.length; i++) {
      const drv = currentAligned.drivers[i];
      const refs = driverReadoutRefs.current[drv.slotId];
      if (!refs) continue;
      const sample = sampleAlignedDriverAtDistance(drv, clamped);

      if (refs.speed) {
        refs.speed.textContent = `${Math.round(sample.speed)}`;
      }
      if (refs.delta) {
        if (drv.isReference) {
          refs.delta.textContent = "REF";
          refs.delta.style.color = "#71717a";
        } else {
          refs.delta.textContent = formatDelta(sample.delta, 3, localeRef.current);
          refs.delta.style.color =
            sample.delta < -0.002 ? "#34d399" : sample.delta > 0.002 ? "#f87171" : "#d4d4d8";
        }
      }
      if (refs.gear) {
        refs.gear.textContent = `G${sample.gear || "N"}`;
      }
      if (refs.throttle) {
        refs.throttle.textContent = `${Math.round(sample.throttle)}%`;
      }
      if (refs.brake) {
        const on = sample.brake > 0;
        refs.brake.style.opacity = on ? "1" : "0.22";
        refs.brake.style.backgroundColor = on ? "rgba(239,68,68,0.28)" : "rgba(255,255,255,0.04)";
        refs.brake.style.color = on ? "#fca5a5" : "#71717a";
      }
      if (refs.drs) {
        const on =
          drv.aeroMode === "active-aero-zones" ? inStraightModeZone : sample.drs > 0;
        refs.drs.style.opacity = on ? "1" : "0.22";
        refs.drs.style.backgroundColor = on ? "rgba(34,211,238,0.24)" : "rgba(255,255,255,0.04)";
        refs.drs.style.color = on ? "#67e8f9" : "#71717a";
      }
      if (refs.gap) {
        const showGap =
          sample.distanceToAhead != null &&
          (showDirtyAirRef.current || sample.distanceToAhead < 80);
        if (showGap && sample.distanceToAhead != null) {
          refs.gap.textContent = `${Math.round(sample.distanceToAhead)}m`;
          refs.gap.style.display = "inline-flex";
          refs.gap.style.color = sample.distanceToAhead < 80 ? "#fbbf24" : "#94a3b8";
        } else {
          refs.gap.style.display = "none";
        }
      }
    }
  }, []);

  // Build unified multi-grid ECharts option (ONE instance, 5 to 7 synchronized grids)
  const cockpitOption = useMemo<EChartsOption>(() => {
    if (!aligned || drivers.length === 0) return {};

    interface GridSpec {
      id: string;
      label: string;
      top: number;
      height: number;
    }

    const specs: GridSpec[] = [];
    let cursorTop = 20;
    const gap = 12;

    const pushGrid = (id: string, label: string, height: number) => {
      specs.push({ id, label, top: cursorTop, height });
      cursorTop += height + gap;
    };

    const hasPre2026 = drivers.some((d) => d.seasonYear != null && d.seasonYear < 2026);
    const has2026Plus = drivers.some((d) => d.seasonYear != null && d.seasonYear >= 2026);
    const allActiveAeroZones =
      drivers.length > 0 && drivers.every((d) => d.aeroMode === "active-aero-zones");
    const brakeGridTitle = t("lab.charts.grid.brake", locale, {
      tag:
        hasPre2026 && has2026Plus
          ? "SM26 / DRS"
          : has2026Plus
            ? allActiveAeroZones
              ? t("lab.charts.grid.smZones", locale)
              : "SM / AA"
            : hasPre2026
              ? "DRS"
              : "AA/DRS",
    });
    const aeroAxisTick =
      hasPre2026 && has2026Plus
        ? "SM/DRS"
        : has2026Plus
          ? "SM"
          : hasPre2026
            ? "DRS"
            : "AA";

    pushGrid("speed", t("lab.charts.grid.speed", locale), 178);
    pushGrid("delta", t("lab.charts.grid.delta", locale, { ref: refDriver?.displayCode ?? "REF" }), 88);
    pushGrid("throttle", t("lab.charts.grid.throttle", locale), 70);
    pushGrid("brake", brakeGridTitle, 56);
    pushGrid(
      "gear",
      showRpmOverlay && hasRpmData ? t("lab.charts.grid.gearRpm", locale) : t("lab.charts.grid.gear", locale),
      88,
    );
    if (renderDirtyAirGrid) {
      pushGrid("dirtyAir", t("lab.charts.grid.gap", locale), 76);
    }
    if (renderElevationGrid) {
      pushGrid("elevation", t("lab.charts.grid.elev", locale), 76);
    }

    // Compact keeps the first two lanes (speed, delta); later lanes are built then dropped below.
    const shown = compact ? specs.slice(0, 2) : specs;
    const lastGridIdx = shown.length - 1;
    const allXAxisIndices = shown.map((_, i) => i);

    const grids = shown.map((g) => ({
      left: gridLeft,
      right: gridRight,
      top: g.top,
      height: g.height,
      containLabel: false,
    }));

    const xAxes = shown.map((_, idx) => ({
      type: "value" as const,
      gridIndex: idx,
      min: 0,
      max: maxDistance,
      axisLine: { lineStyle: { color: "rgba(255,255,255,0.09)" } },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.035)" } },
      axisLabel:
        idx === lastGridIdx
          ? {
              show: true,
              color: "#71717a",
              fontSize: 10,
              fontFamily: AXIS_FONT,
              margin: 6,
              formatter: (val: number) => formatDistAxis(val, locale),
            }
          : { show: false },
    }));

    const yAxes: Record<string, unknown>[] = [];
    const series: Record<string, unknown>[] = [];

    // Shared faint vertical corner guide lines spanning ALL grids
    const buildCornerMarkLines = (showTopLabels: boolean) =>
      showCornerNumbers && cornerTicks.length > 0
        ? {
            silent: true,
            symbol: ["none", "none"],
            animation: false,
            lineStyle: {
              color: showTopLabels ? "rgba(255,255,255,0.085)" : "rgba(255,255,255,0.05)",
              type: "dashed" as const,
              width: 1,
            },
            label: showTopLabels
              ? {
                  show: true,
                  position: "end" as const,
                  color: "#8b93a7",
                  fontSize: 9,
                  fontFamily: AXIS_FONT,
                  distance: 3,
                  formatter: "{b}",
                }
              : { show: false },
            data: cornerTicks.map((c) => ({ name: c.label, xAxis: c.distance })),
          }
        : undefined;

    // Straight Mode 2026 translucent cyan markArea bands on Speed grid
    const straightModeMarkArea =
      straightModeRanges.length > 0
        ? {
            silent: true,
            animation: false,
            itemStyle: {
              color: "rgba(34, 211, 238, 0.065)",
              borderColor: "rgba(34, 211, 238, 0.22)",
              borderWidth: 1,
              borderType: "dashed" as const,
            },
            label: {
              show: true,
              position: "insideBottom" as const,
              color: "rgba(103, 232, 249, 0.8)",
              fontSize: 8.5,
              fontFamily: AXIS_FONT,
              fontWeight: 600,
              distance: 3,
            },
            data: straightModeRanges.map((zone) => [
              { name: zone.label, xAxis: zone.dStart },
              { xAxis: zone.dEnd },
            ]),
          }
        : undefined;

    // ------------------------------------------------------------------------
    // Grid 0: Speed (km/h)
    // ------------------------------------------------------------------------
    const speedYIdx = yAxes.length;
    yAxes.push({
      type: "value",
      gridIndex: 0,
      min: (v: { min: number }) => Math.max(0, Math.floor((v.min - 15) / 20) * 20),
      max: (v: { max: number }) => Math.ceil((v.max + 15) / 20) * 20,
      splitNumber: 4,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
      axisLabel: {
        color: "#94a3b8",
        fontSize: isMobile ? 9 : 10,
        fontFamily: AXIS_FONT,
        margin: isMobile ? 4 : 8,
      },
    });

    drivers.forEach((drv, idx) => {
      series.push({
        id: idx === 0 ? "cockpit-speed-ref" : `cockpit-speed-${drv.slotId}`,
        name: `${drv.displayCode} Speed`,
        type: "line",
        xAxisIndex: 0,
        yAxisIndex: speedYIdx,
        showSymbol: false,
        smooth: false,
        animation: false,
        lineStyle: {
          width: idx === 0 ? 2.1 : 1.8,
          color: drv.traceColor,
          type: drv.isTeammateSecondary ? "dashed" : "solid",
        },
        itemStyle: { color: drv.traceColor },
        data: drv.distances.map((d, i) => [d, Number(drv.speed[i].toFixed(1))]),
        markLine: idx === 0 ? buildTopCornerMarkLine(isMobile && !isZoomedRef.current) : undefined,
        markArea: idx === 0 ? straightModeMarkArea : undefined,
      });
    });

    // ------------------------------------------------------------------------
    // Grid 1: Time Delta vs REF (s)
    // ------------------------------------------------------------------------
    const deltaYIdx = yAxes.length;
    yAxes.push({
      type: "value",
      gridIndex: 1,
      scale: true,
      splitNumber: 3,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
      axisLabel: {
        color: "#94a3b8",
        fontSize: isMobile ? 8.5 : 9.5,
        fontFamily: AXIS_FONT,
        margin: isMobile ? 4 : 8,
        formatter: (val: number) => `${val > 0 ? "+" : ""}${formatNumber(val, 2, locale)}`,
      },
    });

    const zeroBaselineData: Array<Record<string, unknown>> = [
      {
        yAxis: 0,
        lineStyle: { color: "rgba(255,255,255,0.32)", type: "dashed", width: 1 },
        label: { show: false },
      },
    ];
    if (showCornerNumbers && cornerTicks.length > 0) {
      for (const c of cornerTicks) {
        zeroBaselineData.push({
          xAxis: c.distance,
          lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed", width: 1 },
          label: { show: false },
        });
      }
    }

    const compareDrivers = drivers.slice(1);
    if (compareDrivers.length > 0) {
      compareDrivers.forEach((drv, idx) => {
        series.push({
          id: `cockpit-delta-${drv.slotId}`,
          name: `${drv.displayCode} Delta`,
          type: "line",
          xAxisIndex: 1,
          yAxisIndex: deltaYIdx,
          showSymbol: false,
          smooth: false,
          animation: false,
          lineStyle: {
            width: 1.9,
            color: drv.traceColor,
            type: drv.isTeammateSecondary ? "dashed" : "solid",
          },
          itemStyle: { color: drv.traceColor },
          areaStyle: { color: drv.traceColor, opacity: 0.08 },
          data: drv.distances.map((d, i) => [d, Number(drv.delta[i].toFixed(3))]),
          markLine:
            idx === 0
              ? {
                  silent: true,
                  symbol: ["none", "none"],
                  animation: false,
                  data: zeroBaselineData,
                }
              : undefined,
        });
      });
    } else if (refDriver) {
      series.push({
        id: `cockpit-delta-ref-${refDriver.slotId}`,
        name: `${refDriver.displayCode} REF`,
        type: "line",
        xAxisIndex: 1,
        yAxisIndex: deltaYIdx,
        showSymbol: false,
        animation: false,
        lineStyle: { width: 1.3, color: "rgba(255,255,255,0.28)", type: "dashed" },
        itemStyle: { color: refDriver.traceColor },
        data: refDriver.distances.map((d) => [d, 0]),
        markLine: {
          silent: true,
          symbol: ["none", "none"],
          animation: false,
          data: zeroBaselineData,
        },
      });
    }

    // ------------------------------------------------------------------------
    // Grid 2: Throttle (0–100%)
    // ------------------------------------------------------------------------
    const throttleYIdx = yAxes.length;
    yAxes.push({
      type: "value",
      gridIndex: 2,
      min: 0,
      max: 100,
      interval: 50,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
      axisLabel: {
        color: "#94a3b8",
        fontSize: isMobile ? 8.5 : 9.5,
        fontFamily: AXIS_FONT,
        margin: isMobile ? 4 : 8,
        formatter: "{value}%",
      },
    });

    drivers.forEach((drv, idx) => {
      series.push({
        id: `cockpit-throttle-${drv.slotId}`,
        name: `${drv.displayCode} Throttle`,
        type: "line",
        xAxisIndex: 2,
        yAxisIndex: throttleYIdx,
        showSymbol: false,
        smooth: false,
        animation: false,
        lineStyle: {
          width: idx === 0 ? 1.8 : 1.6,
          color: drv.traceColor,
          type: drv.isTeammateSecondary ? "dashed" : "solid",
        },
        itemStyle: { color: drv.traceColor },
        data: drv.distances.map((d, i) => [d, Math.round(drv.throttle[i])]),
        markLine: idx === 0 ? buildCornerMarkLines(false) : undefined,
      });
    });

    // ------------------------------------------------------------------------
    // Grid 3: Brake (0/1) & Active Aero / Straight Mode / DRS (per-driver traceColor lanes)
    // ------------------------------------------------------------------------
    const brakeYIdx = yAxes.length;
    yAxes.push({
      type: "value",
      gridIndex: 3,
      min: 0,
      max: 1.62,
      interval: 0.5,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.04)" } },
      axisLabel: {
        color: "#94a3b8",
        fontSize: isMobile ? 8 : 8.5,
        fontFamily: AXIS_FONT,
        margin: isMobile ? 4 : 8,
        formatter: (val: number) => {
          if (Math.abs(val) < 0.05) return "0";
          if (Math.abs(val - 1) < 0.05) return t("lab.charts.cockpit.brk", locale);
          if (Math.abs(val - 1.5) < 0.05) return aeroAxisTick;
          return "";
        },
      },
    });

    const brakeStraightModeMarkArea =
      straightModeRanges.length > 0 && has2026Plus
        ? {
            silent: true,
            animation: false,
            itemStyle: {
              color: "rgba(34, 211, 238, 0.075)",
              borderColor: "rgba(34, 211, 238, 0.18)",
              borderWidth: 1,
              borderType: "dashed" as const,
            },
            label: { show: false },
            data: straightModeRanges.map((zone) => [
              { xAxis: zone.dStart, yAxis: 1.08 },
              { xAxis: zone.dEnd, yAxis: 1.6 },
            ]),
          }
        : undefined;

    drivers.forEach((drv, idx) => {
      series.push({
        id: `cockpit-brake-${drv.slotId}`,
        name: `${drv.displayCode} BRK`,
        type: "line",
        xAxisIndex: 3,
        yAxisIndex: brakeYIdx,
        step: "end",
        showSymbol: false,
        animation: false,
        lineStyle: {
          width: 1.7,
          color: drv.traceColor,
          type: drv.isTeammateSecondary ? "dashed" : "solid",
        },
        itemStyle: { color: drv.traceColor },
        areaStyle: { color: drv.traceColor, opacity: idx === 0 ? 0.14 : 0.08 },
        data: drv.distances.map((d, i) => [d, drv.brake[i]]),
        markLine: idx === 0 ? buildCornerMarkLines(false) : undefined,
        markArea: idx === 0 ? brakeStraightModeMarkArea : undefined,
      });
    });

    // Each driver's Active Aero / DRS lane tinted in their OWN traceColor so lanes are clearly distinguishable
    drivers.forEach((drv, idx) => {
      const laneY = 1.22 + idx * 0.14;
      const isSmZones = drv.aeroMode === "active-aero-zones";
      const laneTag = isSmZones
        ? "SM"
        : drv.seasonYear != null && drv.seasonYear < 2026
          ? "DRS"
          : "AA";
      series.push({
        id: `cockpit-aero-${drv.slotId}`,
        name: `${drv.displayCode} ${laneTag}`,
        type: "line",
        xAxisIndex: 3,
        yAxisIndex: brakeYIdx,
        step: "end",
        showSymbol: false,
        animation: false,
        lineStyle: {
          width: isSmZones ? 2.2 : 2.8,
          color: drv.traceColor,
          opacity: isSmZones ? 0.65 : 0.95,
          type: isSmZones || drv.isTeammateSecondary ? "dashed" : "solid",
        },
        itemStyle: { color: drv.traceColor },
        data: isSmZones
          ? drv.distances.map((d) => [
              d,
              straightModeRanges.some((z) => d >= z.dStart && d <= z.dEnd) ? laneY : null,
            ])
          : drv.distances.map((d, i) => [d, drv.drs[i] > 0 ? laneY : null]),
      });
    });

    // ------------------------------------------------------------------------
    // Grid 4: Gear (1–8, step: "end") & optional RPM (right axis)
    // ------------------------------------------------------------------------
    const gearYIdx = yAxes.length;
    yAxes.push({
      type: "value",
      gridIndex: 4,
      min: 1,
      max: 8,
      interval: 2,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
      axisLabel: {
        color: "#94a3b8",
        fontSize: isMobile ? 8.5 : 9.5,
        fontFamily: AXIS_FONT,
        margin: isMobile ? 4 : 8,
        formatter: "G{value}",
      },
    });

    const rpmYIdx = yAxes.length;
    yAxes.push({
      type: "value",
      gridIndex: 4,
      show: showRpmOverlay && hasRpmData,
      min: 5000,
      max: (v: { max: number }) => Math.max(13000, Math.ceil(v.max / 1000) * 1000),
      splitNumber: 3,
      splitLine: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: "#64748b",
        fontSize: isMobile ? 8.5 : 9,
        fontFamily: AXIS_FONT,
        margin: isMobile ? 4 : 8,
        formatter: (val: number) => `${(val / 1000).toFixed(0)}k`,
      },
    });

    drivers.forEach((drv, idx) => {
      series.push({
        id: `cockpit-gear-${drv.slotId}`,
        name: `${drv.displayCode} Gear`,
        type: "line",
        xAxisIndex: 4,
        yAxisIndex: gearYIdx,
        step: "end",
        showSymbol: false,
        animation: false,
        lineStyle: {
          width: idx === 0 ? 1.9 : 1.6,
          color: drv.traceColor,
          type: drv.isTeammateSecondary ? "dashed" : "solid",
        },
        itemStyle: { color: drv.traceColor },
        data: drv.distances.map((d, i) => [d, drv.gear[i]]),
        markLine: idx === 0 ? buildCornerMarkLines(false) : undefined,
      });
    });

    if (showRpmOverlay && hasRpmData) {
      drivers.forEach((drv) => {
        series.push({
          id: `cockpit-rpm-${drv.slotId}`,
          name: `${drv.displayCode} RPM`,
          type: "line",
          xAxisIndex: 4,
          yAxisIndex: rpmYIdx,
          showSymbol: false,
          smooth: false,
          animation: false,
          lineStyle: {
            width: 1.1,
            color: drv.traceColor,
            opacity: 0.35,
            type: "dotted",
          },
          itemStyle: { color: drv.traceColor },
          data: drv.distances.map((d, i) => [d, Math.round(drv.rpm[i])]),
        });
      });
    }

    let nextOptGridIdx = 5;

    // ------------------------------------------------------------------------
    // Optional Grid 5: Dirty Air / Gap Ahead (m) with shaded <80m zone
    // ------------------------------------------------------------------------
    if (renderDirtyAirGrid) {
      const gIdx = nextOptGridIdx++;
      const dirtyYIdx = yAxes.length;
      yAxes.push({
        type: "value",
        gridIndex: gIdx,
        min: 0,
        max: 250,
        interval: 80,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.04)" } },
        axisLabel: {
          color: "#94a3b8",
          fontSize: isMobile ? 8.5 : 9,
          fontFamily: AXIS_FONT,
          margin: isMobile ? 4 : 8,
          formatter: "{value}m",
        },
      });

      const dirtyMarkLineData: Array<Record<string, unknown>> = [
        {
          yAxis: 80,
          lineStyle: { color: "rgba(245, 158, 11, 0.5)", type: "dashed", width: 1 },
          label: {
            show: true,
            position: "insideEndTop",
            formatter: "80m",
            color: "#fbbf24",
            fontSize: 8.5,
            fontFamily: AXIS_FONT,
          },
        },
      ];
      if (showCornerNumbers && cornerTicks.length > 0) {
        for (const c of cornerTicks) {
          dirtyMarkLineData.push({
            xAxis: c.distance,
            lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed", width: 1 },
            label: { show: false },
          });
        }
      }

      drivers.forEach((drv, idx) => {
        series.push({
          id: `cockpit-gap-${drv.slotId}`,
          name: `${drv.displayCode} Gap`,
          type: "line",
          xAxisIndex: gIdx,
          yAxisIndex: dirtyYIdx,
          showSymbol: false,
          connectNulls: false,
          animation: false,
          lineStyle: {
            width: 1.7,
            color: drv.traceColor,
            type: drv.isTeammateSecondary ? "dashed" : "solid",
          },
          itemStyle: { color: drv.traceColor },
          data: drv.distances.map((d, i) => [
            d,
            drv.distanceToAhead[i] != null ? Number(drv.distanceToAhead[i]!.toFixed(1)) : null,
          ]),
          markArea:
            idx === 0
              ? {
                  silent: true,
                  animation: false,
                  itemStyle: { color: "rgba(245, 158, 11, 0.08)" },
                  data: [[{ yAxis: 0 }, { yAxis: 80 }]],
                }
              : undefined,
          markLine:
            idx === 0
              ? {
                  silent: true,
                  symbol: ["none", "none"],
                  animation: false,
                  data: dirtyMarkLineData,
                }
              : undefined,
        });
      });
    }

    // ------------------------------------------------------------------------
    // Optional Grid 6: Elevation Integrity QA (z)
    // ------------------------------------------------------------------------
    if (renderElevationGrid) {
      const gIdx = nextOptGridIdx++;
      const elevYIdx = yAxes.length;
      yAxes.push({
        type: "value",
        gridIndex: gIdx,
        scale: true,
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#94a3b8",
          fontSize: isMobile ? 8.5 : 9,
          fontFamily: AXIS_FONT,
          margin: isMobile ? 4 : 8,
        },
      });

      drivers.forEach((drv, idx) => {
        series.push({
          id: `cockpit-elev-${drv.slotId}`,
          name: `${drv.displayCode} Elev`,
          type: "line",
          xAxisIndex: gIdx,
          yAxisIndex: elevYIdx,
          showSymbol: false,
          animation: false,
          lineStyle: {
            width: idx === 0 ? 1.8 : 1.5,
            color: drv.traceColor,
            type: idx === 0 ? "solid" : "dashed",
          },
          itemStyle: { color: drv.traceColor },
          data: drv.distances.map((d, i) => [d, Number(drv.z[i].toFixed(1))]),
          markLine: idx === 0 ? buildCornerMarkLines(false) : undefined,
        });
      });
    }

    // Channel watermark titles anchored top-left inside each grid
    const graphic = shown.map((g) => ({
      type: "text",
      left: gridLeft + 6,
      top: g.top + 3,
      z: 10,
      silent: true,
      style: {
        text: g.label,
        fill: "rgba(148, 163, 184, 0.72)",
        font: `600 9px ${AXIS_FONT}`,
      },
    }));

    return {
      backgroundColor: "transparent",
      animation: false,
      graphic,
      grid: grids,
      xAxis: xAxes,
      yAxis: compact ? yAxes.slice(0, 2) : yAxes,
      axisPointer: {
        link: [{ xAxisIndex: "all" }],
        lineStyle: {
          color: "rgba(255, 255, 255, 0.36)",
          width: 1,
          type: "dashed",
        },
        label: { show: false },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "line",
          animation: false,
        },
        backgroundColor: "transparent",
        borderWidth: 0,
        padding: 0,
        extraCssText: "box-shadow:none;pointer-events:none;",
        formatter: () => "",
      },
      dataZoom: [
        {
          id: "cockpit-dz-inside",
          type: "inside",
          xAxisIndex: allXAxisIndices,
          filterMode: "none",
          start: zoomPctRef.current.start,
          end: zoomPctRef.current.end,
          moveOnMouseMove: false,
          preventDefaultMouseMove: false,
          zoomOnMouseWheel: true,
          disabled: isMobile && !isZoomedRef.current,
        },
        {
          id: "cockpit-dz-slider",
          type: "slider",
          xAxisIndex: allXAxisIndices,
          filterMode: "none",
          start: zoomPctRef.current.start,
          end: zoomPctRef.current.end,
          height: isMobile ? 28 : 20,
          bottom: 8,
          left: gridLeft,
          right: gridRight,
          borderColor: "rgba(255,255,255,0.09)",
          backgroundColor: "#0a0c12",
          fillerColor: "rgba(225, 6, 0, 0.16)",
          handleStyle: { color: "#e10600", borderColor: "#f4f4f6" },
          moveHandleStyle: { color: "#52525b" },
          textStyle: { color: "#9ca3af", fontSize: 9.5, fontFamily: AXIS_FONT },
          dataBackground: {
            lineStyle: { color: "rgba(255,255,255,0.16)" },
            areaStyle: { color: "rgba(255,255,255,0.04)" },
          },
          selectedDataBackground: {
            lineStyle: { color: "#e10600" },
            areaStyle: { color: "rgba(225, 6, 0, 0.14)" },
          },
        },
      ],
      series: compact ? series.filter((x) => (x.xAxisIndex as number) < 2) : series,
    };
  }, [
    aligned,
    drivers,
    refDriver,
    maxDistance,
    cornerTicks,
    showCornerNumbers,
    buildTopCornerMarkLine,
    straightModeRanges,
    showRpmOverlay,
    hasRpmData,
    renderDirtyAirGrid,
    renderElevationGrid,
    isMobile,
    gridLeft,
    gridRight,
    compact,
    locale,
  ]);

  const hasChartData = Boolean(aligned && drivers.length > 0);

  // Initialize SINGLE ECharts instance + ResizeObserver + RAF-throttled pointer & zoom listeners
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el || !hasChartData) return;

    const chart = echarts.init(el, SLIPSTREAM_ECHARTS_THEME, { renderer: "canvas" });
    chartRef.current = chart;

    const handleAxisPointer = (event: unknown) => {
      if (isProgrammaticHoverRef.current) return;
      const ev = event as { axesInfo?: Array<{ value?: number | string }> };
      const rawVal = ev?.axesInfo?.[0]?.value;
      if (rawVal == null) return;
      const numeric = Number(rawVal);
      if (!Number.isFinite(numeric)) return;
      const rounded = Math.round(numeric);
      pendingHoverRef.current = rounded;

      if (!outboundRafRef.current) {
        outboundRafRef.current = requestAnimationFrame(() => {
          outboundRafRef.current = 0;
          const next = pendingHoverRef.current;
          if (next != null) {
            lastChartHoverRef.current = next;
            setHoverDistance(next);
          }
        });
      }
    };

    const handleDataZoom = () => {
      const opt = chart.getOption() as {
        dataZoom?: Array<{ start?: number; end?: number }>;
      };
      // Read from the always-enabled slider (index 1) first so disabled inside zoom on mobile never masks slider updates
      const dz = opt.dataZoom?.[1] ?? opt.dataZoom?.[0];
      if (dz && typeof dz.start === "number" && typeof dz.end === "number") {
        zoomPctRef.current = { start: dz.start, end: dz.end };
        const zoomedNow = dz.start > 0.3 || dz.end < 99.7;
        setIsZoomed((prev) => (prev === zoomedNow ? prev : zoomedNow));
      }
    };

    chart.on("updateAxisPointer", handleAxisPointer);
    chart.on("datazoom", handleDataZoom);

    let resizeRaf = 0;
    const observer = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        chart.resize();
      });
    });
    observer.observe(el);

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (outboundRafRef.current) {
        cancelAnimationFrame(outboundRafRef.current);
        outboundRafRef.current = 0;
      }
      observer.disconnect();
      chart.off("updateAxisPointer", handleAxisPointer);
      chart.off("datazoom", handleDataZoom);
      chart.dispose();
      chartRef.current = null;
    };
  }, [hasChartData, setHoverDistance]);

  // Apply option updates & resize cleanly when canvas height changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !hasChartData) return;
    if (loading) {
      chart.showLoading("default", {
        text: t("lab.charts.cockpit.syncing", locale),
        color: "#e10600",
        textColor: "#a1a1aa",
        maskColor: "rgba(8, 9, 12, 0.65)",
      });
    } else {
      chart.hideLoading();
      chart.resize();
      chart.setOption(cockpitOption, { notMerge: true, lazyUpdate: true });
    }
  }, [cockpitOption, canvasHeight, loading, hasChartData, locale]);

  // Incrementally sync mobile inside-zoom lock & corner label thinning without disrupting active slider drag
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !hasChartData || loading) return;
    const shouldThin = isMobile && !isZoomed;
    const patch: EChartsOption = {
      dataZoom: [
        {
          id: "cockpit-dz-inside",
          disabled: shouldThin,
        },
      ],
    };
    if (showCornerNumbers && cornerTicks.length > 0) {
      patch.series = [
        {
          id: "cockpit-speed-ref",
          markLine: buildTopCornerMarkLine(shouldThin),
        },
      ];
    }
    try {
      chart.setOption(patch, { notMerge: false, lazyUpdate: true });
    } catch {
      // ignore if chart mid-dispose
    }
  }, [isMobile, isZoomed, hasChartData, loading, showCornerNumbers, cornerTicks.length, buildTopCornerMarkLine]);

  // React to discrete telemetryZoomRange from Zustand (e.g., Corner Table click-to-zoom!)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !aligned || aligned.maxDistance <= 0) return;

    if (telemetryZoomRange) {
      const [rawStart, rawEnd] = telemetryZoomRange;
      const clampedStart = Math.max(0, Math.min(aligned.maxDistance, rawStart));
      const clampedEnd = Math.max(clampedStart + 40, Math.min(aligned.maxDistance, rawEnd));
      const startPct = (clampedStart / aligned.maxDistance) * 100;
      const endPct = (clampedEnd / aligned.maxDistance) * 100;
      zoomPctRef.current = { start: startPct, end: endPct };
      setIsZoomed(startPct > 0.3 || endPct < 99.7);
      try {
        chart.dispatchAction({ type: "dataZoom", start: startPct, end: endPct });
      } catch {
        // ignore if chart mid-dispose
      }
    }
  }, [telemetryZoomRange, aligned]);

  // Imperative Zustand subscription for hoverDistance (ZERO React re-renders at 60Hz!)
  useEffect(() => {
    // Sync initial state on mount / driver change
    updateLiveReadoutDom(useSlipstreamStore.getState().hoverDistance);

    const unsubscribe = useSlipstreamStore.subscribe((state, prevState) => {
      if (state.hoverDistance === prevState.hoverDistance) return;
      const nextDist = state.hoverDistance;

      // Always update Pinned Live Readout Strip DOM immediately
      updateLiveReadoutDom(nextDist);

      const chart = chartRef.current;
      const currentAligned = alignedRef.current;
      if (!chart || !currentAligned || currentAligned.distances.length === 0) return;

      if (nextDist == null) {
        if (lastChartHoverRef.current == null) {
          isProgrammaticHoverRef.current = true;
          try {
            chart.dispatchAction({ type: "hideTip" });
          } catch {
            // ignore
          } finally {
            isProgrammaticHoverRef.current = false;
          }
        }
        return;
      }

      // Clear stale chart-originated hover marker once replay/external scrub moves away (>20m)
      if (
        lastChartHoverRef.current != null &&
        Math.abs(nextDist - lastChartHoverRef.current) > 20
      ) {
        lastChartHoverRef.current = null;
      }

      // Skip re-dispatching back to ECharts if hover originated from this chart itself
      if (
        lastChartHoverRef.current != null &&
        Math.abs(nextDist - lastChartHoverRef.current) <= 2
      ) {
        return;
      }

      const idx = Math.max(
        0,
        Math.min(
          currentAligned.distances.length - 1,
          Math.round(nextDist / Math.max(currentAligned.stepMeters, 1)),
        ),
      );
      isProgrammaticHoverRef.current = true;
      try {
        chart.dispatchAction({
          type: "showTip",
          seriesIndex: 0,
          dataIndex: idx,
        });
      } catch {
        // ignore
      } finally {
        isProgrammaticHoverRef.current = false;
      }
    });

    return unsubscribe;
  }, [drivers.length, aligned, updateLiveReadoutDom]);

  const handleCockpitMouseLeave = useCallback(() => {
    if (outboundRafRef.current) {
      cancelAnimationFrame(outboundRafRef.current);
      outboundRafRef.current = 0;
    }
    pendingHoverRef.current = null;
    lastChartHoverRef.current = null;
    setHoverDistance(null);
  }, [setHoverDistance]);

  const handleResetZoom = useCallback(() => {
    zoomPctRef.current = { start: 0, end: 100 };
    setIsZoomed(false);
    setTelemetryZoomRange(null);
    const chart = chartRef.current;
    if (!chart) return;
    try {
      chart.dispatchAction({ type: "dataZoom", start: 0, end: 100 });
    } catch {
      // ignore
    }
  }, [setTelemetryZoomRange]);

  const handleExportPng = useCallback(async () => {
    const chart = chartRef.current;
    if (!chart) return;
    const suffix = (sessionName ?? "session").toLowerCase().replace(/\s+/g, "-");
    const driverCodes = drivers
      .map((d) => d.displayCode.replace(/[^a-zA-Z0-9]+/g, ""))
      .join("-")
      .toLowerCase();
    const url = chart.getDataURL({
      type: "png",
      pixelRatio: 2,
      backgroundColor: "#0e1016",
    });
    const watermarked = await stampWatermarkOnDataUrl(
      url,
      chartWatermarkContext(`${t("lab.charts.cockpit.watermark", locale)} · ${driverCodes || "lap"} · ${suffix}`),
    );
    const link = document.createElement("a");
    link.href = watermarked ?? url;
    link.download = `slipstream-cockpit-${driverCodes || "lap"}-${suffix}.png`;
    link.click();
  }, [sessionName, drivers, locale]);

  if (loading && !aligned) {
    return (
      <Card className="p-3 space-y-2.5">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-[580px] w-full" />
      </Card>
    );
  }

  if (!aligned || drivers.length === 0) {
    return (
      <Card className="flex min-h-[420px] flex-col items-center justify-center gap-2 p-8 text-center">
        <Activity className="h-7 w-7 text-zinc-600" />
        <p className="text-sm font-medium text-zinc-300">{t("lab.charts.cockpit.emptyTitle", locale)}</p>
        <p className="max-w-sm text-xs text-zinc-500">{t("lab.charts.cockpit.emptyBody", locale)}</p>
      </Card>
    );
  }

  const refLapTime =
    refDriver?.lapMeta?.lapTimeSec ??
    (refDriver && refDriver.time.length > 0 ? refDriver.time[refDriver.time.length - 1] : null);

  return (
    <Card
      className="overflow-hidden"
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") handleCockpitMouseLeave();
      }}
    >
      {/* Top Cockpit Header (~36px) */}
      <div className="flex min-h-[36px] flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-surface-sunken px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-red-400 shrink-0" />
          <span className="font-display text-xs font-semibold tracking-tight text-zinc-100">
            {t("lab.charts.cockpit.title", locale)}
          </span>

          <div className="ml-1 flex flex-wrap items-center gap-1.5">
            {drivers.map((drv) => (
              <span
                key={`cockpit-pill-${drv.slotId}-${drv.lapNumber}`}
                className="inline-flex items-center gap-1 rounded border border-white/[0.08] bg-surface-raised px-1.5 py-0.5 font-mono text-xs"
              >
                <span
                  className={cn(
                    "h-0.5 w-3 rounded-full",
                    drv.isTeammateSecondary && "border-t-2 border-dashed bg-transparent",
                  )}
                  style={
                    drv.isTeammateSecondary
                      ? { borderColor: drv.traceColor }
                      : { backgroundColor: drv.traceColor }
                  }
                />
                <strong className="text-zinc-100">{drv.displayCode}</strong>
                <span className="text-zinc-500">L{drv.lapNumber}</span>
                {drv.isReference && (
                  <span className="rounded bg-white/10 px-1 text-xs font-bold text-zinc-300">
                    REF
                  </span>
                )}
              </span>
            ))}
          </div>

          {showElevationCheck && elevationQa && (
            <Badge
              variant={elevationQa.isAligned ? "success" : "warning"}
              className="px-1.5 py-0 font-mono text-xs"
            >
              {t(elevationQa.isAligned ? "lab.charts.cockpit.elevOk" : "lab.charts.cockpit.elevOffset", locale, {
                v: formatNumber(elevationQa.meanAbsDiff, 1, locale),
              })}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasRpmData && (
            <button
              type="button"
              onClick={() => setShowRpmOverlay((prev) => !prev)}
              className={cn(
                "h-6 rounded border px-2 font-mono text-xs font-medium transition cursor-pointer",
                showRpmOverlay
                  ? "border-amber-500/35 bg-amber-500/12 text-amber-300"
                  : "border-white/10 bg-white/[0.03] text-zinc-500 hover:text-zinc-300",
              )}
              title={t("lab.charts.cockpit.rpmToggle", locale)}
            >
              RPM
            </button>
          )}

          <Button
            variant={isZoomed ? "secondary" : "ghost"}
            size="sm"
            onClick={handleResetZoom}
            className={cn(
              "h-6 px-2 font-mono text-xs",
              isZoomed ? "border-red-500/40 text-red-200" : "text-zinc-400 hover:text-zinc-100",
            )}
            title={t("lab.charts.cockpit.resetZoomTitle", locale)}
          >
            <RotateCcw className="h-3 w-3" />
            {t("lab.charts.cockpit.resetZoom", locale)}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportPng}
            className="h-6 px-2 font-mono text-xs text-zinc-400 hover:text-zinc-100"
            title={t("lab.charts.cockpit.pngTitle", locale)}
          >
            <Download className="h-3 w-3" />
            PNG
          </Button>
        </div>
      </div>

      {/* Pinned Responsive Live Readout Strip (min-h-38px mobile multi-row, fixed 38px desktop, ZERO 60Hz re-renders!) */}
      <div className="min-h-[38px] border-b border-white/[0.07] bg-surface-sunken px-2.5 py-1.5 md:h-[38px] md:overflow-hidden md:px-3 md:py-0">
        {/* Idle Baseline Row (visible when hoverDistance === null) */}
        <div
          ref={idleRowRef}
          className="flex flex-col justify-center gap-1.5 font-mono text-xs tabular-nums md:h-full md:flex-row md:items-center md:justify-between md:gap-2 md:overflow-x-auto"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 md:justify-start">
            <span className="shrink-0 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-xs font-semibold text-zinc-400">
              {t("lab.charts.cockpit.baseline", locale)}
            </span>
          </div>

          <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-3 md:overflow-x-auto">
            {drivers.map((drv) => {
              const lapT =
                drv.lapMeta?.lapTimeSec ??
                (drv.time.length > 0 ? drv.time[drv.time.length - 1] : null);
              const lapDelta =
                !drv.isReference && lapT != null && refLapTime != null ? lapT - refLapTime : null;
              return (
                <div
                  key={`idle-${drv.slotId}-${drv.lapNumber}`}
                  className="flex w-full shrink-0 items-center justify-between gap-1.5 text-xs md:w-auto md:justify-start"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: drv.traceColor }}
                    />
                    <strong className="text-zinc-100">{drv.displayCode}</strong>
                    <span className="font-semibold text-white">{formatLapTime(lapT, locale)}</span>
                    {lapDelta != null && (
                      <span
                        className={cn(
                          "font-semibold",
                          lapDelta < -0.001
                            ? "text-emerald-400"
                            : lapDelta > 0.001
                              ? "text-red-400"
                              : "text-zinc-400",
                        )}
                      >
                        {formatDelta(lapDelta, 3, locale)}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="hidden text-zinc-500 md:inline">·</span>
                    <span className="text-zinc-300">
                      {Math.round(drv.stats.maxSpeedKph)}
                      <span className="ml-0.5 text-xs text-zinc-500">km/h</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Scrub / Replay Row (imperatively mutated via DOM refs at 60fps!) */}
        <div
          ref={liveRowRef}
          style={{ display: "none" }}
          className="flex flex-col justify-center gap-1 font-mono text-xs tabular-nums md:h-full md:flex-row md:items-center md:justify-between md:gap-2 md:overflow-x-auto"
        >
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-xs font-semibold text-zinc-500">
              {t("lab.charts.cockpit.dist", locale)}
            </span>
            <span ref={liveDistRef} className="min-w-[50px] font-bold text-white">
              0m
            </span>
            <span
              ref={liveCornerRef}
              style={{ display: "none" }}
              className="items-center rounded border border-red-500/40 bg-red-500/15 px-1.5 py-0 text-xs font-bold text-red-300"
            />
          </div>

          <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-2.5 md:overflow-x-auto">
            {drivers.map((drv) => {
              const aeroBadgeText =
                drv.aeroMode === "active-aero-zones" || (drv.seasonYear != null && drv.seasonYear >= 2026)
                  ? "SM"
                  : drv.seasonYear != null && drv.seasonYear < 2026
                    ? "DRS"
                    : "AA";
              return (
                <div
                  key={`live-${drv.slotId}-${drv.lapNumber}`}
                  className="flex w-full shrink-0 items-center justify-between gap-1 text-xs md:w-auto md:justify-start md:gap-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: drv.traceColor }}
                    />
                    <strong className="text-zinc-100">{drv.displayCode}</strong>
                    <span
                      ref={(el) => setDriverReadoutRef(drv.slotId, "speed", el)}
                      className="min-w-[26px] text-right font-bold text-white"
                    >
                      —
                    </span>
                    <span className="hidden text-xs text-zinc-500 sm:inline">km/h</span>
                    <span
                      ref={(el) => setDriverReadoutRef(drv.slotId, "delta", el)}
                      className="min-w-[44px] text-right font-semibold"
                    >
                      {drv.isReference ? "REF" : `${formatNumber(0, 3, locale)}s`}
                    </span>
                  </div>

                  {/* Story mode shows only the speed and delta lanes, so only those readouts. */}
                  {!compact && (
                    <div className="flex items-center gap-1 md:gap-1.5">
                      <span
                        ref={(el) => setDriverReadoutRef(drv.slotId, "gear", el)}
                        className="rounded bg-white/[0.06] px-1 py-0 text-xs text-zinc-200"
                      >
                        G—
                      </span>
                      <span
                        ref={(el) => setDriverReadoutRef(drv.slotId, "throttle", el)}
                        className="min-w-[26px] text-right text-emerald-300"
                      >
                        0%
                      </span>
                      <span
                        ref={(el) => setDriverReadoutRef(drv.slotId, "brake", el)}
                        className="rounded px-1 py-0 text-xs font-bold"
                      >
                        {t("lab.charts.cockpit.brk", locale)}
                      </span>
                      <span
                        ref={(el) => setDriverReadoutRef(drv.slotId, "drs", el)}
                        className="rounded px-1 py-0 text-xs font-bold"
                      >
                        {aeroBadgeText}
                      </span>
                      <span
                        ref={(el) => setDriverReadoutRef(drv.slotId, "gap", el)}
                        style={{ display: "none" }}
                        className="rounded border border-amber-500/30 bg-amber-500/10 px-1 py-0 text-xs font-semibold"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ONE Single Multi-Grid ECharts Canvas */}
      <div className="px-1 pt-1 pb-0.5 bg-surface-raised">
        <div
          ref={chartContainerRef}
          style={{ height: `${canvasHeight}px` }}
          className="w-full"
        />
      </div>

      {/* Subtle notice if an optional channel was toggled ON but absent in this lap's payload */}
      {((showDirtyAirChannel && !hasDirtyAirData) || (showElevationCheck && !hasElevationData)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-surface-sunken px-3 py-1.5 text-xs text-zinc-500">
          {showDirtyAirChannel && !hasDirtyAirData && (
            <span>{t("lab.charts.cockpit.dirtyAirNone", locale)}</span>
          )}
          {showElevationCheck && !hasElevationData && (
            <span>{t("lab.charts.cockpit.elevNone", locale)}</span>
          )}
        </div>
      )}
    </Card>
  );
}

export { TelemetryChartsStack as TelemetryCockpit };
