import { SESSION_ORDER, SESSION_SHORT_LABELS, hasLapData } from "@shared/f1-constants";
import { DEFAULT_LOCALE, t, type Locale } from "@/lib/i18n";

/** Which session, compare entries and lap the telemetry lab opens with (pure; no React). */

export interface ParsedCompareEntry {
  year: number;
  round: number;
  driverCode: string;
  lapNumber: number | null;
}

export function sortSessions(sessions: string[]): string[] {
  const rank = new Map<string, number>(SESSION_ORDER.map((s, i) => [s, i]));
  return [...sessions].sort((a, b) => {
    const rA = rank.get(a) ?? 99;
    const rB = rank.get(b) ?? 99;
    if (rA !== rB) return rA - rB;
    return a.localeCompare(b);
  });
}

export function pickDefaultSession(sessions: string[]): string {
  if (sessions.includes("Qualifying")) return "Qualifying";
  if (sessions.includes("Race")) return "Race";
  if (sessions.includes("Sprint Qualifying")) return "Sprint Qualifying";
  if (sessions.includes("Sprint Shootout")) return "Sprint Shootout";
  if (sessions.includes("Sprint")) return "Sprint";
  return sessions[sessions.length - 1] ?? "Qualifying";
}

/** The session to show when the one asked for is not on this weekend: Race if it ran, else the usual default. */
export function fallbackSession(sessions: string[]): string {
  return sessions.includes("Race") ? "Race" : pickDefaultSession(sessions);
}

export function resolveCompatibleSession(available: string[], targetSession: string): string {
  if (available.length === 0) return targetSession;
  if (available.includes(targetSession)) return targetSession;
  if (targetSession === "Sprint Qualifying" && available.includes("Sprint Shootout")) {
    return "Sprint Shootout";
  }
  if (targetSession === "Sprint Shootout" && available.includes("Sprint Qualifying")) {
    return "Sprint Qualifying";
  }
  return pickDefaultSession(available);
}

export function getRegulationEraShort(seasonYear: number): string {
  if (seasonYear >= 2026) return "Active-Aero";
  if (seasonYear >= 2022) return "Ground-Effect";
  return "Turbo-Hybrid";
}

/** The short session tag for the pills ("QUALI"); Indonesian translates the two words that are not codes. */
export function sessionShortLabel(session: string, locale: Locale = DEFAULT_LOCALE): string {
  if (session === "Qualifying" || session === "Race") return t(`lab.page.session.short.${session}`, locale);
  return SESSION_SHORT_LABELS[session] ?? session;
}

export function buildCrossEraBannerLabel(years: number[], locale: Locale = DEFAULT_LOCALE): string | null {
  const sorted = Array.from(new Set(years)).sort((a, b) => b - a);
  if (sorted.length < 2) return null;
  if (sorted.length === 2) {
    const [yA, yB] = sorted;
    const eraA = getRegulationEraShort(yA);
    const eraB = getRegulationEraShort(yB);
    if (eraA !== eraB) {
      return t("lab.era.crossMode", locale, { text: `${yA} ${eraA} vs ${yB} ${eraB}` });
    }
    return t("lab.era.crossMode", locale, { text: `${yA} vs ${yB} ${eraA}` });
  }
  const [first, ...rest] = sorted;
  return t("lab.era.crossMode", locale, { text: `${first} ${getRegulationEraShort(first)} vs ${rest.join(" · ")}` });
}

export function buildEraContextKey(year: number, round: number, session: string): string {
  return `${year}:${round}:${session}`;
}

export function buildTelemetryKey(
  year: number,
  round: number,
  session: string,
  driverCode: string,
  lapNumber: number,
): string {
  return `${year}:${round}:${session}:${driverCode}:${lapNumber}`;
}

export function parseCompareParam(raw: string | null): ParsedCompareEntry[] {
  if (!raw) return [];
  const out: ParsedCompareEntry[] = [];
  for (const token of raw.split(",")) {
    const parts = token.trim().split(":");
    if (parts.length < 3) continue;
    const y = Number(parts[0]);
    const r = Number(parts[1]);
    const code = parts[2].trim().toUpperCase();
    const lapRaw = parts.length >= 4 && parts[3].trim() !== "" ? Number(parts[3]) : null;
    if (!Number.isInteger(y) || !hasLapData(y) || y > 2035) continue;
    if (!Number.isInteger(r) || r < 1 || r > 30) continue;
    if (!code) continue;
    out.push({
      year: y,
      round: r,
      driverCode: code,
      lapNumber: lapRaw != null && Number.isInteger(lapRaw) && lapRaw > 0 ? lapRaw : null,
    });
  }
  return out.slice(0, 2);
}

/** The lap to show for a driver: the requested one if the driver ran it, else the fastest, else the first. */
export function chooseLapNumber(
  group: { laps: readonly { lapNumber: number }[]; fastestLap: { lapNumber: number } | null },
  requestedLap?: number | null,
): number {
  const valid =
    requestedLap != null &&
    Number.isFinite(requestedLap) &&
    group.laps.some((l) => l.lapNumber === requestedLap);
  return valid ? requestedLap : group.fastestLap?.lapNumber ?? group.laps[0].lapNumber;
}
