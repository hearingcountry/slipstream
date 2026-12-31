import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { formatNumber, t } from "@/lib/i18n";
import { BRAKE_WINDOW_M, scoreBrakeGuess, type BrakingPoint } from "@/lib/nightflight-brake";
import type { TourStop } from "@/lib/nightflight-tour";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

interface BrakeChallengeProps {
  stop: TourStop;
  /** The lap the braking point comes from; null when no driver lap is loaded. */
  lap: { driverCode: string; lapNumber: number } | null;
  /** Null when the lap cannot say where this corner's braking starts. */
  point: BrakingPoint | null;
  onReplay: (point: BrakingPoint) => void;
  onGuessed?: () => void;
}

const BUTTON = "min-h-11 min-w-11 rounded-lg border border-white/20 bg-white/10 px-4 font-display text-xs font-bold text-white transition motion-reduce:transition-none hover:border-white/35 hover:bg-white/15 cursor-pointer";
const STEP_M = 10;
/** Position on the strip: apex at the right, 300 m before it at the left. */
const leftPct = (metres: number) => `${(1 - metres / BRAKE_WINDOW_M) * 100}%`;

/** Tap a strip to guess where the brake goes on, then see the distance to the lap's real braking point and replay it. Opt-in, one corner at a time. */
export function NightFlightBrakeChallenge({ stop, lap, point, onReplay, onGuessed }: BrakeChallengeProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const [open, setOpen] = useState(false);
  const [guess, setGuess] = useState<number | null>(null);
  const [draft, setDraft] = useState(BRAKE_WINDOW_M / 2);

  const toggle = (
    <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setGuess(null); }} className={cn("w-full", BUTTON)}>
      {t("brake.start", locale)}
    </button>
  );
  if (!open) return <div className="mt-3">{toggle}</div>;

  // Skip, not zero: with no lap or no brake data there is nothing to compare with
  if (!lap || !point) {
    return (
      <div className="mt-3">
        {toggle}
        <p role="status" className="mt-2 text-xs text-zinc-400">{t(lap ? "brake.noData" : "brake.noLap", locale)}</p>
      </div>
    );
  }

  const m = (v: number) => formatNumber(v, 0, locale);
  const result = guess != null ? scoreBrakeGuess(guess, point.distanceM) : null;
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    if (guess != null) return;
    const box = e.currentTarget.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setGuess((1 - frac) * BRAKE_WINDOW_M);
    onGuessed?.();
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (guess != null) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setGuess(draft); onGuessed?.(); return; }
    const dir = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (dir === 0) return;
    e.preventDefault();
    setDraft(Math.min(BRAKE_WINDOW_M, Math.max(0, draft + dir * STEP_M)));
  };

  return (
    <div className="mt-3">
      {toggle}
      <p className="mt-2 text-xs text-zinc-300">{t("brake.prompt", locale, { corner: stop.label, m: m(BRAKE_WINDOW_M) })}</p>
      {/* 44 px tall so a thumb hits it; the whole strip is the tap target */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("brake.slider", locale)}
        aria-valuemin={0}
        aria-valuemax={BRAKE_WINDOW_M}
        aria-valuenow={Math.round(guess ?? draft)}
        aria-valuetext={`${m(guess ?? draft)} m`}
        aria-disabled={guess != null}
        onClick={tap}
        onKeyDown={key}
        className="relative mt-2 h-11 cursor-pointer touch-manipulation rounded-lg border border-white/20 bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        <span className="absolute inset-y-0 right-0 w-0.5 bg-white/60" />
        {guess == null && <span className="absolute inset-y-1 w-0.5 -translate-x-1/2 bg-white/40" style={{ left: leftPct(draft) }} />}
        {guess != null && <span className="absolute inset-y-0 w-1 -translate-x-1/2 rounded bg-white" style={{ left: leftPct(guess) }} />}
        {result && <span className="absolute inset-y-0 w-1 -translate-x-1/2 rounded bg-[#e10600]" style={{ left: leftPct(point.distanceM) }} />}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-zinc-400">
        <span>{m(BRAKE_WINDOW_M)} m</span>
        <span>{t("brake.apex", locale)}</span>
      </div>
      {result && guess != null && (
        <div role="status" className="mt-2 space-y-1 text-xs">
          <p className="font-bold text-white">{t(`brake.${result.verdict}`, locale, { m: m(result.diffM) })}</p>
          <p className="text-zinc-300">
            {t("brake.you", locale)} {m(guess)} m · {t("brake.real", locale)} {m(point.distanceM)} m
          </p>
          <p className="flex flex-wrap items-center gap-2 text-zinc-400">
            {t("brake.actual", locale, { driver: lap.driverCode, lap: lap.lapNumber, m: m(point.distanceM), speed: m(point.speedKph) })}
            <DataOriginBadge origin="estimated" />
          </p>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={() => onReplay(point)} className={cn("flex-1", BUTTON)}>{t("brake.replay", locale)}</button>
            <button type="button" onClick={() => setGuess(null)} className={cn("flex-1", BUTTON)}>{t("brake.retry", locale)}</button>
          </div>
        </div>
      )}
    </div>
  );
}
