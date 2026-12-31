import { useMemo } from "react";
import { Link } from "react-router";
import {
  Activity,
  ArrowRight,
  Calendar,
  CloudRain,
  Compass,
  Droplets,
  Flag,
  Gauge,
  Loader2,
  MapPin,
  Play,
  Route,
  Sun,
  Thermometer,
  Zap,
} from "@/components/ui/icons";
import { hasLapData } from "@shared/f1-constants";
import type { PirelliAllocationInfo, RaceResultRow, RaceSummary } from "@shared/types";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { PhotoCredit } from "@/components/ui/photo-credit";
import { Switch } from "@/components/ui/switch";
import { localizeCountry } from "@/lib/country-name";
import { getCircuitPhoto } from "@/lib/photos";
import { downloadRaceIcs } from "@/lib/race-ics";
import { formatNumber, sessionTitle, t, type Locale, type MessageKey } from "@/lib/i18n";
import { useRoundReveal } from "@/store/useRoundReveal";
import { prepareCircuitSvg } from "@/lib/svg-utils";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { formatCircuitTypeLabel } from "@/modules/atlas";
import { formatRaceStart } from "../lib/race-local-time";
import { ShareCardPanel } from "@/components/share/ShareCardPanel";
import { raceShareCards } from "../lib/race-share-cards";
import { RaceDataCoverage } from "./RaceDataCoverage";
import {
  sortSessionsChronologically,
  type DriverMeta,
  type WeatherSummary,
} from "./race-utils";

interface RaceHeroHeaderProps {
  year: number;
  round: number;
  race: RaceSummary;
  activeSession: string;
  onSessionChange: (session: string) => void;
  sessionLoading: boolean;
  weatherSummary: WeatherSummary;
  sessionOvertakesCount: number | null;
  driverMap: Map<string, DriverMeta>;
  pirelliAllocation?: PirelliAllocationInfo | null;
  /** Classified race results, for the share cards. Optional: the cards are left out without them. */
  raceResults?: RaceResultRow[];
}

