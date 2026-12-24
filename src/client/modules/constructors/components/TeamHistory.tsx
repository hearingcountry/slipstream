import { useMemo } from "react";
import type { ConstructorHistory } from "@shared/types";
import { EChartBox } from "@/components/charts/EChartBox";
import type { EChartsOption } from "@/lib/echarts";
import { useIsMobile } from "@/hooks/useViewport";
import { escapeHtml } from "@/modules/compare";

const TITLE_COLOR = "#facc15";

function buildOption({ seasons, lineage }: ConstructorHistory, color: string, compact: boolean): EChartsOption {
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
        const place = season.position == null ? "No championship position" : season.position === 1 ? "Champion" : `P${season.position}`;
        return `<b>${season.year} · ${escapeHtml(season.name)}</b><br/>${place}<br/>${season.points} points · ${season.wins} ${season.wins === 1 ? "win" : "wins"}`;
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
  const option = useMemo(() => buildOption(history, color, isMobile), [history, color, isMobile]);
  const { lineage, seasons } = history;
  if (seasons.length < 2) return null;
  const best = Math.min(...seasons.map((season) => season.position ?? Number.POSITIVE_INFINITY));
  const titles = seasons.filter((season) => season.position === 1);

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="font-semibold text-white">Season by season since {seasons[0].year}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        {lineage.length > 1
          ? `${teamName} is one chapter of a team that has raced under ${new Set(lineage.map((entry) => entry.name)).size} names. `
          : ""}
        {titles.length > 0
          ? `It finished first in ${titles.length} ${titles.length === 1 ? "season" : "seasons"}, most recently in ${titles[titles.length - 1].year}.`
          : Number.isFinite(best) ? `Its best championship finish is P${best}.` : ""}
      </p>
      <div role="img" aria-label={`Championship position of ${teamName} in each season from ${seasons[0].year} to ${seasons[seasons.length - 1].year}`} className="mt-4">
        <EChartBox option={option} height={isMobile ? 220 : 280} exportName={`${teamName}-history`} />
      </div>
      {lineage.length > 1 && (
        <ol aria-label="Team names over the years" className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {lineage.map((entry) => (
            <li key={`${entry.constructorId}-${entry.yearFrom}`} className="text-zinc-200">
              {entry.name} <span className="tabular-nums text-zinc-400">{entry.yearFrom === entry.yearTo ? entry.yearFrom : `${entry.yearFrom}–${entry.yearTo ?? "now"}`}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-xs text-zinc-400">Source: <a className="underline" href="https://github.com/f1db/f1db" target="_blank" rel="noreferrer">F1DB</a>, CC BY 4.0.</p>
    </section>
  );
}
