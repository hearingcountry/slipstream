// Canonical Motorsport Visual Palette (2018-2026 Grids + Pirelli Compounds + Track Status)

export const CONSTRUCTOR_COLORS: Record<string, string> = {
  // 2026 Grid
  mercedes: "#00D7B6",
  ferrari: "#ED1131",
  mclaren: "#F47600",
  "red-bull": "#3671C6",
  "aston-martin": "#229971",
  alpine: "#00A1E8",
  williams: "#1868DB",
  "racing-bulls": "#6692FF",
  rb: "#6692FF",
  haas: "#B6BABD",
  audi: "#FF2D4B",
  cadillac: "#D4AF37",
  // 2018-2025 Historical Constructors
  "kick-sauber": "#52E252",
  sauber: "#52E252",
  "alfa-romeo": "#C92D4B",
  alphatauri: "#5E8FAA",
  "toro-rosso": "#469BFF",
  renault: "#FFF500",
  "racing-point": "#F596C8",
  "force-india": "#F596C8",
};

export const COMPOUND_COLORS: Record<string, { bg: string; text: string; border: string; short: string }> = {
  // Soft uses a deeper red so the white glyph clears WCAG AA (4.6:1); the
  // canonical Pirelli red stays as the border and chart series colour.
  SOFT: { bg: "#C81E1E", text: "#FFFFFF", border: "#F87171", short: "S" },
  MEDIUM: { bg: "#EAB308", text: "#09090B", border: "#FACC15", short: "M" },
  HARD: { bg: "#F4F4F5", text: "#09090B", border: "#D4D4D8", short: "H" },
  INTERMEDIATE: { bg: "#15803D", text: "#FFFFFF", border: "#4ADE80", short: "I" },
  WET: { bg: "#1D4ED8", text: "#FFFFFF", border: "#60A5FA", short: "W" },
  UNKNOWN: { bg: "#4B4B54", text: "#F4F4F5", border: "#71717A", short: "?" },
};

export const MINI_SECTOR_COLORS: Record<string, { color: string; label: string }> = {
  "3": { color: "#A855F7", label: "Session Best" },
  "1": { color: "#22C55E", label: "Personal Best" },
  "0": { color: "#EAB308", label: "Slower" },
  "5": { color: "#38BDF8", label: "Pit Lane" },
  "7": { color: "#27272A", label: "N/A" },
};

export const TRACK_STATUS_MAP: Record<string, { label: string; color: string; bg: string }> = {
  "1": { label: "All Clear", color: "#22C55E", bg: "rgba(34,197,94,0.08)" },
  "2": { label: "Yellow Flag", color: "#EAB308", bg: "rgba(234,179,8,0.16)" },
  "4": { label: "Safety Car", color: "#F97316", bg: "rgba(249,115,22,0.22)" },
  "5": { label: "Red Flag", color: "#EF4444", bg: "rgba(239,68,68,0.25)" },
  "6": { label: "VSC Deployed", color: "#F59E0B", bg: "rgba(245,158,11,0.18)" },
  "7": { label: "VSC Ending", color: "#FBBF24", bg: "rgba(251,191,36,0.12)" },
};

export const SESSION_ORDER = [
  "Practice 1",
  "Practice 2",
  "Practice 3",
  "Sprint Shootout",
  "Sprint Qualifying",
  "Sprint",
  "Qualifying",
  "Race",
] as const;

export const SESSION_SHORT_LABELS: Record<string, string> = {
  "Practice 1": "FP1",
  "Practice 2": "FP2",
  "Practice 3": "FP3",
  "Sprint Shootout": "SQ",
  "Sprint Qualifying": "SQ",
  Sprint: "SPR",
  Qualifying: "QUALI",
  Race: "RACE",
};

export const POWER_UNIT_COLORS: Record<string, string> = {
  mercedes: "#00D7B6",
  ferrari: "#ED1131",
  "honda-rbpt": "#3671C6",
  "red-bull-ford": "#3671C6",
  "red-bull-powertrains": "#3671C6",
  rbpt: "#3671C6",
  honda: "#E40521",
  audi: "#F59E0B",
  renault: "#00A1E8",
};

export function normalizeHexColor(hex: string | null | undefined, fallback = "#71717a"): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  if (!trimmed || trimmed.toLowerCase() === "none") return fallback;
  return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

export function getConstructorColor(constructorId: string | null | undefined, explicitHex?: string | null): string {
  if (explicitHex && explicitHex !== "#71717a" && explicitHex !== "71717a" && explicitHex.toLowerCase() !== "none") {
    return normalizeHexColor(explicitHex);
  }
  if (!constructorId) return "#71717a";
  return CONSTRUCTOR_COLORS[constructorId.toLowerCase()] ?? "#71717a";
}

export function getPowerUnitColor(engineManufacturer: string | null | undefined): string {
  if (!engineManufacturer) return "#71717a";
  const key = engineManufacturer.toLowerCase().replace(/\s+/g, "-");
  for (const [k, color] of Object.entries(POWER_UNIT_COLORS)) {
    if (key.includes(k)) return color;
  }
  return "#94a3b8";
}

/* -------------------------------------------------------------------------- */
/* Text-safe team colors                                                      */
/* -------------------------------------------------------------------------- */

/** Relative luminance of a hex colour (sRGB). */
function hexLuminance(hex: string): number {
  const clean = normalizeHexColor(hex, "#71717a").slice(1);
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function mixHex(hex: string, toward: string, amount: number): string {
  const a = hex.replace("#", "");
  const b = toward.replace("#", "");
  const channels = [0, 2, 4].map((offset) => {
    const ca = parseInt(a.slice(offset, offset + 2), 16);
    const cb = parseInt(b.slice(offset, offset + 2), 16);
    return Math.round(ca + (cb - ca) * amount)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

/**
 * Team colours are authored for liveries, not for 10 px type on a dark
 * dashboard. Mid-tone colours such as Red Bull's #3671C6 only reach 3.6:1
 * against the app background, which fails WCAG AA for body text.
 *
 * This lifts a colour towards white until it clears 4.5:1 while keeping its
 * hue, so a team still reads as "blue" or "red" in a table cell.
 */
export function getTextSafeConstructorColor(
  hex: string | null | undefined,
  background = "#101011",
): string {
  const base = normalizeHexColor(hex, "#71717a");
  const bgLuminance = hexLuminance(background);

  let candidate = base;
  for (let step = 0; step < 12; step++) {
    const l1 = hexLuminance(candidate);
    const l2 = bgLuminance;
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (ratio >= 4.6) return candidate;
    candidate = mixHex(candidate, "#FFFFFF", 0.12);
  }
  return candidate;
}
