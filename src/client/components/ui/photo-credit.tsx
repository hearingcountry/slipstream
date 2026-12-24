import type { CreditedPhoto } from "@/lib/photos";
import { cn } from "@/lib/utils";

export function PhotoCredit({ photo, recent, className }: { photo: CreditedPhoto; /** The page shows an older season than the photo. */ recent?: boolean; className?: string }) {
  return (
    <p className={cn("text-xs text-zinc-400", className)}>
      Photo: <a href={photo.source} target="_blank" rel="noreferrer" className="underline">{photo.author}, {photo.license}</a>, cropped{recent && ", taken in recent years"}
    </p>
  );
}
