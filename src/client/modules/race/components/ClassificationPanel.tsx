import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { formatNumber, sessionTitle, t, type Locale, type MessageKey } from "@/lib/i18n";
import { localizeReason } from "@/lib/retirement-reason";

/** Lapped gaps arrive from the data as English text; translate the known shape. */
function localizeGap(gap: string | null, locale: Locale): string | null {
  const m = gap?.match(/^\+?(\d+) laps?$/i);
  if (!m) return gap;
  return t(m[1] === "1" ? "race.lapsDown.one" : "race.lapsDown.other", locale, { n: m[1] });
}
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertOctagon,
  ArrowDown,
  ArrowUp,
  Crosshair,
  Minus,
  Sparkles,
  Trophy,
  Zap,
} from "@/components/ui/icons";
import type {
  DotdRow,
  EntrantInfo,
  QualifyingResultRow,
  RaceResultRow,
} from "@shared/types";
import { getConstructorColor, hasLapData, MINI_SECTOR_COLORS } from "@shared/f1-constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { DataTable } from "@/components/ui/data-table";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDriverFocus } from "@/hooks/useDriverFocus";
import { cn, formatDelta, formatLapTime, formatMillisLap, localizeTimeText } from "@/lib/utils";
import type { DriverMeta, ParsedLap } from "./race-utils";
import { QualiSectorShootout } from "./QualiSectorShootout";

interface ClassificationPanelProps {
  year: number;
  round: number;
  entrants: EntrantInfo[];
  driverMap: Map<string, DriverMeta>;
  parsedLaps: ParsedLap[];
  raceResults: RaceResultRow[];
  qualifyingResults: QualifyingResultRow[];
  sprintResults: RaceResultRow[];
  sprintQualifyingResults: QualifyingResultRow[];
  driverOfTheDay: DotdRow[];
  activeSession: string;
}

type ClassificationTab = "race" | "qualifying" | "sprint" | "sprintQuali";

interface DriverTelemetrySummary {
  bestLapSec: number | null;
  bestLapNum: number | null;
  ms1: string[];
  ms2: string[];
  ms3: string[];
  miniSectors: string[];
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  idealSec: number | null;
  leftOnTableSec: number | null;
}

function getInitialSubTab(
  activeSession: string,
  hasRace: boolean,
  hasQuali: boolean,
  hasSprint: boolean,
  hasSprintQuali: boolean,
): ClassificationTab {
  if (activeSession === "Qualifying" && hasQuali) return "qualifying";
  if (activeSession === "Sprint" && hasSprint) return "sprint";
  if (
    (activeSession === "Sprint Qualifying" || activeSession === "Sprint Shootout") &&
    hasSprintQuali
  ) {
    return "sprintQuali";
  }
  if (hasRace) return "race";
  if (hasQuali) return "qualifying";
  if (hasSprint) return "sprint";
  if (hasSprintQuali) return "sprintQuali";
  return "race";
}

/** Adds or removes a driver from the ?drivers= focus shared by the race tabs. */
function FocusToggle({ code, focused, onToggle }: { code: string; focused: boolean; onToggle: (code: string) => void }) {
  const locale = useSlipstreamStore((s) => s.language);
  return (
    <button
      type="button"
      onClick={() => onToggle(code)}
      aria-pressed={focused}
      aria-label={t(focused ? "race.focus.removeLabel" : "race.focus.addLabel", locale, { code })}
      title={focused ? t("race.focus.stop", locale, { code }) : t("race.focus.follow", locale, { code })}
      className={cn(
        "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border transition",
        focused
          ? "border-red-400/50 bg-red-500/15 text-red-300"
          : // Quiet until the driver cell is hovered or focused; touch screens have no hover, so always shown there.
            "border-white/[0.08] text-zinc-500 opacity-0 hover:border-white/25 hover:text-zinc-200 group-hover/cell:opacity-100 group-focus-within/cell:opacity-100 pointer-coarse:opacity-100",
      )}
    >
      <Crosshair aria-hidden="true" className="size-3.5" />
    </button>
  );
}

