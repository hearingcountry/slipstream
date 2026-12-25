import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { CreditedPhoto } from "@/lib/photos";
import { cn } from "@/lib/utils";

export function PhotoCredit({ photo, recent, className }: { photo: CreditedPhoto; /** The page shows an older season than the photo. */ recent?: boolean; className?: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  return (
    <p className={cn("text-xs text-zinc-400", className)}>
      {t("photo.credit", locale)} <a href={photo.source} target="_blank" rel="noreferrer" className="underline">{photo.author}, {photo.license}</a>{t("photo.cropped", locale)}{recent && t("photo.recent", locale)}
    </p>
  );
}
