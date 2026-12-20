import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CornerDownRight, Gauge, Sparkles, Target, Wind, Zap } from "@/components/ui/icons";
import type { EntrantInfo } from "@shared/types";
import { COMPOUND_COLORS } from "@shared/f1-constants";
import type {
  AlignedDriverTelemetry,
  CornerComparisonRow,
  DriverSpeedRegimeDna,
  TheoreticalBestInfo,
} from "@/lib/telemetry-math";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Term } from "@/components/ui/term";
import { cn, formatDelta, formatLapTime } from "@/lib/utils";

// ============================================================================
// Side-by-Side Driver Telemetry Summary KPI Cards + Speed-Regime Pace DNA
// ============================================================================

export interface DriverTelemetryKpiCardsProps {
  drivers: AlignedDriverTelemetry[];
  year: number;
  entrants?: EntrantInfo[];
  entrantsBySlot?: Record<string, EntrantInfo | undefined>;
  theoreticalBestMap?: Record<string, TheoreticalBestInfo>;
  theoreticalBestBySlot?: Record<string, TheoreticalBestInfo>;
  speedRegimeDna?: DriverSpeedRegimeDna[];
  straightModeZoneCount?: number;
  loading?: boolean;
}

export function DriverTelemetryKpiCards({
  drivers,
  year,
  entrants = [],
  entrantsBySlot,
  theoreticalBestMap = {},
  theoreticalBestBySlot,
  speedRegimeDna = [],
  straightModeZoneCount,
  loading = false,
}: DriverTelemetryKpiCardsProps) {
  const entrantByCode = useMemo(
    () => new Map(entrants.map((e) => [e.driverCode.toUpperCase(), e])),
    [entrants],
  );

  if (loading && drivers.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Skeleton className="h-[240px] w-full rounded-xl" />
        <Skeleton className="h-[240px] w-full rounded-xl" />
      </div>
    );
  }

  if (drivers.length === 0) return null;

  const isCrossYear = new Set(drivers.map((d) => d.seasonYear ?? year)).size > 1;

  const refDriver = drivers[0];
  const refLapTime =
    refDriver.lapMeta?.lapTimeSec ??
    (refDriver.time.length > 0 ? refDriver.time[refDriver.time.length - 1] : null);

  const bestS1 = Math.min(
    ...drivers.map((d) => d.lapMeta?.s1Sec ?? Number.POSITIVE_INFINITY),
  );
  const bestS2 = Math.min(
    ...drivers.map((d) => d.lapMeta?.s2Sec ?? Number.POSITIVE_INFINITY),
  );
  const bestS3 = Math.min(
    ...drivers.map((d) => d.lapMeta?.s3Sec ?? Number.POSITIVE_INFINITY),
  );
  const bestTopSpeed = Math.max(...drivers.map((d) => d.stats.maxSpeedKph));

  const compareDna = speedRegimeDna.filter((d) => !d.isReference);
  const maxRegimeAbsDelta = Math.max(
    0.05,
    ...compareDna.flatMap((d) => d.buckets.map((b) => Math.abs(b.deltaSec))),
  );

  return (
    <div className="space-y-3.5">
      <div
        className={cn(
          "grid grid-cols-1 gap-3.5",
          drivers.length === 2
            ? "md:grid-cols-2"
            : drivers.length >= 3
              ? "md:grid-cols-3"
              : "md:grid-cols-1",
        )}
      >
        {drivers.map((drv) => {
          const lapTime =
            drv.lapMeta?.lapTimeSec ??
            (drv.time.length > 0 ? drv.time[drv.time.length - 1] : null);
          const lapDelta =
            !drv.isReference && lapTime != null && refLapTime != null ? lapTime - refLapTime : null;

          const compoundKey = drv.lapMeta?.compound ?? "UNKNOWN";
          const compoundStyle = COMPOUND_COLORS[compoundKey] ?? COMPOUND_COLORS.UNKNOWN;
          const tyreAge = drv.lapMeta?.tyreAge;
          const { stats } = drv;

          const drvYear = drv.seasonYear ?? year;
          const entrant =
            entrantsBySlot?.[drv.slotId] ?? entrantByCode.get(drv.driverCode.toUpperCase());
          const ideal =
            theoreticalBestBySlot?.[drv.slotId] ??
            theoreticalBestMap[drv.driverCode.toUpperCase()];

          const aeroTileTitle =
            drv.aeroMode === "active-aero-zones"
              ? "Shifts / SM"
              : drvYear < 2026
                ? "Shifts / DRS"
                : "Shifts / AA";
          const aeroSubText =
            drv.aeroMode === "active-aero-zones"
              ? straightModeZoneCount != null && straightModeZoneCount > 0
                ? `SM Zones (${straightModeZoneCount})`
                : "SM Zones"
              : drvYear < 2026
                ? `DRS ${stats.drsActivePct.toFixed(0)}%`
                : `AA/SM ${stats.drsActivePct.toFixed(0)}%`;

          const isS1Purple =
            drivers.length > 1 &&
            drv.lapMeta?.s1Sec != null &&
            Math.abs(drv.lapMeta.s1Sec - bestS1) < 0.0005;
          const isS2Purple =
            drivers.length > 1 &&
            drv.lapMeta?.s2Sec != null &&
            Math.abs(drv.lapMeta.s2Sec - bestS2) < 0.0005;
          const isS3Purple =
            drivers.length > 1 &&
            drv.lapMeta?.s3Sec != null &&
            Math.abs(drv.lapMeta.s3Sec - bestS3) < 0.0005;

          const isS1Pb =
            !isS1Purple &&
            drv.lapMeta?.s1Sec != null &&
            ideal?.bestS1Sec != null &&
            Math.abs(drv.lapMeta.s1Sec - ideal.bestS1Sec) < 0.001;
          const isS2Pb =
            !isS2Purple &&
            drv.lapMeta?.s2Sec != null &&
            ideal?.bestS2Sec != null &&
            Math.abs(drv.lapMeta.s2Sec - ideal.bestS2Sec) < 0.001;
          const isS3Pb =
            !isS3Purple &&
            drv.lapMeta?.s3Sec != null &&
            ideal?.bestS3Sec != null &&
            Math.abs(drv.lapMeta.s3Sec - ideal.bestS3Sec) < 0.001;

          const isTopSpeedBest =
            drivers.length > 1 && Math.abs(stats.maxSpeedKph - bestTopSpeed) < 0.2;

          const potentialVsSelected =
            ideal?.idealLapSec != null && lapTime != null
              ? Math.min(0, ideal.idealLapSec - lapTime)
              : ideal?.potentialGainSec ?? null;

          return (
            <Card key={`kpi-${drv.slotId}-${drv.lapNumber}`} className="relative overflow-hidden">
              <div
                className="h-1 w-full"
                style={{
                  background: `linear-gradient(90deg, ${drv.traceColor} 0%, ${drv.teamColor}66 70%, transparent 100%)`,
                }}
              />

              <CardContent className="p-3.5 space-y-3">
                {/* Driver Header with Avatar + Tyre Compound + Dirty Air Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <DriverAvatar
                      year={drvYear}
                      code={drv.driverCode}
                      name={drv.driverName}
                      teamColor={drv.traceColor}
                      driverImagePath={entrant?.driverImagePath}
                      headshotUrl={entrant?.headshotUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: drv.traceColor }}
                        />
                        <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
                          {drv.displayCode}
                        </span>
                        <span className="truncate text-xs text-zinc-400">{drv.driverName}</span>
                        {isCrossYear && drv.seasonYear != null && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "px-1 py-0 font-mono text-[11px] shrink-0",
                              drv.seasonYear >= 2026
                                ? "border-cyan-500/40 bg-cyan-500/12 text-cyan-300"
                                : "border-amber-500/40 bg-amber-500/12 text-amber-300",
                            )}
                          >
                            &apos;{String(drv.seasonYear).slice(-2)}
                          </Badge>
                        )}
                        {drv.isReference && (
                          <Badge variant="outline" className="px-1 py-0 text-[11px] shrink-0">
                            REF
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                        {isCrossYear ? `${drvYear} · ` : ""}
                        {drv.team || "Constructor"} · Lap {drv.lapNumber}
                        {drv.isTeammateSecondary ? " · Alt Trace" : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[11px] font-bold"
                      style={{
                        backgroundColor: compoundStyle.bg,
                        color: compoundStyle.text,
                        borderColor: compoundStyle.border,
                      }}
                      title={compoundKey}
                    >
                      {compoundStyle.short}
                    </span>
                    {tyreAge != null && (
                      <Badge variant="mono" className="px-1.5 py-0 text-[11px]">
                        {tyreAge <= 1 ? "NEW" : `${Math.round(tyreAge)}L`}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Hero Lap Time + Sector Splits (Purple / Green) */}
                <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-surface-sunken px-3 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-lg font-bold tracking-tight text-white tabular-nums">
                        {formatLapTime(lapTime)}
                      </span>
                      {lapDelta != null && (
                        <span
                          className={cn(
                            "font-mono text-xs font-semibold tabular-nums",
                            lapDelta < -0.001
                              ? "text-emerald-400"
                              : lapDelta > 0.001
                                ? "text-red-400"
                                : "text-zinc-400",
                          )}
                        >
                          {formatDelta(lapDelta, 3)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1 font-mono text-[11px] tabular-nums">
                      {[
                        { label: "S1", val: drv.lapMeta?.s1Sec, purple: isS1Purple, green: isS1Pb },
                        { label: "S2", val: drv.lapMeta?.s2Sec, purple: isS2Purple, green: isS2Pb },
                        { label: "S3", val: drv.lapMeta?.s3Sec, purple: isS3Purple, green: isS3Pb },
                      ].map((sec) => (
                        <span
                          key={sec.label}
                          className={cn(
                            "rounded border px-1.5 py-0.5",
                            sec.purple
                              ? "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300 font-semibold"
                              : sec.green
                                ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300 font-semibold"
                                : "border-white/[0.07] bg-white/[0.03] text-zinc-300",
                          )}
                        >
                          <span className="mr-0.5 text-zinc-500">{sec.label}</span>
                          {sec.val != null ? sec.val.toFixed(3) : "—"}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Theoretical Ideal Lap + Tow / Dirty Air Badges */}
                  {(ideal?.idealLapSec != null || stats.dirtyAirPct != null) && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/[0.05] pt-1.5 font-mono text-[11px] tabular-nums">
                      {ideal?.idealLapSec != null ? (
                        <span className="inline-flex items-center gap-1 text-zinc-400">
                          <Sparkles className="h-3 w-3 text-purple-400" />
                          <span>
                            Ideal <strong className="text-zinc-200">{formatLapTime(ideal.idealLapSec)}</strong>
                          </span>
                          {potentialVsSelected != null && potentialVsSelected < -0.002 && (
                            <span className="text-emerald-400">
                              · {formatDelta(potentialVsSelected, 3)} potential
                            </span>
                          )}
                        </span>
                      ) : (
                        <span />
                      )}

                      {stats.dirtyAirPct != null && (
                        stats.dirtyAirPct > 0.5 ? (
                          <span
                            className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-0 text-[11px] font-semibold text-amber-300"
                            title={
                              stats.primaryAheadDriver
                                ? `Primarily behind ${stats.primaryAheadDriver}`
                                : "Portion of lap within 80m of car ahead"
                            }
                          >
                            <Wind className="h-2.5 w-2.5" />
                            <Term word="dirty air">Dirty air</Term> {stats.dirtyAirPct.toFixed(0)}%
                            {stats.minGapAheadM != null
                              ? ` · Min ${Math.round(stats.minGapAheadM)}m`
                              : ""}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0 text-[11px] text-emerald-300">
                            Clean Air
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* Speed & G-Force Metrics */}
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <div className="min-w-0 rounded-lg border border-white/[0.06] bg-surface-raised px-2 py-1.5 sm:px-2.5">
                    <div className="truncate text-[11px] text-zinc-500 sm:text-[11px]">
                      Top Speed
                    </div>
                    <div
                      className={cn(
                        "mt-0.5 font-mono text-xs font-bold tabular-nums sm:text-sm",
                        isTopSpeedBest ? "text-emerald-400" : "text-zinc-100",
                      )}
                    >
                      {Math.round(stats.maxSpeedKph)}
                      <span className="ml-0.5 text-[11px] font-normal text-zinc-500 sm:text-[11px]">
                        km/h
                      </span>
                    </div>
                    <div className="truncate font-mono text-[11px] text-zinc-500 tabular-nums sm:text-[11px]">
                      Avg {Math.round(stats.avgSpeedKph)} · Min {Math.round(stats.minSpeedKph)}
                    </div>
                  </div>

                  <div className="min-w-0 rounded-lg border border-white/[0.06] bg-surface-raised px-2 py-1.5 sm:px-2.5">
                    <div className="truncate text-[11px] text-zinc-500 sm:text-[11px]">
                      Peak G
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums sm:text-sm">
                      {stats.peakLatG != null ? `${stats.peakLatG.toFixed(1)}G` : "—"}
                      <span className="ml-1 text-[11px] font-normal text-zinc-500 sm:text-[11px]">
                        lat
                      </span>
                    </div>
                    <div className="truncate font-mono text-[11px] text-zinc-500 tabular-nums sm:text-[11px]">
                      Brk {stats.peakBrakeG != null ? `${stats.peakBrakeG.toFixed(1)}G` : "—"}
                    </div>
                  </div>

                  <div className="min-w-0 rounded-lg border border-white/[0.06] bg-surface-raised px-2 py-1.5 sm:px-2.5">
                    <div className="truncate text-[11px] text-zinc-500 sm:text-[11px]">
                      {aeroTileTitle}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums sm:text-sm">
                      {stats.gearChanges}
                      <span className="ml-1 text-[11px] font-normal text-zinc-500 sm:text-[11px]">
                        shifts
                      </span>
                    </div>
                    <div className="truncate font-mono text-[11px] text-cyan-400 tabular-nums sm:text-[11px]">
                      {aeroSubText}
                    </div>
                  </div>
                </div>

                {/* Pedal Duty-Cycle Bars */}
                <div className="space-y-1.5 pt-0.5">
                  {[
                    {
                      label: "Full Throttle",
                      pct: stats.fullThrottlePct,
                      barClass: "bg-emerald-400",
                      textClass: "text-emerald-300",
                    },
                    {
                      label: "Braking",
                      pct: stats.brakingPct,
                      barClass: "bg-red-500",
                      textClass: "text-red-300",
                    },
                    {
                      label: "Coasting",
                      pct: stats.coastingPct,
                      barClass: "bg-amber-400",
                      textClass: "text-amber-300",
                    },
                  ].map((bar) => (
                    <div key={bar.label} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">{bar.label}</span>
                        <span className={cn("font-mono font-semibold tabular-nums", bar.textClass)}>
                          {bar.pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className={cn("h-full rounded-full transition-all duration-300", bar.barClass)}
                          style={{ width: `${Math.min(100, Math.max(0, bar.pct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Wave 2: Speed-Regime Pace DNA Horizontal Comparison Strip */}
      {compareDna.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-surface-sunken px-4 py-2">
            <div className="flex items-center gap-2">
              <Gauge className="h-3.5 w-3.5 text-red-400" />
              <span className="font-display text-xs font-semibold text-zinc-200">
                Where the time is won or lost vs {refDriver.displayCode}
              </span>
              <Badge variant="mono" className="px-1.5 py-0 text-[11px] text-zinc-400">
                {compareDna[0].source === "sections" ? "By circuit section" : "By speed band"}
              </Badge>
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              Negative = faster than {refDriver.displayCode} · Positive = slower
            </span>
          </div>

          <CardContent className="p-3 space-y-2.5">
            {compareDna.map((drvDna) => (
              <div key={`dna-${drvDna.slotId}`} className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5 font-bold text-zinc-100">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: drvDna.traceColor }}
                    />
                    {drvDna.displayCode} vs {refDriver.displayCode}
                  </span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      drvDna.totalDeltaSec < -0.002
                        ? "text-emerald-400"
                        : drvDna.totalDeltaSec > 0.002
                          ? "text-red-400"
                          : "text-zinc-400",
                    )}
                  >
                    Net {formatDelta(drvDna.totalDeltaSec, 3)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {drvDna.buckets.map((bucket) => {
                    const isGain = bucket.deltaSec < -0.002;
                    const isLoss = bucket.deltaSec > 0.002;
                    const barPct = Math.min(
                      50,
                      (Math.abs(bucket.deltaSec) / maxRegimeAbsDelta) * 50,
                    );
                    return (
                      <div
                        key={`dna-${drvDna.slotId}-${bucket.regime}`}
                        className="rounded-lg border border-white/[0.06] bg-[#10131c] px-2.5 py-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="font-semibold text-zinc-300 truncate">
                            {bucket.regime}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                            {bucket.pctLap.toFixed(0)}%
                          </span>
                        </div>

                        <div
                          className={cn(
                            "font-mono text-xs font-bold tabular-nums",
                            isGain
                              ? "text-emerald-400"
                              : isLoss
                                ? "text-red-400"
                                : "text-zinc-400",
                          )}
                        >
                          {formatDelta(bucket.deltaSec, 3)}
                        </div>

                        {/* Center-zero diverging bar */}
                        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div className="absolute inset-y-0 left-1/2 w-px bg-white/20" />
                          {isGain ? (
                            <div
                              className="absolute inset-y-0 rounded-l-full bg-emerald-400"
                              style={{ right: "50%", width: `${barPct}%` }}
                            />
                          ) : isLoss ? (
                            <div
                              className="absolute inset-y-0 rounded-r-full bg-red-500"
                              style={{ left: "50%", width: `${barPct}%` }}
                            />
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ============================================================================
// Sortable Corner-by-Corner Apex & Braking Analysis Table (Click-to-Zoom!)
// ============================================================================

export interface CornerAnalysisTableProps {
  rows: CornerComparisonRow[];
  drivers: AlignedDriverTelemetry[];
  maxDistance?: number;
  onInspectCorner?: (corner: CornerComparisonRow) => void;
  loading?: boolean;
}

export function CornerAnalysisTable({
  rows,
  drivers,
  maxDistance = 6000,
  onInspectCorner,
  loading = false,
}: CornerAnalysisTableProps) {
  const setHoverDistance = useSlipstreamStore((s) => s.setHoverDistance);
  const setTelemetryZoomRange = useSlipstreamStore((s) => s.setTelemetryZoomRange);

  const d1 = drivers[0];
  const d2 = drivers[1];
  const d3 = drivers[2];

  const handleRowClick = (corner: CornerComparisonRow) => {
    const start = Math.max(0, corner.distance - 220);
    const end = Math.min(maxDistance, corner.distance + 220);
    setTelemetryZoomRange([start, end]);
    setHoverDistance(corner.distance);
    onInspectCorner?.(corner);
  };

  const columns = useMemo<ColumnDef<CornerComparisonRow, unknown>[]>(() => {
    const cols: ColumnDef<CornerComparisonRow, unknown>[] = [
      {
        accessorKey: "cornerNumber",
        header: "Corner",
        cell: ({ row }) => (
          <div className="inline-flex items-center gap-1.5">
            <Badge variant="mono" className="min-w-[36px] justify-center font-bold text-zinc-100">
              {row.original.label}
            </Badge>
          </div>
        ),
      },
      {
        accessorKey: "distance",
        header: "Distance",
        cell: ({ row }) => (
          <span className="font-mono text-zinc-400 tabular-nums">
            {row.original.distance.toLocaleString()} m
          </span>
        ),
      },
    ];

    if (d1) {
      cols.push({
        id: "driver1",
        accessorFn: (row) => row.metrics[d1.slotId]?.minSpeedKph ?? 0,
        header: () => (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: d1.traceColor }}
            />
            {d1.displayCode} <Term word="apex">Apex</Term>
          </span>
        ),
        cell: ({ row }) => {
          const m = row.original.metrics[d1.slotId];
          if (!m) return <span className="text-zinc-600">—</span>;
          return (
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className="font-semibold text-white">
                {Math.round(m.minSpeedKph)}
                <span className="ml-0.5 text-[11px] font-normal text-zinc-500">km/h</span>
              </span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-zinc-300">
                G{m.minGear}
              </span>
              <span className="hidden text-[11px] text-zinc-500 xl:inline">
                {Math.round(m.entrySpeedKph)}→{Math.round(m.exitSpeedKph)}
              </span>
            </div>
          );
        },
      });
    }

    if (d2) {
      cols.push({
        id: "driver2",
        accessorFn: (row) => row.metrics[d2.slotId]?.minSpeedKph ?? 0,
        header: () => (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: d2.traceColor }}
            />
            {d2.displayCode} Apex
          </span>
        ),
        cell: ({ row }) => {
          const m = row.original.metrics[d2.slotId];
          if (!m) return <span className="text-zinc-600">—</span>;
          return (
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className="font-semibold text-white">
                {Math.round(m.minSpeedKph)}
                <span className="ml-0.5 text-[11px] font-normal text-zinc-500">km/h</span>
              </span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-zinc-300">
                G{m.minGear}
              </span>
              <span className="hidden text-[11px] text-zinc-500 xl:inline">
                {Math.round(m.entrySpeedKph)}→{Math.round(m.exitSpeedKph)}
              </span>
            </div>
          );
        },
      });

      cols.push({
        id: "deltaD2",
        accessorFn: (row) => row.deltaD2VsD1Kph ?? 0,
        header: `Δ ${d2.displayCode} vs ${d1?.displayCode ?? "D1"}`,
        cell: ({ row }) => {
          const delta = row.original.deltaD2VsD1Kph;
          if (delta == null) return <span className="text-zinc-600">—</span>;
          const sign = delta > 0 ? "+" : "";
          return (
            <span
              className={cn(
                "inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                delta >= 1
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25"
                  : delta <= -1
                    ? "bg-red-500/15 text-red-300 ring-1 ring-red-500/25"
                    : "bg-white/[0.04] text-zinc-300",
              )}
            >
              {sign}
              {delta.toFixed(1)} km/h
            </span>
          );
        },
      });
    }

    if (d3) {
      cols.push({
        id: "driver3",
        accessorFn: (row) => row.metrics[d3.slotId]?.minSpeedKph ?? 0,
        header: () => (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: d3.traceColor }}
            />
            {d3.displayCode} Apex
          </span>
        ),
        cell: ({ row }) => {
          const m = row.original.metrics[d3.slotId];
          if (!m) return <span className="text-zinc-600">—</span>;
          return (
            <div className="flex items-center gap-1.5 font-mono tabular-nums">
              <span className="font-semibold text-white">{Math.round(m.minSpeedKph)}</span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-zinc-300">
                G{m.minGear}
              </span>
            </div>
          );
        },
      });

      cols.push({
        id: "deltaD3",
        accessorFn: (row) => row.deltaD3VsD1Kph ?? 0,
        header: `Δ ${d3.displayCode} vs ${d1?.displayCode ?? "D1"}`,
        cell: ({ row }) => {
          const delta = row.original.deltaD3VsD1Kph;
          if (delta == null) return <span className="text-zinc-600">—</span>;
          const sign = delta > 0 ? "+" : "";
          return (
            <span
              className={cn(
                "font-mono text-[11px] font-semibold tabular-nums",
                delta >= 1
                  ? "text-emerald-300"
                  : delta <= -1
                    ? "text-red-300"
                    : "text-zinc-400",
              )}
            >
              {sign}
              {delta.toFixed(1)}
            </span>
          );
        },
      });
    }

    cols.push({
      id: "braking",
      accessorFn: (row) =>
        d1 ? row.metrics[d1.slotId]?.brakingBeforeCornerM ?? -1 : -1,
      header: "Braking Point",
      cell: ({ row }) => {
        const items = drivers.map((drv) => {
          const m = row.original.metrics[drv.slotId];
          return {
            slotId: drv.slotId,
            code: drv.displayCode,
            color: drv.traceColor,
            beforeM: m?.brakingBeforeCornerM ?? null,
          };
        });
        const anyBrake = items.some((i) => i.beforeM != null);
        if (!anyBrake) {
          return (
            <Badge
              variant="outline"
              className="font-mono text-[11px] text-emerald-400 border-emerald-500/25"
            >
              <Zap className="h-2.5 w-2.5" />
              Flat Out
            </Badge>
          );
        }
        return (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
            {items.map((item) => (
              <span
                key={item.slotId}
                className="inline-flex items-center gap-1 text-zinc-300"
                title={item.code}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.beforeM != null ? `${item.beforeM}m` : "Flat"}
              </span>
            ))}
          </div>
        );
      },
    });

    if (drivers.length > 1) {
      cols.push({
        id: "fastest",
        accessorKey: "fastestDriverCode",
        header: "Fastest Apex",
        cell: ({ row }) => {
          const code = row.original.fastestDriverCode;
          const slotId = row.original.fastestSlotId;
          if (!code) return "—";
          const drv = drivers.find((d) =>
            slotId ? d.slotId === slotId : d.displayCode === code,
          );
          return (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-white/[0.08] bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-100">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: drv?.traceColor ?? "#e10600" }}
              />
              {code}
            </span>
          );
        },
      });
    }

    return cols;
  }, [drivers, d1, d2, d3]);

  return (
    <Card>
      <CardHeader className="py-3 px-4">
        <div>
          <div className="flex items-center gap-2">
            <CornerDownRight className="h-4 w-4 text-red-400" />
            <CardTitle>Corner-by-corner <Term word="apex">apex</Term> &amp; braking analysis</CardTitle>
            {rows.length > 0 && (
              <Badge variant="mono" className="text-[11px]">
                {rows.length} Corners
              </Badge>
            )}
          </div>
          <CardDescription className="mt-0.5">
            Speed at the middle of each corner, the speed going in and coming out, the gear used and
            where each driver started braking. Click a row to zoom the chart onto that corner.
          </CardDescription>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <Target className="h-3.5 w-3.5 text-emerald-400" />
            Click row to zoom & inspect
          </span>
        </div>
      </CardHeader>

      <CardContent className="p-3.5 pt-2.5">
        {loading && rows.length === 0 ? (
          <div className="space-y-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            initialSorting={[{ id: "cornerNumber", desc: false }]}
            compact
            onRowClick={handleRowClick}
            emptyMessage="Corner geometry metadata (corners.json) is not available for this session."
          />
        )}
      </CardContent>
    </Card>
  );
}
