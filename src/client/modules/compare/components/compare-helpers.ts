import type { DriverSeasonProfile, SharedCircuitDuel } from "@shared/types";
import { getConstructorColor } from "@shared/f1-constants";
import { DEFAULT_LOCALE, intlLocale, t, type Locale, type MessageKey } from "@/lib/i18n";
import { localizeCountry } from "@/lib/country-name";
import { localizeTimeText } from "@/lib/utils";

export interface CompareSelection {
  driverA: string;
  yearA: number;
  driverB: string;
  yearB: number;
}

export const DEFAULT_COMPARE_SELECTION: CompareSelection = {
  driverA: "max-verstappen",
  yearA: 2025,
  driverB: "max-verstappen",
  yearB: 2026,
};

export interface FeaturedEraDuel {
  id: string;
  label: string;
  subtitleKey: MessageKey;
  driverA: string;
  codeA: string;
  yearA: number;
  driverB: string;
  codeB: string;
  yearB: number;
}

export const FEATURED_ERA_DUELS: readonly FeaturedEraDuel[] = [
  {
    id: "ver-25-26",
    label: "VER '25 vs VER '26",
    subtitleKey: "cmp.preset.ver-25-26",
    driverA: "max-verstappen",
    codeA: "VER",
    yearA: 2025,
    driverB: "max-verstappen",
    codeB: "VER",
    yearB: 2026,
  },
  {
    id: "nor-25-ant-26",
    label: "NOR '25 vs ANT '26",
    subtitleKey: "cmp.preset.nor-25-ant-26",
    driverA: "lando-norris",
    codeA: "NOR",
    yearA: 2025,
    driverB: "kimi-antonelli",
    codeB: "ANT",
    yearB: 2026,
  },
  {
    id: "ver-21-26",
    label: "VER '21 vs VER '26",
    subtitleKey: "cmp.preset.ver-21-26",
    driverA: "max-verstappen",
    codeA: "VER",
    yearA: 2021,
    driverB: "max-verstappen",
    codeB: "VER",
    yearB: 2026,
  },
  {
    id: "ham-21-26",
    label: "HAM '21 vs HAM '26",
    subtitleKey: "cmp.preset.ham-21-26",
    driverA: "lewis-hamilton",
    codeA: "HAM",
    yearA: 2021,
    driverB: "lewis-hamilton",
    codeB: "HAM",
    yearB: 2026,
  },
  {
    id: "lec-24-26",
    label: "LEC '24 vs LEC '26",
    subtitleKey: "cmp.preset.lec-24-26",
    driverA: "charles-leclerc",
    codeA: "LEC",
    yearA: 2024,
    driverB: "charles-leclerc",
    codeB: "LEC",
    yearB: 2026,
  },
] as const;

export const CONTRAST_AMBER = "#FACC15";
export const CONTRAST_CYAN = "#38BDF8";

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return null;
}

function colorDistance(hexA: string, hexB: string): number {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return 999;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  // Perceptual weighted Euclidean distance
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114);
}

export interface DuelColorResolution {
  colorA: string;
  colorB: string;
  rawTeamColorB: string;
  isContrastOverride: boolean;
}

/**
 * Resolves Side A and Side B pit-wall accent colors.
 * Automatically assigns high-visibility contrasting amber (#FACC15) to Side B
 * when comparing the same driver or constructor across years, or when team colors collide.
 */
