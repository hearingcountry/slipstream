import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { compoundName, sessionTitle, t, type Locale, type MessageKey } from "@/lib/i18n";

const COMPOUND_LABEL: Record<string, MessageKey> = { hard: "race.compound.hard", medium: "race.compound.medium", soft: "race.compound.soft" };
import { useMemo } from "react";
import { echarts, type EChartsOption } from "@/lib/echarts";
import { CircleDot, Layers } from "@/components/ui/icons";
import { COMPOUND_COLORS } from "@shared/f1-constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { EChartBox } from "@/components/charts/EChartBox";
import { useIsMobile } from "@/hooks/useViewport";
import {
  buildDriverStints,
  buildNumericMarkAreaData,
  isRaceLikeSession,
  type DriverMeta,
  type DriverStint,
  type ParsedLap,
  type TrackStatusBand,
} from "./race-utils";

interface TyreStrategyChartProps {
  laps: ParsedLap[];
  orderedDrivers: string[];
  driverMap: Map<string, DriverMeta>;
  trackStatusBands: TrackStatusBand[];
  totalLaps: number;
  activeSession: string;
  loading?: boolean;
  highlightedSet?: Set<string> | null;
}

interface StintDatum {
  // [driverIdx, startX, endX, stintNum, lapCount, startLap, endLap, startLife, endLife, freshFlag, pitAtEndFlag]
  value: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  compound: string;
  driverCode: string;
}

interface CustomRenderParams {
  dataIndex: number;
  coordSys: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

interface CustomRenderApi {
  value: (idx: number) => number;
  coord: (val: [number, number]) => [number, number];
  size?: (val: [number, number]) => [number, number];
}

export function TyreStrategyChart({
  laps,
  orderedDrivers,
  driverMap,
  trackStatusBands,
  totalLaps,
  activeSession,
  loading = false,
  highlightedSet = null,
}: TyreStrategyChartProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const isMobile = useIsMobile();
  const isRaceLike = isRaceLikeSession(activeSession);

  const { driversWithStints, stintItems, usedCompounds, totalTransitions } = useMemo(() => {
    const stintMap = buildDriverStints(laps, orderedDrivers);
    const activeDrivers = orderedDrivers.filter((code) => (stintMap.get(code)?.length ?? 0) > 0);
    const items: StintDatum[] = [];
    const compoundSet = new Set<string>();
    let transitions = 0;

    activeDrivers.forEach((code, drvIdx) => {
      const stints: DriverStint[] = stintMap.get(code) ?? [];
      stints.forEach((s, idx) => {
        compoundSet.add(s.compound);
        const hasTransitionAfter = s.pitAtEnd || idx < stints.length - 1;
        if (hasTransitionAfter) transitions += 1;
        items.push({
          value: [
            drvIdx,
            Math.max(0, s.startLap - 1),
            s.endLap,
            s.stintNumber,
            s.lapCount,
            s.startLap,
            s.endLap,
            s.startTyreLife ?? -1,
            s.endTyreLife ?? -1,
            s.fresh ? 1 : 0,
            hasTransitionAfter ? 1 : 0,
          ],
          compound: s.compound,
          driverCode: code,
        });
      });
    });

    const orderedCompounds = ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET", "UNKNOWN"].filter(
      (c) => compoundSet.has(c),
    );

    return {
      driversWithStints: activeDrivers,
      stintItems: items,
      usedCompounds: orderedCompounds,
      totalTransitions: transitions,
    };
  }, [laps, orderedDrivers]);

  const hasGridColumn = useMemo(
    () =>
      isRaceLike &&
      driversWithStints.some((code) => {
        const meta = driverMap.get(code);
        const g = meta?.gridPosition;
        return (
          (g != null && g >= 1 && g <= 30) ||
          meta?.gridPositionText?.toUpperCase() === "PL"
        );
      }),
    [isRaceLike, driversWithStints, driverMap],
  );