// DB values arrive as "anti_clockwise" / "united-arab-emirates".
function formatDirection(raw: string, locale: Locale): string {
  const text = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (text === "anti-clockwise") return t("race.direction.anticlockwise", locale);
  if (text === "clockwise") return t("race.direction.clockwise", locale);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatCountry(raw: string, locale: Locale): string {
  const words = raw.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean);
  if (words.length === 1 && words[0].length <= 3) return localizeCountry(words[0].toUpperCase(), locale);
  return localizeCountry(
    words
      .map((w, i) => (i > 0 && ["of", "and", "the"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" "),
    locale,
  );
}

export function RaceHeroHeader({
  year,
  round,
  race,
  activeSession,
  onSessionChange,
  sessionLoading,
  weatherSummary,
  sessionOvertakesCount,
  driverMap,
  pirelliAllocation,
  raceResults,
}: RaceHeroHeaderProps) {
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const setSpoilerFree = useSlipstreamStore((s) => s.setSpoilerFree);
  const locale = useSlipstreamStore((s) => s.language);
  const { visible: resultVisible, reveal } = useRoundReveal(year, round);
  const shareCards = useMemo(
    () => raceShareCards(race, raceResults ?? [], t("race.round", locale, { round, year })),
    [race, raceResults, round, year, locale],
  );
  const lapData = hasLapData(year);
  const orderedSessions = useMemo(
    () =>
      sortSessionsChronologically(
        race.tiSessions.length > 0 ? race.tiSessions : lapData ? ["Race"] : [],
      ),
    [race.tiSessions, lapData],
  );

  const normalizedCircuitSvg = useMemo(
    () => prepareCircuitSvg(race.circuitSvg, 13),
    [race.circuitSvg],
  );

  // Disambiguate Race overtakes vs active session passes
  const overtakesDisplay = useMemo((): { label: MessageKey; count: number } | null => {
    if (activeSession === "Race") {
      const count = race.overtakesCount ?? sessionOvertakesCount;
      return count != null ? { label: "race.overtakes", count } : null;
    }
    if (activeSession === "Sprint" && sessionOvertakesCount != null) {
      return { label: "race.sprintPasses", count: sessionOvertakesCount };
    }
    if (race.overtakesCount != null) {
      return { label: "race.raceOvertakes", count: race.overtakesCount };
    }
    return null;
  }, [activeSession, race.overtakesCount, sessionOvertakesCount]);

  const winnerMeta = race.winnerDriverCode
    ? driverMap.get(race.winnerDriverCode.toUpperCase())
    : undefined;

  const displayLaps = race.laps ?? race.scheduledLaps;
  const locationText = [race.circuitName, race.placeName, race.countryId ? formatCountry(race.countryId, locale) : null]
    .filter(Boolean)
    .join(" · ");

  const photo = getCircuitPhoto(race.circuitId);

  const hasWeather =
    weatherSummary.avgTrackTemp != null ||
    weatherSummary.avgAirTemp != null ||
    weatherSummary.avgHumidity != null;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-raised/95 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset]">
      {/* Subtle racing telemetry header glow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-brand/70 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-24 -top-24 h-52 w-52 rounded-full bg-brand/[0.06] blur-3xl"
        aria-hidden="true"
      />

      {photo && (
        <>
          <img src={photo.small} srcSet={`${photo.small} 640w, ${photo.large} 1280w`} sizes="100vw" alt="" fetchPriority="high" decoding="sync"
            className="pointer-events-none absolute inset-0 size-full object-cover object-[50%_65%]" />
          {/* Left-heavy scrim keeps the text legible; phones get an even one. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-surface-raised/75 sm:bg-linear-to-r sm:from-surface-raised sm:from-25% sm:via-surface-raised/80 sm:to-surface-raised/35" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-surface-raised to-transparent" />
        </>
      )}

      <div className="relative flex flex-col gap-3 p-3.5 sm:gap-2.5 sm:px-5 sm:py-4">
        {/* Top Main Row */}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          {/* Left: Compact Event Header + Unified Metadata & Weather Strip */}
          <div className="min-w-0 flex-1 space-y-2">
            {/* Eyebrow: one quiet line instead of a row of chips */}
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-400">
              <span className="font-semibold text-red-300">
                {t("race.round", locale, { round: race.round, year })}
              </span>
              {race.hasSprint && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-300">
                  <Zap className="h-3 w-3" aria-hidden="true" />
                  {t("race.sprintWeekend", locale)}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" aria-hidden="true" />
                {formatRaceStart(race.date, race.time, undefined, locale)}
              </span>
            </p>

            {/* Title + Circuit Location */}
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl" title={race.officialName ?? undefined}>
                {race.shortName}
              </h1>
              <p className="inline-flex items-center gap-1 text-xs text-zinc-400">
                <MapPin className="h-3 w-3 shrink-0 text-red-400" aria-hidden="true" />
                <span>{locationText}</span>
              </p>
            </div>

            {/* Facts: plain text with numbers emphasised, not seven chips */}
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-400">
              {[
                displayLaps != null && (
                  <span key="laps"><b className="font-semibold tabular-nums text-zinc-100">{displayLaps}</b> {t("race.laps", locale)}</span>
                ),
                race.courseLengthKm != null && (
                  <span key="len"><b className="font-semibold tabular-nums text-zinc-100">{formatNumber(race.courseLengthKm, 3, locale)}</b> km</span>
                ),
                race.turns != null && (
                  <span key="turns"><b className="font-semibold tabular-nums text-zinc-100">{race.turns}</b> {t("race.turns", locale)}</span>
                ),
                race.circuitType && (
                  <span key="type">{formatCircuitTypeLabel(race.circuitType, locale)} {t("race.circuitWord", locale)}</span>
                ),
                race.direction && (
                  <span key="dir">{formatDirection(race.direction, locale)}</span>
                ),
                overtakesDisplay != null && (
                  <span key="ot"><b className="font-semibold tabular-nums text-emerald-300">{overtakesDisplay.count}</b> {t(overtakesDisplay.label, locale).toLowerCase()}</span>
                ),
              ]
                .filter(Boolean)
                .flatMap((node, index) => (index === 0 ? [node] : [<span key={`sep-${index}`} aria-hidden="true" className="text-zinc-600">·</span>, node]))}
            </p>

            {/* Conditions: winner, weather and tyre allocation on a single row */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-400">
              {race.winnerDriverCode && !resultVisible && (
                <span className="flex min-h-11 items-center gap-2 text-zinc-300 sm:min-h-0">
                  {t("race.resultHidden", locale)} ·
                  <button
                    type="button"
                    onClick={reveal}
                    className="relative min-h-11 rounded-md px-1 font-semibold text-white underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:min-h-0"
                  >
                    {t("race.reveal", locale)}
                  </button>
                </span>
              )}

              {race.winnerDriverCode && resultVisible && (() => {
                const winnerId = race.winnerDriverId ?? winnerMeta?.driverId ?? null;
                const inner = (
                  <>
                    <DriverAvatar
                      year={year}
                      code={race.winnerDriverCode}
                      name={race.winnerDriverName ?? winnerMeta?.fullName}
                      teamColor={race.winnerTeamColor ?? winnerMeta?.teamColor ?? "#e10600"}
                      driverImagePath={winnerMeta?.driverImagePath}
                      headshotUrl={winnerMeta?.headshotUrl}
                      size="sm"
                    />
                    <span>{t("race.wonBy", locale)}</span>
                    <span className="font-semibold text-zinc-100 group-hover/win:text-red-300">
                      {race.winnerDriverName ?? winnerMeta?.fullName ?? race.winnerDriverCode}
                    </span>
                  </>
                );
                return winnerId ? (
                  <Link
                    to={`/drivers/${winnerId}`}
                    title={t("season.dossier", locale, { name: race.winnerDriverName ?? winnerMeta?.fullName ?? race.winnerDriverCode })}
                    className="group/win inline-flex min-h-10 items-center gap-2 rounded-md transition hover:text-white sm:min-h-0"
                  >
                    {inner}
                  </Link>
                ) : (
                  <div className="inline-flex items-center gap-2">{inner}</div>
                );
              })()}

              <Switch checked={spoilerFree} onCheckedChange={setSpoilerFree} label={t("race.spoilerFree", locale)} className="min-h-11 sm:min-h-0" />

              {/* Weather arrives with the session data, so phones keep its line reserved. */}
              {!hasWeather && lapData && (
                <span className="min-h-5 basis-full text-zinc-500 sm:hidden">
                  {sessionLoading ? t("race.weatherLoading", locale) : t("race.noWeather", locale)}
                </span>
              )}
              {hasWeather && (
                <span className="inline-flex min-h-5 basis-full items-center gap-1.5 sm:basis-auto">
                  {weatherSummary.hasRain ? (
                    <CloudRain className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  )}
                  <span>
                    {weatherSummary.hasRain ? t("race.wet", locale) : t("race.dry", locale)}
                    {weatherSummary.avgTrackTemp != null && (
                      <> · <b className="font-semibold tabular-nums text-zinc-100">{Math.round(weatherSummary.avgTrackTemp)}°C</b> {t("race.track", locale)}</>
                    )}
                    {weatherSummary.avgAirTemp != null && (
                      <> · <b className="font-semibold tabular-nums text-zinc-100">{Math.round(weatherSummary.avgAirTemp)}°C</b> {t("race.air", locale)}</>
                    )}
                    {weatherSummary.avgHumidity != null && (
                      <> · <b className="font-semibold tabular-nums text-zinc-100">{Math.round(weatherSummary.avgHumidity)}%</b> {t("race.humidity", locale)}</>
                    )}
                  </span>
                </span>
              )}

              {pirelliAllocation && (
                <span
                  className="inline-flex items-center gap-2"
                  title={t("race.pirelli", locale, { h: pirelliAllocation.hard, m: pirelliAllocation.medium, s: pirelliAllocation.soft })}
                >
                  <span>{t("race.tyres", locale)}</span>
                  {[
                    { k: t("race.tyreH", locale), v: pirelliAllocation.hard, c: "#F4F4F5" },
                    { k: t("race.tyreM", locale), v: pirelliAllocation.medium, c: "#EAB308" },
                    { k: t("race.tyreS", locale), v: pirelliAllocation.soft, c: pirelliAllocation.soft.toUpperCase() === "C6" ? "#EC4899" : "#EF4444" },
                  ].map((tyre) => (
                    <span key={tyre.k} className="inline-flex items-center gap-1 font-medium text-zinc-100">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tyre.c }} aria-hidden="true" />
                      {tyre.v}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>

          {/* Circuit blueprint and Telemetry Lab. Phones have Telemetry in the bottom bar. */}
          <div className="hidden shrink-0 flex-row items-center gap-2.5 sm:flex">
            {normalizedCircuitSvg && (
              <div className="relative flex h-[82px] w-[112px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-surface-sunken p-2 sm:h-[84px] sm:w-[144px]">
                <div
                  className="pointer-events-none absolute inset-0 opacity-30"
                  style={{
                    backgroundImage:
                      "radial-gradient(circle at 50% 50%, rgba(225,6,0,0.22), transparent 72%)",
                  }}
                />
                <div
                  key={race.id}
                  className="relative flex h-full w-full items-center justify-center text-zinc-200 [&_svg]:h-full [&_svg]:w-full [&_svg]:max-h-[66px] [&_svg]:drop-shadow-[0_0_8px_rgba(255,255,255,0.16)]"
                  dangerouslySetInnerHTML={{ __html: normalizedCircuitSvg }}
                />
              </div>
            )}

            {lapData && (
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-none sm:flex-row sm:items-center sm:gap-2">
              <Link
                to={`/${year}/race/${round}/telemetry?session=${encodeURIComponent(activeSession)}`}
                className="inline-flex w-full sm:w-auto"
              >
                <Button
                  size="default"
                  className="h-[38px] w-full justify-between gap-2 px-3 font-display text-xs font-semibold tracking-tight shadow-lg shadow-red-950/60 sm:h-[42px] sm:w-auto sm:gap-2.5 sm:px-4"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 shrink-0" />
                    {t("race.telemetryLab", locale)}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Button>
              </Link>
              <Link
                to={`/${year}/race/${round}/3d`}
                className={cn(buttonVariants({ variant: "secondary" }), "h-[38px] w-full justify-between gap-2 px-3 font-display text-xs font-semibold tracking-tight sm:h-[42px] sm:w-auto sm:px-4")}
              >
                {t("race.circuit3d", locale)}
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            </div>
            )}
          </div>
        </div>

        {/* Phones: the desktop actions below sit in a hidden column, so these two cards replace them. */}
        {lapData && (
          <div className="grid grid-cols-2 gap-2 sm:hidden">
            <Link
              to={{ pathname: `/${year}/race/${round}`, search: `?${new URLSearchParams({ tab: "replay", session: activeSession })}` }}
              className={cn(buttonVariants({ variant: "default" }), "h-auto min-h-11 min-w-0 justify-between gap-2 whitespace-normal px-3 font-display text-xs font-semibold tracking-tight")}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t("race.replay", locale)}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
            {/* Plain link: the 3D engine loads only on the 3D page. The circuit SVG is already in this component. */}
            <Link
              to={`/${year}/race/${round}/3d`}
              className={cn(buttonVariants({ variant: "secondary" }), "h-auto min-h-11 min-w-0 justify-between gap-2 whitespace-normal px-2.5 font-display text-xs font-semibold tracking-tight")}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                {normalizedCircuitSvg ? (
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-sunken p-1 text-zinc-200 [&_svg]:h-full [&_svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: normalizedCircuitSvg }}
                  />
                ) : (
                  <Route className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {t("race.explore3d", locale)}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        )}

        <div className="empty:hidden"><RaceDataCoverage race={race} /></div>

        {/* Session Switcher Bar */}
        {(lapData || photo) && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5">
          <div className="flex items-center gap-1.5 max-sm:w-full max-sm:overflow-x-auto sm:flex-wrap">
            {lapData && (
            <span className="mr-1 hidden sm:inline text-xs font-semibold text-zinc-500">
              {t("race.session", locale)}
            </span>
            )}
            {orderedSessions.some((sessionName) => sessionName.startsWith("Practice")) && (
              <GlossaryTerm term="FP" className="text-xs text-zinc-400">{t("race.fpHelp", locale)}</GlossaryTerm>
            )}
            {orderedSessions.map((sessionName) => {
              const isActive = sessionName === activeSession;
              const displayLabel =
                sessionName === "Practice 1"
                  ? "FP1"
                  : sessionName === "Practice 2"
                    ? "FP2"
                    : sessionName === "Practice 3"
                      ? "FP3"
                      : sessionName === "Sprint Qualifying" ||
                          sessionName === "Sprint Shootout"
                        ? "SQ"
                        : sessionName === "Qualifying"
                          ? t("session.qualifying", locale)
                          : sessionName === "Race"
                            ? t("session.race", locale)
                            : sessionName;
              return (
                <button
                  key={sessionName}
                  type="button"
                  onClick={() => onSessionChange(sessionName)}
                  title={sessionTitle(sessionName, locale)}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition-all cursor-pointer sm:min-h-0 sm:px-2.5",
                    isActive
                      ? "border-brand/60 bg-brand/15 text-white shadow-sm shadow-red-950/40"
                      : "border-white/[0.08] bg-surface-raised text-zinc-400 hover:border-white/20 hover:text-zinc-100",
                  )}
                >
                  <span
                    className={cn(
                      "hidden h-1.5 w-1.5 rounded-full transition-colors sm:block",
                      isActive ? "bg-brand" : "bg-zinc-600",
                    )}
                  />
                  <span>{displayLabel}</span>
                </button>
              );
            })}
          </div>

          {photo && <PhotoCredit photo={photo} recent={!lapData} className="max-sm:w-full sm:ml-auto" />}

          {sessionLoading && (
            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Loader2 className="h-3 w-3 animate-spin text-red-400" />
              <span>{t("race.syncing", locale, { session: activeSession })}</span>
            </div>
          )}
        </div>
        )}

        {shareCards.length > 0 && (
          <ShareCardPanel cards={shareCards} resultVisible={resultVisible} fileBase={`slipstream-${year}-r${String(round).padStart(2, "0")}`} />
        )}

        {race.schedule && Object.keys(race.schedule).length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5 text-xs text-zinc-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-zinc-300">
                {locale === "id" ? "Jadwal lokal:" : "Local schedule:"}
              </span>
              {(
                [
                  ["FP1", race.schedule.fp1],
                  ["FP2", race.schedule.fp2],
                  ["FP3", race.schedule.fp3],
                  ["SQ", race.schedule.sq],
                  ["Sprint", race.schedule.sprint],
                  [locale === "id" ? "Kualifikasi" : "Quali", race.schedule.quali],
                  [locale === "id" ? "Balapan" : "Race", race.time ? `${race.date}T${race.time.length === 5 ? `${race.time}:00` : race.time}Z` : race.date],
                ] as const
              )
                .filter(([, iso]) => Boolean(iso))
                .map(([label, iso]) => {
                  const d = new Date(iso!);
                  const formatted = Number.isNaN(d.getTime())
                    ? iso!
                    : new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
                        weekday: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      }).format(d);
                  return (
                    <span key={label} className="inline-flex items-center gap-1 tabular-nums">
                      <span className="font-semibold text-zinc-200">{label}</span>
                      <span>{formatted}</span>
                    </span>
                  );
                })}
            </div>
            <button
              type="button"
              onClick={() => downloadRaceIcs(race)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-surface-raised px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
            >
              <Calendar className="size-3.5 text-red-400" aria-hidden="true" />
              {locale === "id" ? "Kalender (.ics)" : "Calendar (.ics)"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
