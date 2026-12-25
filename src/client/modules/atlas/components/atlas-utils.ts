import { DEFAULT_LOCALE, t, type Locale } from "@/lib/i18n";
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
  label: string;
  shortLabel: string;
  color: string;
  badgeClass: string;
}

export const CONTRACT_STATUS_META: Record<ContractStatusKey, ContractStatusMeta> = {
  New: {
    key: "New",
    label: "NEW",
    shortLabel: "New",
    color: "#22D3EE",
    badgeClass: "border-cyan-400/35 bg-cyan-500/15 text-cyan-300",
  },
  "Final Year": {
    key: "Final Year",
    label: "FINAL YEAR",
    shortLabel: "Final Year",
    color: "#F59E0B",
    badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  Rotation: {
    key: "Rotation",
    label: "ROTATION",
    shortLabel: "Rotation",
    color: "#A855F7",
    badgeClass: "border-purple-500/35 bg-purple-500/15 text-purple-300",
  },
  Standard: {
    key: "Standard",
    label: "STANDARD",
    shortLabel: "Standard",
    color: "#10B981",
    badgeClass: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  },
  Unlisted: {
    key: "Unlisted",
    label: "HISTORICAL",
    shortLabel: "No Contract",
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

export function getRegulationEra(year: number): RegulationEraMeta {
  if (year <= 2013) {
    return { id: "classic", label: "Before the hybrid era", shortLabel: "Before 2014", color: "#A1A1AA" };
  }
  if (year <= 2021) {
    return {
      id: "hybrid",
      label: "Turbo-Hybrid Era",
      shortLabel: "Hybrid",
      color: "#38BDF8",
    };
  }
  if (year <= 2025) {
    return {
      id: "ground-effect",
      label: "Ground Effect Era",
      shortLabel: "Ground Effect",
      color: "#F59E0B",
    };
  }
  return {
    id: "active-aero",
    label: "Active Aero Era",
    shortLabel: "Active Aero",
    color: "#22D3EE",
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

export function formatCountryLabel(countryId: string | null | undefined): string | null {
  if (!countryId) return null;
  const clean = countryId.trim().toLowerCase();
  if (!clean) return null;
  if (COUNTRY_NAME_OVERRIDES[clean]) return COUNTRY_NAME_OVERRIDES[clean];
  return clean
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatCircuitTypeLabel(raw: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!raw) return "—";
  const upper = raw.trim().toUpperCase();
  if (upper === "STREET") return t("circuit.street", locale);
  if (upper === "RACE" || upper === "PERMANENT") return t("circuit.permanent", locale);
  if (upper === "ROAD") return t("circuit.road", locale);
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function formatDirectionLabel(raw: string | null | undefined): string {
  if (!raw) return "—";
  const norm = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (norm === "CLOCKWISE") return "Clockwise";
  if (norm === "ANTI_CLOCKWISE" || norm === "COUNTER_CLOCKWISE" || norm === "ANTICLOCKWISE") {
    return "Anti-Clockwise";
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function formatShortGpLabel(shortName: string): string {
  return shortName
    .replace(/\s+Grand\s+Prix$/i, "")
    .replace(/\s+GP$/i, "")
    .trim();
}

export function formatAltitude(altitudeM: number | null | undefined): string {
  if (altitudeM == null || !Number.isFinite(altitudeM)) return "—";
  const rounded = Math.round(altitudeM);
  return `${rounded.toLocaleString("en-US")} m`;
}

export function formatCoords(
  lat: number | null | undefined,
  lon: number | null | undefined,
): string | null {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }
  const latDir = lat >= 0 ? "N" : "S";
  const lonDir = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`;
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
