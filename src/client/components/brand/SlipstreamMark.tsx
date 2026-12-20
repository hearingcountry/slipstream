import { cn } from "@/lib/utils";

/**
 * Slipstream identity mark — three converging streamlines feeding a solid aero
 * tow device. Drawn inline so it inherits `currentColor` and stays crisp at
 * every size the shell renders it (16 px favicon → 40 px sidebar).
 */
export function SlipstreamMark({
  className,
  title = "Slipstream",
}: {
  className?: string;
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={title}
      className={cn("block", className)}
    >
      <title>{title}</title>
      <path
        d="M7 15 C21 17 31 22 41 30.5"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        d="M7 32 H41"
        stroke="currentColor"
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <path
        d="M7 49 C21 47 31 42 41 33.5"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        fill="currentColor"
        d="M39 18 L60 32 L39 46 L39 37.5 L50.5 32 L39 26.5 Z"
      />
    </svg>
  );
}

/** App tile: the mark reversed out of the Slipstream red app surface. */
export function SlipstreamAppTile({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="Slipstream app icon"
      className={cn("block", className)}
    >
      <title>Slipstream</title>
      <rect width="64" height="64" rx="14" fill="#C5161C" />
      <g transform="translate(32 32) scale(0.78) translate(-32 -32)">
        <path
          d="M7 15 C21 17 31 22 41 30.5"
          stroke="#FFFFFF"
          strokeWidth="6.5"
          strokeLinecap="round"
          opacity="0.5"
        />
        <path
          d="M7 32 H41"
          stroke="#FFFFFF"
          strokeWidth="7.5"
          strokeLinecap="round"
        />
        <path
          d="M7 49 C21 47 31 42 41 33.5"
          stroke="#FFFFFF"
          strokeWidth="6.5"
          strokeLinecap="round"
          opacity="0.5"
        />
        <path
          fill="#FFFFFF"
          d="M39 18 L60 32 L39 46 L39 37.5 L50.5 32 L39 26.5 Z"
        />
      </g>
    </svg>
  );
}
