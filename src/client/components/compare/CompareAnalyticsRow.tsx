import { useMemo } from "react";
import { Radar, TrendingUp } from "@/components/ui/icons";
import type { DriverSeasonProfile } from "@shared/types";
import { getTextSafeConstructorColor } from "@shared/f1-constants";
import type { EChartsOption } from "@/lib/echarts";
import { useIsMobile, usePrefersReducedMotion } from "@/hooks/useViewport";
import { EChartBox } from "@/components/charts/EChartBox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  escapeHtml,
  formatDriverYearTag,
  formatPointsValue,
  formatShortGpLabel,
  hexToRgba,
} from "./compare-helpers";

interface CompareAnalyticsRowProps {
  driverA: DriverSeasonProfile;
  driverB: DriverSeasonProfile;
  colorA: string;
  colorB: string;
}

const RADAR_AXES = [
  { key: "qualiPace", label: "Quali Pace" },
  { key: "raceFinish", label: "Race Finish" },
  { key: "pointsEfficiency", label: "Pts Efficiency" },
  { key: "podiumRate", label: "Podium Rate" },
  { key: "racecraft", label: "Racecraft" },
  { key: "reliability", label: "Reliability" },
] as const;

function clampRadarScore(val: number | null | undefined): number {
  if (val == null || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function CompareAnalyticsRow({
  driverA,
  driverB,
  colorA,
  colorB,
}: CompareAnalyticsRowProps) {
  const isMobile = useIsMobile();
  const prefersReducedMotion = usePrefersReducedMotion();

  const labelA = formatDriverYearTag(driverA.driverCode, driverA.seasonYear);
  const labelB = formatDriverYearTag(driverB.driverCode, driverB.seasonYear);

  // 1. Driver profile in six skills Chart Option
  const radarOption = useMemo<EChartsOption>(() => {
    const valsA = RADAR_AXES.map((axis) => clampRadarScore(driverA.radar[axis.key]));
    const valsB = RADAR_AXES.map((axis) => clampRadarScore(driverB.radar[axis.key]));

    return {
      animation: !prefersReducedMotion,
      animationDuration: 450,
      tooltip: {
        trigger: "item",
        confine: true,
        formatter: () => {
          const rowsHtml = RADAR_AXES.map((axis, idx) => {
            const vA = valsA[idx];
            const vB = valsB[idx];
            const diff = vB - vA;
            const diffStr =
              diff > 0
                ? `<span style="color:#4ade80">+${diff}</span>`
                : diff < 0
                  ? `<span style="color:#f87171">${diff}</span>`
                  : `<span style="color:#71717a">0</span>`;
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:2px 0;font-size:11px;">
                <span style="color:#a1a1aa">${escapeHtml(axis.label)}</span>
                <span style="font-family:'Chakra Petch',sans-serif;font-variant-numeric:tabular-nums;display:inline-flex;align-items:center;gap:8px;">
                  <span style="color:${colorA};font-weight:700">${vA}</span>
                  <span style="color:#52525b">/</span>
                  <span style="color:${colorB};font-weight:700">${vB}</span>
                  <span style="min-width:28px;text-align:right;font-size:10px">${diffStr}</span>
                </span>
              </div>
            `;
          }).join("");

          return `
            <div style="min-width:210px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(255,255,255,0.08);font-family:'Chakra Petch',sans-serif;font-size:11px;">
                <span style="color:${colorA};font-weight:700">● ${escapeHtml(labelA)}</span>
                <span style="color:${colorB};font-weight:700">◆ ${escapeHtml(labelB)}</span>
              </div>
              ${rowsHtml}
            </div>
          `;
        },
      },
      radar: {
        shape: "polygon",
        center: ["50%", "52%"],
        radius: isMobile ? "57%" : "67%",
        splitNumber: 4,
        axisName: {
          color: "#a1a1aa",
          fontSize: isMobile ? 10 : 11,
          fontFamily: '"Chakra Petch", sans-serif',
          fontWeight: 500,
        },
        axisNameGap: isMobile ? 8 : 12,
        axisLine: {
          lineStyle: { color: "rgba(255, 255, 255, 0.09)" },
        },
        splitLine: {
          lineStyle: { color: "rgba(255, 255, 255, 0.08)" },
        },
        splitArea: {
          areaStyle: {
            color: ["rgba(255, 255, 255, 0.012)", "rgba(255, 255, 255, 0.028)"],
          },
        },
        indicator: RADAR_AXES.map((axis) => ({
          name: axis.label,
          max: 100,
        })),
      },
      series: [
        {
          name: "Driver DNA",
          type: "radar",
          symbol: "circle",
          symbolSize: 5,
          data: [
            {
              value: valsA,
              name: labelA,
              lineStyle: { color: colorA, width: 2.3, type: "solid" },
              itemStyle: { color: colorA },
              areaStyle: { color: hexToRgba(colorA, 0.22) },
            },
            {
              value: valsB,
              name: labelB,
              lineStyle: { color: colorB, width: 2.3, type: "dashed" },
              itemStyle: { color: colorB },
              areaStyle: { color: hexToRgba(colorB, 0.18) },
            },
          ],
        },
      ],
    };
  }, [colorA, colorB, driverA.radar, driverB.radar, isMobile, labelA, labelB, prefersReducedMotion]);

  // 2. Overlaid Points through the season Option
  const progressionOption = useMemo<EChartsOption>(() => {
    const mapA = new Map(driverA.progression.map((p) => [p.round, p]));
    const mapB = new Map(driverB.progression.map((p) => [p.round, p]));

    const maxRoundA = driverA.progression.reduce((m, p) => Math.max(m, p.round), 0);
    const maxRoundB = driverB.progression.reduce((m, p) => Math.max(m, p.round), 0);
    const maxRounds = Math.max(maxRoundA, maxRoundB, 1);

    const rounds = Array.from({ length: maxRounds }, (_, i) => i + 1);
    const seriesA = rounds.map((r) => mapA.get(r)?.points ?? null);
    const seriesB = rounds.map((r) => mapB.get(r)?.points ?? null);

    return {
      animation: !prefersReducedMotion,
      animationDuration: 500,
      grid: {
        top: 22,
        left: isMobile ? 38 : 48,
        right: isMobile ? 16 : 108,
        bottom: 30,
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: {
          type: "line",
          lineStyle: {
            color: "rgba(255, 255, 255, 0.22)",
            type: "dashed",
          },
        },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          const first = list[0] as { dataIndex?: number } | undefined;
          const idx = first?.dataIndex ?? 0;
          const round = rounds[idx];
          const pA = mapA.get(round);
          const pB = mapB.get(round);

          const rowHtml = (
            tag: string,
            color: string,
            dashed: boolean,
            item: DriverSeasonProfile["progression"][number] | undefined,
          ) => {
            const swatch = dashed
              ? `<span style="display:inline-block;width:12px;border-top:2px dashed ${color};vertical-align:middle;"></span>`
              : `<span style="display:inline-block;width:12px;height:2.5px;border-radius:2px;background:${color};vertical-align:middle;"></span>`;
            if (!item) {
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:3px 0;color:#71717a;">
                  <span style="display:inline-flex;align-items:center;gap:6px;">${swatch}<span>${escapeHtml(tag)}</span></span>
                  <span style="font-family:'Chakra Petch',sans-serif;">—</span>
                </div>
              `;
            }
            const gpName = formatShortGpLabel(item.raceShortName);
            return `
              <div style="padding:3px 0;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
                  <span style="display:inline-flex;align-items:center;gap:6px;font-weight:600;color:#f4f4f5;">
                    ${swatch}
                    <span style="font-family:'Chakra Petch',sans-serif;">${escapeHtml(tag)}</span>
                  </span>
                  <span style="font-family:'Chakra Petch',sans-serif;font-weight:700;color:${color};font-variant-numeric:tabular-nums;">
                    ${formatPointsValue(item.points)} pts
                  </span>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-left:18px;font-size:10px;color:#94a3b8;">
                  <span>${escapeHtml(gpName)}</span>
                  <span style="font-family:'Chakra Petch',sans-serif;">Fin ${escapeHtml(item.finishText || "—")} · WDC P${item.position}</span>
                </div>
              </div>
            `;
          };

          const deltaHtml =
            pA && pB
              ? (() => {
                  const delta = pB.points - pA.points;
                  const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
                  const col = delta > 0 ? colorB : delta < 0 ? colorA : "#a1a1aa";
                  return `
                    <div style="margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;font-size:10px;font-family:'Chakra Petch',sans-serif;">
                      <span style="color:#94a3b8;">Points Δ (${escapeHtml(labelB)} − ${escapeHtml(labelA)})</span>
                      <span style="color:${col};font-weight:700;">${sign}${formatPointsValue(Math.abs(delta))} pts</span>
                    </div>
                  `;
                })()
              : "";

          return `
            <div style="min-width:228px">
              <div style="margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);font-family:'Chakra Petch',sans-serif;font-size:11px;font-weight:700;color:#e6e8ec;">
                Round ${round}
              </div>
              ${rowHtml(labelA, colorA, false, pA)}
              ${rowHtml(labelB, colorB, true, pB)}
              ${deltaHtml}
            </div>
          `;
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: rounds.map((r) => `R${r}`),
        axisLabel: {
          interval: isMobile ? 3 : 1,
          color: "#8b93a7",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      yAxis: {
        type: "value",
        name: "Pts",
        nameTextStyle: {
          color: "#71717a",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          padding: [0, 0, 0, -20],
        },
        min: 0,
      },
      labelLayout: {
        moveOverlap: "shiftY",
      },
      series: [
        {
          name: labelA,
          type: "line",
          smooth: 0.16,
          connectNulls: true,
          showSymbol: false,
          symbol: "circle",
          symbolSize: 6,
          data: seriesA,
          lineStyle: {
            width: 2.6,
            color: colorA,
            type: "solid",
          },
          itemStyle: {
            color: colorA,
          },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: hexToRgba(colorA, 0.18) },
                { offset: 1, color: hexToRgba(colorA, 0.0) },
              ],
            },
          },
          endLabel: {
            show: !isMobile,
            distance: 8,
            color: colorA,
            backgroundColor: "rgba(10, 12, 17, 0.9)",
            borderColor: hexToRgba(colorA, 0.35),
            borderWidth: 1,
            borderRadius: 4,
            padding: [2, 5],
            fontFamily: '"Chakra Petch", sans-serif',
            fontSize: 10,
            fontWeight: 700,
            formatter: (p: { value?: unknown }) => {
              const v = typeof p.value === "number" ? formatPointsValue(p.value) : "";
              return `${labelA} · ${v}`;
            },
          },
        },
        {
          name: labelB,
          type: "line",
          smooth: 0.16,
          connectNulls: true,
          showSymbol: false,
          symbol: "diamond",
          symbolSize: 7,
          data: seriesB,
          lineStyle: {
            width: 2.6,
            color: colorB,
            type: [6, 4],
          },
          itemStyle: {
            color: colorB,
          },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: hexToRgba(colorB, 0.12) },
                { offset: 1, color: hexToRgba(colorB, 0.0) },
              ],
            },
          },
          endLabel: {
            show: !isMobile,
            distance: 8,
            color: colorB,
            backgroundColor: "rgba(10, 12, 17, 0.9)",
            borderColor: hexToRgba(colorB, 0.35),
            borderWidth: 1,
            borderRadius: 4,
            padding: [2, 5],
            fontFamily: '"Chakra Petch", sans-serif',
            fontSize: 10,
            fontWeight: 700,
            formatter: (p: { value?: unknown }) => {
              const v = typeof p.value === "number" ? formatPointsValue(p.value) : "";
              return `${labelB} · ${v}`;
            },
          },
        },
      ],
    };
  }, [colorA, colorB, driverA.progression, driverB.progression, isMobile, labelA, labelB, prefersReducedMotion]);

  const hasProgression =
    driverA.progression.length > 0 || driverB.progression.length > 0;

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: 6-Axis Driver DNA Radar Chart */}
      <Card className="flex flex-col lg:col-span-5">
        <CardHeader>
          <div className="space-y-0.5">
            <CardTitle className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-red-400" />
              6-Axis Driver DNA Radar
            </CardTitle>
            <CardDescription>
              Each skill is scored 0–100 for that season. A bigger shape is a stronger all-round season.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-zinc-200">
              <span
                className="inline-block h-[2.5px] w-3 rounded-full"
                style={{ backgroundColor: colorA }}
              />
              {labelA}
            </span>
            <span className="inline-flex items-center gap-1.5 text-zinc-200">
              <span
                className="inline-block w-3"
                style={{ borderTop: `2px dashed ${colorB}`, height: 0 }}
              />
              {labelB}
            </span>
          </div>
        </CardHeader>
        <CardContent className="flex-1 pt-2">
          <EChartBox
            option={radarOption}
            height={isMobile ? 290 : 335}
            exportName={`slipstream-dna-${driverA.driverCode}-${driverA.seasonYear}-vs-${driverB.driverCode}-${driverB.seasonYear}`}
          />
        </CardContent>
      </Card>

      {/* Right: Overlaid Cumulative Championship Points Progression */}
      <Card className="flex flex-col lg:col-span-7">
        <CardHeader>
          <div className="space-y-0.5">
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              Cumulative Championship Points Progression
            </CardTitle>
            <CardDescription>
              Running points total after each race. Solid line: {labelA}. Dashed line: {labelB}.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span
              className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5"
              style={{
                borderColor: hexToRgba(colorA, 0.35),
                backgroundColor: hexToRgba(colorA, 0.1),
                color: getTextSafeConstructorColor(colorA),
              }}
            >
              <span
                className="inline-block h-[2.5px] w-3 rounded-full"
                style={{ backgroundColor: colorA }}
              />
              {labelA}: {formatPointsValue(driverA.points)} pts
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5"
              style={{
                borderColor: hexToRgba(colorB, 0.35),
                backgroundColor: hexToRgba(colorB, 0.1),
                color: getTextSafeConstructorColor(colorB),
              }}
            >
              <span
                className="inline-block w-3"
                style={{ borderTop: `2px dashed ${colorB}`, height: 0 }}
              />
              {labelB}: {formatPointsValue(driverB.points)} pts
            </span>
          </div>
        </CardHeader>
        <CardContent className="flex-1 pt-2">
          {hasProgression ? (
            <EChartBox
              option={progressionOption}
              height={isMobile ? 290 : 335}
              exportName={`slipstream-points-${driverA.driverCode}-${driverA.seasonYear}-vs-${driverB.driverCode}-${driverB.seasonYear}`}
            />
          ) : (
            <div className="flex h-[290px] sm:h-[335px] items-center justify-center rounded-lg border border-dashed border-white/[0.08] font-mono text-xs text-zinc-500">
              No championship round progression recorded for this pair yet.
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
