import { useMemo } from "react";
import { Link } from "react-router";
import NumberFlow, { NumberFlowGroup, type Format } from "@number-flow/react";
import { ArrowUpRight, Crown, Swords, Trophy } from "@/components/ui/icons";
import type { DriverSeasonProfile } from "@shared/types";
import { getTextSafeConstructorColor } from "@shared/f1-constants";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { cn } from "@/lib/utils";
import { ShareCardPanel } from "@/components/share/ShareCardPanel";
import type { ShareCardInput } from "@/lib/share-card";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { intlLocale, t } from "@/lib/i18n";
import { lastRound } from "@/lib/spoiler-free";
import { useRoundReveal } from "@/store/useRoundReveal";
import {
  formatDriverYearTag,
  getEraLabel,
  hexToRgba,
} from "./compare-helpers";

interface HeadToHeadHeroCardProps {
  driverA: DriverSeasonProfile;
  driverB: DriverSeasonProfile;
  colorA: string;
  colorB: string;
}

interface StatDuelRowSpec {
  id: string;
  label: string;
  valueA: number | null;
  valueB: number | null;
  higherIsBetter: boolean;
  prefix?: string;
  suffix?: string;
  format: Format;
  barMode: "relative" | "percent" | "position" | "signed";
}

function computeBarPercent(
  value: number | null,
  other: number | null,
  mode: StatDuelRowSpec["barMode"],
): number {
  if (value == null || !Number.isFinite(value)) return 0;
  if (mode === "percent") {
    return Math.max(0, Math.min(100, value));
  }
  if (mode === "position") {
    // Lower position is better: P1 -> 100%, P20 -> 5%
    const clamped = Math.max(1, Math.min(20, value));
    return Math.round(((21 - clamped) / 20) * 100);
  }
  if (mode === "signed") {
    const absMax = Math.max(
      Math.abs(value),
      other != null && Number.isFinite(other) ? Math.abs(other) : 0,
      1,
    );
    // Map [-absMax, +absMax] -> [12%, 100%]
    return Math.round(((value + absMax) / (2 * absMax)) * 88 + 12);
  }
  // relative non-negative
  const maxVal = Math.max(
    Math.max(0, value),
    other != null && Number.isFinite(other) ? Math.max(0, other) : 0,
  );
  if (maxVal <= 0) return 0;
  return Math.max(4, Math.round((Math.max(0, value) / maxVal) * 100));
}

function resolveWinner(
  valA: number | null,
  valB: number | null,
  higherIsBetter: boolean,
): "A" | "B" | "tie" | "none" {
  const validA = valA != null && Number.isFinite(valA);
  const validB = valB != null && Number.isFinite(valB);
  if (!validA && !validB) return "none";
  if (validA && !validB) return "A";
  if (!validA && validB) return "B";
  if (Math.abs(valA! - valB!) < 1e-4) return "tie";
  if (higherIsBetter) return valA! > valB! ? "A" : "B";
  return valA! < valB! ? "A" : "B";
}

