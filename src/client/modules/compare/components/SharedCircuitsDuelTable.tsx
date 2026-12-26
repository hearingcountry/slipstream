import { useMemo } from "react";
import { Link } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Activity, ArrowRight, Gauge, MapPin, Timer } from "@/components/ui/icons";
import type { DriverSeasonProfile, SharedCircuitDuel } from "@shared/types";
import { getTextSafeConstructorColor, hasLapData } from "@shared/f1-constants";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { cn, formatMillisLap, localizeTimeText } from "@/lib/utils";
import { t, type Locale } from "@/lib/i18n";
import {
  buildTelemetryOverlayUrl,
  formatDeltaMs,
  formatDriverYearTag,
  formatPointsValue,
  formatShortGpLabel,
  hexToRgba,
  isQualiDeltaOutlier,
  summarizeQualiDeltas,
} from "./compare-helpers";

interface SharedCircuitsDuelTableProps {
  sharedCircuits: SharedCircuitDuel[];
  driverA: DriverSeasonProfile;
  driverB: DriverSeasonProfile;
  colorA: string;
  colorB: string;
}

function formatQualiCell(text: string | null, millis: number | null, locale: Locale): string {
  if (text && text.trim().length > 0 && text.trim() !== "—") return localizeTimeText(text.trim(), locale);
  return formatMillisLap(millis, locale);
}

function GridToFinishLine({
  tag,
  color,
  gridPos,
  finishPos,
  finishText,
}: {
  tag: string;
  color: string;
  gridPos: number | null;
  finishPos: number | null;
  finishText: string | null;
}) {
  const finDisplay =
    finishText && finishText.trim().length > 0
      ? /^\d+$/.test(finishText.trim())
        ? `P${finishText.trim()}`
        : finishText.trim()
      : finishPos != null
        ? `P${finishPos}`
        : "—";

  const gain = gridPos != null && finishPos != null ? gridPos - finishPos : null;

  return (
    <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="w-12 shrink-0 text-xs text-zinc-500">{tag}</span>
      <span className="text-zinc-400">{gridPos != null ? `P${gridPos}` : "—"}</span>
      <span className="text-zinc-600">→</span>
      <span
        className={cn(
          "font-semibold",
          finishPos === 1
            ? "text-amber-300"
            : finishPos != null && finishPos <= 3
              ? "text-zinc-100"
              : finDisplay === "DNF" || finDisplay === "DSQ" || finDisplay === "RET"
                ? "text-red-400"
                : "text-zinc-200",
        )}
      >
        {finDisplay}
      </span>
      {gain != null && gain !== 0 && (
        <span className={cn("text-xs", gain > 0 ? "text-emerald-400" : "text-red-400/85")}>
          ({gain > 0 ? `+${gain}` : gain})
        </span>
      )}
    </div>
  );
}

