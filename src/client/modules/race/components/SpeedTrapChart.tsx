import { useMemo, useState } from "react";
import type { EChartsOption } from "@/lib/echarts";
import { Gauge } from "@/components/ui/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { EChartBox } from "@/components/charts/EChartBox";
import { useIsMobile } from "@/hooks/useViewport";
import { cn } from "@/lib/utils";
import { sessionTitle, t, type Locale, type MessageKey } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { DriverMeta, ParsedLap } from "./race-utils";

interface SpeedTrapChartProps {
  laps: ParsedLap[];
  driverMap: Map<string, DriverMeta>;
  activeSession: string;
  loading?: boolean;
}

type SpeedMetric = "vst" | "vfl" | "vi1" | "vi2";

const METRICS = ["vst", "vfl", "vi1", "vi2"] as const;
const metricText = (m: SpeedMetric, part: "label" | "short" | "desc" | "tip", locale: Locale) =>
  t(`spd.${m}.${part}` as MessageKey, locale);

interface DriverSpeedRow {
  code: string;
  meta: DriverMeta | undefined;
  vst: number | null;
  vfl: number | null;
  vi1: number | null;
  vi2: number | null;
}

export function SpeedTrapChart({
  laps,
  driverMap,
  activeSession,
  loading = false,
}: SpeedTrapChartProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const session = sessionTitle(activeSession, locale);
  const isMobile = useIsMobile();
  const [selectedMetric, setSelectedMetric] = useState<SpeedMetric>("vst");

  const { rows, availableMetrics } = useMemo(() => {
    const byDriver = new Map<string, DriverSpeedRow>();
    const hasMetric: Record<SpeedMetric, boolean> = {
      vst: false,
      vfl: false,
      vi1: false,
      vi2: false,
    };

    for (const l of laps) {
      let row = byDriver.get(l.driverCode);
      if (!row) {
        row = {
          code: l.driverCode,
          meta: driverMap.get(l.driverCode),
          vst: null,
          vfl: null,
          vi1: null,
          vi2: null,
        };
        byDriver.set(l.driverCode, row);
      }
      const updateMax = (key: SpeedMetric, val: number | null) => {
        if (val == null || val <= 50 || val > 420) return;
        hasMetric[key] = true;
        if (row![key] == null || val > (row![key] as number)) {
          row![key] = Math.round(val);
        }
      };
      updateMax("vst", l.vst);
      updateMax("vfl", l.vfl);
      updateMax("vi1", l.vi1);
      updateMax("vi2", l.vi2);
    }

    const avail = (["vst", "vfl", "vi1", "vi2"] as SpeedMetric[]).filter((m) => hasMetric[m]);
    return {
      rows: [...byDriver.values()],
      availableMetrics: avail,
    };
  }, [laps, driverMap]);

  const effectiveMetric: SpeedMetric = availableMetrics.includes(selectedMetric)
    ? selectedMetric
    : (availableMetrics[0] ?? "vst");

  const sortedRows = useMemo(() => {
    return rows
      .filter((r) => r[effectiveMetric] != null)
      .sort((a, b) => (b[effectiveMetric] as number) - (a[effectiveMetric] as number));
  }, [rows, effectiveMetric]);

  const topSpeed = sortedRows[0]?.[effectiveMetric] ?? null;

  const option = useMemo<EChartsOption>(() => {
    if (sortedRows.length === 0) return {};

    const speeds = sortedRows.map((r) => r[effectiveMetric] as number);
    const minSpeed = Math.min(...speeds);
    const maxSpeed = Math.max(...speeds);
    const leaderSpeed = speeds[0];
    const axisMin = Math.max(80, Math.floor((minSpeed - 4) / 5) * 5);
    const axisMax = Math.ceil((maxSpeed + 4) / 5) * 5;

    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: {
          type: "line",
          lineStyle: { color: "rgba(255,255,255,0.12)", type: "dashed" },
        },
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? (params as Array<{ dataIndex?: number }>) : [];
          const idx = arr[0]?.dataIndex;
          const r = idx != null ? sortedRows[idx] : undefined;
          if (!r) return "";
          const curVal = r[effectiveMetric] as number;
          const delta = curVal - leaderSpeed;
          const fmt = (v: number | null) => (v != null ? `${v} km/h` : "—");
          return `<div style="min-width:200px;line-height:1.6;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.1);">
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span style="width:8px;height:8px;border-radius:999px;background:${r.meta?.teamColor ?? "#999"};"></span>
                <span>${r.code}</span>
                <span style="font-weight:400;color:#a1a1aa;">${r.meta?.teamName ?? ""}</span>
              </span>
              <span style="font-family:'Chakra Petch',sans-serif;font-size:10px;color:${delta === 0 ? "#4ade80" : "#94a3b8"};">${delta === 0 ? "P1" : `${delta} km/h`}</span>
            </div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${metricText("vst", "tip", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:${effectiveMetric === "vst" ? "700" : "400"};">${fmt(r.vst)}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${metricText("vfl", "tip", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:${effectiveMetric === "vfl" ? "700" : "400"};">${fmt(r.vfl)}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${metricText("vi1", "tip", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:${effectiveMetric === "vi1" ? "700" : "400"};">${fmt(r.vi1)}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${metricText("vi2", "tip", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:${effectiveMetric === "vi2" ? "700" : "400"};">${fmt(r.vi2)}</span></div>
          </div>`;
        },
      },
      grid: isMobile
        ? {
            left: 40,
            right: 56,
            top: 14,
            bottom: 14,
          }
        : {
            left: 52,
            right: 84,
            top: 12,
            bottom: 28,
          },
      xAxis: {
        type: "value",
        min: axisMin,
        max: axisMax,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          margin: isMobile ? 4 : 8,
          fontFamily: '"Chakra Petch", sans-serif',
          hideOverlap: true,
          formatter: (v: number) => `${v}`,
        },
        name: isMobile ? "" : "km/h",
        nameLocation: "end",
        nameGap: 8,
        nameTextStyle: { color: "#71717a", fontSize: 9, fontFamily: '"Chakra Petch", sans-serif' },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: sortedRows.map((r) => r.code),
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.08)" } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          color: "#e4e4e7",
          fontSize: isMobile ? 9 : 10,
          margin: isMobile ? 5 : 8,
          fontWeight: 700,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      series: [
        // Subtle lollipop stem from axisMin to dot
        {
          name: t("spd.stem", locale, { label: metricText(effectiveMetric, "label", locale) }),
          type: "bar",
          barWidth: 2.5,
          clip: true,
          silent: true,
          tooltip: { show: false },
          data: sortedRows.map((r) => ({
            value: r[effectiveMetric] as number,
            itemStyle: {
              color: r.meta?.teamColor ?? "#9ca3af",
              opacity: 0.36,
              borderRadius: [0, 2, 2, 0],
            },
          })),
          z: 2,
        },
        // Crisp team-colored lollipop dot + right-aligned speed & delta from P1
        {
          name: metricText(effectiveMetric, "label", locale),
          type: "scatter",
          symbol: "circle",
          symbolSize: 10,
          data: sortedRows.map((r, idx) => {
            const val = r[effectiveMetric] as number;
            const delta = val - leaderSpeed;
            return {
              value: [val, idx],
              delta,
              itemStyle: {
                color: r.meta?.teamColor ?? "#9ca3af",
                borderColor: "#08090c",
                borderWidth: 1.5,
              },
            };
          }),
          label: {
            show: true,
            position: "right",
            distance: isMobile ? 6 : 8,
            formatter: (params: { data?: { value?: [number, number]; delta?: number } }) => {
              const spd = params.data?.value?.[0];
              const delta = params.data?.delta ?? 0;
              if (spd == null) return "";
              if (isMobile) {
                return delta === 0
                  ? `{spd|${spd}} {p1|P1}`
                  : `{spd|${spd}} {delta|${delta}}`;
              }
              if (delta === 0) {
                return `{spd|${spd}} {unit|km/h} {p1|P1}`;
              }
              return `{spd|${spd}} {unit|km/h} {delta|${delta}}`;
            },
            rich: {
              spd: {
                color: "#f4f4f6",
                fontSize: 10,
                fontWeight: 700,
                fontFamily: '"Chakra Petch", sans-serif',
              },
              unit: {
                color: "#71717a",
                fontSize: 9,
                fontFamily: '"Chakra Petch", sans-serif',
              },
              p1: {
                color: "#4ade80",
                fontSize: 9,
                fontWeight: 700,
                fontFamily: '"Chakra Petch", sans-serif',
              },
              delta: {
                color: "#94a3b8",
                fontSize: 9,
                fontWeight: 600,
                fontFamily: '"Chakra Petch", sans-serif',
              },
            },
          },
          z: 5,
        },
      ],
    };
  }, [sortedRows, effectiveMetric, isMobile, locale]);

  const height = Math.max(460, sortedRows.length * 21 + 48);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Gauge className="h-4 w-4 text-red-400" />
            <CardTitle>{t("spd.title", locale)}</CardTitle>
            {topSpeed != null && sortedRows[0] && (
              <Badge
                variant="mono"
                className="border-emerald-500/25 bg-emerald-500/10 text-xs text-emerald-300"
              >
                {t("spd.top", locale, { code: sortedRows[0].code, v: topSpeed })}
              </Badge>
            )}
          </div>
          <CardDescription>
            {t("spd.descA", locale, { desc: metricText(effectiveMetric, "desc", locale) })}<GlossaryTerm term="P1" />{t("spd.descB", locale, { session })}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5">
          {METRICS.map((metric) => {
            const avail = availableMetrics.includes(metric);
            const active = effectiveMetric === metric;
            return (
              <button
                key={metric}
                type="button"
                disabled={!avail}
                onClick={() => setSelectedMetric(metric)}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-mono font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-30",
                  active
                    ? "bg-surface-elevated text-white ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                {metricText(metric, "short", locale)}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-center">
        {!loading && sortedRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center text-xs text-zinc-500">
            {t("spd.none", locale, { session })}
          </div>
        ) : (
          <EChartBox
            option={option}
            height={height}
            loading={loading}
            exportName={`speed-trap-${effectiveMetric}-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
          />
        )}
      </CardContent>
    </Card>
  );
}
