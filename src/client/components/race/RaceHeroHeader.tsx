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
  Route,
  Sun,
  Thermometer,
  Zap,
} from "@/components/ui/icons";
import type { PirelliAllocationInfo, RaceSummary } from "@shared/types";
import { SESSION_SHORT_LABELS } from "@shared/f1-constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { prepareCircuitSvg } from "@/lib/svg-utils";
import { cn, formatDateShort } from "@/lib/utils";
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
}: RaceHeroHeaderProps) {
  const orderedSessions = useMemo(
    () =>
      sortSessionsChronologically(
        race.tiSessions.length > 0 ? race.tiSessions : ["Race"],
      ),
    [race.tiSessions],
  );

  const normalizedCircuitSvg = useMemo(
    () => prepareCircuitSvg(race.circuitSvg, 13),
    [race.circuitSvg],
  );

  // Disambiguate Race overtakes vs active session passes
  const overtakesDisplay = useMemo(() => {
    if (activeSession === "Race") {
      const count = race.overtakesCount ?? sessionOvertakesCount;
      return count != null ? { label: "Overtakes", count } : null;
    }
    if (activeSession === "Sprint" && sessionOvertakesCount != null) {
      return { label: "Sprint Passes", count: sessionOvertakesCount };
    }
    if (race.overtakesCount != null) {
      return { label: "Race Overtakes", count: race.overtakesCount };
    }
    return null;
  }, [activeSession, race.overtakesCount, sessionOvertakesCount]);

  const winnerMeta = race.winnerDriverCode
    ? driverMap.get(race.winnerDriverCode.toUpperCase())
    : undefined;

  const displayLaps = race.laps ?? race.scheduledLaps;
  const locationText = [race.circuitName, race.placeName, race.countryId?.toUpperCase()]
    .filter(Boolean)
    .join(" · ");

  const hasWeather =
    weatherSummary.avgTrackTemp != null ||
    weatherSummary.avgAirTemp != null ||
    weatherSummary.avgHumidity != null;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e1016]/95 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset]">
      {/* Subtle racing telemetry header glow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#e10600]/70 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-24 -top-24 h-52 w-52 rounded-full bg-[#e10600]/[0.06] blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex flex-col gap-3.5 p-3.5 sm:p-5">
        {/* Top Main Row */}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          {/* Left: Compact Event Header + Unified Metadata & Weather Strip */}
          <div className="min-w-0 flex-1 space-y-2.5">
            {/* Compact Eyebrow Row */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="primary" className="font-mono uppercase tracking-wider text-[10px]">
                R{String(race.round).padStart(2, "0")} · {year}
              </Badge>
              {race.hasSprint && (
                <Badge variant="warning" className="uppercase tracking-wider text-[10px]">
                  <Zap className="h-2.5 w-2.5" />
                  Sprint
                </Badge>
              )}
              {race.circuitType && (
                <Badge variant="outline" className="capitalize text-[10px] text-zinc-400">
                  {race.circuitType.toLowerCase()}
                </Badge>
              )}
              {race.direction && (
                <Badge variant="outline" className="capitalize text-[10px] text-zinc-400">
                  <Compass className="h-2.5 w-2.5 text-zinc-500" />
                  {race.direction.toLowerCase()}
                </Badge>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                <Calendar className="h-3 w-3 text-zinc-500" />
                {formatDateShort(race.date)}
                {race.time ? ` · ${race.time.slice(0, 5)} UTC` : ""}
              </span>
            </div>

            {/* Title + Circuit Location */}
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                {race.officialName || race.shortName}
              </h1>
              <p className="inline-flex items-center gap-1 text-xs text-zinc-400">
                <MapPin className="h-3 w-3 shrink-0 text-red-400" />
                <span>{locationText}</span>
              </p>
            </div>

            {/* Unified Specs + Winner + Weather Strip */}
            <div className="flex flex-wrap items-center gap-1.5">
              {displayLaps != null && (
                <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#131620] px-2 py-1 text-[11px]">
                  <Flag className="h-3 w-3 text-zinc-500" />
                  <span className="text-zinc-400">Laps</span>
                  <span className="font-mono font-semibold tabular-nums text-zinc-100">
                    {displayLaps}
                  </span>
                </div>
              )}

              {race.courseLengthKm != null && (
                <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#131620] px-2 py-1 text-[11px]">
                  <Route className="h-3 w-3 text-zinc-500" />
                  <span className="font-mono font-semibold tabular-nums text-zinc-100">
                    {race.courseLengthKm.toFixed(3)} km
                  </span>
                </div>
              )}

              {race.turns != null && (
                <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#131620] px-2 py-1 text-[11px]">
                  <Gauge className="h-3 w-3 text-zinc-500" />
                  <span className="font-mono font-semibold tabular-nums text-zinc-100">
                    {race.turns}
                  </span>
                  <span className="text-zinc-400">Turns</span>
                </div>
              )}

              {pirelliAllocation && (
                <div
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#131620] px-1.5 py-0.5 text-[10px]"
                  title={`Pirelli Allocation: Hard ${pirelliAllocation.hard} · Medium ${pirelliAllocation.medium} · Soft ${pirelliAllocation.soft}`}
                >
                  <span className="px-0.5 font-semibold uppercase tracking-wider text-zinc-500">
                    Pirelli
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-zinc-200/30 bg-zinc-100/12 px-1.5 py-0.5 font-mono font-bold tabular-nums text-zinc-100">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F4F4F5]" />
                    H: {pirelliAllocation.hard}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-amber-400/12 px-1.5 py-0.5 font-mono font-bold tabular-nums text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#EAB308]" />
                    M: {pirelliAllocation.medium}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono font-bold tabular-nums",
                      pirelliAllocation.soft.toUpperCase() === "C6"
                        ? "border-pink-500/45 bg-pink-500/15 text-pink-300"
                        : "border-red-500/40 bg-red-500/15 text-red-300",
                    )}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          pirelliAllocation.soft.toUpperCase() === "C6"
                            ? "#EC4899"
                            : "#EF4444",
                      }}
                    />
                    S: {pirelliAllocation.soft}
                  </span>
                </div>
              )}

              {overtakesDisplay != null && (
                <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#131620] px-2 py-1 text-[11px]">
                  <Zap className="h-3 w-3 text-emerald-400" />
                  <span className="text-zinc-400">{overtakesDisplay.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-emerald-300">
                    {overtakesDisplay.count}
                  </span>
                </div>
              )}

              {race.winnerDriverCode && (() => {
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
                    <span className="text-zinc-400">Winner</span>
                    <span className="font-mono font-bold text-zinc-100 group-hover/win:text-red-300">
                      {race.winnerDriverCode}
                    </span>
                  </>
                );
                return winnerId ? (
                  <Link
                    to={`/drivers/${winnerId}`}
                    title={`Open ${race.winnerDriverName ?? winnerMeta?.fullName ?? race.winnerDriverCode} Career Dossier`}
                    className="group/win inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#131620] py-0.5 pl-1 pr-2 text-[11px] transition hover:border-white/25 hover:bg-[#191d2b]"
                  >
                    {inner}
                  </Link>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#131620] py-0.5 pl-1 pr-2 text-[11px]">
                    {inner}
                  </div>
                );
              })()}

              {hasWeather && (
                <>
                  <span className="mx-0.5 hidden h-4 w-px bg-white/[0.08] sm:inline-block" />
                  {weatherSummary.avgTrackTemp != null && (
                    <Badge
                      variant="mono"
                      className="gap-1 border-orange-500/20 bg-orange-500/10 py-0.5 text-[10px] text-orange-300"
                    >
                      <Thermometer className="h-2.5 w-2.5" />
                      {weatherSummary.avgTrackTemp.toFixed(1)}°C Trk
                    </Badge>
                  )}
                  {weatherSummary.avgAirTemp != null && (
                    <Badge
                      variant="mono"
                      className="gap-1 border-sky-500/20 bg-sky-500/10 py-0.5 text-[10px] text-sky-300"
                    >
                      {weatherSummary.avgAirTemp.toFixed(1)}°C Air
                    </Badge>
                  )}
                  {weatherSummary.avgHumidity != null && (
                    <Badge variant="mono" className="gap-1 py-0.5 text-[10px] text-zinc-300">
                      <Droplets className="h-2.5 w-2.5 text-cyan-400" />
                      {Math.round(weatherSummary.avgHumidity)}%
                    </Badge>
                  )}
                  {weatherSummary.hasRain ? (
                    <Badge
                      variant="primary"
                      className="gap-1 border-blue-500/35 bg-blue-500/20 py-0.5 text-[10px] text-blue-200"
                    >
                      <CloudRain className="h-2.5 w-2.5" />
                      Wet
                    </Badge>
                  ) : (
                    <Badge variant="success" className="gap-1 py-0.5 text-[10px]">
                      <Sun className="h-2.5 w-2.5" />
                      Dry
                    </Badge>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Circuit blueprint and Telemetry Lab */}
          <div className="flex shrink-0 flex-row items-center gap-2.5 lg:flex-row">
            {normalizedCircuitSvg && (
              <div className="relative flex h-[82px] w-[112px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0c11] p-2 sm:h-[84px] sm:w-[144px]">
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
                    Telemetry Lab
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Button>
              </Link>

            </div>
          </div>
        </div>

        <RaceDataCoverage race={race} />

        {/* Session Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Session
            </span>
            {orderedSessions.map((sessionName) => {
              const isActive = sessionName === activeSession;
              const shortLabel = SESSION_SHORT_LABELS[sessionName] ?? sessionName;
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
                        : sessionName;
              return (
                <button
                  key={sessionName}
                  type="button"
                  onClick={() => onSessionChange(sessionName)}
                  title={sessionName}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                    isActive
                      ? "border-[#e10600]/60 bg-[#e10600]/15 text-white shadow-sm shadow-red-950/40"
                      : "border-white/[0.08] bg-[#12151e] text-zinc-400 hover:border-white/20 hover:text-zinc-100",
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full transition-colors",
                      isActive ? "bg-[#e10600]" : "bg-zinc-600",
                    )}
                  />
                  <span>{displayLabel}</span>
                  {displayLabel !== shortLabel &&
                    shortLabel !== sessionName.toUpperCase() && (
                      <span className="hidden font-mono text-[10px] text-zinc-500 sm:inline">
                        {shortLabel}
                      </span>
                    )}
                </button>
              );
            })}
          </div>

          {sessionLoading && (
            <div className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Loader2 className="h-3 w-3 animate-spin text-red-400" />
              <span>Syncing {activeSession}…</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
