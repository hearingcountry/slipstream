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
}: {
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
      {expanded ? "Show fewer stops" : `Show all ${total} stops`}
    </button>
  );
}

export function PitStopsPanel({
  pitStopsDhl,
  pitStopsFia,
  driverMap,
  year,
}: PitStopsPanelProps) {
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
            <div>Stationary: <b>${r.durationSec.toFixed(2)}s</b> (Lap ${r.lap})</div>
            ${r.dhlPoints > 0 ? `<div style="color:#fbbf24;">DHL Points: +${r.dhlPoints}</div>` : ""}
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
          formatter: (v: number) => `${v.toFixed(1)}s`,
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
            formatter: (p: { value?: unknown }) => `${Number(p.value).toFixed(2)}s`,
          },
        },
      ],
    };
  }, [sortedDhl]);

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
            <div>Pit-Lane Time: <b>${r.pitLaneTimeSec?.toFixed(3)}s</b> (Stop #${r.stopNumber}, Lap ${r.lap})</div>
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
            formatter: (p: { value?: unknown }) => `${Number(p.value).toFixed(2)}s`,
          },
        },
      ],
    };
  }, [sortedFia]);

  const dhlColumns = useMemo<ColumnDef<DhlPitStopRow, unknown>[]>(
    () => [
      {
        accessorKey: "position",
        header: "Rank",
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-zinc-400">
            P{row.original.position}
          </span>
        ),
      },
      {
        accessorKey: "driverSurname",
        header: "Driver",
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
              title={`Open ${meta?.fullName ?? r.driverSurname} Career Dossier`}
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
        header: "Team",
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
        header: "Lap",
        cell: ({ row }) =>
          row.original.lap >= 1 ? (
            <ReplayLapLink lap={row.original.lap}>L{row.original.lap}</ReplayLapLink>
          ) : (
            <span className="font-mono tabular-nums text-zinc-400">L{row.original.lap}</span>
          ),
      },
      {
        accessorKey: "durationSec",
        header: "Stationary Time",
        cell: ({ row }) => (
          <span className="font-mono font-bold tabular-nums text-amber-300">
            {row.original.durationSec.toFixed(2)}s
          </span>
        ),
      },
      {
        accessorKey: "dhlPoints",
        header: "DHL Pts",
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
    [driverMap, year],
  );

  const fiaColumns = useMemo<ColumnDef<FiaPitStopRow, unknown>[]>(
    () => [
      {
        accessorKey: "driverCode",
        header: "Driver",
        cell: ({ row }) => {
          const r = row.original;
          const code = r.driverCode.toUpperCase();
          const meta = driverMap.get(code);
          const color = getConstructorColor(r.constructorId, r.teamColor);
          return (
            <Link
              to={`/drivers/${r.driverId}`}
              title={`Open ${r.driverName} Career Dossier`}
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
        header: "Team",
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
        header: "Stop #",
        cell: ({ row }) => (
          <span className="font-mono text-zinc-400">#{row.original.stopNumber}</span>
        ),
      },
      {
        accessorKey: "lap",
        header: "Lap",
        cell: ({ row }) =>
          hasLapData(year) && row.original.lap >= 1 ? (
            <ReplayLapLink lap={row.original.lap}>L{row.original.lap}</ReplayLapLink>
          ) : (
            <span className="font-mono tabular-nums text-zinc-400">L{row.original.lap}</span>
          ),
      },
      {
        accessorKey: "pitLaneTimeSec",
        header: "Pit-Lane Time",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="font-mono font-semibold tabular-nums text-zinc-100">
              {r.pitLaneTimeSec != null
                ? `${r.pitLaneTimeSec.toFixed(3)}s`
                : (r.pitLaneTimeText ?? "—")}
            </span>
          );
        },
      },
    ],
    [driverMap, year],
  );

  const hasAny = pitStopsDhl.length > 0 || pitStopsFia.length > 0;

  return (
    <Card>
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Wrench className="h-4 w-4 text-amber-400" />
            <CardTitle>Pit Stop Execution</CardTitle>
            {fastestDhl && (
              <Badge variant="warning" className="font-mono text-xs">
                <Award className="h-3 w-3" />
                DHL: {fastestDhl.driverCode ?? fastestDhl.driverSurname}{" "}
                {fastestDhl.durationSec.toFixed(2)}s
              </Badge>
            )}
            {fastestFia?.pitLaneTimeSec != null && (
              <Badge variant="mono" className="text-xs">
                <Clock className="h-3 w-3 text-emerald-400" />
                FIA: {fastestFia.driverCode} {fastestFia.pitLaneTimeSec.toFixed(2)}s
              </Badge>
            )}
            {medianFia != null && (
              <Badge variant="outline" className="font-mono text-xs text-zinc-400">
                Median Lane: {medianFia.toFixed(2)}s
              </Badge>
            )}
          </div>
          <CardDescription>
            {hasLapData(year)
              ? "Compare stationary crew wheels-off execution (DHL) against full pit-entry to pit-exit lane timings (FIA)."
              : "FIA time from pit entry to pit exit. Times of the stop itself start in 2018."}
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
              <span>DHL Stationary</span>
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
              <span>FIA Pit-Lane</span>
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
              ? "No official DHL or FIA pit stop timings recorded for this Grand Prix yet."
              : "No pit stop times on record for this race."}
          </div>
        ) : activeView === "dhl" ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/[0.06] bg-surface-sunken p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-300">
                  Top 10 Fastest Stationary Stops (DHL)
                </span>
                <span className="font-mono text-xs text-zinc-500">
                  Wheels-Off Execution
                </span>
              </div>
              <EChartBox option={dhlBarOption} height={245} exportName="pitstops-dhl" />
            </div>

            <div>
            <DataTable
              data={showAll ? sortedDhl : sortedDhl.slice(0, COLLAPSED_ROWS)}
              columns={dhlColumns}
              compact
              maxHeight="420px"
              initialSorting={[{ id: "durationSec", desc: false }]}
              emptyMessage="No DHL stationary pit stop timings available."
            />
            <ShowAllToggle total={sortedDhl.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/[0.06] bg-surface-sunken p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  Top 10 Fastest Pit-Lane Transits (FIA)
                </span>
                <span className="font-mono text-xs text-zinc-500">
                  Pit Entry → Pit Exit
                </span>
              </div>
              <EChartBox option={fiaBarOption} height={245} exportName="pitstops-fia" />
            </div>

            <div>
            <DataTable
              data={showAll ? sortedFia : sortedFia.slice(0, COLLAPSED_ROWS)}
              columns={fiaColumns}
              compact
              maxHeight="420px"
              initialSorting={[{ id: "pitLaneTimeSec", desc: false }]}
              emptyMessage="No FIA pit-lane stop logs available."
            />
            <ShowAllToggle total={sortedFia.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
