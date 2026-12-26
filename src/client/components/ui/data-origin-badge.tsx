import { Popover } from "@base-ui/react/popover";
import { badgeVariants, type BadgeProps } from "@/components/ui/badge";
import { t, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** One set of labels for where a number or record comes from. The text is the accessible name; colour is only a hint. */
export type DataOrigin = "official" | "calculated" | "estimated" | "simulated" | "reconstructed" | "unavailable" | "unknown";

const DATA_ORIGIN_VARIANT: Record<DataOrigin, { variant: NonNullable<BadgeProps["variant"]> }> = {
  official: { variant: "success" },
  calculated: { variant: "default" },
  estimated: { variant: "warning" },
  simulated: { variant: "default" },
  reconstructed: { variant: "outline" },
  unavailable: { variant: "outline" },
  unknown: { variant: "outline" },
};

/** Availability flag to origin: true is published, false has no record, null means the check failed. */
export function originOf(available: boolean | null | undefined): DataOrigin {
  if (available === true) return "official";
  if (available === false) return "unavailable";
  return "unknown";
}

/** The label is a button: tap, Enter or Space opens what it means, Escape closes it. A `title` alone never shows on touch. */
export function DataOriginBadge({ origin, className }: { origin: DataOrigin; className?: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  const { variant } = DATA_ORIGIN_VARIANT[origin];
  return (
    <Popover.Root>
      <Popover.Trigger
        data-slot="badge"
        className={cn(
          badgeVariants({ variant }),
          "data-touch-target min-h-6 cursor-help focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
          className,
        )}
      >
        {t(`origin.${origin}` as MessageKey, locale)}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} collisionPadding={8} className="z-50">
          <Popover.Popup className="max-w-[min(280px,calc(100vw-16px))] rounded-md border border-white/12 bg-surface-raised px-2.5 py-2 text-xs leading-snug text-zinc-200 shadow-xl">
            {t(`origin.${origin}.desc` as MessageKey, locale)}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
