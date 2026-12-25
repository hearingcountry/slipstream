import { Badge, type BadgeProps } from "@/components/ui/badge";

/** One set of labels for where a number or record comes from. The text is the accessible name; colour is only a hint. */
export type DataOrigin = "official" | "calculated" | "estimated" | "simulated" | "reconstructed" | "unavailable" | "unknown";

export const DATA_ORIGIN_LABELS: Record<DataOrigin, { label: string; description: string; variant: NonNullable<BadgeProps["variant"]> }> = {
  official: { label: "Official", description: "Published by F1DB, the FIA, TracingInsights or DHL", variant: "success" },
  calculated: { label: "Calculated", description: "Worked out by Slipstream from official records", variant: "default" },
  estimated: { label: "Estimated", description: "Approximate: the source does not give the exact value", variant: "warning" },
  simulated: { label: "Simulated", description: "A what-if model, not something that happened", variant: "default" },
  reconstructed: { label: "Reconstructed", description: "Rebuilt from partial data, not measured directly", variant: "outline" },
  unavailable: { label: "Unavailable", description: "No record for this season, session or race", variant: "outline" },
  unknown: { label: "Unknown", description: "Coverage could not be checked", variant: "outline" },
};

/** Availability flag to origin: true is published, false has no record, null means the check failed. */
export function originOf(available: boolean | null | undefined): DataOrigin {
  if (available === true) return "official";
  if (available === false) return "unavailable";
  return "unknown";
}

export function DataOriginBadge({ origin, className }: { origin: DataOrigin; className?: string }) {
  const { label, description, variant } = DATA_ORIGIN_LABELS[origin];
  return (
    <Badge variant={variant} title={description} className={className}>
      {label}
    </Badge>
  );
}
