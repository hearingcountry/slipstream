import type { ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { t } from "@/lib/i18n";
import { lookupGlossary } from "@/lib/telemetry-glossary";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/**
 * A race word that opens its definition on tap, Enter or Space; Escape closes it.
 * The trigger is a native button, so touch and keyboard work without extra handlers.
 * Unknown terms render as plain text.
 */
export function GlossaryTerm({ term, children, className }: { term: string; children?: ReactNode; className?: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  const meaning = lookupGlossary(term, locale);
  if (!meaning) return <>{children ?? term}</>;
  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(
          "inline-flex min-h-11 cursor-help items-center rounded-sm underline decoration-dotted decoration-zinc-500 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
          className,
        )}
      >
        {children ?? term}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} collisionPadding={8} className="z-50">
          <Popover.Popup className="max-w-[min(280px,calc(100vw-16px))] rounded-md border border-white/12 bg-surface-raised px-2.5 py-2 text-xs leading-snug text-zinc-200 shadow-xl">
            <span className="block font-semibold text-white">{term}</span>
            {meaning}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * Indonesian keeps these F1 loanwords in English (Lap, Grid, Pit, VSC, DNF, Safety Car; see DEC-006).
 * This row gives each one a tap with an Indonesian explanation, once per page. English readers get nothing.
 */
export function LoanwordTerms({ terms, className }: { terms: readonly string[]; className?: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  if (locale !== "id") return null;
  return (
    <p className={cn("mt-2 flex flex-wrap items-center gap-x-3 text-xs text-zinc-400", className)}>
      <span>{t("terms.label", locale)}</span>
      {terms.map((term) => (
        <GlossaryTerm key={term} term={term} className="text-zinc-300" />
      ))}
    </p>
  );
}
