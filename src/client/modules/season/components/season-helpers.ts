import { DEFAULT_LOCALE, t, type Locale } from "@/lib/i18n";
import type { EntrantInfo, RaceSummary } from "@shared/types";

export { prepareCircuitSvg } from "@/lib/svg-utils";

const GP_SHORT_CODE_MAP: Record<string, string> = {
  australia: "AUS",
  australian: "AUS",
  china: "CHN",
  chinese: "CHN",
  japan: "JPN",
  japanese: "JPN",
  bahrain: "BHR",
  "saudi-arabia": "SAU",
  "saudi-arabian": "SAU",
  miami: "MIA",
  "emilia-romagna": "EMI",
  imola: "EMI",
  monaco: "MON",
  spain: "ESP",
  spanish: "ESP",
  madrid: "MAD",
  barcelona: "ESP",
  canada: "CAN",
  canadian: "CAN",
  austria: "AUT",
  austrian: "AUT",
  "great-britain": "GBR",
  british: "GBR",
  belgium: "BEL",
  belgian: "BEL",
  hungary: "HUN",
  hungarian: "HUN",
  netherlands: "NED",
  dutch: "NED",
  italy: "ITA",
  italian: "ITA",
  azerbaijan: "AZE",
  singapore: "SIN",
  "united-states": "USA",
  "mexico-city": "MEX",
  mexico: "MEX",
  mexican: "MEX",
  "sao-paulo": "BRA",
  brazil: "BRA",
  brazilian: "BRA",
  "las-vegas": "LVG",
  qatar: "QAT",
  "abu-dhabi": "ABU",
  portugal: "POR",
  portuguese: "POR",
  france: "FRA",
  french: "FRA",
  germany: "GER",
  german: "GER",
  turkey: "TUR",
  turkish: "TUR",
  styria: "STY",
  tuscany: "TUS",
  eifel: "EIF",
  sakhir: "SKH",
  russia: "RUS",
  russian: "RUS",
  // Races from before 2018
  argentina: "ARG",
  "caesars-palace": "CPL",
  dallas: "DAL",
  detroit: "DET",
  europe: "EUR",
  india: "IND",
  indianapolis: "500",
  korea: "KOR",
  luxembourg: "LUX",
  malaysia: "MAL",
  morocco: "MAR",
  pacific: "PAC",
  pescara: "PES",
  "san-marino": "SMR",
  "south-africa": "RSA",
  sweden: "SWE",
  switzerland: "SUI",
  "united-states-west": "USW",
};

/**
 * Derives a compact 3-letter broadcast code (e.g. AUS, CHN, JPN, MON) for a Grand Prix round.
 */
