import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Disc, ShieldAlert } from "@/components/ui/icons";
import {
  echarts,
  SLIPSTREAM_ECHARTS_THEME,
  type ECharts,
  type EChartsOption,
} from "@/lib/echarts";
import {
  sampleAlignedDriverAtDistance,
  type AlignedTelemetryBundle,
} from "@/lib/telemetry-math";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { formatNumber, t } from "@/lib/i18n";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

export interface GgTractionCircleProps {
  aligned: AlignedTelemetryBundle | null;
  loading?: boolean;
  headerSwitcher?: ReactNode;
}

const AXIS_FONT = '"Chakra Petch", sans-serif';
const RING_RADII = [1, 2, 3, 4, 5];

function buildCirclePoints(radius: number, segments = 72): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    pts.push([
      Number((Math.cos(theta) * radius).toFixed(3)),
      Number((Math.sin(theta) * radius).toFixed(3)),
    ]);
  }
  return pts;
}

const RING_SERIES_BASE = RING_RADII.map((r) => ({
  id: `gg-ring-${r}`,
  name: `${r}G`,
  type: "line",
  silent: true,
  animation: false,
  showSymbol: false,
  tooltip: { show: false },
  z: 1,
  lineStyle: {
    color: r === 5 ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.09)",
    width: 1,
    type: "dashed",
  },
  data: buildCirclePoints(r),
}));

