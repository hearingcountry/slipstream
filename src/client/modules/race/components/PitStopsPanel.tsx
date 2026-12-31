import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { EChartsOption } from "@/lib/echarts";
import { Award, Clock, Wrench } from "@/components/ui/icons";
import type { DhlPitStopRow, FiaPitStopRow } from "@shared/types";
import { getConstructorColor, hasLapData } from "@shared/f1-constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { EChartBox } from "@/components/charts/EChartBox";
import { cn } from "@/lib/utils";
import { formatNumber, t, type Locale } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { computeMedian, type DriverMeta } from "./race-utils";
import { ReplayLapLink } from "./ReplayLapLink";

interface PitStopsPanelProps {
  pitStopsDhl: DhlPitStopRow[];
  pitStopsFia: FiaPitStopRow[];
  driverMap: Map<string, DriverMeta>;
  year: number;
}

type PitMetricView = "dhl" | "fia";

// The chart above already shows the 10 fastest, so the table starts short.
const COLLAPSED_ROWS = 5;

function ShowAllToggle({
  total,
  expanded,
  onToggle,
  locale,
}: {
  locale: Locale;
  total: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  if (total <= COLLAPSED_ROWS) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="mt-2 cursor-pointer text-xs font-medium text-zinc-300 underline-offset-2 hover:text-white hover:underline"
    >
      {expanded ? t("pit.fewer", locale) : t("pit.all", locale, { n: total })}
    </button>
  );
}

