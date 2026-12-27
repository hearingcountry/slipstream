import { useEffect, useMemo, useRef, useState } from "react";
import { useRoundReveal } from "@/store/useRoundReveal";
import { Link } from "react-router";
import { Headphones, Loader2, Mic, Pause, Play, Volume2 } from "@/components/ui/icons";
import type { TiSessionInfo, TiTeamRadioRaw } from "@shared/types";
import { COMPOUND_COLORS } from "@shared/f1-constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { TranscriptCredit } from "@/components/ui/transcript-credit";
import { cn } from "@/lib/utils";
import { compoundName, rcmBadge, sessionTitle, t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import {
  formatUtcTimeShort,
  parseRadioClips,
  type DriverMeta,
  type ParsedLap,
  type ParsedRadioClip,
} from "./race-utils";

interface TeamRadioPanelProps {
  radio: TiTeamRadioRaw | null;
  sessionInfo: TiSessionInfo | null;
  parsedLaps: ParsedLap[];
  year: number;
  round: number;
  eventName: string | null;
  activeSession: string;
  driverMap: Map<string, DriverMeta>;
  loading?: boolean;
}

const FLAG_BADGE_STYLE: Record<
  NonNullable<ParsedRadioClip["trackFlag"]>,
  string
> = {
  RED: "border-red-500/45 bg-red-500/20 text-red-200",
  SC: "border-orange-500/45 bg-orange-500/20 text-orange-200",
  VSC: "border-amber-500/45 bg-amber-500/20 text-amber-200",
  YELLOW: "border-yellow-500/40 bg-yellow-500/15 text-yellow-200",
};

function formatAudioClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const rounded = Math.floor(sec);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function TeamRadioPanel({
  radio,
  sessionInfo,
  parsedLaps,
  year,
  round,
  eventName,
  activeSession,
  driverMap,
  loading = false,
}: TeamRadioPanelProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const session = sessionTitle(activeSession, locale);
  // After the flag the running position is the finishing order, so a hidden result drops it (P06).
  const { visible: resultVisible } = useRoundReveal(year, round);
  const [selectedDriver, setSelectedDriver] = useState<string>("ALL");
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [clipDurations, setClipDurations] = useState<Record<string, number>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackAttemptedRef = useRef<Set<string>>(new Set());
  const activeClipRef = useRef<ParsedRadioClip | null>(null);

  const clips = useMemo(
    () =>
      parseRadioClips(
        radio,
        year,
        eventName,
        activeSession,
        driverMap,
        sessionInfo,
        parsedLaps,
      ),
    [radio, year, eventName, activeSession, driverMap, sessionInfo, parsedLaps],
  );

  // Reset shared audio player whenever session or radio bundle changes
  useEffect(() => {
    activeClipRef.current = null;
    fallbackAttemptedRef.current.clear();
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
    setActiveClipId(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setClipDurations({});
    setFailedIds({});
  }, [radio, activeSession, year, eventName]);

  // Cleanly stop audio playback when switching tabs or navigating away
  useEffect(() => {
    return () => {
      activeClipRef.current = null;
      const el = audioRef.current;
      if (el) {
        el.pause();
        el.removeAttribute("src");
        el.load();
      }
    };
  }, []);

  const driversWithClips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of clips) {
      counts.set(c.driverCode, (counts.get(c.driverCode) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([code, count]) => ({ code, count, meta: driverMap.get(code) }))
      .sort(
        (a, b) =>
          (a.meta?.finishOrder ?? 999) - (b.meta?.finishOrder ?? 999) ||
          b.count - a.count,
      );
  }, [clips, driverMap]);

  const effectiveDriver =
    selectedDriver === "ALL" || driversWithClips.some((d) => d.code === selectedDriver)
      ? selectedDriver
      : "ALL";

  const filteredClips = useMemo(() => {
    if (effectiveDriver === "ALL") return clips;
    return clips.filter((c) => c.driverCode === effectiveDriver);
  }, [clips, effectiveDriver]);

  const handleTogglePlay = (clip: ParsedRadioClip) => {
    const el = audioRef.current;
    if (!el || failedIds[clip.id]) return;

    if (activeClipId === clip.id) {
      if (isPlaying) {
        el.pause();
        setIsPlaying(false);
      } else {
        setIsBuffering(true);
        el.play()
          .then(() => {
            if (activeClipRef.current?.id !== clip.id) return;
            setIsPlaying(true);
            setIsBuffering(false);
          })
          .catch(() => {
            if (activeClipRef.current?.id !== clip.id) return;
            setIsBuffering(false);
            setIsPlaying(false);
          });
      }
      return;
    }

    // Load and play new clip through the single shared <audio> element
    activeClipRef.current = clip;
    setActiveClipId(clip.id);
    setCurrentTime(0);
    setDuration(clipDurations[clip.id] ?? 0);
    setIsBuffering(true);
    setIsPlaying(false);

    const srcToUse =
      fallbackAttemptedRef.current.has(clip.id) && clip.fallbackUrl
        ? clip.fallbackUrl
        : clip.audioUrl;

    el.src = srcToUse;
    el.load();
    el.play()
      .then(() => {
        if (activeClipRef.current?.id !== clip.id) return;
        setIsPlaying(true);
        setIsBuffering(false);
      })
      .catch(() => {
        if (activeClipRef.current?.id !== clip.id) return;
        // Error listener handles fallback if the network fetch failed
        setIsBuffering(false);
      });
  };

  const handleSeek = (clip: ParsedRadioClip, nextTime: number) => {
    const el = audioRef.current;
    if (!el || activeClipId !== clip.id) return;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleAudioError = () => {
    const clip = activeClipRef.current;
    const el = audioRef.current;
    if (!clip || !el) return;

    if (clip.fallbackUrl && !fallbackAttemptedRef.current.has(clip.id)) {
      fallbackAttemptedRef.current.add(clip.id);
      setIsBuffering(true);
      el.src = clip.fallbackUrl;
      el.load();
      el.play()
        .then(() => {
          if (activeClipRef.current?.id !== clip.id) return;
          setIsPlaying(true);
          setIsBuffering(false);
        })
        .catch(() => {
          if (activeClipRef.current?.id !== clip.id) return;
          setIsBuffering(false);
          setIsPlaying(false);
          setFailedIds((prev) => ({ ...prev, [clip.id]: true }));
        });
      return;
    }

    setIsBuffering(false);
    setIsPlaying(false);
    setFailedIds((prev) => ({ ...prev, [clip.id]: true }));
  };

  return (
    <Card className="flex flex-col">
      {/* Single Shared Hidden Pit-Wall Audio Engine */}
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
            const id = activeClipRef.current?.id;
            if (id) {
              setClipDurations((prev) => ({ ...prev, [id]: d }));
            }
          }
        }}
        onPlaying={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => setIsBuffering(false)}
        onError={handleAudioError}
        className="hidden"
      />

      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Headphones className="h-4 w-4 text-emerald-400" />
            <CardTitle>{t("radio.title", locale)}</CardTitle>
            {clips.length > 0 && (
              <Badge variant="success" className="font-mono text-xs">
                <Volume2 className="h-3 w-3" />
                {t("radio.clips", locale, { n: clips.length })}
              </Badge>
            )}
          </div>
          <CardDescription>
            {t("radio.desc", locale, { session })}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-3.5">
        {loading ? (
          <div className="space-y-2.5 py-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-white/[0.05]" />
            ))}
          </div>
        ) : clips.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center">
            <Mic className="h-5 w-5 text-zinc-600" />
            <p className="text-xs text-zinc-400">
              {t("radio.none", locale, { session })}
            </p>
          </div>
        ) : (
          <>
            {/* Driver Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDriver("ALL")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer",
                  effectiveDriver === "ALL"
                    ? "border-white/25 bg-surface-elevated text-white"
                    : "border-white/[0.07] bg-surface-sunken text-zinc-400 hover:text-zinc-200",
                )}
              >
                {t("radio.all", locale)}
                <span className="font-mono text-xs text-zinc-500">{clips.length}</span>
              </button>

              {driversWithClips.map((d) => {
                const active = effectiveDriver === d.code;
                const color = d.meta?.teamColor ?? "#9ca3af";
                return (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => setSelectedDriver(d.code)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-mono transition cursor-pointer",
                      active
                        ? "border-white/25 bg-surface-elevated text-white"
                        : "border-white/[0.07] bg-surface-sunken text-zinc-400 hover:border-white/15 hover:text-zinc-200",
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="font-semibold">{d.code}</span>
                    <span className="text-xs text-zinc-500">{d.count}</span>
                  </button>
                );
              })}
            </div>

            {/* Context-Enriched Clips List */}
            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {filteredClips.map((clip) => {
                const meta = driverMap.get(clip.driverCode);
                const teamColor = meta?.teamColor ?? "#71717a";
                const failed = Boolean(failedIds[clip.id]);
                const isActive = activeClipId === clip.id;
                const clipDur = isActive
                  ? duration
                  : (clipDurations[clip.id] ?? 0);
                const clipPos = isActive ? currentTime : 0;
                const progressPct =
                  clipDur > 0 ? Math.min(100, (clipPos / clipDur) * 100) : 0;

                const compoundPalette = clip.compound
                  ? (COMPOUND_COLORS[clip.compound] ?? COMPOUND_COLORS.UNKNOWN)
                  : null;

                return (
                  <div
                    key={clip.id}
                    className={cn(
                      "relative flex flex-col gap-2 overflow-hidden rounded-xl border bg-surface-sunken p-3 pl-4 transition",
                      isActive
                        ? "border-white/20 bg-[#10131d]"
                        : "border-white/[0.07] hover:border-white/15",
                    )}
                  >
                    {/* Team Color Accent Bar */}
                    <div
                      className="absolute inset-y-0 left-0 w-1"
                      style={{ backgroundColor: teamColor }}
                    />

                    {/* Top Row: Driver Avatar + Identity + Context Badges + UTC */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <DriverAvatar
                          year={year}
                          code={clip.driverCode}
                          name={meta?.fullName}
                          teamColor={teamColor}
                          driverImagePath={meta?.driverImagePath}
                          headshotUrl={meta?.headshotUrl}
                          size="sm"
                        />
                        <span className="font-mono text-xs font-bold text-white">
                          {clip.driverCode}
                        </span>
                        {meta?.shortName && (
                          <span className="hidden text-xs text-zinc-400 sm:inline">
                            {meta.shortName}
                          </span>
                        )}

                        {/* Context-Enriched Telemetry Pills */}
                        <div className="flex flex-wrap items-center gap-1">
                          {clip.phase === "pre" ? (
                            <span className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0 font-mono text-xs text-zinc-400">
                              {t("radio.preSession", locale)}
                            </span>
                          ) : clip.lapNumber != null ? (
                            <span className="rounded border border-white/10 bg-surface-raised px-1.5 py-0 font-mono text-xs font-semibold tabular-nums text-zinc-200">
                              {clip.phase === "post"
                                ? t("radio.coolDown", locale, { n: clip.lapNumber })
                                : t("radio.lapN", locale, { n: clip.lapNumber })}
                            </span>
                          ) : null}

                          {clip.position != null && (clip.phase !== "post" || resultVisible) && (
                            <span className="rounded border border-white/10 bg-surface-raised px-1.5 py-0 font-mono text-xs font-bold tabular-nums text-zinc-100">
                              P{clip.position}
                            </span>
                          )}

                          {compoundPalette && (
                            <span
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0 font-mono text-xs font-bold tabular-nums"
                              style={{
                                backgroundColor: compoundPalette.bg,
                                color: compoundPalette.text,
                              }}
                              title={clip.tyreLife != null ? t("radio.tyreAge", locale, { compound: compoundName(clip.compound ?? "", locale), n: clip.tyreLife }) : compoundName(clip.compound ?? "", locale)}
                            >
                              <span>{compoundPalette.short}</span>
                              {clip.tyreLife != null && (
                                <span className="opacity-85">{clip.tyreLife}L</span>
                              )}
                            </span>
                          )}

                          {clip.trackFlag && (
                            <span
                              className={cn(
                                "rounded border px-1.5 py-0 text-xs font-bold",
                                FLAG_BADGE_STYLE[clip.trackFlag],
                              )}
                            >
                              {rcmBadge(clip.trackFlag, locale)}
                            </span>
                          )}
                        </div>
                      </div>

                      <span className="font-mono text-xs tabular-nums text-zinc-500">
                        {formatUtcTimeShort(clip.utc)}
                      </span>
                    </div>

                    {clip.transcript && (
                      <p className="break-words text-sm leading-relaxed text-zinc-100">{clip.transcript}</p>
                    )}

                    {/* Audio player */}
                    {failed ? (
                      <div className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300">
                        {t("radio.failed", locale, { label: clip.label })}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-[#08090d] px-2.5 py-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePlay(clip)}
                          aria-label={
                            isActive && isPlaying
                              ? t("radio.pauseAria", locale, { code: clip.driverCode })
                              : t("radio.playAria", locale, { code: clip.driverCode })
                          }
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-surface-raised text-white transition hover:border-white/30 hover:bg-surface-elevated cursor-pointer"
                          style={
                            isActive
                              ? { borderColor: `${teamColor}99`, color: teamColor }
                              : undefined
                          }
                        >
                          {isActive && isBuffering ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isActive && isPlaying ? (
                            <Pause className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                          )}
                        </button>

                        {/* Interactive Progress Track + Scrubber */}
                        <div className="relative flex flex-1 items-center h-5">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className="h-full rounded-full transition-[width] duration-75"
                              style={{
                                width: `${progressPct}%`,
                                backgroundColor: isActive ? teamColor : "#52525b",
                              }}
                            />
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={clipDur > 0 ? clipDur : 1}
                            step={0.05}
                            value={isActive ? clipPos : 0}
                            disabled={!isActive || clipDur <= 0}
                            onChange={(e) =>
                              handleSeek(clip, Number(e.currentTarget.value))
                            }
                            aria-label={t("radio.seek", locale)}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
                          />
                        </div>

                        <span className="w-[70px] shrink-0 text-right font-mono text-xs tabular-nums text-zinc-400">
                          {formatAudioClock(clipPos)}
                          <span className="text-zinc-600"> / </span>
                          {clipDur > 0 ? formatAudioClock(clipDur) : "--:--"}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <TranscriptCredit sources={radio?.transcriptSources ?? []} />
              <Link to={`/radio?year=${year}`} className="text-sm text-zinc-300 underline underline-offset-2 hover:text-white">{t("radio.searchAll", locale)}</Link>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
