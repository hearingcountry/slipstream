import type { ReactNode } from "react";
import { t } from "@/lib/i18n";
import { useRoundReveal } from "@/store/useRoundReveal";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** Reveal button, the same everywhere. */
export function RevealButton({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative min-h-11 rounded-md px-1 font-semibold text-white underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:min-h-0 ${className}`}
    >
      {t("race.reveal", locale)}
    </button>
  );
}

/**
 * Shows its children once the round is revealed (or spoiler-free is off); until then a placeholder with a Reveal button.
 * Use it for parts that carry a round's result and are too big to mask line by line.
 */
export function RevealGate({ year, round, children }: { year: number; round: number | null; children: ReactNode }) {
  const locale = useSlipstreamStore((s) => s.language);
  const { visible, reveal } = useRoundReveal(year, round ?? 0);
  if (round == null || visible) return children;
  return (
    <div role="status" className="flex min-h-11 flex-wrap items-center gap-x-2 rounded-xl border border-border bg-card p-4 text-sm text-zinc-300">
      <span>{t("spoiler.gate", locale, { round })}</span>
      <RevealButton onClick={reveal} />
    </div>
  );
}