export function PitStopsPanel({
  pitStopsDhl,
  pitStopsFia,
  driverMap,
  year,
}: PitStopsPanelProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const [selectedView, setSelectedView] = useState<PitMetricView>("dhl");
  const [showAll, setShowAll] = useState(false);

  // New race, new data: collapse the table again.
  useEffect(() => setShowAll(false), [pitStopsDhl, pitStopsFia]);

  const activeView: PitMetricView =
    selectedView === "dhl" && pitStopsDhl.length === 0 && pitStopsFia.length > 0
      ? "fia"
      : selectedView === "fia" && pitStopsFia.length === 0 && pitStopsDhl.length > 0
        ? "dhl"
        : selectedView;

  const sortedDhl = useMemo(
    () => [...pitStopsDhl].sort((a, b) => a.durationSec - b.durationSec),
    [pitStopsDhl],
  );

  const sortedFia = useMemo(
    () =>
      [...pitStopsFia].sort(
        (a, b) =>
          (a.pitLaneTimeSec ?? Number.POSITIVE_INFINITY) -
          (b.pitLaneTimeSec ?? Number.POSITIVE_INFINITY),
      ),
    [pitStopsFia],
  );

  const fastestDhl = sortedDhl[0] ?? null;
  const fastestFia =
    sortedFia.find((r) => r.pitLaneTimeSec != null && r.pitLaneTimeSec > 0) ?? null;
  const medianFia = useMemo(() => {
    const valid = pitStopsFia
      .map((r) => r.pitLaneTimeSec)
      .filter((v): v is number => v != null && v > 0 && v < 120);
    return computeMedian(valid);
  }, [pitStopsFia]);

  const dhlBarOption = useMemo<EChartsOption>(() => {
    const top = sortedDhl.slice(0, 10);
    if (top.length === 0) return {};
    const maxVal = Math.max(...top.map((r) => r.durationSec));
    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? (params as Array<{ dataIndex?: number }>) : [];
          const r = arr[0]?.dataIndex != null ? top[arr[0].dataIndex] : undefined;
          if (!r) return "";
          return `<div style="font-family:'Chakra Petch',sans-serif;">
            <div style="font-weight:700;margin-bottom:3px;">${r.driverCode ?? r.driverSurname} · ${r.teamName}</div>
            <div>${t("pit.tipStationary", locale, { v: formatNumber(r.durationSec, 2, locale), lap: r.lap })}</div>
            ${r.dhlPoints > 0 ? `<div style="color:#fbbf24;">${t("pit.tipDhl", locale, { n: r.dhlPoints })}</div>` : ""}
          </div>`;
        },
      },
      grid: { left: 74, right: 56, top: 10, bottom: 22 },
      xAxis: {
        type: "value",
        min: 0,
        max: Number((maxVal * 1.15).toFixed(2)),
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (v: number) => `${formatNumber(v, 1, locale)}s`,
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: top.map(
          (r) => `${r.driverCode ?? r.driverSurname.slice(0, 3).toUpperCase()} L${r.lap}`,
        ),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: "#e4e4e7",
          fontSize: 10,
          fontWeight: 600,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      series: [
        {
          type: "bar",
          barWidth: 14,
          data: top.map((r) => ({
            value: r.durationSec,
            itemStyle: {
              color: getConstructorColor(r.constructorId, r.teamColor),
              borderRadius: [0, 4, 4, 0],
            },
          })),
          label: {
            show: true,
            position: "right",
            distance: 6,
            color: "#fbbf24",
            fontSize: 10,
            fontWeight: 700,
            fontFamily: '"Chakra Petch", sans-serif',
            formatter: (p: { value?: unknown }) => `${formatNumber(Number(p.value), 2, locale)}s`,
          },
        },
      ],
    };
  }, [sortedDhl, locale]);

  const fiaBarOption = useMemo<EChartsOption>(() => {
    const top = sortedFia
      .filter((r) => r.pitLaneTimeSec != null && r.pitLaneTimeSec > 0 && r.pitLaneTimeSec < 120)
      .slice(0, 10);
    if (top.length === 0) return {};
    const vals = top.map((r) => r.pitLaneTimeSec as number);
    const minVal = Math.max(0, Math.floor(Math.min(...vals) - 2));
    const maxVal = Math.ceil(Math.max(...vals) + 2);
    return {
      backgroundColor: "transparent",
      animationDuration: 350,
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(12, 15, 22, 0.97)",
        borderColor: "rgba(255,255,255,0.14)",
        textStyle: { color: "#f4f4f6", fontSize: 11 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? (params as Array<{ dataIndex?: number }>) : [];
          const r = arr[0]?.dataIndex != null ? top[arr[0].dataIndex] : undefined;
          if (!r) return "";
          return `<div style="font-family:'Chakra Petch',sans-serif;">
            <div style="font-weight:700;margin-bottom:3px;">${r.driverCode} · ${r.teamName}</div>
            <div>${t("pit.tipLane", locale, { v: formatNumber(r.pitLaneTimeSec ?? 0, 3, locale), stop: r.stopNumber, lap: r.lap })}</div>
          </div>`;
        },
      },
      grid: { left: 74, right: 58, top: 10, bottom: 22 },
      xAxis: {
        type: "value",
        min: minVal,
        max: maxVal,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
        axisLabel: {
          color: "#8b92a5",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (v: number) => `${v}s`,
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: top.map((r) => `${r.driverCode} L${r.lap}`),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: "#e4e4e7",
          fontSize: 10,
          fontWeight: 600,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      series: [
        {
          type: "bar",
          barWidth: 14,
          data: top.map((r) => ({
            value: r.pitLaneTimeSec as number,
            itemStyle: {
              color: getConstructorColor(r.constructorId, r.teamColor),
              borderRadius: [0, 4, 4, 0],
            },
          })),
          label: {
            show: true,
            position: "right",
            distance: 6,
            color: "#d4d4d8",
            fontSize: 10,
            fontWeight: 600,
            fontFamily: '"Chakra Petch", sans-serif',
            formatter: (p: { value?: unknown }) => `${formatNumber(Number(p.value), 2, locale)}s`,
          },
        },
      ],
    };
  }, [sortedFia, locale]);

  const dhlColumns = useMemo<ColumnDef<DhlPitStopRow, unknown>[]>(
    () => [
      {
        accessorKey: "position",
        header: t("pit.col.rank", locale),
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-zinc-400">
            P{row.original.position}
          </span>
        ),
      },
      {
        accessorKey: "driverSurname",
        header: t("pit.col.driver", locale),
        cell: ({ row }) => {
          const r = row.original;
          const code = (r.driverCode ?? r.driverSurname.slice(0, 3)).toUpperCase();
          const meta = driverMap.get(code);
          const color = getConstructorColor(r.constructorId, r.teamColor);
          const resolvedDriverId = r.driverId ?? meta?.driverId ?? null;
          const inner = (
            <>
              <DriverAvatar
                year={year}
                code={code}
                name={meta?.fullName ?? r.driverSurname}
                teamColor={color}
                driverImagePath={meta?.driverImagePath}
                headshotUrl={meta?.headshotUrl}
                size="xs"
                className={resolvedDriverId ? "transition-transform group-hover/drv:scale-105" : undefined}
              />
              <span className="font-mono font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
                {code}
              </span>
              <span className="text-zinc-400 underline-offset-2 group-hover/drv:text-zinc-200 group-hover/drv:underline">
                {r.driverSurname}
              </span>
            </>
          );
          return resolvedDriverId ? (
            <Link
              to={`/drivers/${resolvedDriverId}`}
              title={t("season.dossier", locale, { name: meta?.fullName ?? r.driverSurname })}
              className="group/drv inline-flex items-center gap-2"
            >
              {inner}
            </Link>
          ) : (
            <div className="flex items-center gap-2">{inner}</div>
          );
        },
      },
      {
        accessorKey: "teamName",
        header: t("pit.col.team", locale),
        cell: ({ row }) => {
          const color = getConstructorColor(row.original.constructorId, row.original.teamColor);
          return (
            <div className="flex items-center gap-2">
              <span className="h-3 w-1 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-zinc-300">{row.original.teamName}</span>
            </div>
          );
        },
      },
      {
        accessorKey: "lap",
        header: t("pit.col.lap", locale),
        cell: ({ row }) =>
          row.original.lap >= 1 ? (
            <ReplayLapLink lap={row.original.lap}>L{row.original.lap}</ReplayLapLink>
          ) : (
            <span className="font-mono tabular-nums text-zinc-400">L{row.original.lap}</span>
          ),
      },
      {
        accessorKey: "durationSec",
        header: t("pit.col.stationary", locale),
        cell: ({ row }) => (
          <span className="font-mono font-bold tabular-nums text-amber-300">
            {formatNumber(row.original.durationSec, 2, locale)}s
          </span>
        ),
      },
      {
        accessorKey: "dhlPoints",
        header: t("pit.col.dhlPts", locale),
        cell: ({ row }) =>
          row.original.dhlPoints > 0 ? (
            <Badge variant="warning" className="py-0 font-mono text-xs">
              +{row.original.dhlPoints}
            </Badge>
          ) : (
            <span className="text-zinc-600">—</span>
          ),
      },
    ],
    [driverMap, year, locale],
  );

  const fiaColumns = useMemo<ColumnDef<FiaPitStopRow, unknown>[]>(
    () => [
      {
        accessorKey: "driverCode",
        header: t("pit.col.driver", locale),
        cell: ({ row }) => {
          const r = row.original;
          const code = r.driverCode.toUpperCase();
          const meta = driverMap.get(code);
          const color = getConstructorColor(r.constructorId, r.teamColor);
          return (
            <Link
              to={`/drivers/${r.driverId}`}
              title={t("season.dossier", locale, { name: r.driverName })}
              className="group/drv inline-flex items-center gap-2"
            >
              <DriverAvatar
                year={year}
                code={code}
                name={r.driverName}
                teamColor={color}
                driverImagePath={meta?.driverImagePath}
                headshotUrl={meta?.headshotUrl}
                size="xs"
                className="transition-transform group-hover/drv:scale-105"
              />
              <span className="font-mono font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
                {code}
              </span>
              <span className="text-zinc-400 underline-offset-2 group-hover/drv:text-zinc-200 group-hover/drv:underline">
                {r.driverName}
              </span>
            </Link>
          );
        },
      },
      {
        accessorKey: "teamName",
        header: t("pit.col.team", locale),
        cell: ({ row }) => {
          const color = getConstructorColor(row.original.constructorId, row.original.teamColor);
          return (
            <div className="flex items-center gap-2">
              <span className="h-3 w-1 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-zinc-300">{row.original.teamName}</span>
            </div>
          );
        },
      },
      {
        accessorKey: "stopNumber",
        header: t("pit.col.stop", locale),
        cell: ({ row }) => (
          <span className="font-mono text-zinc-400">#{row.original.stopNumber}</span>
        ),
      },
      {
        accessorKey: "lap",
        header: t("pit.col.lap", locale),
        cell: ({ row }) =>
          hasLapData(year) && row.original.lap >= 1 ? (
            <ReplayLapLink lap={row.original.lap}>L{row.original.lap}</ReplayLapLink>
          ) : (
            <span className="font-mono tabular-nums text-zinc-400">L{row.original.lap}</span>
          ),
      },
      {
        accessorKey: "pitLaneTimeSec",
        header: t("pit.col.laneTime", locale),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="font-mono font-semibold tabular-nums text-zinc-100">
              {r.pitLaneTimeSec != null
                ? `${formatNumber(r.pitLaneTimeSec, 3, locale)}s`
                : (r.pitLaneTimeText ?? "—")}
            </span>
          );
        },
      },
    ],
    [driverMap, year, locale],
  );

  const hasAny = pitStopsDhl.length > 0 || pitStopsFia.length > 0;

  return (
    <Card>
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Wrench className="h-4 w-4 text-amber-400" />
            <CardTitle>{t("pit.title", locale)}</CardTitle>
            {fastestDhl && (
              <Badge variant="warning" className="font-mono text-xs">
                <Award className="h-3 w-3" />
                DHL: {fastestDhl.driverCode ?? fastestDhl.driverSurname}{" "}
                {formatNumber(fastestDhl.durationSec, 2, locale)}s
              </Badge>
            )}
            {fastestFia?.pitLaneTimeSec != null && (
              <Badge variant="mono" className="text-xs">
                <Clock className="h-3 w-3 text-emerald-400" />
                FIA: {fastestFia.driverCode} {formatNumber(fastestFia.pitLaneTimeSec, 2, locale)}s
              </Badge>
            )}
            {medianFia != null && (
              <Badge variant="outline" className="font-mono text-xs text-zinc-400">
                {t("pit.medianLane", locale, { v: formatNumber(medianFia, 2, locale) })}
              </Badge>
            )}
          </div>
          <CardDescription>
            {hasLapData(year)
              ? t("pit.descLap", locale)
              : t("pit.descOld", locale)}
          </CardDescription>
        </div>

        {/* Full-Width Segmented Switcher */}
        {hasAny && hasLapData(year) && (
          <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs">
            <button
              type="button"
              disabled={pitStopsDhl.length === 0}
              onClick={() => setSelectedView("dhl")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-35",
                activeView === "dhl"
                  ? "bg-surface-elevated text-white ring-1 ring-white/10"
                  : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              <span>{t("pit.tabDhl", locale)}</span>
              <span className="font-mono text-xs text-zinc-500">
                {pitStopsDhl.length}
              </span>
            </button>
            <button
              type="button"
              disabled={pitStopsFia.length === 0}
              onClick={() => setSelectedView("fia")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-35",
                activeView === "fia"
                  ? "bg-surface-elevated text-white ring-1 ring-white/10"
                  : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              <span>{t("pit.tabFia", locale)}</span>
              <span className="font-mono text-xs text-zinc-500">
                {pitStopsFia.length}
              </span>
            </button>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        {!hasAny ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center text-xs text-zinc-500">
            {hasLapData(year)
              ? t("pit.emptyLap", locale)
              : t("pit.emptyOld", locale)}
          </div>
        ) : activeView === "dhl" ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/[0.06] bg-surface-sunken p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-300">
                  {t("pit.topDhl", locale)}
                </span>
                <span className="font-mono text-xs text-zinc-500">
                  {t("pit.wheelsOff", locale)}
                </span>
              </div>
              <EChartBox
                option={dhlBarOption}
                height={245}
                exportName="pitstops-dhl"
                summary={
                  locale === "id"
                    ? "Waktu ganti ban tercepat oleh kru pit (pengukuran DHL)."
                    : "Fastest stationary wheel-change times (DHL)."
                }
                explain={{
                  summary:
                    locale === "id"
                      ? "Waktu ganti ban tercepat oleh kru pit (pengukuran DHL)."
                      : "Fastest stationary wheel-change times (DHL).",
                  measures:
                    locale === "id"
                      ? "Durasi mobil berhenti di kotak pit saat kru mengganti keempat roda (biasanya sekitar 2–3 detik)."
                      : "How long the car stayed stationary in the pit box while the crew changed tyres (typically ~2–3 seconds).",
                  howToRead:
                    locale === "id"
                      ? "Batang lebih pendek (atau angka lebih kecil) berarti kerja kru pit lebih cepat."
                      : "Shorter bars / lower times indicate faster pit-crew execution.",
                  finding:
                    sortedDhl.length > 0
                      ? locale === "id"
                        ? `Tercepat: ${sortedDhl[0]!.driverCode} (${sortedDhl[0]!.durationSec.toFixed(2).replace(".", ",")} dtk).`
                        : `Fastest: ${sortedDhl[0]!.driverCode} (${sortedDhl[0]!.durationSec.toFixed(2)}s).`
                      : null,
                  emptyNote:
                    locale === "id"
                      ? "Data DHL pit stop belum tersedia."
                      : "DHL pit-stop timing unavailable.",
                }}
              />
            </div>

            <div>
            <DataTable
              data={showAll ? sortedDhl : sortedDhl.slice(0, COLLAPSED_ROWS)}
              columns={dhlColumns}
              compact
              maxHeight="420px"
              initialSorting={[{ id: "durationSec", desc: false }]}
              emptyMessage={t("pit.emptyDhl", locale)}
            />
            <ShowAllToggle locale={locale} total={sortedDhl.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/[0.06] bg-surface-sunken p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  {t("pit.topFia", locale)}
                </span>
                <span className="font-mono text-xs text-zinc-500">
                  {t("pit.entryExit", locale)}
                </span>
              </div>
              <EChartBox
                option={fiaBarOption}
                height={245}
                exportName="pitstops-fia"
                summary={
                  locale === "id"
                    ? "Total waktu melintasi jalur pit dari masuk sampai keluar (pengukuran FIA)."
                    : "Total pit-lane transit time from entry to exit (FIA)."
                }
                explain={{
                  summary:
                    locale === "id"
                      ? "Total waktu melintasi jalur pit dari masuk sampai keluar (pengukuran FIA)."
                      : "Total pit-lane transit time from entry to exit (FIA).",
                  measures:
                    locale === "id"
                      ? "Total waktu sejak mobil masuk batas kecepatan pit lane, berhenti ganti ban, hingga keluar kembali ke trek."
                      : "Total time from pit-entry speed line, through the stop, back to pit exit.",
                  howToRead:
                    locale === "id"
                      ? "Lebih kecil berarti lebih sedikit waktu hilang di pit; angka jauh lebih besar biasanya menandakan penalti atau perbaikan sayap."
                      : "Lower times mean less race time lost; noticeably longer stops often include a penalty or wing change.",
                  finding:
                    sortedFia.length > 0
                      ? locale === "id"
                        ? `Tercepat di pit lane: ${sortedFia[0]!.driverCode}.`
                        : `Quickest pit-lane transit: ${sortedFia[0]!.driverCode}.`
                      : null,
                  emptyNote:
                    locale === "id"
                      ? "Data waktu pit lane FIA belum tersedia."
                      : "FIA pit-lane timing unavailable.",
                }}
              />
            </div>

            <div>
            <DataTable
              data={showAll ? sortedFia : sortedFia.slice(0, COLLAPSED_ROWS)}
              columns={fiaColumns}
              compact
              maxHeight="420px"
              initialSorting={[{ id: "pitLaneTimeSec", desc: false }]}
              emptyMessage={t("pit.emptyFia", locale)}
            />
            <ShowAllToggle locale={locale} total={sortedFia.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