export function GgTractionCircle({
  aligned,
  loading = false,
  headerSwitcher,
}: GgTractionCircleProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const alignedRef = useRef(aligned);
  alignedRef.current = aligned;

  const drivers = aligned?.drivers ?? [];
  const driversWithAcc = useMemo(
    () => drivers.filter((d) => d.hasAcceleration),
    [drivers],
  );

  const axisBound = useMemo(() => {
    let peak = 5.2;
    for (const drv of driversWithAcc) {
      if (drv.stats.peakLatG != null) peak = Math.max(peak, drv.stats.peakLatG + 0.5);
      if (drv.stats.peakBrakeG != null) peak = Math.max(peak, drv.stats.peakBrakeG + 0.5);
      if (drv.stats.peakAccelG != null) peak = Math.max(peak, drv.stats.peakAccelG + 0.5);
    }
    return Math.min(6.8, Math.max(5.5, Math.ceil(peak * 2) / 2));
  }, [driversWithAcc]);

  const option = useMemo<EChartsOption>(() => {
    if (driversWithAcc.length === 0) return {};

    const ringLabelData = RING_RADII.filter((r) => r <= axisBound).map((r) => ({
      value: [0.12, r],
      name: `${r}G`,
    }));

    const driverScatterSeries = driversWithAcc.map((drv, idx) => {
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i < drv.distances.length; i++) {
        const lat = drv.accY[i];
        const lon = drv.accX[i];
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        if (Math.abs(lat) > 9 || Math.abs(lon) > 9) continue;
        pts.push([Number(lat.toFixed(2)), Number(lon.toFixed(2)), Math.round(drv.distances[i])]);
      }

      return {
        id: `gg-cloud-${drv.slotId}`,
        name: drv.displayCode,
        type: "scatter",
        animation: false,
        symbolSize: 3.6,
        z: 5 + idx,
        itemStyle: {
          color: drv.traceColor,
          opacity: 0.44,
        },
        emphasis: {
          scale: 1.8,
          itemStyle: { opacity: 1, borderColor: "#ffffff", borderWidth: 1 },
        },
        data: pts,
      };
    });

    return {
      backgroundColor: "transparent",
      animation: false,
      grid: {
        left: 34,
        right: 22,
        top: 26,
        bottom: 40,
      },
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: "rgba(11, 14, 21, 0.95)",
        borderColor: "rgba(255,255,255,0.12)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 11, fontFamily: AXIS_FONT },
        formatter: (raw: unknown) => {
          const item = raw as {
            seriesName?: string;
            color?: string;
            value?: [number, number, number?];
          };
          const v = item.value;
          if (!Array.isArray(v) || v.length < 2) return "";
          const lat = v[0];
          const lon = v[1];
          const comb = Math.hypot(lat, lon);
          const distStr = typeof v[2] === "number" ? ` · ${v[2]}m` : "";
          const signed = (g: number) => `${g >= 0 ? "+" : ""}${formatNumber(g, 2, locale)}G`;
          return `<div>
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
              <span style="width:7px;height:7px;border-radius:999px;background:${item.color};display:inline-block;"></span>
              <strong style="color:#fff;">${item.seriesName ?? ""}</strong>
              <span style="color:#9ca3af;font-size:10px;">${distStr}</span>
            </div>
            <div>${t("lab.gg.tipLat", locale)}: <strong>${signed(lat)}</strong> · ${t("lab.gg.tipLon", locale)}: <strong>${signed(lon)}</strong></div>
            <div style="color:#a1a1aa;font-size:10px;">${t("lab.gg.tipCombined", locale)}: ${formatNumber(comb, 2, locale)}G</div>
          </div>`;
        },
      },
      xAxis: {
        type: "value",
        name: t("lab.gg.axisLat", locale),
        nameLocation: "middle",
        nameGap: 18,
        nameTextStyle: { color: "#71717a", fontSize: 9.5, fontFamily: AXIS_FONT },
        min: -axisBound,
        max: axisBound,
        interval: 2,
        axisLine: {
          onZero: true,
          lineStyle: { color: "rgba(255,255,255,0.18)", width: 1 },
        },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: "#71717a", fontSize: 9, fontFamily: AXIS_FONT },
      },
      yAxis: {
        type: "value",
        name: t("lab.gg.axisLon", locale),
        nameLocation: "end",
        nameGap: 6,
        nameTextStyle: { color: "#71717a", fontSize: 9.5, fontFamily: AXIS_FONT },
        min: -axisBound,
        max: axisBound,
        interval: 2,
        axisLine: {
          onZero: true,
          lineStyle: { color: "rgba(255,255,255,0.18)", width: 1 },
        },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: "#71717a", fontSize: 9, fontFamily: AXIS_FONT },
      },
      series: [
        ...RING_SERIES_BASE,
        {
          id: "gg-ring-labels",
          type: "scatter",
          silent: true,
          animation: false,
          symbolSize: 0,
          z: 2,
          tooltip: { show: false },
          label: {
            show: true,
            position: "right",
            formatter: "{b}",
            color: "rgba(161, 161, 170, 0.55)",
            fontSize: 8.5,
            fontFamily: AXIS_FONT,
          },
          data: ringLabelData,
        },
        ...driverScatterSeries,
        {
          id: "gg-live-cursor",
          name: t("lab.gg.livePosition", locale),
          type: "scatter",
          animation: false,
          z: 20,
          symbolSize: 11,
          label: {
            show: true,
            position: "top",
            distance: 4,
            color: "#ffffff",
            fontSize: 9,
            fontWeight: 700,
            fontFamily: AXIS_FONT,
            backgroundColor: "rgba(8, 9, 12, 0.86)",
            padding: [1, 3],
            borderRadius: 3,
            formatter: "{b}",
          },
          data: [],
        },
      ],
    };
  }, [driversWithAcc, axisBound, locale]);

  const hasAccData = driversWithAcc.length > 0;

  // Initialize ECharts instance
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el || !hasAccData) return;

    const chart = echarts.init(el, SLIPSTREAM_ECHARTS_THEME, { renderer: "canvas" });
    chartRef.current = chart;

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => chart.resize());
    });
    observer.observe(el);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [hasAccData]);

  // Apply base friction cloud option
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !hasAccData) return;
    chart.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option, hasAccData]);

  // Imperatively highlight live G-G cursor point at hoverDistance (ZERO React re-renders!)
  useEffect(() => {
    if (!hasAccData) return;

    const pushLiveCursor = (dist: number | null) => {
      const chart = chartRef.current;
      const cur = alignedRef.current;
      if (!chart || !cur) return;

      if (dist == null) {
        try {
          chart.setOption({ series: [{ id: "gg-live-cursor", data: [] }] }, { lazyUpdate: true });
        } catch {
          // ignore
        }
        return;
      }

      const clamped = Math.max(0, Math.min(cur.maxDistance, dist));
      const pts = cur.drivers
        .filter((d) => d.hasAcceleration)
        .map((drv) => {
          const sample = sampleAlignedDriverAtDistance(drv, clamped);
          return {
            name: drv.displayCode,
            value: [
              Number(sample.accY.toFixed(2)),
              Number(sample.accX.toFixed(2)),
              Math.round(clamped),
            ],
            itemStyle: {
              color: drv.traceColor,
              borderColor: "#ffffff",
              borderWidth: 2,
              shadowBlur: 8,
              shadowColor: drv.traceColor,
            },
          };
        });

      try {
        chart.setOption({ series: [{ id: "gg-live-cursor", data: pts }] }, { lazyUpdate: true });
      } catch {
        // ignore
      }
    };

    pushLiveCursor(useSlipstreamStore.getState().hoverDistance);

    const unsubscribe = useSlipstreamStore.subscribe((state, prev) => {
      if (state.hoverDistance === prev.hoverDistance) return;
      pushLiveCursor(state.hoverDistance);
    });

    return unsubscribe;
  }, [hasAccData, driversWithAcc]);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-row items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          {headerSwitcher ?? (
            <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-zinc-100">
              <Disc className="h-3.5 w-3.5 text-red-400" />
              {t("lab.gg.title", locale)}
            </span>
          )}
        </div>
        <Badge variant="mono" className="text-xs px-1.5 py-0">
          {t("lab.gg.rings", locale)}
        </Badge>
      </CardHeader>

      <CardContent className="p-0">
        <div className="relative bg-[radial-gradient(circle_at_50%_50%,rgba(255,255,255,0.03),transparent_68%)] px-3 py-2">
          {loading && !aligned ? (
            <div className="flex h-[320px] items-center justify-center p-2">
              <Skeleton className="h-full w-full rounded-xl" />
            </div>
          ) : !hasAccData ? (
            <div className="flex h-[310px] flex-col items-center justify-center gap-2 px-6 text-center text-xs text-zinc-500">
              <ShieldAlert className="h-6 w-6 opacity-45" />
              <p className="font-medium text-zinc-300">{t("lab.gg.unavailable", locale)}</p>
              <p className="text-xs text-zinc-500">{t("lab.gg.unavailableDesc", locale)}</p>
            </div>
          ) : (
            <div className="relative mx-auto aspect-square w-full max-w-[330px]">
              <div ref={chartContainerRef} className="h-full w-full" />
              {/* Subtle quadrant directional guides */}
              <span className="pointer-events-none absolute left-1/2 top-1 -translate-x-1/2 text-xs text-emerald-400/70">
                {t("lab.gg.accel", locale)}
              </span>
              <span className="pointer-events-none absolute left-1/2 bottom-1 -translate-x-1/2 text-xs text-red-400/70">
                {t("lab.gg.braking", locale)}
              </span>
            </div>
          )}
        </div>

        {/* Peak G Summary Footer */}
        {driversWithAcc.length > 0 && (
          <div className="border-t border-white/[0.07] bg-surface-sunken px-3 py-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold text-zinc-500">
              <span>{t("lab.gg.peaks", locale)}</span>
              <span className="font-mono text-zinc-600">{t("lab.gg.hover", locale)}</span>
            </div>
            <div className="space-y-1">
              {driversWithAcc.map((drv) => (
                <div
                  key={`gg-peak-${drv.slotId}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-white/[0.06] bg-[#10131b] px-2.5 py-1 font-mono text-xs tabular-nums"
                >
                  <span className="inline-flex items-center gap-1.5 font-bold text-zinc-100">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: drv.traceColor }}
                    />
                    {drv.displayCode}
                  </span>
                  <div className="flex items-center gap-2 text-xs sm:gap-3">
                    <span className="text-zinc-400">
                      {t("lab.gg.lat", locale)}{" "}
                      <strong className="text-zinc-100">
                        {drv.stats.peakLatG != null ? `${formatNumber(drv.stats.peakLatG, 2, locale)}G` : "—"}
                      </strong>
                    </span>
                    <span className="text-zinc-400">
                      {t("lab.gg.brk", locale)}{" "}
                      <strong className="text-red-300">
                        {drv.stats.peakBrakeG != null ? `${formatNumber(drv.stats.peakBrakeG, 2, locale)}G` : "—"}
                      </strong>
                    </span>
                    <span className="text-zinc-400">
                      {t("lab.gg.acc", locale)}{" "}
                      <strong className="text-emerald-300">
                        {drv.stats.peakAccelG != null ? `${formatNumber(drv.stats.peakAccelG, 2, locale)}G` : "—"}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