function MiniSectorStrip({
  ms1,
  ms2,
  ms3,
  miniSectors,
  lapNum,
  locale,
}: {
  ms1: string[];
  ms2: string[];
  ms3: string[];
  miniSectors: string[];
  lapNum: number | null;
  locale: Locale;
}) {
  if (miniSectors.length === 0) {
    return <span className="font-mono text-xs text-zinc-600">—</span>;
  }

  const groups =
    ms1.length > 0 || ms2.length > 0 || ms3.length > 0
      ? [
          { sector: 1, blocks: ms1 },
          { sector: 2, blocks: ms2 },
          { sector: 3, blocks: ms3 },
        ].filter((g) => g.blocks.length > 0)
      : [{ sector: 0, blocks: miniSectors }];

  return (
    <div
      className="inline-flex items-center gap-1"
      title={lapNum != null ? t("race.miniSectorsLap", locale, { n: lapNum }) : t("race.miniSectors", locale)}
    >
      {groups.map((grp) => (
        <div key={grp.sector} className="inline-flex items-center gap-[2px]">
          {grp.blocks.map((code, idx) => {
            const spec = MINI_SECTOR_COLORS[code] ?? MINI_SECTOR_COLORS["7"];
            return (
              <span
                key={`${grp.sector}-${idx}`}
                className="inline-block h-2.5 w-[5px] rounded-[1.5px]"
                style={{ backgroundColor: spec.color }}
                title={`${grp.sector ? `S${grp.sector} · ` : ""}${t("race.miniSector", locale, { n: idx + 1, label: t(`minisector.${code in MINI_SECTOR_COLORS ? code : "7"}` as MessageKey, locale) })}`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function ClassificationPanel({
  year,
  round,
  entrants,
  driverMap,
  parsedLaps,
  raceResults,
  qualifyingResults,
  sprintResults,
  sprintQualifyingResults,
  driverOfTheDay,
  activeSession,
}: ClassificationPanelProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const defaultTab = getInitialSubTab(
    activeSession,
    raceResults.length > 0,
    qualifyingResults.length > 0,
    sprintResults.length > 0,
    sprintQualifyingResults.length > 0,
  );
  const { focus, toggleFocus } = useDriverFocus();
  const focusRowClass = (row: { driverCode: string }) =>
    focus.includes(row.driverCode.toUpperCase()) ? "bg-red-500/[0.08]" : "";
  const [subTab, setSubTab] = useState<ClassificationTab>(defaultTab);
  const [qualiSegFilter, setQualiSegFilter] = useState<string>("ALL");

  // P1 Fix: Sync subTab cleanly whenever activeSession or round changes!
  useEffect(() => {
    setSubTab(defaultTab);
    setQualiSegFilter("ALL");
  }, [activeSession, round, defaultTab]);

  const hasSubTabData: Record<ClassificationTab, boolean> = {
    race: raceResults.length > 0,
    qualifying: qualifyingResults.length > 0,
    sprint: sprintResults.length > 0,
    sprintQuali: sprintQualifyingResults.length > 0,
  };
  const effectiveSubTab: ClassificationTab = hasSubTabData[subTab] ? subTab : defaultTab;

  // Avatar lookup map (driverCode -> entrant)
  const entrantByCode = useMemo(() => {
    const m = new Map<string, EntrantInfo>();
    for (const e of entrants) {
      m.set(e.driverCode.toUpperCase(), e);
    }
    return m;
  }, [entrants]);

  // Does parsedLaps match the currently active classification sub-tab?
  const telemetryMatchesTab =
    (effectiveSubTab === "race" && activeSession === "Race") ||
    (effectiveSubTab === "qualifying" && activeSession === "Qualifying") ||
    (effectiveSubTab === "sprint" && activeSession === "Sprint") ||
    (effectiveSubTab === "sprintQuali" &&
      (activeSession === "Sprint Qualifying" || activeSession === "Sprint Shootout"));

  // Available Q1/Q2/Q3 or SQ1/SQ2/SQ3 segments in parsedLaps
  const availableQualiSegments = useMemo(() => {
    if (
      !telemetryMatchesTab ||
      (effectiveSubTab !== "qualifying" && effectiveSubTab !== "sprintQuali")
    ) {
      return [] as string[];
    }
    const segs = new Set<string>();
    for (const l of parsedLaps) {
      if (l.qualiSegment) segs.add(l.qualiSegment);
    }
    const order = ["Q1", "Q2", "Q3", "SQ1", "SQ2", "SQ3"];
    return [...segs].sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      return a.localeCompare(b);
    });
  }, [parsedLaps, telemetryMatchesTab, effectiveSubTab]);

  const effectiveQualiSeg =
    qualiSegFilter === "ALL" || availableQualiSegments.includes(qualiSegFilter)
      ? qualiSegFilter
      : "ALL";

  // Wave 2: Per-driver Best Lap Mini-Sectors + Qualifying Ideal Lap & Left on Table
  const { driverTelemetryMap, hasAnyMiniSectors, hasAnyIdealLap } = useMemo(() => {
    const map = new Map<string, DriverTelemetrySummary>();
    if (!telemetryMatchesTab || parsedLaps.length === 0) {
      return {
        driverTelemetryMap: map,
        hasAnyMiniSectors: false,
        hasAnyIdealLap: false,
      };
    }

    const isQualiView =
      effectiveSubTab === "qualifying" || effectiveSubTab === "sprintQuali";

    const byDriver = new Map<string, ParsedLap[]>();
    for (const l of parsedLaps) {
      if (isQualiView && effectiveQualiSeg !== "ALL" && l.qualiSegment !== effectiveQualiSeg) {
        continue;
      }
      const arr = byDriver.get(l.driverCode) ?? [];
      arr.push(l);
      byDriver.set(l.driverCode, arr);
    }

    let anyMini = false;
    let anyIdeal = false;

    for (const [code, drvLaps] of byDriver.entries()) {
      let bestLap: ParsedLap | null = null;
      let bestS1: number | null = null;
      let bestS2: number | null = null;
      let bestS3: number | null = null;

      for (const l of drvLaps) {
        if (l.isDeleted) continue;
        if (l.timeSec != null && l.timeSec > 0) {
          if (!bestLap || l.timeSec < (bestLap.timeSec ?? Number.POSITIVE_INFINITY)) {
            bestLap = l;
          }
        }
        if (l.s1 != null && l.s1 > 0 && (bestS1 == null || l.s1 < bestS1)) {
          bestS1 = l.s1;
        }
        if (l.s2 != null && l.s2 > 0 && (bestS2 == null || l.s2 < bestS2)) {
          bestS2 = l.s2;
        }
        if (l.s3 != null && l.s3 > 0 && (bestS3 == null || l.s3 < bestS3)) {
          bestS3 = l.s3;
        }
      }

      // If best lap lacks mini-sectors, fallback to fastest valid lap that has mini-sectors
      let miniLap = bestLap;
      if (!miniLap || miniLap.miniSectors.length === 0) {
        for (const l of drvLaps) {
          if (l.isDeleted || l.miniSectors.length === 0 || l.timeSec == null) continue;
          if (!miniLap || miniLap.miniSectors.length === 0 || l.timeSec < (miniLap.timeSec ?? Number.POSITIVE_INFINITY)) {
            miniLap = l;
          }
        }
      }

      const idealSec =
        bestS1 != null && bestS2 != null && bestS3 != null
          ? bestS1 + bestS2 + bestS3
          : null;
      const actualSec = bestLap?.timeSec ?? null;
      const leftOnTableSec =
        idealSec != null && actualSec != null
          ? Math.max(0, actualSec - idealSec)
          : null;

      const msList = miniLap?.miniSectors ?? [];
      if (msList.length > 0) anyMini = true;
      if (idealSec != null) anyIdeal = true;

      map.set(code, {
        bestLapSec: actualSec,
        bestLapNum: miniLap?.lap ?? bestLap?.lap ?? null,
        ms1: miniLap?.ms1 ?? [],
        ms2: miniLap?.ms2 ?? [],
        ms3: miniLap?.ms3 ?? [],
        miniSectors: msList,
        bestS1,
        bestS2,
        bestS3,
        idealSec,
        leftOnTableSec,
      });
    }

    return {
      driverTelemetryMap: map,
      hasAnyMiniSectors: anyMini,
      hasAnyIdealLap: anyIdeal,
    };
  }, [parsedLaps, telemetryMatchesTab, effectiveSubTab, effectiveQualiSeg]);

  // Wave 2: Track Limits Offender Tally (parsed from `del` & `delR`)
  const trackLimitsTally = useMemo(() => {
    if (parsedLaps.length === 0) return null;
    const deleted = parsedLaps.filter((l) => l.isDeleted);
    if (deleted.length === 0) return null;

    const byDriver = new Map<string, number>();
    const byTurn = new Map<number, number>();
    let trackLimitCount = 0;

    for (const l of deleted) {
      byDriver.set(l.driverCode, (byDriver.get(l.driverCode) ?? 0) + 1);
      const reason = l.deletedReason ?? "";
      if (reason.toUpperCase().includes("TRACK LIMITS")) {
        trackLimitCount += 1;
      }
      const turnMatch = reason.match(/TURN\s*(\d+)/i);
      if (turnMatch) {
        const turnNum = Number(turnMatch[1]);
        if (Number.isInteger(turnNum) && turnNum > 0) {
          byTurn.set(turnNum, (byTurn.get(turnNum) ?? 0) + 1);
        }
      }
    }

    const drivers = [...byDriver.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));

    const turns = [...byTurn.entries()]
      .map(([turn, count]) => ({ turn, count }))
      .sort((a, b) => b.count - a.count || a.turn - b.turn);

    return {
      totalDeleted: deleted.length,
      trackLimitCount,
      drivers,
      turns,
    };
  }, [parsedLaps]);

  const raceColumns = useMemo<ColumnDef<RaceResultRow, unknown>[]>(() => {
    const cols: ColumnDef<RaceResultRow, unknown>[] = [
      {
        accessorKey: "positionDisplayOrder",
        header: "Pos",
        cell: ({ row }) => {
          const r = row.original;
          const posStyle =
            r.positionNumber === 1
              ? "text-amber-300 font-bold"
              : r.positionNumber === 2
                ? "text-zinc-200 font-bold"
                : r.positionNumber === 3
                  ? "text-orange-300 font-bold"
                  : r.positionNumber == null
                    ? "text-red-400 font-semibold"
                    : "text-zinc-300 font-medium";
          return (
            <span className={cn("font-mono tabular-nums", posStyle)}>
              {r.positionText}
            </span>
          );
        },
      },
      {
        accessorKey: "driverName",
        header: t("season.table.driver", locale),
        cell: ({ row }) => {
          const r = row.original;
          const code = r.driverCode.toUpperCase();
          const meta = driverMap.get(code);
          const ent = entrantByCode.get(code);
          const color = getConstructorColor(r.constructorId, r.teamColor);
          return (
            <div className="group/cell flex items-center gap-2">
              {hasLapData(year) && <FocusToggle code={code} focused={focus.includes(code)} onToggle={toggleFocus} />}
              <Link
                to={`/drivers/${r.driverId}`}
                title={t("season.dossier", locale, { name: r.driverName })}
                className="group/drv inline-flex items-center gap-2 transition hover:text-white"
              >
                <DriverAvatar
                  year={year}
                  code={code}
                  name={r.driverName}
                  teamColor={color}
                  driverImagePath={meta?.driverImagePath ?? ent?.driverImagePath}
                  headshotUrl={meta?.headshotUrl ?? ent?.headshotUrl}
                  size="xs"
                  className="transition-transform group-hover/drv:scale-105"
                />
                <span className="font-mono font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
                  {code}
                </span>
                <span className="hidden text-zinc-300 underline-offset-2 group-hover/drv:text-white group-hover/drv:underline sm:inline">
                  {r.driverName}
                </span>
              </Link>
              {r.fastestLap && (
                <Badge
                  variant="outline"
                  className="border-purple-500/40 bg-purple-500/15 py-0 text-xs text-purple-300"
                >
                  <Zap className="h-2.5 w-2.5" />
                  FL
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "teamName",
        header: t("season.table.team", locale),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => {
          const color = getConstructorColor(
            row.original.constructorId,
            row.original.teamColor,
          );
          return (
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-1 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-zinc-400">{row.original.teamName}</span>
            </div>
          );
        },
      },
      {
        accessorKey: "gridPosition",
        header: "Grid",
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => {
          const r = row.original;
          const isPl = r.gridPositionText?.toUpperCase() === "PL";
          const hasValidGrid = r.gridPosition != null && r.gridPosition > 0;
          const penalty = r.gridPenaltyPositions ?? 0;

          return (
            <div className="inline-flex items-center gap-1">
              {isPl ? (
                <span
                  title={t("race.pitLaneStart", locale)}
                  className="rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0 font-mono text-xs font-bold text-amber-300"
                >
                  PL
                </span>
              ) : hasValidGrid ? (
                <span className="font-mono tabular-nums text-zinc-400">
                  P{r.gridPosition}
                </span>
              ) : (
                <span className="font-mono tabular-nums text-zinc-500">
                  {r.gridPositionText?.trim() || "—"}
                </span>
              )}
              {penalty > 0 && (
                <span
                  title={
                    r.gridPenaltyReason
                      ? `${t("race.gridPenalty", locale, { n: penalty })} (${r.gridPenaltyReason})`
                      : t("race.gridPenalty", locale, { n: penalty })
                  }
                  className="rounded border border-rose-500/40 bg-rose-500/15 px-1 py-0 font-mono text-xs font-bold tabular-nums text-rose-300"
                >
                  −{penalty}
                </span>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "positionsGained",
        header: "+/-",
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => {
          const g = row.original.positionsGained;
          if (g == null || g === 0) {
            return (
              <span className="inline-flex items-center gap-0.5 font-mono text-zinc-500">
                <Minus className="h-3 w-3" />
              </span>
            );
          }
          if (g > 0) {
            return (
              <span className="inline-flex items-center gap-0.5 font-mono font-semibold tabular-nums text-emerald-400">
                <ArrowUp className="h-3 w-3" />
                {g}
              </span>
            );
          }
          return (
            <span className="inline-flex items-center gap-0.5 font-mono font-semibold tabular-nums text-red-400">
              <ArrowDown className="h-3 w-3" />
              {Math.abs(g)}
            </span>
          );
        },
      },
      {
        accessorKey: "laps",
        header: t("lis.laps", locale),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-zinc-400">
            {row.original.laps ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "gapMillis",
        header: t("race.timeGap", locale),
        cell: ({ row }) => {
          const r = row.original;
          if (r.reasonRetired) {
            return (
              <span className="font-mono text-xs text-red-300">{localizeReason(r.reasonRetired, locale)}</span>
            );
          }
          if (r.positionNumber === 1) {
            return (
              <span className="font-mono font-semibold tabular-nums text-zinc-100">
                {r.timeText ? localizeTimeText(r.timeText, locale) : t("race.winnerFallback", locale)}
              </span>
            );
          }
          return (
            <span className="font-mono tabular-nums text-zinc-300">
              {localizeTimeText(localizeGap(r.gapText, locale) ?? r.timeText ?? "—", locale)}
            </span>
          );
        },
      },
      {
        accessorKey: "fastestLapTime",
        header: t("race.bestLap", locale),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span
              className={cn(
                "font-mono tabular-nums",
                r.fastestLap ? "font-bold text-purple-300" : "text-zinc-400",
              )}
            >
              {r.fastestLapTime ? localizeTimeText(r.fastestLapTime, locale) : "—"}
            </span>
          );
        },
      },
    ];

    if (hasAnyMiniSectors) {
      cols.push({
        id: "miniSectors",
        header: t("race.bestSegments", locale),
        meta: { className: "hidden md:table-cell" },
        enableSorting: false,
        cell: ({ row }) => {
          const tel = driverTelemetryMap.get(row.original.driverCode.toUpperCase());
          return (
            <MiniSectorStrip
              ms1={tel?.ms1 ?? []}
              ms2={tel?.ms2 ?? []}
              ms3={tel?.ms3 ?? []}
              miniSectors={tel?.miniSectors ?? []}
              lapNum={tel?.bestLapNum ?? null}
              locale={locale}
            />
          );
        },
      });
    }

    cols.push({
      accessorKey: "points",
      header: t("season.table.pts", locale),
      cell: ({ row }) =>
        row.original.points > 0 ? (
          <span className="font-mono font-bold tabular-nums text-emerald-300">
            {row.original.points}
          </span>
        ) : (
          <span className="font-mono text-zinc-600">0</span>
        ),
    });

    return cols;
  }, [locale, driverMap, entrantByCode, year, hasAnyMiniSectors, driverTelemetryMap, focus, toggleFocus]);

  const singleQualiTime = !hasLapData(year) && qualifyingResults.every((r) => r.q1Millis == null && r.q2Millis == null && r.q3Millis == null);
  const hasQualiLaps = qualifyingResults.some((r) => r.laps != null);
  const raceNotes = raceResults.filter((r) => r.note);

  const qualiColumns = useMemo<ColumnDef<QualifyingResultRow, unknown>[]>(() => {
    const cols: ColumnDef<QualifyingResultRow, unknown>[] = [
      {
        accessorKey: "positionDisplayOrder",
        header: "Pos",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span
              className={cn(
                "font-mono tabular-nums",
                r.positionNumber === 1 ? "font-bold text-purple-300" : "text-zinc-300",
              )}
            >
              {r.positionText}
            </span>
          );
        },
      },
      {
        accessorKey: "driverName",
        header: t("season.table.driver", locale),
        cell: ({ row }) => {
          const r = row.original;
          const code = r.driverCode.toUpperCase();
          const meta = driverMap.get(code);
          const ent = entrantByCode.get(code);
          const color = getConstructorColor(r.constructorId, r.teamColor);
          return (
            <div className="group/cell flex items-center gap-2">
              {hasLapData(year) && <FocusToggle code={code} focused={focus.includes(code)} onToggle={toggleFocus} />}
              <Link
                to={`/drivers/${r.driverId}`}
                title={t("season.dossier", locale, { name: r.driverName })}
                className="group/drv inline-flex items-center gap-2 transition hover:text-white"
              >
                <DriverAvatar
                  year={year}
                  code={code}
                  name={r.driverName}
                  teamColor={color}
                  driverImagePath={meta?.driverImagePath ?? ent?.driverImagePath}
                  headshotUrl={meta?.headshotUrl ?? ent?.headshotUrl}
                  size="xs"
                  className="transition-transform group-hover/drv:scale-105"
                />
                <span className="font-mono font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
                  {code}
                </span>
                <span className="hidden text-zinc-300 underline-offset-2 group-hover/drv:text-white group-hover/drv:underline sm:inline">
                  {r.driverName}
                </span>
              </Link>
              {r.positionNumber === 1 && (
                <Badge
                  variant="outline"
                  className="border-purple-500/40 bg-purple-500/15 py-0 text-xs text-purple-300"
                >
                  POLE
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "teamName",
        header: t("season.table.team", locale),
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => {
          const color = getConstructorColor(
            row.original.constructorId,
            row.original.teamColor,
          );
          return (
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-1 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-zinc-400">{row.original.teamName}</span>
            </div>
          );
        },
      },
      // Before 2006 qualifying had one time per driver instead of three parts.
      ...(singleQualiTime ? [{
        accessorKey: "bestMillis",
        header: t("race.time", locale),
        cell: ({ row }) => (
          <span className={cn("font-mono tabular-nums", row.original.positionNumber === 1 ? "font-bold text-purple-300" : "font-semibold text-zinc-100")}>
            {formatMillisLap(row.original.bestMillis, locale)}
          </span>
        ),
      } satisfies ColumnDef<QualifyingResultRow, unknown>] : [
      {
        accessorKey: "q1Millis",
        header: effectiveSubTab === "sprintQuali" ? "SQ1" : "Q1",
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono tabular-nums",
              effectiveQualiSeg === "Q1" || effectiveQualiSeg === "SQ1"
                ? "font-semibold text-zinc-100"
                : "text-zinc-300",
            )}
          >
            {row.original.q1Text ? localizeTimeText(row.original.q1Text, locale) : formatMillisLap(row.original.q1Millis, locale)}
          </span>
        ),
      },
      {
        accessorKey: "q2Millis",
        header: effectiveSubTab === "sprintQuali" ? "SQ2" : "Q2",
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono tabular-nums",
              effectiveQualiSeg === "Q2" || effectiveQualiSeg === "SQ2"
                ? "font-semibold text-zinc-100"
                : "text-zinc-300",
            )}
          >
            {row.original.q2Text ? localizeTimeText(row.original.q2Text, locale) : formatMillisLap(row.original.q2Millis, locale)}
          </span>
        ),
      },
      {
        accessorKey: "q3Millis",
        header: effectiveSubTab === "sprintQuali" ? "SQ3" : "Q3",
        cell: ({ row }) => (
          <span
            className={cn(
              "font-mono tabular-nums",
              row.original.positionNumber === 1
                ? "font-bold text-purple-300"
                : "font-semibold text-zinc-100",
            )}
          >
            {row.original.q3Text ? localizeTimeText(row.original.q3Text, locale) : formatMillisLap(row.original.q3Millis, locale)}
          </span>
        ),
      },
      ] satisfies ColumnDef<QualifyingResultRow, unknown>[]),
      {
        accessorKey: "gapMillis",
        header: t("race.gap", locale),
        cell: ({ row }) => {
          const r = row.original;
          if (r.positionNumber === 1) {
            return <span className="font-mono text-purple-300">POLE</span>;
          }
          if (r.gapMillis == null) return <span className="text-zinc-600">—</span>;
          return (
            <span className="font-mono tabular-nums text-zinc-400">
              {formatDelta(r.gapMillis / 1000, 3, locale)}
            </span>
          );
        },
      },
    ];

    // Wave 2: Qualifying Theoretical Ideal vs Actual Lap ("Left on Table")
    if (hasAnyIdealLap) {
      cols.push({
        id: "idealLap",
        header: effectiveQualiSeg === "ALL" ? t("cls.idealTable", locale) : t("cls.segIdeal", locale, { seg: effectiveQualiSeg }),
        enableSorting: false,
        meta: { className: "hidden md:table-cell" },
        cell: ({ row }) => {
          const tel = driverTelemetryMap.get(row.original.driverCode.toUpperCase());
          if (!tel?.idealSec) {
            return <span className="font-mono text-zinc-600">—</span>;
          }
          const officialBestSec =
            effectiveQualiSeg === "ALL" && row.original.bestMillis != null
              ? row.original.bestMillis / 1000
              : tel.bestLapSec;
          const left =
            officialBestSec != null
              ? Math.max(0, officialBestSec - tel.idealSec)
              : (tel.leftOnTableSec ?? 0);
          const deltaColor =
            left < 0.05
              ? "text-emerald-400"
              : left < 0.18
                ? "text-amber-300"
                : "text-rose-300";

          return (
            <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <span className="text-zinc-200">{formatLapTime(tel.idealSec, locale)}</span>
              {left >= 0.001 ? (
                <span
                  title={t("race.theoretical", locale, { s: formatNumber(left, 3, locale) })}
                  className={cn("text-xs font-semibold", deltaColor)}
                >
                  −{formatNumber(left, 3, locale)}s
                </span>
              ) : (
                <span
                  title={t("race.stitched", locale)}
                  className="text-xs font-semibold text-emerald-400"
                >
                  {formatNumber(0, 3, locale)}s
                </span>
              )}
            </div>
          );
        },
      });
    }

    // Wave 2: 24-Block Broadcast Mini-Sector Strip
    if (hasAnyMiniSectors) {
      cols.push({
        id: "miniSectors",
        header:
          effectiveQualiSeg === "ALL"
            ? t("race.bestSegments", locale)
            : `${effectiveQualiSeg} Mini-Sectors`,
        enableSorting: false,
        meta: { className: "hidden lg:table-cell" },
        cell: ({ row }) => {
          const tel = driverTelemetryMap.get(row.original.driverCode.toUpperCase());
          return (
            <MiniSectorStrip
              ms1={tel?.ms1 ?? []}
              ms2={tel?.ms2 ?? []}
              ms3={tel?.ms3 ?? []}
              miniSectors={tel?.miniSectors ?? []}
              lapNum={tel?.bestLapNum ?? null}
              locale={locale}
            />
          );
        },
      });
    }

    if (hasLapData(year) || hasQualiLaps) cols.push({
      accessorKey: "laps",
      header: t("lis.laps", locale),
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => (
        <span className="font-mono tabular-nums text-zinc-400">
          {row.original.laps ?? "—"}
        </span>
      ),
    });

    return cols;
  }, [locale, 
    driverMap,
    entrantByCode,
    year,
    effectiveSubTab,
    effectiveQualiSeg,
    singleQualiTime,
    hasQualiLaps,
    hasAnyIdealLap,
    hasAnyMiniSectors,
    driverTelemetryMap,
    focus,
    toggleFocus,
  ]);

  const sortedDotd = useMemo(
    () => [...driverOfTheDay].sort((a, b) => a.position - b.position),
    [driverOfTheDay],
  );
  const maxDotdPct = Math.max(1, ...sortedDotd.map((row) => row.percentage ?? 0));
  const winner = sortedDotd.find((row) => row.position === 1);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              <CardTitle>{t("race.officialWeekend", locale)}</CardTitle>
              <DataOriginBadge origin="official" />
              {hasAnyMiniSectors && (
                <Badge
                  variant="outline"
                  className="border-purple-500/35 bg-purple-500/10 font-mono text-xs text-purple-300"
                >
                  {t("race.bestIn24", locale)}
                </Badge>
              )}
              {(hasAnyMiniSectors || hasAnyIdealLap) && <DataOriginBadge origin="calculated" />}
            </div>
            <CardDescription>
              {t("race.officialResults", locale)}{hasLapData(year) && t("race.stripNote", locale)}
            </CardDescription>
          </div>

          {/* Mini-Sector Legend when active */}
          {hasAnyMiniSectors && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-1.5 rounded-[1px] bg-[#A855F7]" />
                {t("race.sectorBest", locale)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-1.5 rounded-[1px] bg-[#22C55E]" />
                {t("race.pb", locale)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-1.5 rounded-[1px] bg-[#EAB308]" />
                {t("race.slower", locale)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-1.5 rounded-[1px] bg-[#38BDF8]" />
                Pit
              </span>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          <Tabs
            value={effectiveSubTab}
            onValueChange={(val) => setSubTab(val as ClassificationTab)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList className="max-w-full overflow-x-auto">
                <TabsTrigger value="race" disabled={raceResults.length === 0}>
                  {t("session.race", locale)}
                  {raceResults.length > 0 && (
                    <span className="font-mono text-xs text-zinc-500">
                      {raceResults.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="qualifying" disabled={qualifyingResults.length === 0}>
                  {t("session.qualifying", locale)}
                  {qualifyingResults.length > 0 && (
                    <span className="font-mono text-xs text-zinc-500">
                      {qualifyingResults.length}
                    </span>
                  )}
                </TabsTrigger>
                {sprintResults.length > 0 && (
                  <TabsTrigger value="sprint">
                    Sprint
                    <span className="font-mono text-xs text-zinc-500">
                      {sprintResults.length}
                    </span>
                  </TabsTrigger>
                )}
                {sprintQualifyingResults.length > 0 && (
                  <TabsTrigger value="sprintQuali">
                    {sessionTitle("Sprint Qualifying", locale)}
                    <span className="font-mono text-xs text-zinc-500">
                      {sprintQualifyingResults.length}
                    </span>
                  </TabsTrigger>
                )}
              </TabsList>

              {/* Wave 2: Q1 / Q2 / Q3 Segment Filter Pills */}
              {availableQualiSegments.length > 0 && (
                <div className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-surface-sunken p-0.5 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => setQualiSegFilter("ALL")}
                    className={cn(
                      "rounded-md px-2 py-1 transition cursor-pointer",
                      effectiveQualiSeg === "ALL"
                        ? "bg-surface-elevated text-white"
                        : "text-zinc-400 hover:text-zinc-200",
                    )}
                  >
                    {t("cls.allSegments", locale)}
                  </button>
                  {availableQualiSegments.map((seg) => (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => setQualiSegFilter(seg)}
                      className={cn(
                        "rounded-md px-2 py-1 transition cursor-pointer",
                        effectiveQualiSeg === seg
                          ? "bg-surface-elevated text-purple-300 ring-1 ring-purple-500/30"
                          : "text-zinc-400 hover:text-zinc-200",
                      )}
                    >
                      {seg}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <TabsContent value="race">
              <DataTable
                data={raceResults}
                columns={raceColumns}
                compact
                getRowClassName={focusRowClass}
                initialSorting={[{ id: "positionDisplayOrder", desc: false }]}
                emptyMessage={t("race.noRaceClass", locale)}
              />
              {raceNotes.length > 0 && (
                <ul aria-label={t("race.sharedNotes", locale)} className="mt-3 space-y-1 text-xs text-zinc-400">
                  {raceNotes.map((r) => (
                    <li key={r.driverId}>
                      <span className="font-semibold text-zinc-200">{r.driverName}:</span> {r.note}
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="qualifying" className="space-y-4">
              {telemetryMatchesTab && effectiveSubTab === "qualifying" && (
                <QualiSectorShootout
                  year={year}
                  round={round}
                  qualiSessionName={activeSession}
                  qualiSegmentFilter={effectiveQualiSeg}
                  qualifyingResults={qualifyingResults}
                  parsedLaps={parsedLaps}
                  driverMap={driverMap}
                  entrantByCode={entrantByCode}
                />
              )}
              <DataTable
                data={qualifyingResults}
                columns={qualiColumns}
                compact
                getRowClassName={focusRowClass}
                initialSorting={[{ id: "positionDisplayOrder", desc: false }]}
                emptyMessage={t("race.noQualiClass", locale)}
              />
            </TabsContent>

            {sprintResults.length > 0 && (
              <TabsContent value="sprint">
                <DataTable
                  data={sprintResults}
                  columns={raceColumns}
                  compact
                  getRowClassName={focusRowClass}
                  initialSorting={[{ id: "positionDisplayOrder", desc: false }]}
                  emptyMessage={t("race.noSprintClass", locale)}
                />
              </TabsContent>
            )}

            {sprintQualifyingResults.length > 0 && (
              <TabsContent value="sprintQuali" className="space-y-4">
                {telemetryMatchesTab && effectiveSubTab === "sprintQuali" && (
                  <QualiSectorShootout
                    year={year}
                    round={round}
                    qualiSessionName={activeSession}
                    qualiSegmentFilter={effectiveQualiSeg}
                    qualifyingResults={sprintQualifyingResults}
                    parsedLaps={parsedLaps}
                    driverMap={driverMap}
                    entrantByCode={entrantByCode}
                  />
                )}
                <DataTable
                  data={sprintQualifyingResults}
                  columns={qualiColumns}
                  compact
                  getRowClassName={focusRowClass}
                  initialSorting={[{ id: "positionDisplayOrder", desc: false }]}
                  emptyMessage={t("race.noSprintQualiClass", locale)}
                />
              </TabsContent>
            )}
          </Tabs>

          {/* Wave 2: Track Limits Offender & Turn Tally Strip */}
          {trackLimitsTally && (
            <div className="space-y-2.5 rounded-xl border border-sky-500/20 bg-sky-500/[0.04] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertOctagon className="h-3.5 w-3.5 text-sky-400" />
                  <span className="font-display text-xs font-semibold text-zinc-100">
                    {t("race.trackLimits", locale, { session: sessionTitle(activeSession, locale) })}
                  </span>
                  <Badge
                    variant="outline"
                    className="border-sky-500/35 bg-sky-500/15 py-0 font-mono text-xs text-sky-200"
                  >
                    {t("race.deletedCount", locale, { n: trackLimitsTally.totalDeleted })}
                  </Badge>
                </div>

                {trackLimitsTally.turns.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-zinc-500">
                      {t("race.hotspot", locale)}
                    </span>
                    {trackLimitsTally.turns.slice(0, 6).map((t) => (
                      <span
                        key={t.turn}
                        className="inline-flex items-center gap-1 rounded border border-white/10 bg-surface-sunken px-1.5 py-0.5 font-mono text-xs text-zinc-300"
                      >
                        <span className="text-sky-300 font-semibold">T{t.turn}</span>
                        <span className="text-zinc-500">·</span>
                        <span className="tabular-nums font-bold text-white">{t.count}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {trackLimitsTally.drivers.map((d) => {
                  const meta = driverMap.get(d.code);
                  const resolvedId = meta?.driverId ?? entrantByCode.get(d.code)?.driverId ?? null;
                  const isStrikeWarn = d.count >= 3;
                  const badgeClass = cn(
                    "inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-mono text-xs transition sm:min-h-0 sm:px-2",
                    isStrikeWarn
                      ? "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:border-rose-400/60"
                      : "border-white/[0.08] bg-surface-raised text-zinc-200 hover:border-white/25",
                  );
                  const inner = (
                    <>
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: meta?.teamColor ?? "#9ca3af" }}
                      />
                      <span className="font-bold">{d.code}</span>
                      <span
                        className={cn(
                          "tabular-nums font-bold",
                          isStrikeWarn ? "text-rose-300" : "text-sky-300",
                        )}
                      >
                        ×{d.count}
                      </span>
                    </>
                  );
                  return resolvedId ? (
                    <Link
                      key={d.code}
                      to={`/drivers/${resolvedId}`}
                      title={t("season.dossier", locale, { name: meta?.fullName ?? d.code })}
                      className={badgeClass}
                    >
                      {inner}
                    </Link>
                  ) : (
                    <span key={d.code} className={badgeClass}>
                      {inner}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Driver of the Day Horizontal Vote Bars */}
      {sortedDotd.length > 0 && (
        <Card>
          <CardHeader>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <CardTitle>{t("race.dotd", locale)}</CardTitle>
                {winner && (
                  <Badge variant="warning" className="font-mono">
                    {t("race.winnerLabel", locale, { code: winner.driverCode })}
                    {winner.percentage != null && ` (${formatNumber(winner.percentage, 1, locale)}%)`}
                  </Badge>
                )}
              </div>
              <CardDescription>
                {t("race.fanPoll", locale)}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {sortedDotd.map((row) => {
              const code = row.driverCode.toUpperCase();
              const meta = driverMap.get(code);
              const ent = entrantByCode.get(code);
              const color = getConstructorColor(row.constructorId, row.teamColor);

              return (
                <div key={row.driverId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "w-5 shrink-0 font-mono text-xs tabular-nums",
                          row.position === 1
                            ? "font-bold text-amber-300"
                            : "text-zinc-500",
                        )}
                      >
                        #{row.position}
                      </span>
                      <Link
                        to={`/drivers/${row.driverId}`}
                        title={t("season.dossier", locale, { name: row.driverName })}
                        className="group/drv flex min-w-0 items-center gap-2 transition hover:text-white"
                      >
                        <DriverAvatar
                          year={year}
                          code={code}
                          name={row.driverName}
                          teamColor={color}
                          driverImagePath={meta?.driverImagePath ?? ent?.driverImagePath}
                          headshotUrl={meta?.headshotUrl ?? ent?.headshotUrl}
                          size="sm"
                          className="transition-transform group-hover/drv:scale-105"
                        />
                        <span className="shrink-0 font-mono font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
                          {code}
                        </span>
                        <span className="min-w-0 truncate text-zinc-300 underline-offset-2 group-hover/drv:text-white group-hover/drv:underline">
                          {row.driverName}
                        </span>
                      </Link>
                    </div>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-zinc-100">
                      {row.percentage == null ? t("race.noVote", locale) : `${formatNumber(row.percentage, 1, locale)}%`}
                    </span>
                  </div>
                  {row.percentage != null && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(row.percentage / maxDotdPct) * 100}%`, backgroundColor: color }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
