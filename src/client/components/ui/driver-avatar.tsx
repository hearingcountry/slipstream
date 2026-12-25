import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { MediaWatermark } from "@/components/brand/MediaWatermark";
import { cn } from "@/lib/utils";

function isValidUrl(val: string | null | undefined): val is string {
  if (!val) return false;
  const t = val.trim();
  return t.length > 0 && t.toLowerCase() !== "none" && t.toLowerCase() !== "null";
}

interface DriverAvatarProps {
  year: number;
  code: string;
  name?: string;
  teamColor?: string;
  driverImagePath?: string | null;
  headshotUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  /** Hide the Slipstream signature (used when the avatar is already inside a marked surface). */
  mark?: boolean;
}

/** Source width to request per avatar size: about 2x the CSS pixels for sharp high-DPI screens. */
const SOURCE_WIDTH: Record<NonNullable<DriverAvatarProps["size"]>, number> = {
  xs: 48,
  sm: 64,
  md: 96,
  lg: 128,
  xl: 192,
};

const SIZE_CLASSES: Record<NonNullable<DriverAvatarProps["size"]>, string> = {
  // Initials scale with the badge, so the smallest chip keeps a readable
  // glyph without overflowing its circle.
  xs: "h-5 w-5 text-[7px]",
  sm: "h-6 w-6 text-[8px]",
  md: "h-8 w-8 text-xs",
  lg: "h-11 w-11 text-xs",
  xl: "h-16 w-16 text-sm",
};

/** The signature is only legible once the chip is big enough to carry it. */
const PIXEL_SIZE: Record<NonNullable<DriverAvatarProps["size"]>, number> = {
  xs: 20,
  sm: 24,
  md: 32,
  lg: 44,
  xl: 64,
};

const MARK_SIZE: Record<NonNullable<DriverAvatarProps["size"]>, "xs" | "sm" | "md" | null> = {
  xs: null,
  sm: null,
  md: "xs",
  lg: "sm",
  xl: "md",
};

export function DriverAvatar({
  year,
  code,
  name,
  teamColor = "#71717a",
  driverImagePath,
  headshotUrl,
  size = "sm",
  className,
  mark = true,
}: DriverAvatarProps) {
  const [srcIdx, setSrcIdx] = useState(0);

  // Reset image fallback index when props change on unkeyed/sorted rows
  useEffect(() => {
    setSrcIdx(0);
  }, [year, code, driverImagePath, headshotUrl]);

  const candidates: string[] = [];
  if (isValidUrl(driverImagePath)) {
    const headshotPath = driverImagePath
      .replace(/^images\/drivers\//i, "images/headshots/")
      .replace(/\.webp$/i, ".png");
    if (headshotPath !== driverImagePath) {
      candidates.push(api.getTiAssetUrl(year, headshotPath, SOURCE_WIDTH[size]));
    }
    candidates.push(api.getTiAssetUrl(year, driverImagePath, SOURCE_WIDTH[size]));
  }
  if (isValidUrl(headshotUrl)) {
    candidates.push(headshotUrl);
  }

  const activeSrc = srcIdx < candidates.length ? candidates[srcIdx] : null;
  const initials = (code || name?.slice(0, 3) || "?").toUpperCase().slice(0, 3);
  const markSize = mark ? MARK_SIZE[size] : null;

  // role=img is needed: screen readers ignore aria-label on a plain span.
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-raised font-mono font-bold tracking-tight text-zinc-200 select-none",
        SIZE_CLASSES[size],
        className,
      )}
      style={{
        boxShadow: `0 0 0 1.5px ${teamColor}88`,
      }}
      title={name ?? code}
      role={name ? "img" : undefined}
      aria-label={name || undefined}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={name ?? code}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          width={PIXEL_SIZE[size]}
          height={PIXEL_SIZE[size]}
          onError={() => setSrcIdx((i) => i + 1)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <span style={{ color: teamColor }}>{initials}</span>
      )}
      {markSize && <MediaWatermark size={markSize} className="right-0.5 bottom-0.5" />}
    </span>
  );
}

interface TeamCarRenderProps {
  year: number;
  teamName: string;
  carImagePath?: string | null;
  className?: string;
  /** Hide the Slipstream signature (used inside an already marked surface). */
  mark?: boolean;
  /** Source width to request: about 2x the CSS pixels. */
  width?: number;
}

export function TeamCarRender({
  year,
  teamName,
  carImagePath,
  className,
  mark = true,
  width = 480,
}: TeamCarRenderProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [year, carImagePath]);

  if (failed || !isValidUrl(carImagePath)) return null;

  return (
    <span className="relative inline-block">
      <img
        src={api.getTiAssetUrl(year, carImagePath, width)}
        alt={`${teamName} ${year} car`}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn("h-auto w-full object-contain select-none pointer-events-none", className)}
      />
      {mark && <MediaWatermark size="sm" className="right-1 bottom-1" />}
    </span>
  );
}
