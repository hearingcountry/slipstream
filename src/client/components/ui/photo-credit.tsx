import type { CreditedPhoto } from "@/lib/photos";
import { cn } from "@/lib/utils";

export function PhotoCredit({ photo, className }: { photo: CreditedPhoto; className?: string }) {
  return (
    <p className={cn("text-xs text-zinc-400", className)}>
      Photo: <a href={photo.source} target="_blank" rel="noreferrer" className="underline">{photo.author}, {photo.license}</a>, cropped
    </p>
  );
}
