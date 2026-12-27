import { memo, useCallback, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowUpRight, Grid3X3 } from "@/components/ui/icons";
import type { EntrantInfo, RaceSummary, SeasonMatrixDriver } from "@shared/types";
import { getConstructorColor, hasLapData } from "@shared/f1-constants";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { localizeReason } from "@/lib/retirement-reason";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { t, type Locale, type MessageKey } from "@/lib/i18n";
import {
  buildDriverAssetMaps,
  formatPoints,
  formatShortGpName,
  getRoundShortCode,
  getSurname,
} from "./season-helpers";

interface SeasonResultsMatrixProps {
  year: number;
  races: RaceSummary[];
  resultsMatrix: SeasonMatrixDriver[];
  entrants: EntrantInfo[];
}

const NOT_STARTED: Record<string, MessageKey> = {
  DNS: "matrix.dns",
  DNQ: "matrix.dnq",
  DNPQ: "matrix.dnpq",
  DNP: "matrix.dnp",
  WD: "matrix.wd",
};

type MatrixRoundCell = SeasonMatrixDriver["rounds"][number];

function classifyMatteTile(cell: MatrixRoundCell, locale: Locale): {
  label: string;
  className: string;
  statusLabel: string;
} {
  const rawText = (cell.positionText ?? "").trim().toUpperCase();

  if (rawText === "DSQ" || rawText === "EX" || rawText === "EXC") {
    return {
      label: "DSQ",
      className: "bg-fuchsia-500/16 text-fuchsia-300 font-semibold text-xs",
      statusLabel: t("matrix.dsq", locale),
    };
  }

  const notStarted = NOT_STARTED[rawText];
  if (notStarted) {
    return {
      label: rawText === "DNPQ" ? "DNQ" : rawText,
      className: "bg-zinc-500/12 text-zinc-400 font-medium text-xs",
      statusLabel: `${t(notStarted, locale)} (${rawText})`,
    };
  }

  if (cell.positionNumber === 1) {
    return {
      label: "1",
      className: "bg-amber-400/24 text-amber-300 font-bold",
      statusLabel: t("matrix.winner", locale),
    };
  }

  if (cell.positionNumber === 2) {
    return {
      label: "2",
      className: "bg-slate-300/20 text-slate-100 font-bold",
      statusLabel: t("matrix.podium", locale, { n: 2 }),
    };
  }

  if (cell.positionNumber === 3) {
    return {
      label: "3",
      className: "bg-orange-400/22 text-orange-300 font-bold",
      statusLabel: t("matrix.podium", locale, { n: 3 }),
    };
  }

  // 3-step emerald luminance ramp for points finishes (P4-P5 / P6-P8 / P9-P10). Before 2010 fewer places scored.
  const scored = cell.points > 0;
  if (scored && cell.positionNumber != null && cell.positionNumber >= 4 && cell.positionNumber <= 5) {
    return {
      label: String(cell.positionNumber),
      className: "bg-emerald-500/22 text-emerald-200 font-semibold",
      statusLabel: t("matrix.highPoints", locale, { n: cell.positionNumber ?? "" }),
    };
  }

  if (scored && cell.positionNumber != null && cell.positionNumber >= 6 && cell.positionNumber <= 8) {
    return {
      label: String(cell.positionNumber),
      className: "bg-emerald-500/13 text-emerald-300/90 font-medium",
      statusLabel: t("matrix.midPoints", locale, { n: cell.positionNumber ?? "" }),
    };
  }

  if (scored && cell.positionNumber != null && cell.positionNumber >= 9 && cell.positionNumber <= 10) {
    return {
      label: String(cell.positionNumber),
      className: "bg-emerald-500/7 text-emerald-400/80 font-medium",
      statusLabel: t("matrix.points", locale, { n: cell.positionNumber ?? "" }),
    };
  }

  // Whisper-quiet no-fill for finishes without points
  if (cell.positionNumber != null) {
    return {
      label: String(cell.positionNumber),
      className: "bg-transparent text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300",
      statusLabel: `P${cell.positionNumber}`,
    };
  }

  const dnfLabel = rawText === "R" ? "RET" : rawText || "DNF";
  return {
    label: dnfLabel.slice(0, 3),
    className: "bg-red-500/14 text-red-400/95 font-semibold text-xs",
    statusLabel: dnfLabel === "NC" ? t("matrix.nc", locale) : t("matrix.retired", locale),
  };
}

