import type { CreditedPhoto } from "@/lib/photos";

export function PhotoCredit({ photo }: { photo: CreditedPhoto }) {
  return (
    <p className="text-[11px] text-zinc-400">
      Photo: <a href={photo.source} target="_blank" rel="noreferrer" className="underline">{photo.author}, {photo.license}</a>, cropped
    </p>
  );
}
