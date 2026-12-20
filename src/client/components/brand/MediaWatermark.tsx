import { cn } from "@/lib/utils";
import { SlipstreamMark } from "@/components/brand/SlipstreamMark";

/**
 * A discreet Slipstream signature laid over a media surface.
 *
 * Used for images that live in the page (driver portraits, car liveries).
 * Drawing the mark with the DOM instead of a canvas keeps the media on its
 * original URL - no re-encoding, no extra bytes in the document, and the
 * original asset stays cacheable.
 */
export function MediaWatermark({
  className,
  size = "sm",
}: {
  className?: string;
  size?: "xs" | "sm" | "md";
}) {
  const box = {
    xs: "size-2.5",
    sm: "size-3.5",
    md: "size-5",
  }[size];

  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute z-10 flex items-center justify-center rounded-sm bg-black/45 text-white/85 backdrop-blur-[1px]",
        box,
        className,
      )}
    >
      <SlipstreamMark className="size-[78%]" title="" />
    </span>
  );
}
