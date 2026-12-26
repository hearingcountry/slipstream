import { useState } from "react";
import { Link } from "react-router";
import { Activity, ArrowRight } from "@/components/ui/icons";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { PhotoCredit } from "@/components/ui/photo-credit";
import { Switch } from "@/components/ui/switch";
import { getCircuitPhoto } from "@/lib/photos";
import { isResultVisible } from "@/lib/spoiler-free";
import { t } from "@/lib/i18n";
import { LoanwordTerms } from "@/components/ui/glossary-term";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { buttonVariants } from "@/components/ui/button";
import { getTextSafeConstructorColor, hasLapData } from "@shared/f1-constants";
import { cn } from "@/lib/utils";
import type { SeasonOverviewResponse } from "@shared/types";
import { buildDriverAssetMaps, formatShortGpName } from "./season-helpers";

interface PodiumEntry {
  position: number;
  driverId: string;
  code: string;
  name: string;
  teamName: string;
  color: string;
  grid: number | null;
}

/**
 * "Latest race in 60 seconds": a beginner entry point. Every sentence is built
 * from numbers already present on the season overview, so nothing is invented.
 * `compact` renders the phone card above the standings (sm:hidden); the full card is sm+ only.
 */
export function LatestRaceInSixty({ overview, compact = false }: { overview: SeasonOverviewResponse; compact?: boolean }) {
  const { season, races, resultsMatrix, driverStandingsFinal, kpis } = overview;
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const setSpoilerFree = useSlipstreamStore((s) => s.setSpoilerFree);
  const locale = useSlipstreamStore((s) => s.language);
  const [revealedRound, setRevealedRound] = useState<number | null>(null);
  const completed = races.filter((race) => race.winnerDriverId != null);
  const race = completed.at(-1);
  if (!race) return null;
  const resultVisible = isResultVisible({ spoilerFree, revealedRound, round: race.round });
  const reveal = (
    <span className="flex min-h-11 items-center gap-2 text-zinc-300 sm:min-h-0">
      {t("race.resultHidden", locale)} ·
      <button
        type="button"
        onClick={() => setRevealedRound(race.round)}
        className="relative min-h-11 rounded-md px-1 font-semibold text-white underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:min-h-0"
      >
        {t("race.reveal", locale)}
      </button>
    </span>
  );

  const teamByDriver = new Map(driverStandingsFinal.map((row) => [row.driverId, row.teamName]));
  const podium: PodiumEntry[] = resultsMatrix
    .map((driver) => ({ driver, result: driver.rounds[race.round] }))
    .filter((row) => row.result?.positionNumber != null && (row.result.positionNumber as number) <= 3)
    .sort((a, b) => (a.result.positionNumber as number) - (b.result.positionNumber as number))
    .map(({ driver, result }) => ({
      position: result.positionNumber as number,
      driverId: driver.driverId,
      code: driver.driverCode,
      name: driver.driverName,
      teamName: teamByDriver.get(driver.driverId) ?? "",
      color: driver.teamColor,
      grid: result.gridPosition,
    }));

  const label = t(race.round >= season.totalRounds ? "lis.final" : "lis.latest", locale);
  const winner = podium[0];
  const winnerName = winner?.name ?? race.winnerDriverName;
  const gpName = formatShortGpName(race.shortName);
  if (compact) {
    // Grid 0 means pit-lane start, so it is hidden like a missing grid.
    const startPosition = winner?.grid != null && winner.grid > 0 ? winner.grid : null;
    const winnerDetail = [winner?.teamName, startPosition != null ? t("lis.start", locale, { pos: startPosition }) : null].filter(Boolean).join(" · ");
    const championLeader = kpis.wdcLeader;
    return (
      <div className="grid gap-2 sm:hidden">
        <Switch checked={spoilerFree} onCheckedChange={setSpoilerFree} label={t("race.spoilerFree", locale)} className="min-h-11 justify-self-start" />
        {/* The card is a stretched link, so the reveal button can sit inside it without nesting a link and a button. */}
        <div className="relative flex min-h-11 min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
          <Link
            to={`/${season.year}/race/${race.round}?session=Race`}
            aria-label={t("lis.readStoryAria", locale, { gp: gpName })}
            className="absolute inset-0 rounded-xl"
          />
          <span className="text-zinc-400">{label} · R{race.round}</span>
          <span className="truncate text-lg font-bold tracking-tight text-white">{gpName}</span>
          {winnerName && resultVisible && (
            <span className="grid min-w-0 gap-0.5">
              <span className="text-xs text-zinc-400">{t("race.wonBy", locale)}</span>
              <span className="flex min-w-0 items-center gap-2 font-semibold text-white">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: winner?.color }} />
                <span className="min-w-0 truncate">{winnerName}</span>
              </span>
              {winnerDetail && <span className="truncate text-xs text-zinc-400">{winnerDetail}</span>}
            </span>
          )}
          {winnerName && !resultVisible && reveal}
          {championLeader && (
            <span className="grid min-w-0 gap-0.5">
              <span className="text-xs text-zinc-400">{t("lis.leader", locale)}</span>
              <span className="truncate font-semibold text-white">{championLeader.name}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 font-medium text-white">
            {t("lis.readStory", locale)}
            <ArrowRight aria-hidden="true" className="size-4" />
          </span>
        </div>
      </div>
    );
  }
  const poleName = race.poleDriverCode
    ? resultsMatrix.find((driver) => driver.driverCode === race.poleDriverCode)?.driverName ?? race.poleDriverCode
    : null;
  const flName = race.fastestLapDriverCode
    ? resultsMatrix.find((driver) => driver.driverCode === race.fastestLapDriverCode)?.driverName ?? race.fastestLapDriverCode
    : null;

  const sentences: string[] = [];
  if (winnerName) {
    const grid = winner?.grid;
    const team = winner?.teamName ? t("lis.team", locale, { team: winner.teamName }) : "";
    sentences.push(
      t("lis.winner", locale, { name: winnerName, gp: gpName, team, grid: grid != null && grid > 0 ? t("lis.grid", locale, { grid }) : "" }),
    );
  }
  if (poleName && poleName !== winnerName) sentences.push(t("lis.pole", locale, { name: poleName }));
  else if (poleName && poleName === winnerName) sentences.push(t("lis.alsoPole", locale));
  if (flName) sentences.push(t("lis.fl", locale, { name: flName, time: race.fastestLapTime ? t("lis.time", locale, { time: locale === "en" ? race.fastestLapTime : race.fastestLapTime.replace(".", ",") }) : "" }));

  const stats: Array<{ label: string; value: string }> = [];
  if (race.overtakesCount != null) stats.push({ label: t("race.overtakes", locale), value: String(race.overtakesCount) });
  if (race.laps != null) stats.push({ label: t("lis.laps", locale), value: String(race.laps) });
  if (kpis.fastestPitStop && kpis.fastestPitStop.round === race.round) {
    stats.push({ label: t("season.kpi.fastestPit", locale), value: `${kpis.fastestPitStop.durationSec.toFixed(2)}s` });
  }

  const photo = getCircuitPhoto(race.circuitId);
  const assets = buildDriverAssetMaps(overview.entrants).byId;

  const medal = ["bg-amber-400", "bg-slate-300", "bg-orange-400"];

  return (
    <section aria-labelledby="latest-60-title" className="hidden overflow-hidden rounded-2xl border border-border bg-card sm:block">
      <Link
        to={`/${season.year}/race/${race.round}?session=Race`}
        className={cn("relative isolate flex flex-col justify-end p-4 sm:p-6", photo && "min-h-40 sm:min-h-52")}
      >
        {photo && (
          <>
            <img src={photo.small} srcSet={`${photo.small} 640w, ${photo.large} 1280w`} sizes="100vw" alt="" loading="lazy" decoding="async"
              className="absolute inset-0 -z-10 size-full object-cover object-[50%_70%]" />
            <span className="absolute inset-x-0 top-0 -bottom-px -z-10 bg-linear-to-t from-card from-5% via-card/50 to-transparent" />
          </>
        )}
        <span className="text-sm font-medium text-zinc-200">{t("lis.roundLine", locale, { label, round: race.round })}</span>
        <h2 id="latest-60-title" className="inline-flex items-center gap-2 text-3xl font-bold tracking-tight text-white sm:text-5xl">
          {gpName}
          <ArrowRight aria-hidden="true" className="size-6" />
        </h2>
      </Link>
      <div className="p-4 pt-0 sm:p-6 sm:pt-0">

      <Switch checked={spoilerFree} onCheckedChange={setSpoilerFree} label={t("race.spoilerFree", locale)} className="mt-4" />

      {winnerName && !resultVisible && <div className="mt-2">{reveal}</div>}

      {resultVisible && podium.length > 0 && (
        <ol className="mt-2 grid gap-2 sm:grid-cols-3" aria-label={t("lis.podium", locale)}>
          {podium.map((entry) => (
            <li key={entry.driverId}>
              <Link
                to={`/drivers/${entry.driverId}`}
                className="flex min-h-14 items-center gap-3 rounded-lg border border-border bg-surface-sunken px-3 py-2 transition-colors hover:border-white/25"
              >
                <span
                  className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold text-black", medal[entry.position - 1])}
                  aria-label={t("lis.position", locale, { n: entry.position })}
                >
                  {entry.position}
                </span>
                <DriverAvatar year={season.year} code={entry.code} name={entry.name} teamColor={entry.color} size="lg" mark={false}
                  driverImagePath={assets.get(entry.driverId)?.driverImagePath} headshotUrl={assets.get(entry.driverId)?.headshotUrl} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold" style={{ color: getTextSafeConstructorColor(entry.color) }}>
                    {entry.name}
                  </span>
                  <span className="block truncate text-sm text-zinc-400">{entry.teamName}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      {resultVisible && sentences.length > 0 && <p className="mt-4 max-w-3xl text-base leading-snug text-zinc-200">{sentences.join(" ")}</p>}

      {stats.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt className="text-sm text-zinc-400">{stat.label}</dt>
              <dd className="text-xl font-semibold tabular-nums text-white">{stat.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {hasLapData(season.year) && <div className="mt-4 flex flex-wrap gap-2.5">
        <Link
          to={`/${season.year}/race/${race.round}/telemetry?session=Race`}
          className={cn(buttonVariants({ variant: "default" }), "min-h-11 gap-2")}
        >
          <Activity aria-hidden="true" className="size-4" />
          {t("lis.compareLaps", locale)}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>}
      <LoanwordTerms terms={["Lap", "Grid", "Pit"]} />
      {photo && <div className="mt-4"><PhotoCredit photo={photo} recent={!hasLapData(season.year)} /></div>}
      </div>
    </section>
  );
}
