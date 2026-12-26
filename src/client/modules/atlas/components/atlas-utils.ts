import { localizeCountry } from "@/lib/country-name";
import { DEFAULT_LOCALE, formatNumber, t, type Locale, type MessageKey } from "@/lib/i18n";
import type { CircuitContractInfo } from "@shared/types";

export type MapColorMode = "contract" | "winner";

export type ContractStatusKey =
  | "New"
  | "Final Year"
  | "Rotation"
  | "Standard"
  | "Unlisted";

export interface ContractStatusMeta {
  key: ContractStatusKey;
  color: string;
  badgeClass: string;
}

export const CONTRACT_STATUS_META: Record<ContractStatusKey, ContractStatusMeta> = {
  New: {
    key: "New",
    color: "#22D3EE",
    badgeClass: "border-cyan-400/35 bg-cyan-500/15 text-cyan-300",
  },
  "Final Year": {
    key: "Final Year",
    color: "#F59E0B",
    badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  Rotation: {
    key: "Rotation",
    color: "#A855F7",
    badgeClass: "border-purple-500/35 bg-purple-500/15 text-purple-300",
  },
  Standard: {
    key: "Standard",
    color: "#10B981",
    badgeClass: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  },
  Unlisted: {
    key: "Unlisted",
    color: "#64748B",
    badgeClass: "border-white/12 bg-white/[0.05] text-zinc-400",
  },
};

export const PRIMARY_CONTRACT_STATUSES: readonly ContractStatusKey[] = [
  "New",
  "Final Year",
  "Rotation",
  "Standard",
];

export function getContractStatusKey(
  contract: CircuitContractInfo | null | undefined,
): ContractStatusKey {
  if (!contract) return "Unlisted";
  const raw = contract.status?.trim().toLowerCase() ?? "";
  if (raw.includes("new")) return "New";
  if (raw.includes("final") || raw.includes("expir")) return "Final Year";
  if (raw.includes("rotat")) return "Rotation";
  return "Standard";
}

/** "NEW" / "FINAL YEAR": the badge text. */
export function contractStatusLabel(key: ContractStatusKey, locale: Locale = DEFAULT_LOCALE): string {
  return t(`atlas.contract.${key}.label` as MessageKey, locale);
}

/** "New" / "Final Year": the legend and tooltip text. */
export function contractStatusShortLabel(key: ContractStatusKey, locale: Locale = DEFAULT_LOCALE): string {
  return t(`atlas.contract.${key}.short` as MessageKey, locale);
}

export function getContractStatusMeta(
  contract: CircuitContractInfo | null | undefined,
): ContractStatusMeta {
  return CONTRACT_STATUS_META[getContractStatusKey(contract)];
}

export interface RegulationEraMeta {
  id: "classic" | "hybrid" | "ground-effect" | "active-aero";
  label: string;
  shortLabel: string;
  color: string;
}

const ERA_COLORS: Record<RegulationEraMeta["id"], string> = {
  classic: "#A1A1AA",
  hybrid: "#38BDF8",
  "ground-effect": "#F59E0B",
  "active-aero": "#22D3EE",
};

export function getRegulationEra(year: number, locale: Locale = DEFAULT_LOCALE): RegulationEraMeta {
  const id: RegulationEraMeta["id"] =
    year <= 2013 ? "classic" : year <= 2021 ? "hybrid" : year <= 2025 ? "ground-effect" : "active-aero";
  return {
    id,
    label: t(`atlas.era.${id}.label` as MessageKey, locale),
    shortLabel: t(`atlas.era.${id}.short` as MessageKey, locale),
    color: ERA_COLORS[id],
  };
}

const COUNTRY_NAME_OVERRIDES: Record<string, string> = {
  "united-arab-emirates": "UAE",
  "united-states-of-america": "United States",
  "united-states": "United States",
  "united-kingdom": "United Kingdom",
  "great-britain": "United Kingdom",
  "saudi-arabia": "Saudi Arabia",
  "south-africa": "South Africa",
  "south-korea": "South Korea",
  "new-zealand": "New Zealand",
  "san-marino": "San Marino",
};

export function formatCountryLabel(countryId: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string | null {
  if (!countryId) return null;
  const clean = countryId.trim().toLowerCase();
  if (!clean) return null;
  if (COUNTRY_NAME_OVERRIDES[clean]) return localizeCountry(COUNTRY_NAME_OVERRIDES[clean], locale);
  return localizeCountry(
    clean
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" "),
    locale,
  );
}

export function formatCircuitTypeLabel(raw: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!raw) return "—";
  const upper = raw.trim().toUpperCase();
  if (upper === "STREET") return t("circuit.street", locale);
  if (upper === "RACE" || upper === "PERMANENT") return t("circuit.permanent", locale);
  if (upper === "ROAD") return t("circuit.road", locale);
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function formatDirectionLabel(raw: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!raw) return "—";
  const norm = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (norm === "CLOCKWISE") return t("atlas.direction.clockwise", locale);
  if (norm === "ANTI_CLOCKWISE" || norm === "COUNTER_CLOCKWISE" || norm === "ANTICLOCKWISE") {
    return t("atlas.direction.anticlockwise", locale);
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function formatShortGpLabel(shortName: string): string {
  return shortName
    .replace(/\s+Grand\s+Prix$/i, "")
    .replace(/\s+GP$/i, "")
    .trim();
}

/** Whole kilometres: "12,345" in English, "12345" in Indonesian (no thousands separator). */
export function formatWholeNumber(value: number, locale: Locale = DEFAULT_LOCALE): string {
  const rounded = Math.round(value);
  return locale === "en" ? rounded.toLocaleString("en-US") : formatNumber(rounded, 0, locale);
}

export function formatAltitude(altitudeM: number | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (altitudeM == null || !Number.isFinite(altitudeM)) return "—";
  return `${formatWholeNumber(altitudeM, locale)} m`;
}

export function formatCoords(
  lat: number | null | undefined,
  lon: number | null | undefined,
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }
  const latDir = t(lat >= 0 ? "atlas.coord.n" : "atlas.coord.s", locale);
  const lonDir = t(lon >= 0 ? "atlas.coord.e" : "atlas.coord.w", locale);
  return `${formatNumber(Math.abs(lat), 2, locale)}°${latDir}, ${formatNumber(Math.abs(lon), 2, locale)}°${lonDir}`;
}

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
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
