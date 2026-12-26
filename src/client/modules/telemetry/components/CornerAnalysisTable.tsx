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
import { compoundName, formatNumber, t, type Locale } from "@/lib/i18n";

/** Meters as a whole number: English keeps the grouped text, Indonesian has no thousands separator. */
const formatMeters = (m: number, locale: Locale) => (locale === "en" ? m.toLocaleString() : String(m));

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
  const locale = useSlipstreamStore((s) => s.language);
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
              ? t("lab.charts.kpi.shiftsSm", locale)
              : drvYear < 2026
                ? t("lab.charts.kpi.shiftsDrs", locale)
                : t("lab.charts.kpi.shiftsAa", locale);
          const aeroSubText =
            drv.aeroMode === "active-aero-zones"
              ? straightModeZoneCount != null && straightModeZoneCount > 0
                ? t("lab.charts.kpi.smZonesN", locale, { n: straightModeZoneCount })
                : t("lab.charts.kpi.smZones", locale)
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
                              "px-1 py-0 font-mono text-xs shrink-0",
                              drv.seasonYear >= 2026
                                ? "border-cyan-500/40 bg-cyan-500/12 text-cyan-300"
                                : "border-amber-500/40 bg-amber-500/12 text-amber-300",
                            )}
                          >
                            &apos;{String(drv.seasonYear).slice(-2)}
                          </Badge>
                        )}
                        {drv.isReference && (
                          <Badge variant="outline" className="px-1 py-0 text-xs shrink-0">
                            REF
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-500">
                        {isCrossYear ? `${drvYear} · ` : ""}
                        {drv.team || t("lab.charts.kpi.constructor", locale)} · {t("lab.charts.kpi.lapN", locale, { n: drv.lapNumber })}
                        {drv.isTeammateSecondary ? ` · ${t("lab.charts.kpi.altTrace", locale)}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border font-mono text-xs font-bold"
                      style={{
                        backgroundColor: compoundStyle.bg,
                        color: compoundStyle.text,
                        borderColor: compoundStyle.border,
                      }}
                      title={compoundName(compoundKey, locale)}
                    >
                      {compoundStyle.short}
                    </span>
                    {tyreAge != null && (
                      <Badge variant="mono" className="px-1.5 py-0 text-xs">
                        {tyreAge <= 1 ? t("lab.charts.kpi.tyreNew", locale) : `${Math.round(tyreAge)}L`}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Hero Lap Time + Sector Splits (Purple / Green) */}
                <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-surface-sunken px-3 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-lg font-bold tracking-tight text-white tabular-nums">
                        {formatLapTime(lapTime, locale)}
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
                          {formatDelta(lapDelta, 3, locale)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1 font-mono text-xs tabular-nums">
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
                          {sec.val != null ? formatNumber(sec.val, 3, locale) : "—"}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Theoretical Ideal Lap + Tow / Dirty Air Badges */}
                  {(ideal?.idealLapSec != null || stats.dirtyAirPct != null) && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/[0.05] pt-1.5 font-mono text-xs tabular-nums">
                      {ideal?.idealLapSec != null ? (
                        <span className="inline-flex items-center gap-1 text-zinc-400">
                          <Sparkles className="h-3 w-3 text-purple-400" />
                          <span>
                            Ideal <strong className="text-zinc-200">{formatLapTime(ideal.idealLapSec, locale)}</strong>
                          </span>
                          {potentialVsSelected != null && potentialVsSelected < -0.002 && (
                            <span className="text-emerald-400">
                              {t("lab.charts.kpi.potential", locale, { delta: formatDelta(potentialVsSelected, 3, locale) })}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span />
                      )}

                      {stats.dirtyAirPct != null && (
                        stats.dirtyAirPct > 0.5 ? (
                          <span
                            className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-0 text-xs font-semibold text-amber-300"
                            title={
                              stats.primaryAheadDriver
                                ? t("lab.charts.kpi.behind", locale, { code: stats.primaryAheadDriver })
                                : t("lab.charts.kpi.dirtyAirTip", locale)
                            }
                          >
                            <Wind className="h-2.5 w-2.5" />
                            <Term word="dirty air">{t("lab.charts.kpi.dirtyAir", locale)}</Term> {stats.dirtyAirPct.toFixed(0)}%
                            {stats.minGapAheadM != null
                              ? t("lab.charts.kpi.minGap", locale, { m: Math.round(stats.minGapAheadM) })
                              : ""}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0 text-xs text-emerald-300">
                            {t("lab.charts.kpi.cleanAir", locale)}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* Speed & G-Force Metrics */}
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <div className="min-w-0 rounded-lg border border-white/[0.06] bg-surface-raised px-2 py-1.5 sm:px-2.5">
                    <div className="truncate text-xs text-zinc-500 sm:text-xs">
                      {t("lab.charts.kpi.topSpeed", locale)}
                    </div>
                    <div
                      className={cn(
                        "mt-0.5 font-mono text-xs font-bold tabular-nums sm:text-sm",
                        isTopSpeedBest ? "text-emerald-400" : "text-zinc-100",
                      )}
                    >
                      {Math.round(stats.maxSpeedKph)}
                      <span className="ml-0.5 text-xs font-normal text-zinc-500 sm:text-xs">
                        km/h
                      </span>
                    </div>
                    <div className="truncate font-mono text-xs text-zinc-500 tabular-nums sm:text-xs">
                      {t("lab.charts.kpi.avgMin", locale, { avg: Math.round(stats.avgSpeedKph), min: Math.round(stats.minSpeedKph) })}
                    </div>
                  </div>

                  <div className="min-w-0 rounded-lg border border-white/[0.06] bg-surface-raised px-2 py-1.5 sm:px-2.5">
                    <div className="truncate text-xs text-zinc-500 sm:text-xs">
                      {t("lab.charts.kpi.peakG", locale)}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums sm:text-sm">
                      {stats.peakLatG != null ? `${formatNumber(stats.peakLatG, 1, locale)}G` : "—"}
                      <span className="ml-1 text-xs font-normal text-zinc-500 sm:text-xs">
                        {t("lab.charts.kpi.lat", locale)}
                      </span>
                    </div>
                    <div className="truncate font-mono text-xs text-zinc-500 tabular-nums sm:text-xs">
                      {t("lab.charts.kpi.brk", locale, { v: stats.peakBrakeG != null ? `${formatNumber(stats.peakBrakeG, 1, locale)}G` : "—" })}
                    </div>
                  </div>

                  <div className="min-w-0 rounded-lg border border-white/[0.06] bg-surface-raised px-2 py-1.5 sm:px-2.5">
                    <div className="truncate text-xs text-zinc-500 sm:text-xs">
                      {aeroTileTitle}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums sm:text-sm">
                      {stats.gearChanges}
                      <span className="ml-1 text-xs font-normal text-zinc-500 sm:text-xs">
                        {t("lab.charts.kpi.shifts", locale)}
                      </span>
                    </div>
                    <div className="truncate font-mono text-xs text-cyan-400 tabular-nums sm:text-xs">
                      {aeroSubText}
                    </div>
                  </div>
                </div>

                {/* Pedal Duty-Cycle Bars */}
                <div className="space-y-1.5 pt-0.5">
                  {[
                    {
                      label: t("lab.charts.kpi.fullThrottle", locale),
                      pct: stats.fullThrottlePct,
                      barClass: "bg-emerald-400",
                      textClass: "text-emerald-300",
                    },
                    {
                      label: t("lab.charts.kpi.braking", locale),
                      pct: stats.brakingPct,
                      barClass: "bg-red-500",
                      textClass: "text-red-300",
                    },
                    {
                      label: t("lab.charts.kpi.coasting", locale),
                      pct: stats.coastingPct,
                      barClass: "bg-amber-400",
                      textClass: "text-amber-300",
                    },
                  ].map((bar) => (
                    <div key={bar.label} className="space-y-0.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">{bar.label}</span>
                        <span className={cn("font-mono font-semibold tabular-nums", bar.textClass)}>
                          {formatNumber(bar.pct, 1, locale)}%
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
                {t("lab.charts.kpi.dnaTitle", locale, { ref: refDriver.displayCode })}
              </span>
              <Badge variant="mono" className="px-1.5 py-0 text-xs text-zinc-400">
                {compareDna[0].source === "sections" ? t("lab.charts.kpi.bySection", locale) : t("lab.charts.kpi.bySpeed", locale)}
              </Badge>
            </div>
            <span className="font-mono text-xs text-zinc-500">
              {t("lab.charts.kpi.dnaHint", locale, { ref: refDriver.displayCode })}
            </span>
          </div>

          <CardContent className="p-3 space-y-2.5">
            {compareDna.map((drvDna) => (
              <div key={`dna-${drvDna.slotId}`} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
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
                    {t("lab.charts.kpi.net", locale, { delta: formatDelta(drvDna.totalDeltaSec, 3, locale) })}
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
                        <div className="flex items-center justify-between gap-1 text-xs">
                          <span className="font-semibold text-zinc-300 truncate">
                            {t(`lab.charts.regime.${bucket.regime}`, locale)}
                          </span>
                          <span className="font-mono text-xs text-zinc-500 tabular-nums">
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
                          {formatDelta(bucket.deltaSec, 3, locale)}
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
  const locale = useSlipstreamStore((s) => s.language);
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
        header: t("lab.charts.corner.colCorner", locale),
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
        header: t("lab.charts.corner.colDistance", locale),
        cell: ({ row }) => (
          <span className="font-mono text-zinc-400 tabular-nums">
            {formatMeters(row.original.distance, locale)} m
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
                <span className="ml-0.5 text-xs font-normal text-zinc-500">km/h</span>
              </span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs text-zinc-300">
                G{m.minGear}
              </span>
              <span className="hidden text-xs text-zinc-500 xl:inline">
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
                <span className="ml-0.5 text-xs font-normal text-zinc-500">km/h</span>
              </span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs text-zinc-300">
                G{m.minGear}
              </span>
              <span className="hidden text-xs text-zinc-500 xl:inline">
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
                "inline-flex items-center rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums",
                delta >= 1
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25"
                  : delta <= -1
                    ? "bg-red-500/15 text-red-300 ring-1 ring-red-500/25"
                    : "bg-white/[0.04] text-zinc-300",
              )}
            >
              {sign}
              {formatNumber(delta, 1, locale)} km/h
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
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs text-zinc-300">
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
                "font-mono text-xs font-semibold tabular-nums",
                delta >= 1
                  ? "text-emerald-300"
                  : delta <= -1
                    ? "text-red-300"
                    : "text-zinc-400",
              )}
            >
              {sign}
              {formatNumber(delta, 1, locale)}
            </span>
          );
        },
      });
    }

    cols.push({
      id: "braking",
      accessorFn: (row) =>
        d1 ? row.metrics[d1.slotId]?.brakingBeforeCornerM ?? -1 : -1,
      header: t("lab.charts.corner.colBraking", locale),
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
              className="font-mono text-xs text-emerald-400 border-emerald-500/25"
            >
              <Zap className="h-2.5 w-2.5" />
              {t("lab.charts.corner.flatOut", locale)}
            </Badge>
          );
        }
        return (
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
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
                {item.beforeM != null ? `${item.beforeM}m` : t("lab.charts.corner.flat", locale)}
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
        header: t("lab.charts.corner.colFastest", locale),
        cell: ({ row }) => {
          const code = row.original.fastestDriverCode;
          const slotId = row.original.fastestSlotId;
          if (!code) return "—";
          const drv = drivers.find((d) =>
            slotId ? d.slotId === slotId : d.displayCode === code,
          );
          return (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-white/[0.08] bg-surface-raised px-2 py-0.5 font-mono text-xs font-bold text-zinc-100">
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
  }, [drivers, d1, d2, d3, locale]);

  return (
    <Card>
      <CardHeader className="py-3 px-4">
        <div>
          <div className="flex items-center gap-2">
            <CornerDownRight className="h-4 w-4 text-red-400" />
            <CardTitle>
              {(() => {
                const [before, after] = t("lab.charts.corner.title", locale).split("{apex}");
                return (
                  <>
                    {before}
                    <Term word="apex">apex</Term>
                    {after}
                  </>
                );
              })()}
            </CardTitle>
            {rows.length > 0 && (
              <Badge variant="mono" className="text-xs">
                {t("lab.charts.corner.count", locale, { n: rows.length })}
              </Badge>
            )}
          </div>
          <CardDescription className="mt-0.5">
            {t("lab.charts.corner.desc", locale)}
          </CardDescription>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <Target className="h-3.5 w-3.5 text-emerald-400" />
            {t("lab.charts.corner.hint", locale)}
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
            emptyMessage={t("lab.charts.corner.empty", locale)}
          />
        )}
      </CardContent>
    </Card>
  );
}