export function SharedCircuitsDuelTable({
  sharedCircuits,
  driverA,
  driverB,
  colorA,
  colorB,
}: SharedCircuitsDuelTableProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const setSeason = useSlipstreamStore((s) => s.setSeason);
  const setRound = useSlipstreamStore((s) => s.setRound);

  const tagA = formatDriverYearTag(driverA.driverCode, driverA.seasonYear);
  const tagB = formatDriverYearTag(driverB.driverCode, driverB.seasonYear);

  // Team colours are authored for liveries; lifted variants keep them legible
  // as 11–16 px text on the dark duel surface (WCAG AA).
  const textColorA = getTextSafeConstructorColor(colorA);
  const textColorB = getTextSafeConstructorColor(colorB);

  const paceSummary = useMemo(() => {
    const { validCount, plausibleCount, medianMs, best, biggest } =
      summarizeQualiDeltas(sharedCircuits);

    let qualiWinsA = 0;
    let qualiWinsB = 0;
    let raceWinsA = 0;
    let raceWinsB = 0;
    let sharedPtsA = 0;
    let sharedPtsB = 0;

    for (const c of sharedCircuits) {
      sharedPtsA += c.pointsA ?? 0;
      sharedPtsB += c.pointsB ?? 0;

      if (c.qualiPosA != null && c.qualiPosB != null) {
        if (c.qualiPosA < c.qualiPosB) qualiWinsA += 1;
        else if (c.qualiPosB < c.qualiPosA) qualiWinsB += 1;
      }
      if (c.finishPosA != null && c.finishPosB != null) {
        if (c.finishPosA < c.finishPosB) raceWinsA += 1;
        else if (c.finishPosB < c.finishPosA) raceWinsB += 1;
      } else if (c.finishPosA != null && c.finishPosB == null) {
        raceWinsA += 1;
      } else if (c.finishPosB != null && c.finishPosA == null) {
        raceWinsB += 1;
      }
    }

    return {
      totalShared: sharedCircuits.length,
      validQualiCount: validCount,
      plausibleCount,
      avgDeltaMs: medianMs,
      fastestBSwing: best,
      slowestBSwing: biggest,
      qualiWinsA,
      qualiWinsB,
      raceWinsA,
      raceWinsB,
      sharedPtsA,
      sharedPtsB,
    };
  }, [sharedCircuits]);

  const columns = useMemo<ColumnDef<SharedCircuitDuel, unknown>[]>(
    () => [
      {
        id: "circuit",
        accessorFn: (row) => row.circuitName,
        header: t("cmp.table.circuit", locale),
        cell: ({ row }) => {
          const d = row.original;
          const gpLabel = formatShortGpLabel(d.raceShortNameB || d.raceShortNameA);
          return (
            <div className="min-w-[155px]">
              <div className="font-display text-xs font-semibold text-zinc-100">
                {d.circuitName}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-zinc-500">
                <span className="truncate">{gpLabel}</span>
                <span>·</span>
                <span>
                  R{String(d.roundA).padStart(2, "0")} ({driverA.seasonYear}) / R
                  {String(d.roundB).padStart(2, "0")} ({driverB.seasonYear})
                </span>
              </div>
            </div>
          );
        },
      },
      {
        id: "qualiA",
        accessorFn: (row) => row.qualiBestMillisA ?? Number.POSITIVE_INFINITY,
        header: () => (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorA }} />
            {t("cmp.table.quali", locale, { tag: tagA })}
          </span>
        ),
        cell: ({ row }) => {
          const d = row.original;
          const timeStr = formatQualiCell(d.qualiBestTextA, d.qualiBestMillisA, locale);
          const aFaster =
            d.qualiDeltaMs != null && Number.isFinite(d.qualiDeltaMs) && d.qualiDeltaMs > 0;
          return (
            <div className="flex items-center gap-1.5 font-mono tabular-nums">
              <span className={cn("text-xs", aFaster ? "font-bold text-white" : "text-zinc-300")}>
                {timeStr}
              </span>
              {d.qualiPosA != null && (
                <span
                  className={cn(
                    "rounded px-1 py-0.5 text-xs",
                    d.qualiPosA === 1
                      ? "bg-purple-500/20 text-purple-300 font-semibold"
                      : "bg-white/[0.05] text-zinc-400",
                  )}
                >
                  P{d.qualiPosA}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "qualiB",
        accessorFn: (row) => row.qualiBestMillisB ?? Number.POSITIVE_INFINITY,
        header: () => (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorB }} />
            {t("cmp.table.quali", locale, { tag: tagB })}
          </span>
        ),
        cell: ({ row }) => {
          const d = row.original;
          const timeStr = formatQualiCell(d.qualiBestTextB, d.qualiBestMillisB, locale);
          const bFaster =
            d.qualiDeltaMs != null && Number.isFinite(d.qualiDeltaMs) && d.qualiDeltaMs < 0;
          return (
            <div className="flex items-center gap-1.5 font-mono tabular-nums">
              <span className={cn("text-xs", bFaster ? "font-bold text-white" : "text-zinc-300")}>
                {timeStr}
              </span>
              {d.qualiPosB != null && (
                <span
                  className={cn(
                    "rounded px-1 py-0.5 text-xs",
                    d.qualiPosB === 1
                      ? "bg-purple-500/20 text-purple-300 font-semibold"
                      : "bg-white/[0.05] text-zinc-400",
                  )}
                >
                  P{d.qualiPosB}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "qualiDeltaMs",
        accessorFn: (row) => row.qualiDeltaMs ?? Number.POSITIVE_INFINITY,
        header: t("cmp.table.eraPace", locale),
        cell: ({ row }) => {
          const delta = row.original.qualiDeltaMs;
          if (delta == null || !Number.isFinite(delta)) {
            return <span className="font-mono text-xs text-zinc-600">—</span>;
          }
          const isFaster = delta < -0.5;
          const isSlower = delta > 0.5;
          const outlier = isQualiDeltaOutlier(delta);
          return (
            <span className="inline-flex flex-col items-start gap-0.5">
              <span
                className={cn(
                  "inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums",
                  isFaster
                    ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-300"
                    : isSlower
                      ? "border-amber-500/30 bg-amber-500/12 text-amber-300"
                      : "border-white/10 bg-white/[0.05] text-zinc-300",
                )}
                title={`${t("cmp.table.deltaTitle", locale, { yearB: driverB.seasonYear, codeB: driverB.driverCode, yearA: driverA.seasonYear, codeA: driverA.driverCode, tagB })}${outlier ? t("cmp.table.outlierTitle", locale) : ""}`}
              >
                {formatDeltaMs(delta, 3, locale)}
              </span>
              {outlier && (
                <span className="text-xs text-zinc-500">{t("cmp.table.outlier", locale)}</span>
              )}
            </span>
          );
        },
      },
      {
        id: "gridFinish",
        enableSorting: false,
        header: t("cmp.table.gridFinish", locale),
        cell: ({ row }) => {
          const d = row.original;
          return (
            <div className="space-y-0.5">
              <GridToFinishLine
                tag={tagA}
                color={colorA}
                gridPos={d.gridPosA}
                finishPos={d.finishPosA}
                finishText={d.finishTextA}
              />
              <GridToFinishLine
                tag={tagB}
                color={colorB}
                gridPos={d.gridPosB}
                finishPos={d.finishPosB}
                finishText={d.finishTextB}
              />
            </div>
          );
        },
      },
      {
        id: "points",
        accessorFn: (row) => (row.pointsB ?? 0) - (row.pointsA ?? 0),
        header: t("cmp.table.points", locale),
        cell: ({ row }) => {
          const d = row.original;
          const aMore = d.pointsA > d.pointsB;
          const bMore = d.pointsB > d.pointsA;
          return (
            <div className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
              <span
                className={cn(aMore ? "font-bold" : "text-zinc-400")}
                style={aMore ? { color: textColorA } : undefined}
              >
                {formatPointsValue(d.pointsA, locale)}
              </span>
              <span className="text-zinc-600">/</span>
              <span
                className={cn(bMore ? "font-bold" : "text-zinc-400")}
                style={bMore ? { color: textColorB } : undefined}
              >
                {formatPointsValue(d.pointsB, locale)}
              </span>
            </div>
          );
        },
      },
      {
        id: "telemetry",
        enableSorting: false,
        header: t("cmp.table.lapOverlay", locale),
        cell: ({ row }) => {
          const d = row.original;
          if (!hasLapData(driverA.seasonYear) || !hasLapData(driverB.seasonYear)) {
            return <span className="text-zinc-500">{t("cmp.table.from2018", locale)}</span>;
          }
          const url = buildTelemetryOverlayUrl(d, driverA, driverB);
          return (
            <Link
              to={url}
              onClick={() => {
                setSeason(driverB.seasonYear);
                setRound(d.roundB);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/12 px-2.5 py-1.5 font-mono text-xs font-semibold text-red-200 transition-all hover:border-red-500/70 hover:bg-brand hover:text-white hover:shadow-[0_0_16px_rgba(225,6,0,0.35)]"
            >
              <Activity className="h-3.5 w-3.5 shrink-0" />
              <span>{t("cmp.table.overlayLaps", locale)}</span>
              <ArrowRight className="h-3 w-3 shrink-0" />
            </Link>
          );
        },
      },
    ],
    [colorA, colorB, driverA, driverB, locale, setRound, setSeason, tagA, tagB],
  );

  const avgDelta = paceSummary.avgDeltaMs;
  const avgDeltaColor =
    avgDelta == null
      ? "text-zinc-400"
      : avgDelta < -0.5
        ? "text-emerald-300"
        : avgDelta > 0.5
          ? "text-amber-300"
          : "text-zinc-200";

  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <div className="space-y-0.5">
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-red-400" />
            {t("cmp.table.title", locale)}
          </CardTitle>
          <CardDescription>
            {t("cmp.table.desc", locale, { a: driverA.seasonYear, b: driverB.seasonYear })}{" "}
            {hasLapData(driverA.seasonYear) && hasLapData(driverB.seasonYear)
              ? t("cmp.table.descOverlay", locale)
              : t("cmp.table.descNoOverlay", locale)}
          </CardDescription>
        </div>
        <Badge variant="mono" className="text-xs">
          {t(sharedCircuits.length === 1 ? "cmp.shared.one" : "cmp.shared.many", locale, { n: sharedCircuits.length })}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Era Pace Summary Strip */}
        {sharedCircuits.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.07] bg-surface-sunken/90 p-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Avg Quali Pace Delta */}
            <div className="flex flex-col justify-between gap-1 rounded-lg border border-white/[0.06] bg-surface-raised/90 px-3 py-2.5 lg:col-span-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
                <Timer className="h-3.5 w-3.5 text-red-400" />
                <span>
                  {t("cmp.table.medianDelta", locale, { yearB: driverB.seasonYear, yearA: driverA.seasonYear })}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className={cn("font-mono text-xl font-bold tabular-nums", avgDeltaColor)}>
                  {avgDelta != null ? formatDeltaMs(avgDelta, 2, locale) : "—"}
                </span>
                <span className="font-mono text-xs text-zinc-400">
                  {paceSummary.validQualiCount > 0
                    ? t(paceSummary.validQualiCount === 1 ? "cmp.table.acrossOne" : "cmp.table.acrossMany", locale, {
                        n: paceSummary.validQualiCount,
                        who:
                          avgDelta != null && avgDelta < 0
                            ? t("cmp.table.faster", locale, { tag: tagB })
                            : avgDelta != null && avgDelta > 0
                              ? t("cmp.table.faster", locale, { tag: tagA })
                              : t("cmp.table.level", locale),
                      })
                    : t("cmp.table.acrossNone", locale, { n: paceSummary.totalShared })}
                </span>
              </div>
              {paceSummary.fastestBSwing &&
                paceSummary.slowestBSwing &&
                paceSummary.plausibleCount >= 2 && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-500">
                    <span>
                      {t("cmp.table.best", locale, { tag: tagB })}{" "}
                      <span className="text-emerald-300">
                        {paceSummary.fastestBSwing.circuitName} (
                        {formatDeltaMs(paceSummary.fastestBSwing.qualiDeltaMs, 2, locale)})
                      </span>
                    </span>
                    <span>
                      {t("cmp.table.biggest", locale)}{" "}
                      <span className="text-amber-300">
                        {paceSummary.slowestBSwing.circuitName} (
                        {formatDeltaMs(paceSummary.slowestBSwing.qualiDeltaMs, 2, locale)})
                      </span>
                    </span>
                  </div>
                )}
            </div>

            {/* Shared Circuit H2H Quali & Race */}
            <div className="flex flex-col justify-between gap-1.5 rounded-lg border border-white/[0.06] bg-surface-raised/90 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
                <Gauge className="h-3.5 w-3.5 text-purple-400" />
                <span>{t("cmp.table.h2h", locale)}</span>
              </div>
              <div className="space-y-1 font-mono text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">{t("cmp.table.qualiPos", locale)}</span>
                  <span>
                    <span className="font-bold" style={{ color: textColorA }}>
                      {paceSummary.qualiWinsA}
                    </span>
                    <span className="mx-1.5 text-zinc-600">—</span>
                    <span className="font-bold" style={{ color: textColorB }}>
                      {paceSummary.qualiWinsB}
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">{t("cmp.table.raceFinish", locale)}</span>
                  <span>
                    <span className="font-bold" style={{ color: textColorA }}>
                      {paceSummary.raceWinsA}
                    </span>
                    <span className="mx-1.5 text-zinc-600">—</span>
                    <span className="font-bold" style={{ color: textColorB }}>
                      {paceSummary.raceWinsB}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Shared Circuits Points Split */}
            <div className="flex flex-col justify-between gap-1.5 rounded-lg border border-white/[0.06] bg-surface-raised/90 px-3 py-2.5">
              <span className="text-xs font-semibold text-zinc-400">{t("cmp.table.sharedPoints", locale)}</span>
              <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                <div>
                  <div className="text-xs text-zinc-500">{tagA}</div>
                  <div className="text-base font-bold" style={{ color: textColorA }}>
                    {formatPointsValue(paceSummary.sharedPtsA, locale)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-zinc-500">{tagB}</div>
                  <div className="text-base font-bold" style={{ color: textColorB }}>
                    {formatPointsValue(paceSummary.sharedPtsB, locale)}
                  </div>
                </div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06] flex">
                {paceSummary.sharedPtsA + paceSummary.sharedPtsB > 0 ? (
                  <>
                    <div
                      className="h-full transition-all duration-500"
                      style={{
                        width: `${(paceSummary.sharedPtsA / (paceSummary.sharedPtsA + paceSummary.sharedPtsB)) * 100}%`,
                        backgroundColor: colorA,
                      }}
                    />
                    <div
                      className="h-full transition-all duration-500"
                      style={{
                        width: `${(paceSummary.sharedPtsB / (paceSummary.sharedPtsA + paceSummary.sharedPtsB)) * 100}%`,
                        backgroundColor: colorB,
                      }}
                    />
                  </>
                ) : (
                  <div
                    className="h-full w-full"
                    style={{ backgroundColor: hexToRgba("#71717a", 0.25) }}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Sortable Shared Circuits Table */}
        <DataTable
          data={sharedCircuits}
          columns={columns}
          compact
          emptyMessage={t("cmp.table.empty", locale, { a: tagA, b: tagB })}
        />
      </CardContent>
    </Card>
  );
}
