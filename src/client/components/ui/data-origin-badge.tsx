import { Badge, type BadgeProps } from "@/components/ui/badge";
import { t, type MessageKey } from "@/lib/i18n";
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

export function DataOriginBadge({ origin, className }: { origin: DataOrigin; className?: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  const { variant } = DATA_ORIGIN_VARIANT[origin];
  return (
    <Badge variant={variant} title={t(`origin.${origin}.desc` as MessageKey, locale)} className={className}>
      {t(`origin.${origin}` as MessageKey, locale)}
    </Badge>
  );
}