export function resolveDuelColors(
  driverA: Pick<DriverSeasonProfile, "driverId" | "constructorId" | "teamColor">,
  driverB: Pick<DriverSeasonProfile, "driverId" | "constructorId" | "teamColor">,
): DuelColorResolution {
  const colorA = getConstructorColor(driverA.constructorId, driverA.teamColor);
  const rawTeamColorB = getConstructorColor(driverB.constructorId, driverB.teamColor);

  const sameDriver = driverA.driverId === driverB.driverId;
  const sameTeam = driverA.constructorId === driverB.constructorId;
  const visuallyClose = colorDistance(colorA, rawTeamColorB) < 62;

  if (sameDriver || sameTeam || visuallyClose) {
    const useCyan = colorDistance(colorA, CONTRAST_AMBER) < 72;
    return {
      colorA,
      colorB: useCyan ? CONTRAST_CYAN : CONTRAST_AMBER,
      rawTeamColorB,
      isContrastOverride: true,
    };
  }

  return {
    colorA,
    colorB: rawTeamColorB,
    rawTeamColorB,
    isContrastOverride: false,
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(113, 113, 122, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getEraLabel(year: number, locale: Locale = DEFAULT_LOCALE): string {
  if (year >= 2026) return "Active-Aero '26";
  if (year >= 2022) return "Ground-Effect";
  if (year >= 2014) return "Turbo-Hybrid";
  return t("cmp.era.decade", locale, { decade: Math.floor(year / 10) * 10 });
}

/** "1950–1958", or one year. Tells two drivers with the same surname apart. */
export function formatSeasonSpan(seasons: readonly number[]): string {
  const from = Math.min(...seasons);
  const to = Math.max(...seasons);
  return from === to ? String(from) : `${from}–${to}`;
}

export function formatShortYear(year: number): string {
  return `'${String(year).slice(-2)}`;
}

export function formatDriverYearTag(driverCode: string, year: number): string {
  return `${driverCode} ${formatShortYear(year)}`;
}

export function formatDeltaMs(deltaMs: number | null | undefined, digits = 3, locale: Locale = DEFAULT_LOCALE): string {
  if (deltaMs == null || !Number.isFinite(deltaMs)) return "—";
  const sec = deltaMs / 1000;
  if (Math.abs(sec) < 0.0005) return localizeTimeText(`0.${"0".repeat(digits)}s`, locale);
  const sign = sec > 0 ? "+" : "-";
  return localizeTimeText(`${sign}${Math.abs(sec).toFixed(digits)}s`, locale);
}

/** A quali gap beyond this between two seasons points to a different layout or conditions, not pace. */
export const QUALI_DELTA_OUTLIER_MS = 10_000;

export function isQualiDeltaOutlier(deltaMs: number | null | undefined): boolean {
  return deltaMs != null && Number.isFinite(deltaMs) && Math.abs(deltaMs) > QUALI_DELTA_OUTLIER_MS;
}

/** Median of all valid quali deltas; best and biggest gap skip outlier rows. */
export function summarizeQualiDeltas(circuits: SharedCircuitDuel[]) {
  const valid = circuits.filter((c) => c.qualiDeltaMs != null && Number.isFinite(c.qualiDeltaMs));
  const sorted = valid.map((c) => c.qualiDeltaMs as number).sort((a, b) => a - b);
  const medianMs = sorted.length ? (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2 : null;
  const plausible = valid.filter((c) => !isQualiDeltaOutlier(c.qualiDeltaMs));
  const byDelta = [...plausible].sort((a, b) => (a.qualiDeltaMs as number) - (b.qualiDeltaMs as number));
  return {
    validCount: valid.length,
    plausibleCount: plausible.length,
    medianMs,
    best: byDelta[0] ?? null,
    biggest: byDelta[byDelta.length - 1] ?? null,
  };
}

/** Points with at most two decimals ("12.5" in English, "12,5" in Indonesian). */
export function formatPointsValue(points: number | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (points == null || !Number.isFinite(points)) return "0";
  return localizeTimeText(String(Math.round(points * 100) / 100), locale);
}

export function formatShortGpLabel(shortName: string): string {
  return shortName.replace(/\s+Grand\s+Prix$/i, " GP");
}

const COUNTRY_OVERRIDES: Record<string, string> = {
  "united-kingdom": "United Kingdom",
  "united-states-of-america": "United States",
  "united-states": "United States",
  "new-zealand": "New Zealand",
  "south-africa": "South Africa",
  "saudi-arabia": "Saudi Arabia",
  "united-arab-emirates": "UAE",
};

export function formatCountryName(countryId: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string | null {
  if (!countryId) return null;
  const key = countryId.trim().toLowerCase();
  if (!key) return null;
  if (COUNTRY_OVERRIDES[key]) return localizeCountry(COUNTRY_OVERRIDES[key], locale);
  return localizeCountry(
    key
      .split("-")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" "),
    locale,
  );
}

export function formatDateOfBirth(iso: string | null | undefined, locale: Locale = DEFAULT_LOCALE): {
  formatted: string;
  age: number | null;
} | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return { formatted: iso, age: null };
  const formatted = d.toLocaleDateString(intlLocale(locale), {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - d.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < d.getUTCDate())) {
    age -= 1;
  }
  return { formatted, age: age >= 0 && age < 120 ? age : null };
}

/**
 * Builds the 1-click cross-season unified telemetry overlay URL linking straight into
 * TelemetryLabPage + 2D Track Dominance Map.
 */
export function buildTelemetryOverlayUrl(
  duel: Pick<SharedCircuitDuel, "roundA" | "roundB" | "tiSessionsB">,
  driverA: Pick<DriverSeasonProfile, "seasonYear" | "driverCode">,
  driverB: Pick<DriverSeasonProfile, "seasonYear" | "driverCode">,
): string {
  const session =
    duel.tiSessionsB.length === 0 || duel.tiSessionsB.includes("Qualifying")
      ? "Qualifying"
      : duel.tiSessionsB.includes("Race")
        ? "Race"
        : (duel.tiSessionsB[0] ?? "Qualifying");

  const codeA = driverA.driverCode.toUpperCase();
  const codeB = driverB.driverCode.toUpperCase();
  return `/${driverB.seasonYear}/race/${duel.roundB}/telemetry?session=${encodeURIComponent(session)}&drivers=${encodeURIComponent(codeB)}&compare=${driverA.seasonYear}:${duel.roundA}:${codeA}`;
}