export function getRoundShortCode(
  race: Pick<RaceSummary, "grandPrixId" | "shortName" | "slug" | "circuitId">,
): string {
  const gpKey = race.grandPrixId?.toLowerCase().replace(/-grand-prix$/, "").trim() ?? "";
  if (GP_SHORT_CODE_MAP[gpKey]) return GP_SHORT_CODE_MAP[gpKey];

  const slugKey =
    race.slug?.toLowerCase().replace(/^\d+-/, "").replace(/-grand-prix$/, "").trim() ?? "";
  if (GP_SHORT_CODE_MAP[slugKey]) return GP_SHORT_CODE_MAP[slugKey];

  const circuitKey = race.circuitId?.toLowerCase().trim() ?? "";
  if (GP_SHORT_CODE_MAP[circuitKey]) return GP_SHORT_CODE_MAP[circuitKey];

  const cleaned = race.shortName
    .replace(/\s+Grand\s+Prix$/i, "")
    .replace(/[^A-Za-z0-9\s]/g, "")
    .trim();

  const lowerCleaned = cleaned.toLowerCase().replace(/\s+/g, "-");
  if (GP_SHORT_CODE_MAP[lowerCleaned]) return GP_SHORT_CODE_MAP[lowerCleaned];

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1].slice(0, 2)}`.toUpperCase();
  }
  return (cleaned.slice(0, 3) || "GP").toUpperCase();
}

export function formatPoints(points: number | null | undefined): string {
  if (points == null || !Number.isFinite(points)) return "0";
  // 1954 has points like 42.14, from a point shared by seven drivers.
  return String(Math.round(points * 100) / 100);
}

export function formatShortGpName(shortName: string): string {
  return shortName.replace(/\s+Grand\s+Prix$/i, " GP");
}

export function getSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : fullName;
}

/**
 * Produces a concise constructor display label suitable for horizontal Y-axis chart labels
 * without truncating or rotating text.
 */
export function formatAxisTeamName(teamName: string): string {
  const cleaned = teamName
    .replace(/\s+Formula\s+(?:One|1)\s+Team$/i, "")
    .replace(/\s+F1\s+Team$/i, "")
    .replace(/\s+Racing\s+Team$/i, "")
    .replace(/^Oracle\s+/i, "")
    .replace(/^Scuderia\s+/i, "")
    .replace(/^Visa\s+Cash\s+App\s+/i, "")
    .replace(/^MoneyGram\s+/i, "")
    .replace(/^BWT\s+/i, "")
    .replace(/^Stake\s+F1\s+Team\s+/i, "")
    .replace(/^Atlassian\s+/i, "")
    .replace(/^Mercedes-AMG\s+Petronas$/i, "Mercedes")
    .replace(/^Aston\s+Martin\s+Aramco$/i, "Aston Martin")
    .trim();

  return cleaned.length > 0 ? cleaned : teamName;
}

export function formatCircuitType(raw: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "STREET") return t("circuit.street", locale);
  if (upper === "RACE" || upper === "PERMANENT") return t("circuit.permanent", locale);
  if (upper === "ROAD") return t("circuit.road", locale);
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export interface DriverAssetMaps {
  byId: Map<string, EntrantInfo>;
  byCode: Map<string, EntrantInfo>;
  bySurname: Map<string, EntrantInfo>;
}

/**
 * Builds fast asset lookup maps from season entrants, preferring records with official imagery.
 */
export function buildDriverAssetMaps(entrants: readonly EntrantInfo[]): DriverAssetMaps {
  const byId = new Map<string, EntrantInfo>();
  const byCode = new Map<string, EntrantInfo>();
  const bySurname = new Map<string, EntrantInfo>();

  const hasPortrait = (e: EntrantInfo) =>
    Boolean(e.driverImagePath?.trim() || e.headshotUrl?.trim());

  for (const e of entrants) {
    const prevId = byId.get(e.driverId);
    if (!prevId || (!hasPortrait(prevId) && hasPortrait(e))) {
      byId.set(e.driverId, e);
    }

    const codeKey = e.driverCode?.trim().toUpperCase();
    if (codeKey) {
      const prevCode = byCode.get(codeKey);
      if (!prevCode || (!hasPortrait(prevCode) && hasPortrait(e))) {
        byCode.set(codeKey, e);
      }
    }

    const surnameKey = (e.lastName || getSurname(e.fullName)).trim().toLowerCase();
    if (surnameKey) {
      const prevSur = bySurname.get(surnameKey);
      if (!prevSur || (!hasPortrait(prevSur) && hasPortrait(e))) {
        bySurname.set(surnameKey, e);
      }
    }
  }

  return { byId, byCode, bySurname };
}

export interface ConstructorAssetInfo {
  constructorId: string;
  teamName: string;
  teamColor: string;
  carImagePath: string | null;
  chassisName: string | null;
  engineManufacturer: string | null;
}

/**
 * Builds a constructor asset map (car side-view WebP, chassis, engine manufacturer) from entrants.
 */
export function buildConstructorAssetMap(
  entrants: readonly EntrantInfo[],
): Map<string, ConstructorAssetInfo> {
  const map = new Map<string, ConstructorAssetInfo>();
  for (const e of entrants) {
    const existing = map.get(e.constructorId);
    if (!existing) {
      map.set(e.constructorId, {
        constructorId: e.constructorId,
        teamName: e.teamName,
        teamColor: e.teamColor,
        carImagePath: e.carImagePath ?? null,
        chassisName: e.chassisName ?? null,
        engineManufacturer: e.engineManufacturer ?? null,
      });
    } else {
      if (!existing.carImagePath && e.carImagePath) existing.carImagePath = e.carImagePath;
      if (!existing.chassisName && e.chassisName) existing.chassisName = e.chassisName;
      if (!existing.engineManufacturer && e.engineManufacturer) {
        existing.engineManufacturer = e.engineManufacturer;
      }
    }
  }
  return map;
}

export interface BoxplotStats {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  whiskerLow: number;
  whiskerHigh: number;
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const weight = idx - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

export function computeBoxplotStats(
  rawValues: number[],
  fallbackFastest: number,
  fallbackMedian: number,
): BoxplotStats {
  const valid = rawValues.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (valid.length === 0) {
    return {
      min: fallbackFastest,
      q1: fallbackFastest,
      median: fallbackMedian,
      q3: fallbackMedian,
      max: fallbackMedian,
      whiskerLow: fallbackFastest,
      whiskerHigh: fallbackMedian,
    };
  }
  const min = valid[0];
  const max = valid[valid.length - 1];
  const q1 = quantile(valid, 0.25);
  const median = quantile(valid, 0.5);
  const q3 = quantile(valid, 0.75);
  const iqr = Math.max(0.05, q3 - q1);
  const whiskerLow = Math.max(min, q1 - 1.5 * iqr);
  const whiskerHigh = Math.min(max, q3 + 1.5 * iqr);

  return { min, q1, median, q3, max, whiskerLow, whiskerHigh };
}

export function computeMedian(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  return quantile(valid, 0.5);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(113, 113, 122, ${alpha})`;
}
