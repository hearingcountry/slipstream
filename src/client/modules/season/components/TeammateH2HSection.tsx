import { formatNumber, t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { useMemo } from "react";
import { Link } from "react-router";
import { ShieldCheck, Swords } from "@/components/ui/icons";
import type { EntrantInfo, SeasonOverviewResponse, TeammateH2H } from "@shared/types";
import { getConstructorColor } from "@shared/f1-constants";
import { Badge } from "@/components/ui/badge";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { cn } from "@/lib/utils";
import {
  buildConstructorAssetMap,
  buildDriverAssetMaps,
  formatAxisTeamName,
  formatPoints,
  getSurname,
  hexToRgba,
} from "./season-helpers";

interface TeammateH2HSectionProps {
  year: number;
  teammateH2H: TeammateH2H[];
  reliability: SeasonOverviewResponse["reliability"];
  entrants: EntrantInfo[];
}

interface SplitBarProps {
  label: string;
  leftVal: number;
  rightVal: number;
  teamColor: string;
}

function SplitBar({ label, leftVal, rightVal, teamColor }: SplitBarProps) {
  const total = leftVal + rightVal;
  const leftPct = total > 0 ? (leftVal / total) * 100 : 50;
  const rightPct = total > 0 ? (rightVal / total) * 100 : 50;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span
          className={cn(
            "font-mono tabular-nums",
            leftVal > rightVal
              ? "font-bold text-white"
              : leftVal === rightVal
                ? "font-medium text-zinc-300"
                : "text-zinc-500",
          )}
        >
          {leftVal}
        </span>
        <span className="text-xs font-semibold text-zinc-500">
          {label}
        </span>
        <span
          className={cn(
            "font-mono tabular-nums",
            rightVal > leftVal
              ? "font-bold text-white"
              : rightVal === leftVal
                ? "font-medium text-zinc-300"
                : "text-zinc-500",
          )}
        >
          {rightVal}
        </span>
      </div>

      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
        {total === 0 ? (
          <div className="h-full w-full bg-zinc-800" />
        ) : (
          <>
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${leftPct}%`,
                backgroundColor: teamColor,
              }}
            />
            {leftPct > 0 && rightPct > 0 && (
              <div className="h-full w-[2px] shrink-0 bg-surface-raised" />
            )}
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${rightPct}%`,
                backgroundColor: hexToRgba(teamColor, 0.34),
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

export function TeammateH2HSection({
  year,
  teammateH2H,
  reliability,
  entrants,
}: TeammateH2HSectionProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const driverAssets = useMemo(() => buildDriverAssetMaps(entrants), [entrants]);
  const constructorAssets = useMemo(() => buildConstructorAssetMap(entrants), [entrants]);

  // Sorted best completion rate -> worst for the 100% normalized chart
  const sortedReliability = useMemo(
    () =>
      [...reliability].sort((a, b) => {
        if (b.completionRate !== a.completionRate) return b.completionRate - a.completionRate;
        return b.finished - a.finished;
      }),
    [reliability],
  );

  const overallFinishRate = useMemo(() => {
    let totalFin = 0;
    let totalAll = 0;
    for (const r of reliability) {
      totalFin += r.finished;
      totalAll += r.finished + r.dnf + r.dsq + r.dns;
    }
    return totalAll > 0 ? (totalFin / totalAll) * 100 : null;
  }, [reliability]);

  // 100% Normalized Completion Rate Horizontal Stacked Bar Chart
  return (
    <section id="teammate-h2h" className="space-y-8">
      {/* Part 1: Teammate Head-to-Head Battles (No Outer Card!) */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-red-400" />
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                {t("season.h2h.title", locale)}
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              {t("season.h2h.desc", locale)}
            </p>
          </div>
          <Badge variant="mono" className="text-xs">
            {t("season.h2h.constructorsCount", locale, { n: teammateH2H.length })}
          </Badge>
        </div>

        {teammateH2H.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 py-10 text-center text-xs text-zinc-500">
            No teammate head-to-head matchups available for {year}.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {teammateH2H.map((team) => {
              const color = getConstructorColor(team.constructorId, team.teamColor);
              const teamAsset = constructorAssets.get(team.constructorId);
              const { driverA, driverB } = team;
              const assetA =
                driverAssets.byId.get(driverA.driverId) ??
                driverAssets.byCode.get(driverA.driverCode.toUpperCase());
              const assetB =
                driverAssets.byId.get(driverB.driverId) ??
                driverAssets.byCode.get(driverB.driverCode.toUpperCase());

              const totalTeamPts = driverA.points + driverB.points;
              const aPtsShare =
                totalTeamPts > 0 ? Math.round((driverA.points / totalTeamPts) * 100) : 50;
              const bPtsShare = totalTeamPts > 0 ? 100 - aPtsShare : 50;

              const aBetterAvg =
                driverA.avgFinish != null &&
                (driverB.avgFinish == null || driverA.avgFinish < driverB.avgFinish);
              const bBetterAvg =
                driverB.avgFinish != null &&
                (driverA.avgFinish == null || driverB.avgFinish < driverA.avgFinish);

              return (
                <article
                  key={team.constructorId}
                  className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 p-4 transition-colors hover:border-white/[0.15]"
                >
                  <div
                    className="absolute inset-x-0 top-0 h-[2px]"
                    style={{ backgroundColor: color }}
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-16 opacity-50"
                    style={{
                      background: `radial-gradient(ellipse 80% 90% at 50% 0%, ${hexToRgba(color, 0.14)}, transparent 75%)`,
                    }}
                  />

                  <div>
                    {/* Team Header + Side-View Car Livery Silhouette */}
                    <div className="relative flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="truncate font-display text-xs font-bold tracking-tight text-zinc-100">
                          {team.teamName}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {teamAsset?.carImagePath && (
                          <div className="hidden w-20 sm:block opacity-90">
                            <TeamCarRender
                              key={`${year}-h2h-car-${team.constructorId}`}
                              year={year}
                              teamName={team.teamName}
                              carImagePath={teamAsset.carImagePath}
                              className="max-h-5 w-full object-contain"
                            />
                          </div>
                        )}
                        <span className="font-mono text-xs tabular-nums text-zinc-500">
                          {team.sharedQualiRounds}Q · {team.sharedRaceRounds}R
                        </span>
                      </div>
                    </div>

                    {/* Drivers Matchup Row with Flanking Portraits */}
                    <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <Link
                        to={`/drivers/${driverA.driverId}`}
                        title={t("season.dossier", locale, { name: driverA.driverName })}
                        className="group/drvA -m-1 flex min-w-0 items-center gap-2.5 rounded-lg p-1 transition hover:bg-white/[0.04]"
                      >
                        <DriverAvatar
                          key={`${year}-h2h-${driverA.driverId}`}
                          year={year}
                          code={driverA.driverCode}
                          name={driverA.driverName}
                          teamColor={color}
                          driverImagePath={assetA?.driverImagePath}
                          headshotUrl={assetA?.headshotUrl}
                          size="md"
                          className="transition-transform group-hover/drvA:scale-105"
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold leading-tight text-white transition-colors group-hover/drvA:text-red-300">
                            {driverA.driverCode}
                          </div>
                          <p className="truncate text-xs text-zinc-400 underline-offset-2 group-hover/drvA:text-zinc-200 group-hover/drvA:underline">
                            {assetA?.lastName ?? getSurname(driverA.driverName)}
                          </p>
                        </div>
                      </Link>

                      <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wider text-zinc-500">
                        VS
                      </span>

                      <Link
                        to={`/drivers/${driverB.driverId}`}
                        title={t("season.dossier", locale, { name: driverB.driverName })}
                        className="group/drvB -m-1 flex min-w-0 items-center justify-end gap-2.5 rounded-lg p-1 text-right transition hover:bg-white/[0.04]"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold leading-tight text-white transition-colors group-hover/drvB:text-red-300">
                            {driverB.driverCode}
                          </div>
                          <p className="truncate text-xs text-zinc-400 underline-offset-2 group-hover/drvB:text-zinc-200 group-hover/drvB:underline">
                            {assetB?.lastName ?? getSurname(driverB.driverName)}
                          </p>
                        </div>
                        <DriverAvatar
                          key={`${year}-h2h-${driverB.driverId}`}
                          year={year}
                          code={driverB.driverCode}
                          name={driverB.driverName}
                          teamColor={hexToRgba(color, 0.72)}
                          driverImagePath={assetB?.driverImagePath}
                          headshotUrl={assetB?.headshotUrl}
                          size="md"
                          className="transition-transform group-hover/drvB:scale-105"
                        />
                      </Link>
                    </div>

                    {/* Split Bars */}
                    <div className="mt-3.5 space-y-2.5">
                      <SplitBar
                        label={t("season.h2h.qualifying", locale)}
                        leftVal={driverA.qualiWins}
                        rightVal={driverB.qualiWins}
                        teamColor={color}
                      />
                      <SplitBar
                        label={t("season.h2h.raceFinish", locale)}
                        leftVal={driverA.raceWins}
                        rightVal={driverB.raceWins}
                        teamColor={color}
                      />
                    </div>
                  </div>

                  {/* Borderless Top-Hairline Footer (Zero Nested Boxes) */}
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-4 border-t border-white/[0.06] pt-3">
                    <div>
                      <div className="text-xs font-semibold text-zinc-500">
                        {t("season.h2h.pointsSplit", locale)}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between font-mono text-xs tabular-nums">
                        <span
                          className={cn(
                            driverA.points >= driverB.points
                              ? "font-bold text-white"
                              : "text-zinc-400",
                          )}
                        >
                          {formatPoints(driverA.points)}
                        </span>
                        <span className="text-xs text-zinc-600">
                          {aPtsShare}/{bPtsShare}%
                        </span>
                        <span
                          className={cn(
                            driverB.points >= driverA.points
                              ? "font-bold text-white"
                              : "text-zinc-400",
                          )}
                        >
                          {formatPoints(driverB.points)}
                        </span>
                      </div>
                    </div>

                    <div className="border-l border-white/[0.06] pl-2.5 sm:pl-4">
                      <div className="text-xs font-semibold text-zinc-500">
                        {t("season.h2h.avgFinish", locale)}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between font-mono text-xs tabular-nums">
                        <span
                          className={cn(
                            aBetterAvg ? "font-bold text-emerald-300" : "text-zinc-400",
                          )}
                        >
                          {driverA.avgFinish != null ? `P${driverA.avgFinish.toFixed(1)}` : "—"}
                        </span>
                        <span className="text-xs text-zinc-600">vs</span>
                        <span
                          className={cn(
                            bBetterAvg ? "font-bold text-emerald-300" : "text-zinc-400",
                          )}
                        >
                          {driverB.avgFinish != null ? `P${driverB.avgFinish.toFixed(1)}` : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Part 2: Reliability table, sorted by completion rate */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                {t("season.h2h.reliability", locale)}
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              {t("season.h2h.reliabilityDesc", locale)}
            </p>
          </div>
          {overallFinishRate != null && (
            <Badge variant="success" className="font-mono text-xs tabular-nums">
              {t("season.h2h.gridFinishRate", locale, { pct: formatNumber(overallFinishRate, 1, locale) })}
            </Badge>
          )}
        </div>

        {sortedReliability.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 py-10 text-center text-xs text-zinc-500">
            No reliability statistics available for {year}.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-surface-raised/95">
            <table className="w-full min-w-[30rem] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                  <th scope="col" className="px-3 py-2 font-medium">{t("season.table.team", locale)}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t("season.table.completion", locale)}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t("season.table.finished", locale)}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t("season.table.dnf", locale)}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium" title={t("season.table.dsqDnsTitle", locale)}><GlossaryTerm term="DSQ" /> / <GlossaryTerm term="DNS" /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] tabular-nums">
                {sortedReliability.map((row) => {
                  const color = getConstructorColor(row.constructorId, row.teamColor);
                  const rateColor =
                    row.completionRate >= 90
                      ? "text-emerald-400"
                      : row.completionRate >= 80
                        ? "text-amber-300"
                        : "text-red-400";
                  const starts = row.finished + row.dnf + row.dsq + row.dns;
                  return (
                    <tr key={row.constructorId}>
                      <th scope="row" className="px-3 py-2 font-medium text-zinc-200">
                        <span className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                          <span className="truncate">{formatAxisTeamName(row.teamName)}</span>
                        </span>
                      </th>
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-2">
                          <span
                            role="img"
                            aria-label={t("season.kpi.finishedPct", locale, { pct: row.completionRate.toFixed(0) })}
                            className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-white/[0.08] sm:w-24"
                          >
                            <span className="block h-full rounded-full" style={{ width: `${Math.min(100, row.completionRate)}%`, backgroundColor: color }} />
                          </span>
                          <span className={cn("w-10 text-right font-semibold", rateColor)}>{row.completionRate.toFixed(0)}%</span>
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-zinc-300">
                        <strong className="text-emerald-300">{row.finished}</strong>
                        <span className="text-zinc-500">/{starts}</span>
                      </td>
                      <td className={cn("px-3 py-2 text-right", row.dnf > 0 ? "font-semibold text-red-400" : "text-zinc-500")}>{row.dnf}</td>
                      <td className={cn("px-3 py-2 text-right", row.dsq + row.dns > 0 ? "font-semibold text-amber-300" : "text-zinc-500")}>
                        {row.dsq + row.dns > 0 ? `${row.dsq} / ${row.dns}` : "—"}
                      </td>
                    </tr>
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
