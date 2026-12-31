import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { useEffect, useId, useRef, useState } from "react";
import { Download, Info } from "@/components/ui/icons";
import { echarts, SLIPSTREAM_ECHARTS_THEME, type ECharts, type EChartsOption } from "@/lib/echarts";
import { chartWatermarkContext, stampWatermarkOnDataUrl } from "@/lib/watermark";
import { cn } from "@/lib/utils";
import type { ChartExplanation } from "./chart-explain";

export interface EChartBoxProps {
  option: EChartsOption;
  className?: string;
  height?: number | string;
  group?: string;
  loading?: boolean;
  exportName?: string;
  notMerge?: boolean;
  /** Component types to replace (matched by id) when merging, e.g. "series". */
  replaceMerge?: string;
  onChartReady?: (instance: ECharts) => void;
  onAxisPointerUpdate?: (axisValue: number | string | null) => void;
  onMouseLeave?: () => void;
  /** Text summary; also the chart's accessible name. */
  summary?: string;
  /** Adds an "Explain" toggle: what is measured, how to read it, one finding. */
  explain?: ChartExplanation;
  /** The numbers behind the chart, in a collapsed "Show as table" block. */
  dataTable?: { caption: string; headers: string[]; rows: string[][] };
}

// Export and Explain sit over the chart. Fine pointers (mouse) fade them in on hover; touch screens always show them.
const toolButtonClass =
  "data-touch-target inline-flex items-center gap-1 rounded-md border border-white/10 bg-surface-sunken/85 px-1.5 py-1 text-xs font-medium text-zinc-400 opacity-90 backdrop-blur transition hover:border-white/25 hover:text-zinc-100 pointer-fine:opacity-0 pointer-fine:group-hover/chart:opacity-90 pointer-fine:hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 cursor-pointer";

export function EChartBox({
  option,
  className,
  height = 360,
  group,
  loading = false,
  exportName,
  notMerge = true,
  replaceMerge,
  onChartReady,
  onAxisPointerUpdate,
  onMouseLeave,
  summary,
  explain,
  dataTable,
}: EChartBoxProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const [explainOpen, setExplainOpen] = useState(false);
  const explainId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const onAxisPointerRef = useRef(onAxisPointerUpdate);
  onAxisPointerRef.current = onAxisPointerUpdate;
  const onChartReadyRef = useRef(onChartReady);
  onChartReadyRef.current = onChartReady;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, SLIPSTREAM_ECHARTS_THEME, { renderer: "canvas" });
    chartRef.current = chart;

    if (group) {
      chart.group = group;
      echarts.connect(group);
    }

    const handleAxisPointer = (event: unknown) => {
      if (!onAxisPointerRef.current) return;
      const ev = event as { axesInfo?: Array<{ value?: number | string }> };
      const val = ev?.axesInfo?.[0]?.value ?? null;
      onAxisPointerRef.current(val);
    };

    chart.on("updateAxisPointer", handleAxisPointer);
    onChartReadyRef.current?.(chart);

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        chart.resize();
      });
    });
    observer.observe(el);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      chart.off("updateAxisPointer", handleAxisPointer);
      chart.dispose();
      chartRef.current = null;
    };
  }, [group]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (loading) {
      chart.showLoading("default", {
        text: t("chart.loading", locale),
        color: "#e10600",
        textColor: "#a1a1aa",
        maskColor: "rgba(8, 9, 12, 0.72)",
      });
    } else {
      chart.hideLoading();
      chart.setOption(option, { notMerge, replaceMerge, lazyUpdate: true });
    }
  }, [option, loading, notMerge, replaceMerge]);

  const handleExportPng = async () => {
    const chart = chartRef.current;
    if (!chart) return;
    const url = chart.getDataURL({
      type: "png",
      pixelRatio: 2,
      backgroundColor: "#0e1016",
    });

    // Stamp the Slipstream signature onto the exported chart so a shared
    // PNG still identifies where it came from.
    const watermarked = await stampWatermarkOnDataUrl(url, chartWatermarkContext(exportName));

    const link = document.createElement("a");
    link.href = watermarked ?? url;
    link.download = `${exportName ?? "slipstream-chart"}.png`;
    link.click();
  };

  return (
    <div
      className={cn("relative w-full group/chart", className)}
      onMouseLeave={onMouseLeave}
    >
      {(exportName || explain) && (
        <div className="absolute right-1.5 top-1 z-10 flex items-center gap-1">
          {explain && (
            <button
              type="button"
              onClick={() => setExplainOpen((open) => !open)}
              aria-expanded={explainOpen}
              aria-controls={explainId}
              title={t("chart.explainTitle", locale)}
              className={toolButtonClass}
            >
              <Info className="h-2.5 w-2.5" />
              {t("chart.explain", locale)}
            </button>
          )}
          {exportName && (
            <button
              type="button"
              onClick={handleExportPng}
              title={t("chart.exportPng", locale)}
              className={toolButtonClass}
            >
              <Download className="h-2.5 w-2.5" />
              PNG
            </button>
          )}
        </div>
      )}
      <div
        ref={containerRef}
        role={summary ? "img" : undefined}
        aria-label={summary}
        style={{ height: typeof height === "number" ? `${height}px` : height }}
        className="w-full"
      />
      {explain && explainOpen && (
        <div
          id={explainId}
          role="region"
          aria-label={t("chart.explanation", locale)}
          className="mt-2 space-y-1.5 rounded-lg border border-white/[0.08] bg-surface-sunken/85 px-3 py-2.5 text-xs leading-relaxed text-zinc-300"
        >
          <p>
            <span className="font-semibold text-zinc-100">{t("chart.explainMeasures", locale)}</span> {explain.measures}
          </p>
          <p>
            <span className="font-semibold text-zinc-100">{t("chart.explainHowToRead", locale)}</span> {explain.howToRead}
          </p>
          <p>
            {explain.finding ? (
              <>
                <span className="font-semibold text-zinc-100">{t("chart.explainFinding", locale)}</span> {explain.finding}
              </>
            ) : (
              explain.emptyNote
            )}
          </p>
        </div>
      )}
      {dataTable && (
        <details className="mt-2 text-xs text-zinc-300">
          <summary className="inline-flex cursor-pointer items-center rounded px-1 py-0.5 font-medium text-zinc-400 transition hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
            {t("chart.showTable", locale)}
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full font-mono tabular-nums">
              <caption className="sr-only">{dataTable.caption}</caption>
              <thead>
                <tr className="border-b border-white/10 text-left text-zinc-500">
                  {dataTable.headers.map((header) => (
                    <th key={header} scope="col" className="px-2 py-1 font-medium">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataTable.rows.map((cells, rowIdx) => (
                  <tr key={rowIdx} className="border-b border-white/[0.05]">
                    {cells.map((cell, cellIdx) => (
                      <td key={cellIdx} className="px-2 py-1">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
