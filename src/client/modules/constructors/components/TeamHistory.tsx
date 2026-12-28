import { useMemo } from "react";
import type { ConstructorHistory } from "@shared/types";
import { EChartBox } from "@/components/charts/EChartBox";
import type { EChartsOption } from "@/lib/echarts";
import { useIsMobile } from "@/hooks/useViewport";
import { escapeHtml, formatPointsValue } from "@/modules/compare";
import { t, type Locale } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

const TITLE_COLOR = "#facc15";

function buildOption({ seasons, lineage }: ConstructorHistory, color: string, compact: boolean, locale: Locale): EChartsOption {
  const [titleSize, dotSize] = compact ? [8, 3] : [11, 6];
  const years = seasons.map((season) => String(season.year));
  const worst = Math.max(10, ...seasons.map((season) => season.position ?? 0));
  const present = new Set(years);
  return {
    grid: { left: 36, right: 16, top: lineage.length > 0 && !compact ? 34 : 16, bottom: 28 },
    tooltip: {
      trigger: "axis",
      formatter: (params: unknown) => {
        const index = (params as Array<{ dataIndex: number }>)[0]?.dataIndex;
        const season = index == null ? undefined : seasons[index];
        if (!season) return "";
        const place = season.position == null ? t("ctor.history.tip.none", locale) : season.position === 1 ? t("ctor.history.tip.champion", locale) : `P${season.position}`;
        const tip = t("ctor.history.tip", locale, { points: formatPointsValue(season.points, locale), wins: t(season.wins === 1 ? "ctor.wins.one" : "ctor.wins.other", locale, { n: season.wins }) });
        return `<b>${season.year} · ${escapeHtml(season.name)}</b><br/>${place}<br/>${tip}`;
      },
    },
    xAxis: { type: "category", data: years, boundaryGap: true },
    yAxis: {
      type: "value", inverse: true, min: 1, max: worst, minInterval: 1,
      axisLabel: { formatter: (value: number) => `P${value}` },
    },
    series: [
      {
        type: "line",
        connectNulls: false,
        showAllSymbol: true,
        lineStyle: { width: 2.5, color },
        data: seasons.map((season) => ({
          value: season.position,
          symbol: "circle",
          symbolSize: season.position === 1 ? titleSize : dotSize,
          itemStyle: { color: season.position === 1 ? TITLE_COLOR : color },
        })),
        // Alternating bands show when the team changed its name.
        markArea: {
          silent: true,
          label: { show: !compact, color: "#d4d4d8", fontSize: 11, position: "top" },
          data: lineage.flatMap((entry, index) => {
            const from = String(entry.yearFrom);
            const to = String(Math.min(entry.yearTo ?? seasons[seasons.length - 1].year, seasons[seasons.length - 1].year));
            if (!present.has(from) || !present.has(to)) return [];
            return [[
              { name: entry.name, xAxis: from, itemStyle: { color: index % 2 ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.015)" } },
              { xAxis: to },
            ]] as never;
          }),
        },
      },
    ],
  };
}

export function TeamHistory({ history, teamName, color }: { history: ConstructorHistory; teamName: string; color: string }) {
  const isMobile = useIsMobile();
  const locale = useSlipstreamStore((s) => s.language);
  const option = useMemo(() => buildOption(history, color, isMobile, locale), [history, color, isMobile, locale]);
  const { lineage, seasons } = history;
  if (seasons.length < 2) return null;
  const best = Math.min(...seasons.map((season) => season.position ?? Number.POSITIVE_INFINITY));
  const titles = seasons.filter((season) => season.position === 1);

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="font-semibold text-white">{t("ctor.history.heading", locale, { year: seasons[0].year })}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        {lineage.length > 1
          ? t("ctor.history.chapter", locale, { team: teamName, n: new Set(lineage.map((entry) => entry.name)).size })
          : ""}
        {titles.length > 0
          ? t(titles.length === 1 ? "ctor.history.titles.one" : "ctor.history.titles.other", locale, { n: titles.length, year: titles[titles.length - 1].year })
          : Number.isFinite(best) ? t("ctor.history.best", locale, { pos: best }) : ""}
      </p>
      <div role="img" aria-label={t("ctor.history.chart", locale, { team: teamName, from: seasons[0].year, to: seasons[seasons.length - 1].year })} className="mt-4">
        <EChartBox option={option} height={isMobile ? 220 : 280} exportName={`${teamName}-history`} />
      </div>
      {lineage.length > 1 && (
        <ol aria-label={t("ctor.history.names", locale)} className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {lineage.map((entry) => (
            <li key={`${entry.constructorId}-${entry.yearFrom}`} className="text-zinc-200">
              {entry.name} <span className="tabular-nums text-zinc-400">{entry.yearFrom === entry.yearTo ? entry.yearFrom : `${entry.yearFrom}–${entry.yearTo ?? t("ctor.history.now", locale)}`}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-xs text-zinc-400">{t("ctor.history.source", locale)} <a className="underline" href="https://github.com/f1db/f1db" target="_blank" rel="noreferrer">F1DB</a>, CC BY 4.0.</p>
    </section>
  );
}
