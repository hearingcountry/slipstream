import { Check } from "@/components/ui/icons";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** Follow or stop following this driver. One followed driver at a time, saved on this device only. */
export function FollowDriverButton({ driverId }: { driverId: string }) {
  const followed = useSlipstreamStore((s) => s.followedDriverId === driverId);
  const setFollowedDriverId = useSlipstreamStore((s) => s.setFollowedDriverId);
  const locale = useSlipstreamStore((s) => s.language);

  return (
    <button
      type="button"
      aria-pressed={followed}
      title={followed ? t("follow.stop", locale) : undefined}
      onClick={() => setFollowedDriverId(followed ? null : driverId)}
      className={cn(
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:min-h-9",
        followed
          ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200 hover:border-emerald-400/60"
          : "border-white/15 bg-surface-raised text-zinc-100 hover:border-white/30 hover:text-white",
      )}
    >
      {followed && <Check aria-hidden="true" className="h-4 w-4" />}
      {followed ? t("follow.following", locale) : t("follow.follow", locale)}
    </button>
  );
}
