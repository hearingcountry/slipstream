import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { watermarkImageElement } from "@/lib/watermark";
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
}

const SIZE_CLASSES: Record<NonNullable<DriverAvatarProps["size"]>, string> = {
  // Initials scale with the badge, so the smallest chip keeps a readable
  // glyph without overflowing its circle.
  xs: "h-5 w-5 text-[7px]",
  sm: "h-6 w-6 text-[8px]",
  md: "h-8 w-8 text-[10px]",
  lg: "h-11 w-11 text-xs",
  xl: "h-16 w-16 text-sm",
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
}: DriverAvatarProps) {
  const [srcIdx, setSrcIdx] = useState(0);
  const [watermarked, setWatermarked] = useState<string | null>(null);

  // Reset image fallback index when props change on unkeyed/sorted rows
  useEffect(() => {
    setSrcIdx(0);
    setWatermarked(null);
  }, [year, code, driverImagePath, headshotUrl]);

  const candidates: string[] = [];
  if (isValidUrl(driverImagePath)) {
    const headshotPath = driverImagePath
      .replace(/^images\/drivers\//i, "images/headshots/")
      .replace(/\.webp$/i, ".png");
    if (headshotPath !== driverImagePath) {
      candidates.push(api.getTiAssetUrl(year, headshotPath));
    }
    candidates.push(api.getTiAssetUrl(year, driverImagePath));
  }
  if (isValidUrl(headshotUrl)) {
    candidates.push(headshotUrl);
  }

  const activeSrc = srcIdx < candidates.length ? candidates[srcIdx] : null;
  const initials = (code || name?.slice(0, 3) || "?").toUpperCase().slice(0, 3);

  // Headshots carry a discreet Slipstream signature so a shared portrait
  // still identifies its source. Falls back to the raw asset on failure.
  const handleLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const stamped = watermarkImageElement(img);
    if (stamped) setWatermarked(stamped);
  };

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#151822] font-mono font-bold tracking-tight text-zinc-200 select-none",
        SIZE_CLASSES[size],
        className,
      )}
      style={{
        boxShadow: `0 0 0 1.5px ${teamColor}88`,
      }}
      title={name ?? code}
    >
      {activeSrc ? (
        <img
          src={watermarked ?? activeSrc}
          alt={name ?? code}
          loading="lazy"
          decoding="async"
          onLoad={handleLoad}
          onError={() => {
            setWatermarked(null);
            setSrcIdx((i) => i + 1);
          }}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <span style={{ color: teamColor }}>{initials}</span>
      )}
    </span>
  );
}

interface TeamCarRenderProps {
  year: number;
  teamName: string;
  carImagePath?: string | null;
  className?: string;
}

export function TeamCarRender({ year, teamName, carImagePath, className }: TeamCarRenderProps) {
  const [failed, setFailed] = useState(false);
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailed(false);
    setSrc(null);
  }, [year, carImagePath]);

  if (failed || !isValidUrl(carImagePath)) return null;

  // Watermark the livery so a screenshot of the dashboard still credits
  // Slipstream. Falls back to the raw asset when the image cannot be read.
  const handleLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const stamped = watermarkImageElement(img);
    if (stamped) setSrc(stamped);
  };

  return (
    <img
      src={src ?? api.getTiAssetUrl(year, carImagePath)}
      alt={`${teamName} ${year} car`}
      loading="lazy"
      decoding="async"
      onLoad={handleLoad}
      onError={() => setFailed(true)}
      className={cn("h-auto w-full object-contain select-none pointer-events-none", className)}
    />
  );
}
