import { SlipstreamMark } from "@/components/brand/SlipstreamMark";

/**
 * Inline SVG favicon so the mark is served from the app's own origin with no
 * extra request and no external dependency.
 */
export function SlipstreamFavicon() {
  return (
    <>
      <link
        rel="icon"
        type="image/svg+xml"
        href={
          "data:image/svg+xml," +
          encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#C5161C"/><g transform="translate(32 32) scale(0.78) translate(-32 -32)"><path d="M7 15 C21 17 31 22 41 30.5" stroke="#fff" stroke-width="6.5" stroke-linecap="round" opacity=".5"/><path d="M7 32 H41" stroke="#fff" stroke-width="7.5" stroke-linecap="round"/><path d="M7 49 C21 47 31 42 41 33.5" stroke="#fff" stroke-width="6.5" stroke-linecap="round" opacity=".5"/><path fill="#fff" d="M39 18 L60 32 L39 46 L39 37.5 L50.5 32 L39 26.5 Z"/></g></svg>`,
          )
        }
      />
      <meta name="theme-color" content="#101011" />
      <meta name="apple-mobile-web-app-title" content="Slipstream" />
    </>
  );
}

/** Compact mark used in the footer. */
export function FooterMark({ className }: { className?: string }) {
  return <SlipstreamMark className={className} title="Slipstream" />;
}