function DriverCornerHeader({
  profile,
  accentColor,
  align,
}: {
  profile: DriverSeasonProfile;
  accentColor: string;
  align: "left" | "right";
}) {
  const isRight = align === "right";
  const isChampion = profile.finalPosition === 1;
  const locale = useSlipstreamStore((s) => s.language);

  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3",
        isRight && "sm:items-end sm:text-right",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-3 sm:gap-4",
          isRight && "sm:flex-row-reverse",
        )}
      >
        <Link
          to={`/drivers/${profile.driverId}`}
          title={t("season.dossier", locale, { name: profile.driverName })}
          className="group/av relative shrink-0 rounded-full"
        >
          <DriverAvatar
            key={`${profile.seasonYear}-${profile.driverId}`}
            year={profile.seasonYear}
            code={profile.driverCode}
            name={profile.driverName}
            teamColor={accentColor}
            driverImagePath={profile.driverImagePath}
            headshotUrl={profile.headshotUrl}
            size="xl"
            className="h-14 w-14 sm:h-[72px] sm:w-[72px] ring-2 ring-white/[0.08] transition-transform duration-200 group-hover/av:scale-[1.04] group-hover/av:ring-white/25"
          />
          {isChampion && (
            <span
              title={t("cmp.hero.champion", locale, { year: profile.seasonYear })}
              className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-amber-400/50 bg-[#14120c] text-amber-400 shadow-md"
            >
              <Crown className="h-3 w-3" />
            </span>
          )}
        </Link>

        <div className={cn("min-w-0 flex-1", isRight && "sm:flex sm:flex-col sm:items-end")}>
          <div
            className={cn(
              "flex flex-wrap items-center gap-1.5",
              isRight && "sm:justify-end",
            )}
          >
            <span
              className="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-bold"
              style={{
                backgroundColor: hexToRgba(accentColor, 0.18),
                color: getTextSafeConstructorColor(accentColor),
                border: `1px solid ${hexToRgba(accentColor, 0.35)}`,
              }}
            >
              {profile.driverCode} {profile.seasonYear}
            </span>
            {profile.driverNumber != null && (
              <span className="font-mono text-xs tabular-nums text-zinc-500">
                #{profile.driverNumber}
              </span>
            )}
            {profile.finalPosition != null && (
              <Badge
                variant={isChampion ? "warning" : "mono"}
                className="px-1.5 py-0 text-xs"
              >
                {isChampion && <Trophy className="h-2.5 w-2.5" />}
                WDC P{profile.finalPosition}
              </Badge>
            )}
          </div>

          <Link
            to={`/drivers/${profile.driverId}`}
            className={cn(
              "group/name mt-1 inline-flex max-w-full items-center gap-1 font-display text-lg font-bold tracking-tight text-white transition-colors hover:text-red-300 sm:text-xl xl:text-2xl",
              isRight && "sm:flex-row-reverse",
            )}
          >
            <span className="line-clamp-2 break-words leading-tight group-hover/name:underline decoration-white/30 underline-offset-4">
              {profile.driverName}
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-500 transition-transform group-hover/name:-translate-y-0.5 group-hover/name:translate-x-0.5 group-hover/name:text-red-400" />
          </Link>

          <div
            className={cn(
              "mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400",
              isRight && "sm:justify-end",
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: accentColor }}
              />
              <span className="truncate font-medium text-zinc-300">{profile.teamName}</span>
            </span>
            <span className="text-zinc-600">·</span>
            <span className="font-mono text-xs text-zinc-500">
              {getEraLabel(profile.seasonYear, locale)}
            </span>
          </div>
        </div>
      </div>

      {/* Season-specific official Team Car side-view livery */}
      <div
        className={cn(
          "relative mt-1 flex h-14 sm:h-16 w-full items-center overflow-hidden rounded-lg border border-white/[0.06] bg-surface-sunken/75 px-3",
          isRight ? "sm:justify-end" : "justify-start",
        )}
      >
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 opacity-60"
          style={{
            background: `radial-gradient(ellipse 65% 100% at ${isRight ? "70%" : "30%"} 100%, ${hexToRgba(accentColor, 0.22)}, transparent 75%)`,
          }}
        />
        {profile.carImagePath ? (
          <TeamCarRender
            key={`${profile.seasonYear}-${profile.constructorId}-${profile.carImagePath}`}
            year={profile.seasonYear}
            teamName={profile.teamName}
            carImagePath={profile.carImagePath}
            className="relative max-h-12 sm:max-h-14 w-auto max-w-[240px] object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.75)]"
          />
        ) : (
          <div className="relative flex items-center gap-2 font-mono text-xs text-zinc-500">
            <span
              className="h-1.5 w-6 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
            <span>
              {profile.seasonYear} {profile.teamName}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function HeadToHeadHeroCard({
  driverA,
  driverB,
  colorA,
  colorB,
}: HeadToHeadHeroCardProps) {
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const locale = useSlipstreamStore((s) => s.language);
  const numberLocale = intlLocale(locale);
  // The page already holds the card back until both seasons' last rounds are revealed; the share card follows the same reveal.
  const visibleA = useRoundReveal(driverA.seasonYear, lastRound(driverA.progression) ?? 0).visible;
  const visibleB = useRoundReveal(driverB.seasonYear, lastRound(driverB.progression) ?? 0).visible;
  // Points, wins and positions are results: they follow the spoiler-free switch.
  const shareDuel: ShareCardInput = {
    kind: "duel",
    title: driverA.seasonYear === driverB.seasonYear ? String(driverA.seasonYear) : `${driverA.seasonYear} vs ${driverB.seasonYear}`,
    subtitle: driverA.teamName === driverB.teamName ? driverA.teamName : `${driverA.teamName} · ${driverB.teamName}`,
    a: { name: driverA.driverName, points: driverA.points, wins: driverA.wins, position: driverA.finalPosition },
    b: { name: driverB.driverName, points: driverB.points, wins: driverB.wins, position: driverB.finalPosition },
  };
  const rows = useMemo<StatDuelRowSpec[]>(() => {
    const specs: StatDuelRowSpec[] = [
      {
        id: "championshipPos",
        label: t("cmp.hero.championshipPos", locale),
        valueA: driverA.finalPosition,
        valueB: driverB.finalPosition,
        higherIsBetter: false,
        prefix: "P",
        format: { maximumFractionDigits: 0 },
        barMode: "position",
      },
      {
        id: "points",
        label: t("cmp.hero.points", locale),
        valueA: driverA.points,
        valueB: driverB.points,
        higherIsBetter: true,
        format: { maximumFractionDigits: 1, useGrouping: false },
        barMode: "relative",
      },
      {
        id: "pointsPerStart",
        label: t("cmp.hero.pointsPerStart", locale),
        valueA: driverA.pointsPerStart,
        valueB: driverB.pointsPerStart,
        higherIsBetter: true,
        format: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
        barMode: "relative",
      },
      {
        id: "wins",
        label: t("cmp.hero.wins", locale),
        valueA: driverA.wins,
        valueB: driverB.wins,
        higherIsBetter: true,
        format: { maximumFractionDigits: 0 },
        barMode: "relative",
      },
      {
        id: "podiums",
        label: t("cmp.hero.podiums", locale),
        valueA: driverA.podiums,
        valueB: driverB.podiums,
        higherIsBetter: true,
        format: { maximumFractionDigits: 0 },
        barMode: "relative",
      },
      {
        id: "poles",
        label: t("cmp.hero.poles", locale),
        valueA: driverA.poles,
        valueB: driverB.poles,
        higherIsBetter: true,
        format: { maximumFractionDigits: 0 },
        barMode: "relative",
      },
      {
        id: "fastestLaps",
        label: t("cmp.hero.fastestLaps", locale),
        valueA: driverA.fastestLaps,
        valueB: driverB.fastestLaps,
        higherIsBetter: true,
        format: { maximumFractionDigits: 0 },
        barMode: "relative",
      },
      {
        id: "avgQuali",
        label: t("cmp.hero.avgQuali", locale),
        valueA: driverA.avgQualiPos,
        valueB: driverB.avgQualiPos,
        higherIsBetter: false,
        prefix: "P",
        format: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
        barMode: "position",
      },
      {
        id: "avgFinish",
        label: t("cmp.hero.avgFinish", locale),
        valueA: driverA.avgFinishPos,
        valueB: driverB.avgFinishPos,
        higherIsBetter: false,
        prefix: "P",
        format: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
        barMode: "position",
      },
      {
        id: "avgGridGain",
        label: t("cmp.hero.avgGridGain", locale),
        valueA: driverA.avgPositionsGained,
        valueB: driverB.avgPositionsGained,
        higherIsBetter: true,
        format: {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
          signDisplay: "exceptZero",
        },
        barMode: "signed",
      },
      {
        id: "completionRate",
        label: t("cmp.hero.completion", locale),
        valueA: driverA.completionRate,
        valueB: driverB.completionRate,
        higherIsBetter: true,
        suffix: "%",
        format: { minimumFractionDigits: 1, maximumFractionDigits: 1 },
        barMode: "percent",
      },
    ];
    // Indonesian writes no thousands separator.
    return locale === "en" ? specs : specs.map((r) => ({ ...r, format: { ...r.format, useGrouping: false } }));
  }, [driverA, driverB, locale]);

  const tally = useMemo(() => {
    let winsA = 0;
    let winsB = 0;
    let ties = 0;
    for (const r of rows) {
      const w = resolveWinner(r.valueA, r.valueB, r.higherIsBetter);
      if (w === "A") winsA += 1;
      else if (w === "B") winsB += 1;
      else if (w === "tie") ties += 1;
    }
    return { winsA, winsB, ties };
  }, [rows]);

  const tagA = formatDriverYearTag(driverA.driverCode, driverA.seasonYear);
  const tagB = formatDriverYearTag(driverB.driverCode, driverB.seasonYear);

  // Team colours are authored for liveries; lifted variants keep them legible
  // as 10–16 px text on the dark duel surface (WCAG AA).
  const textColorA = getTextSafeConstructorColor(colorA);
  const textColorB = getTextSafeConstructorColor(colorB);

  return (
    <Card className="relative overflow-hidden">
      {/* Dual-team gradient accent strip */}
      <div
        className="h-[3px] w-full"
        style={{
          background: `linear-gradient(90deg, ${colorA} 0%, ${colorA} 44%, rgba(255,255,255,0.16) 50%, ${colorB} 56%, ${colorB} 100%)`,
        }}
      />

      {/* Ambient corner glows */}
      <div
        className="pointer-events-none absolute -left-16 -top-16 h-60 w-72 rounded-full blur-3xl"
        style={{ backgroundColor: hexToRgba(colorA, 0.14) }}
      />
      <div
        className="pointer-events-none absolute -right-16 -top-16 h-60 w-72 rounded-full blur-3xl"
        style={{ backgroundColor: hexToRgba(colorB, 0.14) }}
      />

      {/* Top Head-to-Head Driver + Car Identity Row */}
      <div className="relative border-b border-white/[0.06] px-4 py-4 sm:px-6 sm:py-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
          <DriverCornerHeader profile={driverA} accentColor={colorA} align="left" />

          {/* Center VS Emblem & Metric Tally */}
          <div className="flex flex-row items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-surface-sunken/85 px-3 py-2 sm:flex-col sm:justify-center sm:px-4 sm:py-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
              <Swords className="h-3.5 w-3.5 text-red-400" />
              <span>{t("cmp.hero.measuresWon", locale)}</span>
            </div>
            <div className="flex items-center gap-2 font-mono text-base font-bold tabular-nums sm:text-lg">
              <span style={{ color: textColorA }}>{tally.winsA}</span>
              <span className="text-xs font-normal text-zinc-600">—</span>
              <span style={{ color: textColorB }}>{tally.winsB}</span>
            </div>
            <div className="font-mono text-xs text-zinc-500">
              {tally.ties > 0 ? t("cmp.hero.tiedMeasures", locale, { ties: tally.ties }) : t("cmp.hero.measures", locale)}
            </div>
          </div>

          <DriverCornerHeader profile={driverB} accentColor={colorB} align="right" />
        </div>
      </div>

      {/* Animated Stat Duel Rows */}
      <NumberFlowGroup>
        <div className="relative divide-y divide-white/[0.045] px-3.5 py-2 sm:px-6 sm:py-3">
          {rows.map((row) => {
            const winner = resolveWinner(row.valueA, row.valueB, row.higherIsBetter);
            const pctA = computeBarPercent(row.valueA, row.valueB, row.barMode);
            const pctB = computeBarPercent(row.valueB, row.valueA, row.barMode);
            const aWins = winner === "A";
            const bWins = winner === "B";

            return (
              <div
                key={row.id}
                className="grid grid-cols-[minmax(66px,0.9fr)_minmax(118px,1.5fr)_minmax(66px,0.9fr)] items-center gap-2.5 py-2.5 sm:grid-cols-[minmax(92px,0.85fr)_minmax(240px,2.2fr)_minmax(92px,0.85fr)] sm:gap-4"
              >
                {/* Left Value (Side A) */}
                <div className="flex items-center justify-end gap-1.5 text-right">
                  {aWins && (
                    <span
                      className="hidden h-1.5 w-1.5 shrink-0 rounded-full sm:inline-block"
                      style={{
                        backgroundColor: colorA,
                        boxShadow: `0 0 8px ${colorA}`,
                      }}
                    />
                  )}
                  <span
                    className={cn(
                      "font-mono text-sm font-bold tabular-nums transition-colors sm:text-[15px]",
                      aWins ? "text-white" : "text-zinc-400",
                    )}
                    style={
                      aWins
                        ? { textShadow: `0 0 18px ${hexToRgba(colorA, 0.55)}` }
                        : undefined
                    }
                  >
                    {row.valueA != null && Number.isFinite(row.valueA) ? (
                      <NumberFlow
                        value={row.valueA}
                        locales={numberLocale}
                        format={row.format}
                        prefix={row.prefix}
                        suffix={row.suffix}
                        className="tabular-nums"
                        willChange
                      />
                    ) : (
                      "—"
                    )}
                  </span>
                </div>

                {/* Center Label + Mirrored Glowing Comparison Bars */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-center gap-1.5 text-center">
                    <span className="text-xs font-semibold text-zinc-400">
                      {row.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 items-center gap-1">
                    {/* Left Bar (grows from center -> left) */}
                    <div className="flex h-2 w-full justify-end overflow-hidden rounded-l-full bg-white/[0.05]">
                      <div
                        className="h-full rounded-l-full transition-all duration-500 ease-out"
                        style={{
                          width: `${pctA}%`,
                          backgroundColor: colorA,
                          opacity: aWins ? 1 : winner === "tie" ? 0.72 : 0.34,
                          boxShadow: aWins
                            ? `0 0 12px ${hexToRgba(colorA, 0.65)}`
                            : undefined,
                        }}
                      />
                    </div>

                    {/* Right Bar (grows from center -> right) */}
                    <div className="flex h-2 w-full justify-start overflow-hidden rounded-r-full bg-white/[0.05]">
                      <div
                        className="h-full rounded-r-full transition-all duration-500 ease-out"
                        style={{
                          width: `${pctB}%`,
                          backgroundColor: colorB,
                          opacity: bWins ? 1 : winner === "tie" ? 0.72 : 0.34,
                          boxShadow: bWins
                            ? `0 0 12px ${hexToRgba(colorB, 0.65)}`
                            : undefined,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Right Value (Side B) */}
                <div className="flex items-center justify-start gap-1.5 text-left">
                  <span
                    className={cn(
                      "font-mono text-sm font-bold tabular-nums transition-colors sm:text-[15px]",
                      bWins ? "text-white" : "text-zinc-400",
                    )}
                    style={
                      bWins
                        ? { textShadow: `0 0 18px ${hexToRgba(colorB, 0.55)}` }
                        : undefined
                    }
                  >
                    {row.valueB != null && Number.isFinite(row.valueB) ? (
                      <NumberFlow
                        value={row.valueB}
                        locales={numberLocale}
                        format={row.format}
                        prefix={row.prefix}
                        suffix={row.suffix}
                        className="tabular-nums"
                        willChange
                      />
                    ) : (
                      "—"
                    )}
                  </span>
                  {bWins && (
                    <span
                      className="hidden h-1.5 w-1.5 shrink-0 rounded-full sm:inline-block"
                      style={{
                        backgroundColor: colorB,
                        boxShadow: `0 0 8px ${colorB}`,
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </NumberFlowGroup>

      {/* Bottom Compact Footer Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-surface-sunken/70 px-4 py-2.5 text-xs text-zinc-400 sm:px-6">
        <span className="font-mono tabular-nums">
          <span style={{ color: textColorA }} className="font-semibold">
            {tagA}
          </span>{" "}
          {t("cmp.hero.record", locale, { starts: driverA.starts, fin: driverA.finished, dnf: driverA.dnfs })}
        </span>
        <span className="font-mono text-xs text-zinc-500 max-sm:hidden">
          {t("cmp.hero.dossierHint", locale)}
        </span>
        <span className="font-mono tabular-nums">
          <span style={{ color: textColorB }} className="font-semibold">
            {tagB}
          </span>{" "}
          {t("cmp.hero.record", locale, { starts: driverB.starts, fin: driverB.finished, dnf: driverB.dnfs })}
        </span>
      </div>
      <div className="px-4 pb-4 sm:px-6">
        <ShareCardPanel
          cards={[shareDuel]}
          resultVisible={visibleA && visibleB}
          fileBase={`slipstream-duel-${driverA.driverCode}-${driverA.seasonYear}-vs-${driverB.driverCode}-${driverB.seasonYear}`.toLowerCase()}
        />
      </div>
    </Card>
  );
}