interface MatrixRowProps {
  year: number;
  driver: SeasonMatrixDriver;
  sortedRaces: RaceSummary[];
  driverImagePath?: string | null;
  headshotUrl?: string | null;
  lastName?: string;
  onCellClick: (round: number) => void;
}

const MatrixDriverRow = memo(function MatrixDriverRow({
  year,
  driver,
  sortedRaces,
  driverImagePath,
  headshotUrl,
  lastName,
  onCellClick,
}: MatrixRowProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const teamColor = getConstructorColor(driver.constructorId, driver.teamColor);

  return (
    <tr className="group/row border-b border-white/[0.045] transition-colors hover:bg-white/[0.025]">
      {/* Sticky Left Driver Column with subtle edge shadow */}
      <td className="sticky left-0 z-10 border-r border-white/[0.07] bg-surface-raised px-2 sm:px-3 py-1.5 shadow-[6px_0_12px_-6px_rgba(0,0,0,0.75)] transition-colors group-hover/row:bg-surface-raised">
        <div className="flex min-w-[80px] sm:min-w-[152px] items-center gap-1.5 sm:gap-2">
          <span className="w-4 shrink-0 text-right font-mono text-xs tabular-nums text-zinc-500">
            {driver.finalPosition}
          </span>
          <Link
            to={`/drivers/${driver.driverId}`}
            title={t("season.dossier", locale, { name: driver.driverName })}
            className="group/drv flex min-w-0 items-center gap-1.5 sm:gap-2 transition hover:text-white"
          >
            <DriverAvatar
              key={`${year}-mtx-${driver.driverId}`}
              year={year}
              code={driver.driverCode}
              name={driver.driverName}
              teamColor={teamColor}
              driverImagePath={driverImagePath}
              headshotUrl={headshotUrl}
              size="xs"
              className="transition-transform group-hover/drv:scale-105"
            />
            <span className="font-mono text-xs font-bold text-zinc-100 transition-colors group-hover/drv:text-red-300">
              {driver.driverCode}
            </span>
            <span className="hidden max-w-[82px] truncate text-xs text-zinc-400 underline-offset-2 group-hover/drv:text-zinc-200 group-hover/drv:underline sm:inline">
              {lastName ?? getSurname(driver.driverName)}
            </span>
          </Link>
        </div>
      </td>

      {/* Matte Borderless Clickable Heatmap Tiles */}
      {sortedRaces.map((race) => {
        const cell = driver.rounds[race.round];
        if (!cell) {
          return (
            <td key={race.round} className="px-0.5 py-1 text-center">
              <div className="mx-auto flex h-6.5 w-8 items-center justify-center rounded-[5px] font-mono text-xs text-zinc-700/75">
                ·
              </div>
            </td>
          );
        }

        const styled = classifyMatteTile(cell, locale);
        const gridDelta =
          cell.gridPosition != null && cell.positionNumber != null
            ? cell.gridPosition - cell.positionNumber
            : null;

        return (
          <td key={race.round} className="px-0.5 py-1 text-center">
            <SimpleTooltip
              content={
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-1">
                    <span className="font-semibold text-zinc-100">
                      R{String(race.round).padStart(2, "0")} · {formatShortGpName(race.shortName)}
                    </span>
                    <span className="font-mono text-xs font-bold text-zinc-300">
                      {driver.driverCode}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-zinc-400">{t("matrix.result", locale)}</span>
                    <span className="font-mono font-semibold text-white">
                      {styled.statusLabel}
                    </span>
                  </div>
                  {cell.gridPosition != null && (
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-zinc-400">{t("matrix.gridFinish", locale)}</span>
                      <span className="font-mono tabular-nums text-zinc-200">
                        P{cell.gridPosition} →{" "}
                        {cell.positionNumber != null ? `P${cell.positionNumber}` : styled.label}
                        {gridDelta != null && (
                          <span
                            className={cn(
                              "ml-1.5 font-semibold",
                              gridDelta > 0
                                ? "text-emerald-400"
                                : gridDelta < 0
                                  ? "text-red-400"
                                  : "text-zinc-400",
                            )}
                          >
                            ({gridDelta > 0 ? `+${gridDelta}` : gridDelta === 0 ? "0" : gridDelta})
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-zinc-400">{t("matrix.pointsLabel", locale)}</span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-300">
                      +{formatPoints(cell.points)} {t("chart.pts", locale)}
                    </span>
                  </div>
                  {cell.fastestLap && (
                    <div className="flex items-center gap-1.5 pt-0.5 text-xs font-semibold text-purple-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                      {t("matrix.fastestLapRace", locale)}
                    </div>
                  )}
                  {cell.reasonRetired && (
                    <div className="border-t border-white/10 pt-1 text-xs text-red-300">
                      {t("matrix.reason", locale)} {localizeReason(cell.reasonRetired, locale)}
                    </div>
                  )}
                  <div className="border-t border-white/10 pt-1 text-xs text-zinc-500">
                    {t("matrix.clickTile", locale)}
                  </div>
                </div>
              }
            >
              <button
                type="button"
                onClick={() => onCellClick(race.round)}
                aria-label={`${driver.driverCode} R${race.round} ${race.shortName}: ${styled.statusLabel}`}
                className={cn(
                  "relative mx-auto flex h-6.5 w-8 cursor-pointer items-center justify-center rounded-[5px] font-mono text-xs tabular-nums transition-all hover:scale-105 hover:brightness-125 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40",
                  styled.className,
                )}
              >
                {styled.label}
                {cell.fastestLap && (
                  <span
                    aria-label={t("matrix.fastestLap", locale)}
                    className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-purple-400 shadow-[0_0_6px_#a855f7]"
                  />
                )}
              </button>
            </SimpleTooltip>
          </td>
        );
      })}

      {/* Sticky Right Total Points Column */}
      <td className="sticky right-0 z-10 border-l border-white/[0.07] bg-surface-raised px-2 sm:px-3 py-1.5 text-right shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.75)] transition-colors group-hover/row:bg-surface-raised">
        <span className="font-mono text-xs font-bold tabular-nums text-white">
          {formatPoints(driver.totalPoints)}
        </span>
      </td>
    </tr>
  );
});

export function SeasonResultsMatrix({
  year,
  races,
  resultsMatrix,
  entrants,
}: SeasonResultsMatrixProps) {
  const navigate = useNavigate();
  const setRound = useSlipstreamStore((s) => s.setRound);
  const locale = useSlipstreamStore((s) => s.language);
  const [gridFilter, setGridFilter] = useState<"top12" | "all">("all");

  const driverAssets = useMemo(() => buildDriverAssetMaps(entrants), [entrants]);

  const sortedRaces = useMemo(
    () => [...races].sort((a, b) => a.round - b.round),
    [races],
  );

  const sortedDrivers = useMemo(
    () => [...resultsMatrix].sort((a, b) => a.finalPosition - b.finalPosition),
    [resultsMatrix],
  );

  const visibleDrivers = useMemo(
    () => (gridFilter === "top12" ? sortedDrivers.slice(0, 12) : sortedDrivers),
    [sortedDrivers, gridFilter],
  );

  const handleNavigateRound = useCallback(
    (round: number) => {
      setRound(round);
      navigate(`/${year}/race/${round}`);
    },
    [navigate, setRound, year],
  );

  return (
    <section id="results-matrix" className="space-y-3.5">
      {/* Crisp Editorial Section Header Directly on Canvas */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Grid3X3 className="h-4 w-4 text-red-400" />
            <h2 className="font-display text-base font-bold tracking-tight text-white">
              {t("matrix.title", locale)}
            </h2>
            <DataOriginBadge origin="official" />
          </div>
          <p className="text-xs text-zinc-400">
            {t("matrix.subA", locale)} <GlossaryTerm term="WDC" /> {t("matrix.subB", locale)}
          </p>
          <p className="text-xs text-zinc-500">
            {t("matrix.legend", locale)} <GlossaryTerm term="DSQ" /> · <GlossaryTerm term="DNS" />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Quick Filter Pills: Top 12 | All Grid */}
          {sortedDrivers.length > 12 && (
            <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-surface-raised p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGridFilter("top12")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                  gridFilter === "top12"
                    ? "bg-surface-elevated text-zinc-100 ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                {t("matrix.top12", locale)}
              </button>
              <button
                type="button"
                onClick={() => setGridFilter("all")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition cursor-pointer",
                  gridFilter === "all"
                    ? "bg-surface-elevated text-zinc-100 ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200",
                )}
              >
                {t("matrix.allDrivers", locale, { n: sortedDrivers.length })}
              </button>
            </div>
          )}

          {/* Legend: four ideas in words instead of nine position chips */}
          <ul aria-label={t("matrix.colourKey", locale)} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-300">
            <li className="inline-flex items-center gap-1.5">
              <span className="inline-flex gap-0.5" aria-hidden="true">
                <span className="size-3 rounded-[3px] bg-amber-400/70" />
                <span className="size-3 rounded-[3px] bg-slate-300/60" />
                <span className="size-3 rounded-[3px] bg-orange-400/60" />
              </span>
              {t("matrix.legend.podium", locale)}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-[3px] bg-emerald-500/45" aria-hidden="true" />
              {t(hasLapData(year) ? "matrix.legend.points" : "matrix.legend.pointsAll", locale)}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-[3px] border border-white/20" aria-hidden="true" />
              {t("matrix.legend.noPoints", locale)}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-[3px] bg-red-500/45" aria-hidden="true" />
              <GlossaryTerm term="DNF">{t("matrix.retired", locale)}</GlossaryTerm>
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-purple-400" aria-hidden="true" />
              {t("matrix.legend.fastestLap", locale)}
            </li>
          </ul>
        </div>
      </div>

      {/* Single Clean Bordered Surface */}
      <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95">
        {visibleDrivers.length === 0 || sortedRaces.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-zinc-500">
            {t("matrix.empty", locale, { year })}
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] bg-surface-sunken">
                  <th className="sticky left-0 z-20 border-r border-white/[0.07] bg-surface-sunken px-2 sm:px-3 py-2 text-left text-xs font-semibold text-zinc-400 shadow-[6px_0_12px_-6px_rgba(0,0,0,0.75)]">
                    {t("season.table.driver", locale)}
                  </th>
                  {sortedRaces.map((race) => {
                    const code = getRoundShortCode(race);
                    return (
                      <th key={race.round} className="px-0.5 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleNavigateRound(race.round)}
                          title={t("matrix.openRound", locale, { round: race.round, gp: race.shortName })}
                          className="group/hdr mx-auto flex w-9 cursor-pointer flex-col items-center justify-center rounded-md py-1 transition hover:bg-white/[0.08]"
                        >
                          <span className="inline-flex items-center gap-0.5 font-mono text-xs text-zinc-500 group-hover/hdr:text-red-400">
                            R{race.round}
                            <ArrowUpRight className="h-2.5 w-2.5 opacity-0 transition-opacity group-hover/hdr:opacity-100" />
                          </span>
                          <span className="font-mono text-xs font-semibold text-zinc-300 group-hover/hdr:text-white">
                            {code}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                  <th className="sticky right-0 z-20 border-l border-white/[0.07] bg-surface-sunken px-2 sm:px-3 py-2 text-right text-xs font-semibold text-zinc-400 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.75)]">
                    {t("season.table.pts", locale)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleDrivers.map((driver) => {
                  const asset =
                    driverAssets.byId.get(driver.driverId) ??
                    driverAssets.byCode.get(driver.driverCode.toUpperCase());
                  return (
                    <MatrixDriverRow
                      key={driver.driverId}
                      year={year}
                      driver={driver}
                      sortedRaces={sortedRaces}
                      driverImagePath={asset?.driverImagePath}
                      headshotUrl={asset?.headshotUrl}
                      lastName={asset?.lastName}
                      onCellClick={handleNavigateRound}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
