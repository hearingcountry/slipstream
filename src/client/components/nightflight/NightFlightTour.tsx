import { useState } from "react";
import { NightFlightBrakeChallenge } from "@/components/nightflight/NightFlightBrakeChallenge";
import { formatNumber, t } from "@/lib/i18n";
import type { BrakingPoint } from "@/lib/nightflight-brake";
import type { TourStop } from "@/lib/nightflight-tour";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

interface NightFlightTourProps {
  stops: TourStop[];
  /** The stop on screen, or null when the tour is not running. */
  index: number | null;
  onStart: () => void;
  onGo: (index: number) => void;
  onExit: () => void;
  /** The lap and braking point for the stop on screen, for the brake challenge. */
  lap: { driverCode: string; lapNumber: number } | null;
  brakePoint: BrakingPoint | null;
  onReplay: (point: BrakingPoint) => void;
}

// 44 px tall and wide, so a thumb hits it on a phone
const BUTTON = "min-h-11 min-w-11 rounded-lg border border-white/20 bg-white/10 px-4 font-display text-xs font-bold text-white transition hover:border-white/35 hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer";

/** Start the corner tour from the overview, then step through its stops. The panel sits under the header, since the lap controls fill the bottom on a phone. */
export function NightFlightTour({ stops, index, onStart, onGo, onExit, lap, brakePoint, onReplay }: NightFlightTourProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  if (index == null) {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-28 z-30 flex justify-center px-4 @5xl:top-20">
        <button type="button" onClick={onStart} className={cn("pointer-events-auto", BUTTON)}>
          {t("tour.start", locale)} · {t("tour.count", locale, { n: stops.length })}
        </button>
      </div>
    );
  }

  const stop = stops[index];
  const isLast = index === stops.length - 1;
  const speeds = [
    stop.apexSpeedKph != null ? t("tour.apex", locale, { speed: formatNumber(stop.apexSpeedKph, 0, locale) }) : null,
    stop.entrySpeedKph != null ? t("tour.entry", locale, { speed: formatNumber(stop.entrySpeedKph, 0, locale) }) : null,
    stop.exitSpeedKph != null ? t("tour.exit", locale, { speed: formatNumber(stop.exitSpeedKph, 0, locale) }) : null,
  ].filter((s): s is string => s !== null);

  return (
    <section aria-label={t("tour.label", locale)} className="pointer-events-none absolute inset-x-0 top-28 z-30 flex justify-center px-4 @5xl:top-20">
      <div className="pointer-events-auto max-h-[calc(100dvh-13rem)] w-full max-w-md overflow-y-auto rounded-xl border border-white/15 bg-surface-sunken/95 p-3 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-400">
            {t("tour.label", locale)} · {t("tour.step", locale, { step: index + 1, n: stops.length })}
          </p>
          <button type="button" onClick={onExit} className={cn("-my-1", BUTTON)}>{t("tour.skip", locale)}</button>
        </div>
        <p aria-live="polite" className="mt-1 font-display text-base font-bold text-white">
          {stop.label} · {t(`tour.direction.${stop.direction}`, locale)}
        </p>
        <p className="text-xs text-zinc-300">{t(`tour.reason.${stop.reason}`, locale)}</p>
        {stop.brakingPoint && lap && revealedKey === stop.key && (
          <p className="text-xs text-zinc-300">
            {t("tour.braking", locale, { m: formatNumber(stop.brakingPoint.distanceM, 0, locale), driver: lap.driverCode, lap: lap.lapNumber })}
          </p>
        )}
        <p className="mt-1 text-xs text-zinc-400">
          {speeds.length > 0 ? speeds.join(" · ") : t("tour.noSpeeds", locale)}
        </p>
        <NightFlightBrakeChallenge
          key={stop.key}
          stop={stop}
          lap={lap}
          point={brakePoint}
          onReplay={onReplay}
          onGuessed={() => setRevealedKey(stop.key)}
        />
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={index === 0} onClick={() => onGo(index - 1)} className={cn("flex-1", BUTTON)}>
            {t("tour.prev", locale)}
          </button>
          <button type="button" onClick={() => (isLast ? onExit() : onGo(index + 1))} className={cn("flex-1", BUTTON)}>
            {isLast ? t("tour.done", locale) : t("tour.next", locale)}
          </button>
        </div>
      </div>
    </section>
  );
}
