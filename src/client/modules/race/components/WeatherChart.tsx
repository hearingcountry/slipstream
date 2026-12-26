import { useMemo } from "react";
import type { EChartsOption } from "@/lib/echarts";
import { CloudRain, Droplets, Sun, Thermometer, Wind } from "@/components/ui/icons";
import type { TiSessionInfo, TiWeather } from "@shared/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EChartBox } from "@/components/charts/EChartBox";
import { sessionTitle, t, formatNumber } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { useIsMobile } from "@/hooks/useViewport";
import {
  cleanTempSeries,
  extractWeatherSummary,
  formatSessionClock,
  isRaceLikeSession,
  toBool,
  toNum,
} from "./race-utils";

interface WeatherChartProps {
  weather: TiWeather | null;
  sessionInfo: TiSessionInfo | null;
  activeSession: string;
  loading?: boolean;
}

export function WeatherChart({
  weather,
  sessionInfo,
  activeSession,
  loading = false,
}: WeatherChartProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const session = sessionTitle(activeSession, locale);
  const isMobile = useIsMobile();
  const sessionStartSec = toNum(sessionInfo?.session_start_time);
  const trimThreshold =
    sessionStartSec != null && sessionStartSec > 300 ? sessionStartSec - 300 : null;

  const summary = useMemo(
    () => extractWeatherSummary(weather, trimThreshold),
    [weather, trimThreshold],
  );

  const { parsedSamples, lightsOutLabel } = useMemo(() => {
    if (!weather || !Array.isArray(weather.wT) || weather.wT.length === 0) {
      return {
        parsedSamples: [] as Array<{
          timeLabel: string;
          timeSec: number;
          trackTemp: number | null;
          airTemp: number | null;
          humidity: number | null;
          windSpeed: number | null;
          windDir: number | null;
          pressure: number | null;
          rain: number;
        }>,
        lightsOutLabel: null as string | null,
      };
    }

    const n = weather.wT.length;
    const allRows: Array<{
      timeLabel: string;
      timeSec: number;
      trackTemp: number | null;
      airTemp: number | null;
      humidity: number | null;
      windSpeed: number | null;
      windDir: number | null;
      pressure: number | null;
      rain: number;
    }> = [];

    const trackTemps = cleanTempSeries(weather.wTT);
    const airTemps = cleanTempSeries(weather.wAT);
    for (let i = 0; i < n; i++) {
      const t = toNum(weather.wT[i]);
      if (t == null) continue;
      allRows.push({
        timeLabel: formatSessionClock(t),
        timeSec: t,
        trackTemp: trackTemps[i] ?? null,
        airTemp: airTemps[i] ?? null,
        humidity: toNum(weather.wH?.[i]),
        windSpeed: toNum(weather.wWS?.[i]),
        windDir: toNum(weather.wWD?.[i]),
        pressure: toNum(weather.wP?.[i]),
        rain: toBool(weather.wR?.[i]) ? 1 : 0,
      });
    }

    const trimmed =
      trimThreshold != null
        ? allRows.filter((r) => r.timeSec >= trimThreshold)
        : allRows;
    const samples = trimmed.length >= 2 ? trimmed : allRows;

    // Locate Lights Out / Session Start sample for vertical markLine
    let startLabel: string | null = null;
    if (sessionStartSec != null && samples.length > 0) {
      const firstAtOrAfter = samples.find((s) => s.timeSec >= sessionStartSec);
      if (firstAtOrAfter) {
        startLabel = firstAtOrAfter.timeLabel;
      }
    }

    return { parsedSamples: samples, lightsOutLabel: startLabel };
  }, [weather, trimThreshold, sessionStartSec]);

  const isRaceLike = isRaceLikeSession(activeSession);

  const option = useMemo<EChartsOption>(() => {
    if (parsedSamples.length === 0) return {};

    const temps = parsedSamples
      .flatMap((s) => [s.trackTemp, s.airTemp])
      .filter((v): v is number => v !== null);
    const minT = temps.length ? Math.floor(Math.min(...temps) - 2) : 10;
    const maxT = temps.length ? Math.ceil(Math.max(...temps) + 2) : 50;

    const lightsOutMarkLine = lightsOutLabel
      ? {
          silent: true,
          symbol: "none",
          lineStyle: {
            color: "rgba(225, 6, 0, 0.75)",
            type: "dashed" as const,
            width: 1.5,
          },
          label: {
            show: true,
            position: "insideEndTop" as const,
            formatter: isRaceLike ? t("wx.lightsOut", locale) : t("wx.sessionStart", locale),
            color: "#fca5a5",
            fontSize: 9,
            fontWeight: 700,
            fontFamily: '"Chakra Petch", sans-serif',
            backgroundColor: "rgba(8,9,12,0.75)",
            padding: [2, 5],
            borderRadius: 3,
          },
          data: [{ xAxis: lightsOutLabel }],
        }
      : undefined;

    const seriesList: Array<Record<string, unknown>> = [];

    // Only include Rainfall series & legend entry when rain actually occurred
    if (summary.hasRain) {
      seriesList.push({
        name: t("wx.rainfall", locale),
        type: "bar",
        yAxisIndex: 1,
        barWidth: "95%",
        itemStyle: {
          color: "rgba(59, 130, 246, 0.35)",
        },
        data: parsedSamples.map((s) => s.rain),
        z: 1,
      });
    }

    seriesList.push(
      {
        name: t("wx.trackTemp", locale),
        type: "line",
        yAxisIndex: 0,
        smooth: 0.25,
        showSymbol: false,
        lineStyle: { color: "#f97316", width: 2.2 },
        itemStyle: { color: "#f97316" },
        areaStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: "rgba(249,115,22,0.18)" },
              { offset: 1, color: "rgba(249,115,22,0.0)" },
            ],
          },
        },
        data: parsedSamples.map((s) => s.trackTemp),
        ...(lightsOutMarkLine ? { markLine: lightsOutMarkLine } : {}),
        z: 3,
      },
      {
        name: t("wx.airTemp", locale),
        type: "line",
        yAxisIndex: 0,
        smooth: 0.25,
        showSymbol: false,
        lineStyle: { color: "#38bdf8", width: 2 },
        itemStyle: { color: "#38bdf8" },
        data: parsedSamples.map((s) => s.airTemp),
        z: 3,
      },
    );

    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      legend: {
        top: 0,
        left: isMobile ? 36 : 44,
        textStyle: { color: "#a1a1aa", fontSize: isMobile ? 10 : 11 },
        itemWidth: 14,
        itemHeight: 8,
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        borderWidth: 1,
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? (params as Array<{ dataIndex?: number }>) : [];
          const idx = arr[0]?.dataIndex;
          const s = idx != null ? parsedSamples[idx] : undefined;
          if (!s) return "";
          return `<div style="min-width:190px;line-height:1.6;">
            <div style="font-weight:700;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.1);font-family:'Chakra Petch',sans-serif;">
              ${t("wx.tipTitle", locale, { t: s.timeLabel })}
            </div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#fb923c;">${t("wx.trackTemp", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:700;">${s.trackTemp != null ? `${formatNumber(s.trackTemp, 1, locale)}°C` : "—"}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#38bdf8;">${t("wx.airTemp", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:700;">${s.airTemp != null ? `${formatNumber(s.airTemp, 1, locale)}°C` : "—"}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("wx.humidity", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${s.humidity != null ? `${Math.round(s.humidity)}%` : "—"}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("wx.wind", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${s.windSpeed != null ? `${formatNumber(s.windSpeed, 1, locale)} m/s` : "—"}${s.windDir != null ? ` (${Math.round(s.windDir)}°)` : ""}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#8b92a5;">${t("wx.pressure", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;">${s.pressure != null ? `${s.pressure.toFixed(0)} hPa` : "—"}</span></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#60a5fa;">${t("wx.rainfall", locale)}</span><span style="font-family:'Chakra Petch',sans-serif;color:${s.rain ? "#60a5fa" : "#4ade80"};">${s.rain ? t("wx.wetRain", locale) : t("wx.dryTip", locale)}</span></div>
          </div>`;
        },
      },
      grid: isMobile
        ? {
            left: 38,
            right: 12,
            top: 34,
            bottom: 26,
          }
        : {
            left: 46,
            right: 18,
            top: 34,
            bottom: 30,
          },
      xAxis: {
        type: "category",
        data: parsedSamples.map((s) => s.timeLabel),
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#8b92a5",
          fontSize: isMobile ? 9 : 10,
          fontFamily: '"Chakra Petch", sans-serif',
          hideOverlap: true,
        },
      },
      yAxis: [
        {
          type: "value",
          name: "°C",
          nameTextStyle: { color: "#71717a", fontSize: isMobile ? 9 : 10 },
          min: minT,
          max: maxT,
          axisLine: { show: false },
          splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
          axisLabel: {
            color: "#8b92a5",
            fontSize: isMobile ? 9 : 10,
            margin: isMobile ? 5 : 8,
            fontFamily: '"Chakra Petch", sans-serif',
            formatter: (v: number) => `${v}°`,
          },
        },
        {
          type: "value",
          min: 0,
          max: 1.4,
          show: false,
        },
      ],
      series: seriesList,
    };
  }, [parsedSamples, summary.hasRain, lightsOutLabel, isRaceLike, isMobile, locale]);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Thermometer className="h-4 w-4 text-orange-400" />
            <CardTitle>{t("wx.title", locale)}</CardTitle>
            {summary.hasRain ? (
              <Badge
                variant="primary"
                className="border-blue-500/35 bg-blue-500/20 text-blue-200"
              >
                <CloudRain className="h-3 w-3" />
                {t("wx.rain", locale)}
              </Badge>
            ) : (
              <Badge variant="success">
                <Sun className="h-3 w-3" />
                {t("wx.dry", locale)}
              </Badge>
            )}
          </div>
          <CardDescription>
            {t("wx.desc", locale, { session: session.toLowerCase(), marker: lightsOutLabel ? t(isRaceLike ? "wx.markerLights" : "wx.markerStart", locale) : "" })}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        {/* Weather KPI Strip */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border border-white/[0.06] bg-surface-raised px-3 py-2">
            <div className="text-xs text-zinc-500">
              {t("wx.trackTemp", locale)}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-orange-300">
              {summary.avgTrackTemp != null ? `${formatNumber(summary.avgTrackTemp, 1, locale)}°C` : "—"}
            </div>
            {summary.minTrackTemp != null && summary.maxTrackTemp != null && (
              <div className="font-mono text-xs text-zinc-500">
                {formatNumber(summary.minTrackTemp, 1, locale)}–{formatNumber(summary.maxTrackTemp, 1, locale)}°C
              </div>
            )}
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-surface-raised px-3 py-2">
            <div className="text-xs text-zinc-500">
              {t("wx.airTemp", locale)}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-sky-300">
              {summary.avgAirTemp != null ? `${formatNumber(summary.avgAirTemp, 1, locale)}°C` : "—"}
            </div>
            <div className="font-mono text-xs text-zinc-500">{t("wx.average", locale)}</div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-surface-raised px-3 py-2">
            <div className="flex items-center gap-1 text-xs text-zinc-500">
              <Droplets className="h-3 w-3 text-cyan-400" />
              {t("wx.humidity", locale)}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-zinc-100">
              {summary.avgHumidity != null ? `${Math.round(summary.avgHumidity)}%` : "—"}
            </div>
            <div className="font-mono text-xs text-zinc-500">{t("wx.relative", locale)}</div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-surface-raised px-3 py-2">
            <div className="flex items-center gap-1 text-xs text-zinc-500">
              <Wind className="h-3 w-3 text-zinc-400" />
              {t("wx.peakWind", locale)}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-zinc-100">
              {summary.maxWindSpeed != null ? `${formatNumber(summary.maxWindSpeed, 1, locale)} m/s` : "—"}
            </div>
            <div className="font-mono text-xs text-zinc-500">{t("wx.gust", locale)}</div>
          </div>
        </div>

        {!loading && parsedSamples.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center text-xs text-zinc-500">
            {t("wx.none", locale, { session })}
          </div>
        ) : (
          <div className="flex-1">
            <EChartBox
              option={option}
              height={388}
              loading={loading}
              exportName={`weather-${activeSession.toLowerCase().replace(/\s+/g, "-")}`}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