  const chartHeight = Math.max(360, driversWithStints.length * 27 + 84);

  const option = useMemo<EChartsOption>(() => {
    if (driversWithStints.length === 0) return {};

    const markAreaData = buildNumericMarkAreaData(trackStatusBands, totalLaps, 9);

    // Build rich styles for team-color Y-axis strips + highlight dimming
    const yRich: Record<string, Record<string, string | number>> = {
      pos: {
        color: "#71717a",
        fontSize: isMobile ? 9 : 10,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 16 : 20,
        align: "right",
      },
      posDim: {
        color: "rgba(113,113,122,0.38)",
        fontSize: isMobile ? 9 : 10,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 16 : 20,
        align: "right",
      },
      drv: {
        color: "#f4f4f6",
        fontSize: isMobile ? 10 : 11,
        fontWeight: 700,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 26 : 32,
        align: "left",
      },
      drvDim: {
        color: "rgba(161,161,170,0.35)",
        fontSize: isMobile ? 10 : 11,
        fontWeight: 500,
        fontFamily: '"Chakra Petch", sans-serif',
        width: isMobile ? 26 : 32,
        align: "left",
      },
    };

    driversWithStints.forEach((code, idx) => {
      const teamColor = driverMap.get(code)?.teamColor ?? "#71717a";
      const isHi = highlightedSet === null || highlightedSet.has(code);
      yRich[`t${idx}`] = {
        backgroundColor: teamColor,
        width: 3,
        height: 12,
        borderRadius: 1.5,
        opacity: isHi ? 1 : 0.28,
      };
    });

    const renderStintItem = (params: CustomRenderParams, api: CustomRenderApi) => {
      const dataIndex = params.dataIndex;
      const datum = stintItems[dataIndex];
      if (!datum) return null;

      const drvIdx = api.value(0);
      const startX = api.value(1);
      const endX = api.value(2);
      const lapCount = api.value(4);
      const hasTransitionAfter = api.value(10) === 1;

      const startCoord = api.coord([startX, drvIdx]);
      const endCoord = api.coord([endX, drvIdx]);
      const rowHeight = api.size?.([0, 1])?.[1] ?? 24;
      const barHeight = Math.max(12, Math.min(19, rowHeight * 0.68));

      const rawWidth = Math.max(4, endCoord[0] - startCoord[0]);
      const gap = rawWidth > 8 ? 2 : 0.5;
      const x = startCoord[0] + gap * 0.5;
      const width = Math.max(3, rawWidth - gap);
      const y = startCoord[1] - barHeight / 2;

      const coordSys = params.coordSys;
      const rectShape = echarts.graphic.clipRectByRect(
        { x, y, width, height: barHeight },
        { x: coordSys.x, y: coordSys.y, width: coordSys.width, height: coordSys.height },
      );

      if (!rectShape) return null;

      const isHi = highlightedSet === null || highlightedSet.has(datum.driverCode);
      const barOpacity = isHi ? 0.94 : 0.24;
      const palette = COMPOUND_COLORS[datum.compound] ?? COMPOUND_COLORS.UNKNOWN;
      const showFullLabel = rectShape.width >= 44;
      const showShortLabel = rectShape.width >= 16;
      const textLabel = showFullLabel
        ? `${palette.short} · ${lapCount}L`
        : showShortLabel
          ? palette.short
          : "";

      const children: Array<Record<string, unknown>> = [
        {
          type: "rect",
          shape: {
            ...rectShape,
            r: 4,
          },
          style: {
            fill: palette.bg,
            stroke: palette.border,
            lineWidth: 1,
            opacity: barOpacity,
          },
        },
      ];

      if (textLabel) {
        children.push({
          type: "text",
          silent: true,
          style: {
            x: rectShape.x + rectShape.width / 2,
            y: rectShape.y + rectShape.height / 2 + 0.5,
            text: textLabel,
            fill: palette.text,
            opacity: isHi ? 1 : 0.45,
            font: "700 10px 'Chakra Petch', sans-serif",
            align: "center",
            verticalAlign: "middle",
          },
        });
      }

      // Pit stop / run boundary notch with #08090c dark outer stroke so it pops cleanly over white HARD bars
      if (
        hasTransitionAfter &&
        endCoord[0] >= coordSys.x &&
        endCoord[0] <= coordSys.x + coordSys.width
      ) {
        children.push(
          {
            type: "line",
            silent: true,
            shape: {
              x1: endCoord[0],
              y1: y - 2.5,
              x2: endCoord[0],
              y2: y + barHeight + 2.5,
            },
            style: {
              stroke: "#08090c",
              lineWidth: 3.8,
              opacity: isHi ? 0.95 : 0.35,
            },
          },
          {
            type: "line",
            silent: true,
            shape: {
              x1: endCoord[0],
              y1: y - 2,
              x2: endCoord[0],
              y2: y + barHeight + 2,
            },
            style: {
              stroke: "#f8fafc",
              lineWidth: 1.5,
              opacity: isHi ? 0.9 : 0.3,
            },
          },
        );
      }

      return {
        type: "group",
        children,
      };
    };

    const customSeries = {
      name: t("race.tyreStints", locale),
      type: "custom" as const,
      renderItem: renderStintItem,
      encode: {
        x: [1, 2],
        y: 0,
      },
      data: stintItems,
      ...(markAreaData.length > 0
        ? {
            markArea: {
              silent: true,
              data: markAreaData,
            },
          }
        : {}),
    };

    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { dataIndex?: number };
          const datum = p.dataIndex != null ? stintItems[p.dataIndex] : undefined;
          if (!datum) return "";
          const [
            ,
            ,
            ,
            stintNum,
            lapCount,
            startLap,
            endLap,
            startLife,
            endLife,
            freshFlag,
            pitFlag,
          ] = datum.value;
          const meta = driverMap.get(datum.driverCode);
          const palette = COMPOUND_COLORS[datum.compound] ?? COMPOUND_COLORS.UNKNOWN;
          const lifeText =
            startLife >= 0 && endLife >= 0
              ? t("tyre.life", locale, { a: startLife, b: endLife })
              : endLife >= 0
                ? t("tyre.lifeEnd", locale, { b: endLife })
                : "—";

          const boundaryText = isRaceLike
            ? t("tyre.pitStop", locale, { n: endLap })
            : t("tyre.boxed", locale, { n: endLap });

          return `<div style="min-width:198px;line-height:1.55;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(255,255,255,0.1);">
              <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;">
                <span style="width:8px;height:8px;border-radius:999px;background:${meta?.teamColor ?? "#999"};"></span>
                <span>${datum.driverCode}</span>
                <span style="font-weight:400;color:#a1a1aa;font-size:11px;">${meta?.shortName ?? ""}</span>
              </span>
              <span style="display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:4px;background:${palette.bg};color:${palette.text};font-family:'Chakra Petch',sans-serif;font-size:10px;font-weight:700;">
                ${COMPOUND_LABEL[datum.compound.toLowerCase()] ? t(COMPOUND_LABEL[datum.compound.toLowerCase()], locale) : datum.compound}
              </span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:11px;"><span style="color:#8b92a5;">${isRaceLike ? t("tyre.stintNo", locale) : t("tyre.runNo", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${isRaceLike ? t("tyre.stint", locale) : t("tyre.run", locale)} ${stintNum}</span></div>
            <div style="display:flex;justify-content:space-between;font-size:11px;"><span style="color:#8b92a5;">${t("race.lapSpan", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">L${startLap} → L${endLap} (${lapCount}L)</span></div>
            <div style="display:flex;justify-content:space-between;font-size:11px;"><span style="color:#8b92a5;">${t("race.tyreLife", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${lifeText}</span></div>
            <div style="display:flex;justify-content:space-between;font-size:11px;"><span style="color:#8b92a5;">${t("race.setCondition", locale)}</span><span>${freshFlag ? t("tyre.fresh", locale) : t("tyre.used", locale)}</span></div>
            ${pitFlag ? `<div style="margin-top:4px;font-size:10px;color:${isRaceLike ? "#fbbf24" : "#94a3b8"};font-family:'Chakra Petch',sans-serif;">${boundaryText}</div>` : ""}
          </div>`;
        },
      },
      grid: isMobile
        ? {
            left: 66,
            right: 14,
            top: 20,
            bottom: 26,
          }
        : {
            left: 84,
            right: 26,
            top: 26,
            bottom: 36,
          },
      xAxis: {
        type: "value",
        min: 0,
        max: Math.max(1, totalLaps),
        interval: totalLaps > 45 ? 10 : totalLaps > 20 ? 5 : 2,
        axisPointer: {
          show: true,
          snap: false,
          label: { show: false },
          lineStyle: { color: "rgba(255,255,255,0.22)", type: "dashed" },
        },
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          fontFamily: '"Chakra Petch", sans-serif',
          hideOverlap: true,
          formatter: (v: number) => (v === 0 ? "0" : `L${v}`),
        },
        name: t("race.lapNumber", locale),
        nameLocation: "middle",
        nameGap: isMobile ? 16 : 24,
        nameTextStyle: { color: "#71717a", fontSize: isMobile ? 9 : 10 },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: driversWithStints,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          margin: isMobile ? 6 : 10,
          formatter: (code: string, idx: number) => {
            const meta = driverMap.get(code);
            const rawRank = meta?.finishOrder;
            const rankNum =
              rawRank != null && rawRank > 0 && rawRank < 100 ? rawRank : idx + 1;
            const posStr = String(rankNum).padStart(2, "0");
            const isHi = highlightedSet === null || highlightedSet.has(code);
            return `{${isHi ? "pos" : "posDim"}|${posStr}} {t${idx}|} {${isHi ? "drv" : "drvDim"}|${code}}`;
          },
          rich: yRich,
        },
      },
      series: [customSeries],
    };
  }, [locale, 
    driversWithStints,
    stintItems,
    trackStatusBands,
    totalLaps,
    driverMap,
    highlightedSet,
    isRaceLike,
    isMobile,
  ]);

  return (
    <Card>
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-red-400" />
            <CardTitle>
              {isRaceLike ? t("race.tyreTitle", locale) : t("race.tyreSetsTitle", locale)}
            </CardTitle>
            {totalTransitions > 0 && (
              <Badge variant="mono" className="text-xs">
                {totalTransitions} {isRaceLike ? t("race.pitStops", locale) : t("race.garageRuns", locale)}
              </Badge>
            )}
          </div>
          <CardDescription>
            {isRaceLike ? (
              <>
                {t("race.stintDescA", locale)}
                <GlossaryTerm term="Stint">{t("race.stintDescMid", locale)}</GlossaryTerm>
                {t("race.stintDescB", locale)}
              </>
            ) : (
              t("race.noStintDesc", locale)
            )}
          </CardDescription>
        </div>

        {/* Pirelli Compound Legend */}
        <div className="flex flex-wrap items-center gap-1.5">
          {usedCompounds.map((comp) => {
            const palette = COMPOUND_COLORS[comp] ?? COMPOUND_COLORS.UNKNOWN;
            return (
              <span
                key={comp}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-surface-raised px-2 py-0.5 text-xs font-medium text-zinc-200"
              >
                <span
                  className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full font-mono text-xs font-bold"
                  style={{ backgroundColor: palette.bg, color: palette.text }}
                >
                  {palette.short}
                </span>
                <span className="capitalize">{compoundName(comp, locale).toLowerCase()}</span>
              </span>
            );
          })}
        </div>
      </CardHeader>

      <CardContent>
        {!loading && driversWithStints.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-surface-sunken px-6 py-12 text-center">
            <CircleDot className="h-6 w-6 text-zinc-500" />
            <p className="text-sm font-medium text-zinc-300">
              {t("tyre.noStint", locale, { session: sessionTitle(activeSession, locale) })}
            </p>
            <p className="text-xs text-zinc-500">
              {t("race.noCompoundData", locale)}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {stintItems.length > 0 && (
              <div className="grid gap-2 rounded-xl border border-white/[0.07] bg-surface-sunken p-3 text-xs text-zinc-300 sm:grid-cols-3">
                <div>
                  <span className="block text-[11px] font-semibold text-zinc-400">
                    {locale === "id" ? "Pola pit stop" : "Pit stop pattern"}
                  </span>
                  <span className="font-medium text-white">
                    {locale === "id"
                      ? `${driversWithStints.length} pembalap · rata-rata ${(totalTransitions / Math.max(1, driversWithStints.length)).toFixed(1).replace(".", ",")} kali ganti ban`
                      : `${driversWithStints.length} drivers · avg ${(totalTransitions / Math.max(1, driversWithStints.length)).toFixed(1)} tyre changes`}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-zinc-400">
                    {locale === "id" ? "Stint terpanjang" : "Longest stint"}
                  </span>
                  <span className="font-medium text-white">
                    {(() => {
                      const longest = stintItems.reduce((a, b) => (b.value[4] > a.value[4] ? b : a), stintItems[0]!);
                      const driverCode = driversWithStints[longest.value[0]] ?? "";
                      const laps = longest.value[4];
                      return locale === "id"
                        ? `${driverCode}: ${laps} lap (${longest.compound})`
                        : `${driverCode}: ${laps} laps (${longest.compound})`;
                    })()}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-zinc-400">
                    {locale === "id" ? "Aturan dasar" : "Key rule"}
                  </span>
                  <span className="text-zinc-300">
                    {locale === "id"
                      ? "Balapan kering wajib memakai minimal 2 kompon ban berbeda."
                      : "Dry races require using at least 2 different dry compounds."}
                  </span>
                </div>
              </div>
            )}
            <EChartBox
              option={option}
              height={chartHeight}
              group={isRaceLike && hasGridColumn ? "race-laps" : undefined}
              loading={loading}
              exportName={`tyre-strategy-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
              summary={
                locale === "id"
                  ? "Linimasa pemakaian kompon ban tiap pembalap sepanjang balapan."
                  : "Tyre compound timeline for each driver across the race."
              }
              explain={{
                summary:
                  locale === "id"
                    ? "Linimasa pemakaian kompon ban tiap pembalap sepanjang balapan."
                    : "Tyre compound timeline for each driver across the race.",
                measures:
                  locale === "id"
                    ? "Jenis ban (Soft/Medium/Hard/Inter/Wet) dan berapa lap tiap set ban dipakai (satu stint) sebelum pit stop."
                    : "Which tyre compound each driver ran and how many laps each stint lasted before pitting.",
                howToRead:
                  locale === "id"
                    ? "Tiap pergantian warna menandai pit stop. Ban Soft lebih cepat tetapi cepat habis; ban Hard lebih awet."
                    : "Each colour change marks a pit stop. Soft tyres are faster early; Hard tyres run longer.",
                finding:
                  stintItems.length > 0
                    ? locale === "id"
                      ? `Tercatat ${stintItems.length} stint ban dan ${totalTransitions} pergantian ban.`
                      : `Recorded ${stintItems.length} tyre stints and ${totalTransitions} compound changes.`
                    : null,
                emptyNote:
                  locale === "id"
                    ? "Data strategi ban belum tersedia."
                    : "Tyre strategy data is unavailable.",
              }}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
