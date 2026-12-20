import type {
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiSessionLaptimesRaw,
  TiTelemetryPayload,
} from "@shared/types";
import { CONSTRUCTOR_COLORS, normalizeHexColor } from "@shared/f1-constants";

// ============================================================================
// Types
// ============================================================================

export interface ParsedDriverLap {
  driverCode: string;
  driverNumber: string;
  team: string;
  lapNumber: number;
  lapTimeSec: number | null;
  s1Sec: number | null;
  s2Sec: number | null;
  s3Sec: number | null;
  compound: string;
  tyreAge: number | null;
  stint: number | null;
  position: number | null;
  trackStatus: string;
  isPersonalBest: boolean;
  isDeleted: boolean;
  deletedReason: string | null;
  isPitOut: boolean;
  isPitIn: boolean;
  isValidTimedLap: boolean;
  isCleanFlyingLap: boolean;
  speedTrapKph: number | null;
  finishLineKph: number | null;
  speedI1Kph: number | null;
  speedI2Kph: number | null;
  isFastestForDriver: boolean;
  isSessionFastest: boolean;
}

export interface DriverLapGroup {
  driverCode: string;
  fullName: string;
  firstName: string;
  lastName: string;
  driverNumber: string;
  team: string;
  teamColor: string;
  laps: ParsedDriverLap[];
  fastestLap: ParsedDriverLap | null;
}

export interface LapSummaryStats {
  maxSpeedKph: number;
  minSpeedKph: number;
  avgSpeedKph: number;
  fullThrottlePct: number;
  brakingPct: number;
  coastingPct: number;
  drsActivePct: number;
  peakLatG: number | null;
  peakBrakeG: number | null;
  peakAccelG: number | null;
  maxRpm: number | null;
  gearChanges: number;
  dirtyAirPct: number | null;
  minGapAheadM: number | null;
  primaryAheadDriver: string | null;
  sampleCount: number;
}

export type AeroMode = "drs" | "active-aero-zones" | "none";

export interface DriverTelemetryInput {
  slotId?: string;
  displayCode?: string;
  driverCode: string;
  driverName: string;
  team: string;
  teamColor: string;
  traceColor?: string;
  isTeammateSecondary?: boolean;
  lapNumber: number;
  lapMeta: ParsedDriverLap | null;
  payload: TiTelemetryPayload;
  seasonYear?: number;
}

export interface AlignedDriverTelemetry {
  slotId: string;
  displayCode: string;
  driverCode: string;
  driverName: string;
  team: string;
  teamColor: string;
  traceColor: string;
  isTeammateSecondary: boolean;
  seasonYear: number | null;
  aeroMode: AeroMode;
  lapNumber: number;
  lapMeta: ParsedDriverLap | null;
  isReference: boolean;
  distances: number[];
  time: number[];
  delta: number[];
  speed: number[];
  throttle: number[];
  brake: number[];
  drs: number[];
  gear: number[];
  rpm: number[];
  x: number[];
  y: number[];
  z: number[];
  accX: number[];
  accY: number[];
  accZ: number[];
  driverAhead: Array<string | null>;
  distanceToAhead: Array<number | null>;
  hasElevation: boolean;
  hasAcceleration: boolean;
  hasDirtyAir: boolean;
  stats: LapSummaryStats;
}

export interface AlignedTelemetryBundle {
  stepMeters: number;
  maxDistance: number;
  distances: number[];
  drivers: AlignedDriverTelemetry[];
}

export interface MiniSectorDominance {
  index: number;
  dStart: number;
  dEnd: number;
  winnerSlotId: string;
  winnerCode: string;
  winnerColor: string;
  winnerTimeSec: number;
  marginSec: number;
  driverTimes: Record<string, number>;
  driverAvgSpeeds: Record<string, number>;
}

export interface DriverDominanceSummary {
  slotId: string;
  displayCode: string;
  driverCode: string;
  driverName: string;
  seasonYear: number | null;
  traceColor: string;
  teamColor: string;
  sectorsWon: number;
  totalSectors: number;
  sharePct: number;
}

export interface TrackDominancePoint {
  x: number;
  y: number;
  distance: number;
  miniSectorIndex: number;
  winnerSlotId: string;
  winnerCode: string;
  winnerColor: string;
}

export interface TrackDominanceResult {
  miniSectorCount: number;
  miniSectors: MiniSectorDominance[];
  driverSummaries: DriverDominanceSummary[];
  points: TrackDominancePoint[];
}

export interface CornerDriverMetric {
  slotId: string;
  displayCode: string;
  driverCode: string;
  traceColor: string;
  teamColor: string;
  minSpeedKph: number;
  apexDistance: number;
  entrySpeedKph: number;
  exitSpeedKph: number;
  minGear: number;
  brakingPointDistance: number | null;
  brakingBeforeCornerM: number | null;
}

export interface CornerComparisonRow {
  cornerNumber: number;
  label: string;
  distance: number;
  x: number | null;
  y: number | null;
  angle: number | null;
  metrics: Record<string, CornerDriverMetric>;
  orderedDrivers: string[];
  fastestSlotId: string | null;
  fastestDriverCode: string | null;
  deltaD2VsD1Kph: number | null;
  deltaD3VsD1Kph: number | null;
}

export interface SampledTelemetryPoint {
  distance: number;
  time: number;
  delta: number;
  speed: number;
  throttle: number;
  brake: number;
  drs: number;
  gear: number;
  rpm: number;
  x: number;
  y: number;
  z: number;
  accX: number;
  accY: number;
  driverAhead: string | null;
  distanceToAhead: number | null;
}

export type SpeedRegimeKey = "Straight" | "High" | "Medium" | "Low";

export interface SpeedRegimeBucket {
  regime: SpeedRegimeKey;
  label: string;
  distanceM: number;
  pctLap: number;
  /** Time delta (s) vs Reference Driver 1: negative = faster than REF, positive = slower */
  deltaSec: number;
}

export interface DriverSpeedRegimeDna {
  slotId: string;
  displayCode: string;
  driverCode: string;
  seasonYear: number | null;
  traceColor: string;
  isReference: boolean;
  source: "sections" | "speed-buckets";
  buckets: SpeedRegimeBucket[];
  totalDeltaSec: number;
}

export interface TheoreticalBestInfo {
  driverCode: string;
  bestS1Sec: number | null;
  bestS2Sec: number | null;
  bestS3Sec: number | null;
  idealLapSec: number | null;
  actualBestLapSec: number | null;
  /** idealLapSec - actualBestLapSec (negative = potential improvement left on table) */
  potentialGainSec: number | null;
}

export interface StraightModeDistanceRange {
  zoneNumber: number;
  label: string;
  dStart: number;
  dEnd: number;
}

// ============================================================================
// Primitive Sanitizers & Color Helpers
// ============================================================================

export function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "None" || trimmed === "NaN" || trimmed === "null") {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function toBooleanFlag(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0 && Number.isFinite(value);
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    return lower === "true" || lower === "1" || lower === "yes";
  }
  return false;
}

function cleanDriverCode(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim().toUpperCase();
  if (!s || s === "NONE" || s === "NULL" || s === "NAN") return null;
  return s;
}

export function normalizeCompound(value: unknown): string {
  if (typeof value !== "string") return "UNKNOWN";
  const upper = value.trim().toUpperCase();
  if (upper === "SOFT" || upper === "S") return "SOFT";
  if (upper === "MEDIUM" || upper === "M") return "MEDIUM";
  if (upper === "HARD" || upper === "H") return "HARD";
  if (upper === "INTERMEDIATE" || upper === "INTER" || upper === "I") return "INTERMEDIATE";
  if (upper === "WET" || upper === "W") return "WET";
  return "UNKNOWN";
}

export function resolveTeamColor(teamName: string | null | undefined, explicitHex?: string | null): string {
  const normalized = normalizeHexColor(explicitHex, "");
  if (normalized && normalized.toLowerCase() !== "#71717a" && normalized.toLowerCase() !== "#000000") {
    return normalized;
  }
  if (!teamName) return "#94a3b8";
  const slug = teamName.toLowerCase();
  if (slug.includes("mercedes")) return CONSTRUCTOR_COLORS.mercedes;
  if (slug.includes("ferrari")) return CONSTRUCTOR_COLORS.ferrari;
  if (slug.includes("mclaren")) return CONSTRUCTOR_COLORS.mclaren;
  if (slug.includes("red bull") && !slug.includes("racing")) return CONSTRUCTOR_COLORS["red-bull"];
  if (slug.includes("racing bulls") || slug === "rb" || slug.includes("visa cash")) {
    return CONSTRUCTOR_COLORS["racing-bulls"];
  }
  if (slug.includes("aston")) return CONSTRUCTOR_COLORS["aston-martin"];
  if (slug.includes("alpine")) return CONSTRUCTOR_COLORS.alpine;
  if (slug.includes("williams")) return CONSTRUCTOR_COLORS.williams;
  if (slug.includes("haas")) return CONSTRUCTOR_COLORS.haas;
  if (slug.includes("audi")) return CONSTRUCTOR_COLORS.audi;
  if (slug.includes("sauber")) return CONSTRUCTOR_COLORS.sauber;
  if (slug.includes("cadillac")) return CONSTRUCTOR_COLORS.cadillac;
  return "#94a3b8";
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [148, 163, 184];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function colorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

const SECONDARY_CONTRAST_PALETTE = ["#FACC15", "#22D3EE", "#F472B6", "#A78BFA", "#4ADE80"];

/**
 * Ensures visually distinct trace & track-dominance colors when comparing teammates
 * or two teams with very similar liveries (e.g., Ferrari vs Audi, Red Bull vs Williams).
 */
export function assignDistinctDriverColors<T extends { driverCode: string; teamColor: string }>(
  drivers: T[],
): Array<T & { traceColor: string; isTeammateSecondary: boolean }> {
  const usedColors: string[] = [];

  return drivers.map((driver) => {
    const base = normalizeHexColor(driver.teamColor, "#94a3b8");
    const collides = usedColors.some((existing) => colorDistance(existing, base) < 62);
    if (!collides) {
      usedColors.push(base);
      return { ...driver, traceColor: base, isTeammateSecondary: false };
    }

    const fallback =
      SECONDARY_CONTRAST_PALETTE.find(
        (candidate) => !usedColors.some((existing) => colorDistance(existing, candidate) < 68),
      ) ?? "#FACC15";

    usedColors.push(fallback);
    return { ...driver, traceColor: fallback, isTeammateSecondary: true };
  });
}

// ============================================================================
// Coordinate Rotation & Adaptive Mini-Sector Helpers
// ============================================================================

export function rotatePoint(x: number, y: number, rotationDeg: number): { x: number; y: number } {
  if (!rotationDeg || !Number.isFinite(rotationDeg)) {
    return { x, y };
  }
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: x * cos - y * sin,
    y: x * sin + y * cos,
  };
}

export function computeAdaptiveMiniSectorCount(maxDistanceMeters: number): number {
  if (!Number.isFinite(maxDistanceMeters) || maxDistanceMeters <= 0) return 24;
  return Math.max(18, Math.min(36, Math.round(maxDistanceMeters / 200)));
}

// ============================================================================
// Session Laps Parsing & Theoretical Best Lap
// ============================================================================

function getCol<T>(arr: T[] | undefined, idx: number): T | undefined {
  return arr && idx < arr.length ? arr[idx] : undefined;
}

export function parseSessionDriverLaps(bundle: SessionLapsBundleResponse): DriverLapGroup[] {
  const raw: TiSessionLaptimesRaw = bundle.laps;
  const rowCount = Math.max(raw.drv?.length ?? 0, raw.lap?.length ?? 0, raw.time?.length ?? 0);

  const driverMetaMap = new Map(
    (bundle.drivers ?? []).map((entry) => [
      entry.driver.toUpperCase(),
      {
        driverCode: entry.driver.toUpperCase(),
        firstName: entry.fn || "",
        lastName: entry.ln || "",
        fullName: [entry.fn, entry.ln].filter(Boolean).join(" ") || entry.driver.toUpperCase(),
        driverNumber: entry.dn || "",
        team: entry.team || "",
        teamColor: resolveTeamColor(entry.team, entry.tc),
      },
    ]),
  );

  const grouped = new Map<string, ParsedDriverLap[]>();

  for (let i = 0; i < rowCount; i++) {
    const drvRaw = getCol(raw.drv, i);
    if (!drvRaw) continue;
    const driverCode = String(drvRaw).trim().toUpperCase();
    if (!driverCode) continue;

    const lapNum = toFiniteNumber(getCol(raw.lap, i));
    if (lapNum == null || lapNum <= 0) continue;
    const lapNumber = Math.round(lapNum);

    const lapTimeSec = toFiniteNumber(getCol(raw.time, i));
    const s1Sec = toFiniteNumber(getCol(raw.s1, i));
    const s2Sec = toFiniteNumber(getCol(raw.s2, i));
    const s3Sec = toFiniteNumber(getCol(raw.s3, i));
    const compound = normalizeCompound(getCol(raw.compound, i));
    const tyreAge = toFiniteNumber(getCol(raw.life, i));
    const stint = toFiniteNumber(getCol(raw.stint, i));
    const position = toFiniteNumber(getCol(raw.pos, i));
    const trackStatusRaw = getCol(raw.status, i);
    const trackStatus = trackStatusRaw != null ? String(trackStatusRaw).trim() : "";
    const isPersonalBest = toBooleanFlag(getCol(raw.pb, i));
    const isDeleted = toBooleanFlag(getCol(raw.del, i));
    const deletedReasonRaw = getCol(raw.delR, i);
    const deletedReason =
      deletedReasonRaw && String(deletedReasonRaw).trim() !== "None"
        ? String(deletedReasonRaw).trim()
        : null;

    const pitOutVal = toFiniteNumber(getCol(raw.pout, i));
    const pitInVal = toFiniteNumber(getCol(raw.pin, i));
    const isPitOut = pitOutVal != null;
    const isPitIn = pitInVal != null;

    const validTime = lapTimeSec != null && lapTimeSec > 20 && lapTimeSec < 400;
    const isValidTimedLap = validTime && !isDeleted;
    const isCleanFlyingLap =
      isValidTimedLap && !isPitOut && !isPitIn && (trackStatus === "" || trackStatus === "1");

    const teamRaw = getCol(raw.team, i);
    const meta = driverMetaMap.get(driverCode);
    const team = (teamRaw ? String(teamRaw) : meta?.team) || "";
    const dNumRaw = getCol(raw.dNum, i);
    const driverNumber =
      dNumRaw != null && String(dNumRaw) !== "None" ? String(dNumRaw) : meta?.driverNumber || "";

    const parsedLap: ParsedDriverLap = {
      driverCode,
      driverNumber,
      team,
      lapNumber,
      lapTimeSec: validTime ? lapTimeSec : null,
      s1Sec,
      s2Sec,
      s3Sec,
      compound,
      tyreAge,
      stint,
      position,
      trackStatus,
      isPersonalBest,
      isDeleted,
      deletedReason,
      isPitOut,
      isPitIn,
      isValidTimedLap,
      isCleanFlyingLap,
      speedTrapKph: toFiniteNumber(getCol(raw.vst, i)),
      finishLineKph: toFiniteNumber(getCol(raw.vfl, i)),
      speedI1Kph: toFiniteNumber(getCol(raw.vi1, i)),
      speedI2Kph: toFiniteNumber(getCol(raw.vi2, i)),
      isFastestForDriver: false,
      isSessionFastest: false,
    };

    const list = grouped.get(driverCode);
    if (list) {
      list.push(parsedLap);
    } else {
      grouped.set(driverCode, [parsedLap]);
    }
  }

  for (const code of driverMetaMap.keys()) {
    if (!grouped.has(code)) {
      grouped.set(code, []);
    }
  }

  let sessionBestTime = Number.POSITIVE_INFINITY;
  let sessionBestLapRef: ParsedDriverLap | null = null;

  const groups: DriverLapGroup[] = [];

  for (const [driverCode, rawLaps] of grouped.entries()) {
    const byLapNum = new Map<number, ParsedDriverLap>();
    for (const lap of rawLaps) {
      const existing = byLapNum.get(lap.lapNumber);
      if (!existing || (lap.isValidTimedLap && !existing.isValidTimedLap)) {
        byLapNum.set(lap.lapNumber, lap);
      }
    }
    const laps = Array.from(byLapNum.values()).sort((a, b) => a.lapNumber - b.lapNumber);

    const cleanCandidates = laps.filter((l) => l.isCleanFlyingLap && l.lapTimeSec != null);
    const validCandidates = laps.filter((l) => l.isValidTimedLap && l.lapTimeSec != null);
    const anyTimedCandidates = laps.filter((l) => l.lapTimeSec != null);

    const pool =
      cleanCandidates.length > 0
        ? cleanCandidates
        : validCandidates.length > 0
          ? validCandidates
          : anyTimedCandidates;

    let fastestLap: ParsedDriverLap | null = null;
    for (const candidate of pool) {
      if (
        candidate.lapTimeSec != null &&
        (fastestLap == null ||
          (fastestLap.lapTimeSec != null && candidate.lapTimeSec < fastestLap.lapTimeSec))
      ) {
        fastestLap = candidate;
      }
    }

    if (!fastestLap && laps.length > 0) {
      fastestLap = laps[laps.length - 1] ?? null;
    }

    if (fastestLap) {
      fastestLap.isFastestForDriver = true;
      if (
        fastestLap.isValidTimedLap &&
        fastestLap.lapTimeSec != null &&
        fastestLap.lapTimeSec < sessionBestTime
      ) {
        sessionBestTime = fastestLap.lapTimeSec;
        sessionBestLapRef = fastestLap;
      }
    }

    const meta = driverMetaMap.get(driverCode);
    const team = meta?.team || laps[0]?.team || "";
    groups.push({
      driverCode,
      fullName: meta?.fullName || driverCode,
      firstName: meta?.firstName || "",
      lastName: meta?.lastName || driverCode,
      driverNumber: meta?.driverNumber || laps[0]?.driverNumber || "",
      team,
      teamColor: meta?.teamColor || resolveTeamColor(team),
      laps,
      fastestLap,
    });
  }

  if (sessionBestLapRef) {
    sessionBestLapRef.isSessionFastest = true;
  }

  groups.sort((a, b) => {
    const tA = a.fastestLap?.lapTimeSec ?? Number.POSITIVE_INFINITY;
    const tB = b.fastestLap?.lapTimeSec ?? Number.POSITIVE_INFINITY;
    if (tA !== tB) return tA - tB;
    return a.driverCode.localeCompare(b.driverCode);
  });

  return groups;
}

/**
 * Computes theoretical ideal lap per driver across the session:
 * idealLapSec = min(s1) + min(s2) + min(s3) from non-deleted laps.
 */
export function computeTheoreticalBest(
  raw: TiSessionLaptimesRaw | null | undefined,
): Record<string, TheoreticalBestInfo> {
  if (!raw) return {};
  const rowCount = Math.max(raw.drv?.length ?? 0, raw.s1?.length ?? 0, raw.time?.length ?? 0);
  if (rowCount === 0) return {};

  const acc = new Map<
    string,
    { s1: number; s2: number; s3: number; bestLap: number }
  >();

  for (let i = 0; i < rowCount; i++) {
    const code = cleanDriverCode(getCol(raw.drv, i));
    if (!code) continue;
    if (toBooleanFlag(getCol(raw.del, i))) continue;

    let entry = acc.get(code);
    if (!entry) {
      entry = {
        s1: Number.POSITIVE_INFINITY,
        s2: Number.POSITIVE_INFINITY,
        s3: Number.POSITIVE_INFINITY,
        bestLap: Number.POSITIVE_INFINITY,
      };
      acc.set(code, entry);
    }

    const s1 = toFiniteNumber(getCol(raw.s1, i));
    const s2 = toFiniteNumber(getCol(raw.s2, i));
    const s3 = toFiniteNumber(getCol(raw.s3, i));
    const lapTime = toFiniteNumber(getCol(raw.time, i));

    if (s1 != null && s1 > 5 && s1 < 180 && s1 < entry.s1) entry.s1 = s1;
    if (s2 != null && s2 > 5 && s2 < 180 && s2 < entry.s2) entry.s2 = s2;
    if (s3 != null && s3 > 5 && s3 < 180 && s3 < entry.s3) entry.s3 = s3;
    if (lapTime != null && lapTime > 20 && lapTime < 400 && lapTime < entry.bestLap) {
      entry.bestLap = lapTime;
    }
  }

  const out: Record<string, TheoreticalBestInfo> = {};
  for (const [driverCode, v] of acc.entries()) {
    const bestS1Sec = Number.isFinite(v.s1) ? v.s1 : null;
    const bestS2Sec = Number.isFinite(v.s2) ? v.s2 : null;
    const bestS3Sec = Number.isFinite(v.s3) ? v.s3 : null;
    const actualBestLapSec = Number.isFinite(v.bestLap) ? v.bestLap : null;
    const idealLapSec =
      bestS1Sec != null && bestS2Sec != null && bestS3Sec != null
        ? bestS1Sec + bestS2Sec + bestS3Sec
        : null;
    const potentialGainSec =
      idealLapSec != null && actualBestLapSec != null
        ? Math.min(0, idealLapSec - actualBestLapSec)
        : null;

    out[driverCode] = {
      driverCode,
      bestS1Sec,
      bestS2Sec,
      bestS3Sec,
      idealLapSec,
      actualBestLapSec,
      potentialGainSec,
    };
  }
  return out;
}

// ============================================================================
// Raw Telemetry Sanitization & Summary Stats (Single Pass)
// ============================================================================

interface CleanTelemetrySample {
  distance: number;
  normDistance: number;
  relDistance: number | null;
  time: number;
  speed: number;
  throttle: number;
  brake: number;
  drs: number;
  gear: number;
  rpm: number;
  x: number;
  y: number;
  z: number;
  accX: number;
  accY: number;
  accZ: number;
  driverAhead: string | null;
  distanceToAhead: number | null;
}

interface ExtractedTelemetry {
  samples: CleanTelemetrySample[];
  hasElevation: boolean;
  hasAcceleration: boolean;
  hasRpm: boolean;
  hasDirtyAir: boolean;
  hasValidRelDistance: boolean;
  maxRelDistance: number;
  maxDrs: number;
}

/**
 * Normalizes DRS / 2026 Active Aero signals without legacy false positives.
 * - Legacy FastF1 codes (>= 8 or non-binary): active iff >= 10 (10/12/14).
 * - Strictly binary {0, 1}: active iff seasonYear >= 2026 OR activation ratio is in (0.5%, 85%).
 */
function normalizeDrsArray(rawDrs: unknown[] | undefined, seasonYear?: number): number[] {
  if (!rawDrs || rawDrs.length === 0) return [];
  let maxVal = 0;
  let onesCount = 0;
  let strictlyBinary = true;

  const nums = rawDrs.map((v) => {
    const n = toFiniteNumber(v) ?? (toBooleanFlag(v) ? 1 : 0);
    if (n > maxVal) maxVal = n;
    if (n !== 0 && n !== 1) strictlyBinary = false;
    if (n === 1) onesCount++;
    return n;
  });

  if (maxVal >= 8 || !strictlyBinary) {
    return nums.map((n) => (n >= 10 ? 1 : 0));
  }

  const activeRatio = nums.length > 0 ? onesCount / nums.length : 0;
  const allowBinary =
    (seasonYear != null && seasonYear >= 2026) || (activeRatio > 0.005 && activeRatio < 0.85);

  if (!allowBinary) {
    return nums.map(() => 0);
  }
  return nums.map((n) => (n === 1 ? 1 : 0));
}

function extractCleanSamples(
  payload: TiTelemetryPayload | TiTelemetryPayload["tel"],
  seasonYear?: number,
): ExtractedTelemetry {
  const tel = "tel" in payload ? payload.tel : payload;
  const n = Math.min(tel.distance?.length ?? 0, tel.speed?.length ?? 0, tel.time?.length ?? 0);
  if (n === 0) {
    return {
      samples: [],
      hasElevation: false,
      hasAcceleration: false,
      hasRpm: false,
      hasDirtyAir: false,
      hasValidRelDistance: false,
      maxRelDistance: 0,
      maxDrs: 0,
    };
  }

  const normalizedDrs = normalizeDrsArray(tel.drs, seasonYear);
  const rawSamples: CleanTelemetrySample[] = [];

  let zValidCount = 0;
  let accValidCount = 0;
  let rpmValidCount = 0;
  let maxAbsAcc = 0;
  let rawDistanceAheadFiniteCount = 0;
  let maxDrs = 0;

  for (let i = 0; i < n; i++) {
    const dist = toFiniteNumber(tel.distance[i]);
    const time = toFiniteNumber(tel.time[i]);
    const speed = toFiniteNumber(tel.speed[i]);
    if (dist == null || time == null || speed == null) continue;

    const rawRel = toFiniteNumber(tel.rel_distance?.[i]);
    const relDistance = rawRel != null && rawRel >= -0.05 && rawRel <= 1.05 ? rawRel : null;

    const rawThrottle = toFiniteNumber(tel.throttle?.[i]) ?? 0;
    const throttle = Math.max(0, Math.min(100, rawThrottle));

    const rawBrake = tel.brake?.[i];
    const brakeNum = toFiniteNumber(rawBrake);
    const brake = brakeNum != null ? (brakeNum > 0 ? 1 : 0) : toBooleanFlag(rawBrake) ? 1 : 0;

    const drs = normalizedDrs[i] ?? 0;
    if (drs > maxDrs) maxDrs = drs;
    const gear = Math.max(0, Math.min(8, Math.round(toFiniteNumber(tel.gear?.[i]) ?? 0)));

    const rpmVal = toFiniteNumber(tel.rpm?.[i]);
    if (rpmVal != null && rpmVal > 0) rpmValidCount++;

    const x = toFiniteNumber(tel.x?.[i]) ?? 0;
    const y = toFiniteNumber(tel.y?.[i]) ?? 0;

    const zVal = toFiniteNumber(tel.z?.[i]);
    if (zVal != null) zValidCount++;

    const accXVal = toFiniteNumber(tel.acc_x?.[i]);
    const accYVal = toFiniteNumber(tel.acc_y?.[i]);
    const accZVal = toFiniteNumber(tel.acc_z?.[i]);
    if (accXVal != null || accYVal != null) {
      accValidCount++;
      maxAbsAcc = Math.max(maxAbsAcc, Math.abs(accXVal ?? 0), Math.abs(accYVal ?? 0));
    }

    const driverAhead = cleanDriverCode(tel.DriverAhead?.[i]);
    const rawDistAhead = toFiniteNumber(tel.DistanceToDriverAhead?.[i]);
    if (rawDistAhead != null && rawDistAhead > 0) {
      rawDistanceAheadFiniteCount++;
    }
    // Clamp >250m or <=0 or null to null
    const distanceToAhead =
      rawDistAhead != null && rawDistAhead > 0 && rawDistAhead <= 250 ? rawDistAhead : null;

    rawSamples.push({
      distance: dist,
      normDistance: dist,
      relDistance,
      time,
      speed: Math.max(0, speed),
      throttle,
      brake,
      drs,
      gear,
      rpm: rpmVal ?? 0,
      x,
      y,
      z: zVal ?? 0,
      accX: accXVal ?? 0,
      accY: accYVal ?? 0,
      accZ: accZVal ?? 0,
      driverAhead,
      distanceToAhead,
    });
  }

  if (rawSamples.length === 0) {
    return {
      samples: [],
      hasElevation: false,
      hasAcceleration: false,
      hasRpm: false,
      hasDirtyAir: false,
      hasValidRelDistance: false,
      maxRelDistance: 0,
      maxDrs: 0,
    };
  }

  rawSamples.sort((a, b) => a.distance - b.distance || a.time - b.time);

  // Convert m/s^2 to G if peak acceleration magnitude > 10 (F1 cars peak ~5-7G = 49-69 m/s^2)
  const accDivisor = maxAbsAcc > 10 ? 9.80665 : 1;

  const deduped: CleanTelemetrySample[] = [];
  for (const s of rawSamples) {
    const adjusted: CleanTelemetrySample =
      accDivisor > 1
        ? { ...s, accX: s.accX / accDivisor, accY: s.accY / accDivisor, accZ: s.accZ / accDivisor }
        : s;

    const prev = deduped[deduped.length - 1];
    if (!prev) {
      deduped.push(adjusted);
    } else if (adjusted.distance > prev.distance + 1e-4) {
      deduped.push(adjusted);
    } else if (!(deduped.length === 1 && prev.time === 0 && prev.distance < 1.0)) {
      deduped[deduped.length - 1] = adjusted;
    }
  }

  // Continuous start-line time anchor on EVERY lap:
  // When TracingInsights already anchors t=0 near the start line (distance < 1.0m), keep timeBase = 0
  // to eliminate synthetic start-speed drift and guarantee 0.00ms finish-line delta accuracy.
  const first = deduped[0];
  if (first) {
    const isExactStartAnchored = first.time === 0 && first.distance < 1.0;
    const startSpeedMs = Math.max(first.speed / 3.6, 15);
    const expectedElapsed = first.distance / startSpeedMs;
    const timeBase = isExactStartAnchored ? 0 : first.time - expectedElapsed;
    if (Math.abs(timeBase) > 1e-9) {
      for (const s of deduped) {
        s.time -= timeBase;
      }
    }
  }

  // Validate rel_distance coverage (0..1) & monotonicity
  let validRelCount = 0;
  let monotonicPairs = 0;
  let totalRelPairs = 0;
  let minRel = Number.POSITIVE_INFINITY;
  let maxRel = Number.NEGATIVE_INFINITY;
  let prevRel: number | null = null;

  for (const s of deduped) {
    if (s.relDistance != null) {
      validRelCount++;
      if (s.relDistance < minRel) minRel = s.relDistance;
      if (s.relDistance > maxRel) maxRel = s.relDistance;
      if (prevRel != null) {
        totalRelPairs++;
        if (s.relDistance >= prevRel - 1e-4) {
          monotonicPairs++;
        }
      }
      prevRel = s.relDistance;
    }
  }

  const hasValidRelDistance =
    deduped.length >= 10 &&
    validRelCount >= deduped.length * 0.9 &&
    minRel <= 0.05 &&
    maxRel >= 0.94 &&
    maxRel - minRel >= 0.9 &&
    (totalRelPairs === 0 || monotonicPairs / totalRelPairs >= 0.97);

  // Verify elevation actually varies (not all zeros)
  let hasElevation = false;
  if (zValidCount > 5) {
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (const s of deduped) {
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }
    hasElevation = maxZ - minZ > 0.05;
  }

  const hasDirtyAir = rawDistanceAheadFiniteCount > 0;

  return {
    samples: deduped,
    hasElevation,
    hasAcceleration: accValidCount > 5,
    hasRpm: rpmValidCount > 5,
    hasDirtyAir,
    hasValidRelDistance,
    maxRelDistance: Number.isFinite(maxRel) ? maxRel : 0,
    maxDrs,
  };
}

function computeLapSummaryStatsFromExtracted(extracted: ExtractedTelemetry): LapSummaryStats {
  const { samples, hasAcceleration, hasRpm, hasDirtyAir } = extracted;
  if (samples.length === 0) {
    return {
      maxSpeedKph: 0,
      minSpeedKph: 0,
      avgSpeedKph: 0,
      fullThrottlePct: 0,
      brakingPct: 0,
      coastingPct: 0,
      drsActivePct: 0,
      peakLatG: null,
      peakBrakeG: null,
      peakAccelG: null,
      maxRpm: null,
      gearChanges: 0,
      dirtyAirPct: null,
      minGapAheadM: null,
      primaryAheadDriver: null,
      sampleCount: 0,
    };
  }

  let maxSpeed = 0;
  let minSpeed = Number.POSITIVE_INFINITY;
  let speedSum = 0;
  let fullThrottleCount = 0;
  let brakingCount = 0;
  let coastingCount = 0;
  let drsCount = 0;
  let peakLatG = 0;
  let minAccX = 0;
  let maxAccX = 0;
  let maxRpm = 0;
  let gearChanges = 0;
  let dirtyAirCount = 0;
  let minGapAhead = Number.POSITIVE_INFINITY;
  const aheadCounts = new Map<string, number>();

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.speed > maxSpeed) maxSpeed = s.speed;
    if (s.speed > 1 && s.speed < minSpeed) minSpeed = s.speed;
    speedSum += s.speed;

    if (s.throttle >= 95) fullThrottleCount++;
    if (s.brake > 0) brakingCount++;
    if (s.throttle < 5 && s.brake === 0) coastingCount++;
    if (s.drs > 0) drsCount++;

    if (hasAcceleration) {
      const absLat = Math.abs(s.accY);
      if (absLat > peakLatG) peakLatG = absLat;
      if (s.accX < minAccX) minAccX = s.accX;
      if (s.accX > maxAccX) maxAccX = s.accX;
    }

    if (hasRpm && s.rpm > maxRpm) {
      maxRpm = s.rpm;
    }

    if (i > 0 && s.gear > 0 && samples[i - 1].gear > 0 && s.gear !== samples[i - 1].gear) {
      gearChanges++;
    }

    if (s.distanceToAhead != null) {
      if (s.distanceToAhead < minGapAhead) {
        minGapAhead = s.distanceToAhead;
      }
      if (s.distanceToAhead < 80) {
        dirtyAirCount++;
        if (s.driverAhead) {
          aheadCounts.set(s.driverAhead, (aheadCounts.get(s.driverAhead) ?? 0) + 1);
        }
      }
    }
  }

  let primaryAheadDriver: string | null = null;
  let primaryAheadHits = 0;
  for (const [code, hits] of aheadCounts.entries()) {
    if (hits > primaryAheadHits) {
      primaryAheadHits = hits;
      primaryAheadDriver = code;
    }
  }

  const total = samples.length;
  return {
    maxSpeedKph: maxSpeed,
    minSpeedKph: Number.isFinite(minSpeed) ? minSpeed : 0,
    avgSpeedKph: speedSum / total,
    fullThrottlePct: (fullThrottleCount / total) * 100,
    brakingPct: (brakingCount / total) * 100,
    coastingPct: (coastingCount / total) * 100,
    drsActivePct: (drsCount / total) * 100,
    peakLatG: hasAcceleration ? peakLatG : null,
    peakBrakeG: hasAcceleration ? Math.abs(minAccX) : null,
    peakAccelG: hasAcceleration ? maxAccX : null,
    maxRpm: hasRpm ? maxRpm : null,
    gearChanges,
    dirtyAirPct: hasDirtyAir ? (dirtyAirCount / total) * 100 : null,
    minGapAheadM: Number.isFinite(minGapAhead) ? minGapAhead : null,
    primaryAheadDriver,
    sampleCount: total,
  };
}

export function computeLapSummaryStats(
  telInput: TiTelemetryPayload | TiTelemetryPayload["tel"],
  seasonYear?: number,
): LapSummaryStats {
  const extracted = extractCleanSamples(telInput, seasonYear);
  return computeLapSummaryStatsFromExtracted(extracted);
}

// ============================================================================
// Distance Grid Alignment & Normalized Interpolation
// ============================================================================

function findBracketIndex(samples: CleanTelemetrySample[], targetDistance: number): number {
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].normDistance <= targetDistance) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function interpolateNumberArrayAt(distances: number[], values: number[], d: number): number {
  const n = distances.length;
  if (n === 0) return 0;
  if (d <= distances[0]) return values[0];
  if (d >= distances[n - 1]) return values[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (distances[mid] <= d) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const span = distances[hi] - distances[lo];
  const t = span > 1e-9 ? (d - distances[lo]) / span : 0;
  return values[lo] + (values[hi] - values[lo]) * t;
}

/**
 * Maps each lap's own monotonic odometer span [d0, dN] linearly onto [0, refMaxDist],
 * ensuring exact start (0m) and finish (refMaxDist) endpoints with 0.00ms extrapolation drift.
 */
function normalizeSamplesOntoRefTrack(
  extracted: ExtractedTelemetry,
  refMaxDist: number,
): CleanTelemetrySample[] {
  const { samples } = extracted;
  if (samples.length === 0) return [];

  const d0 = samples[0].distance;
  const dN = samples[samples.length - 1].distance;
  const span = Math.max(dN - d0, 1);
  const normalized: CleanTelemetrySample[] = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const normDist = ((s.distance - d0) / span) * refMaxDist;

    const prev = normalized[normalized.length - 1];
    if (!prev) {
      normalized.push({ ...s, normDistance: normDist });
    } else if (normDist > prev.normDistance + 1e-4) {
      normalized.push({ ...s, normDistance: normDist });
    } else {
      normalized[normalized.length - 1] = {
        ...s,
        normDistance: Math.max(prev.normDistance, normDist),
      };
    }
  }

  return normalized;
}

export function alignTelemetrySeries(
  driversTel: DriverTelemetryInput[],
  stepMeters = 10,
  seasonYear?: number,
): AlignedTelemetryBundle {
  const validStep = Math.max(1, stepMeters);
  if (driversTel.length === 0) {
    return { stepMeters: validStep, maxDistance: 0, distances: [], drivers: [] };
  }

  // Preserve explicitly supplied input.traceColor; only auto-assign contrast fallback when missing
  const usedColors: string[] = [];
  for (const input of driversTel) {
    if (input.traceColor) {
      usedColors.push(normalizeHexColor(input.traceColor, "#94a3b8"));
    }
  }

  const resolvedInputs = driversTel.map((input) => {
    if (input.traceColor) {
      return {
        ...input,
        traceColor: normalizeHexColor(input.traceColor, "#94a3b8"),
        isTeammateSecondary: Boolean(input.isTeammateSecondary),
      };
    }

    const base = normalizeHexColor(input.teamColor, "#94a3b8");
    const collides = usedColors.some((existing) => colorDistance(existing, base) < 62);
    if (!collides) {
      usedColors.push(base);
      return { ...input, traceColor: base, isTeammateSecondary: Boolean(input.isTeammateSecondary) };
    }

    const fallback =
      SECONDARY_CONTRAST_PALETTE.find(
        (candidate) => !usedColors.some((existing) => colorDistance(existing, candidate) < 68),
      ) ?? "#FACC15";
    usedColors.push(fallback);
    return { ...input, traceColor: fallback, isTeammateSecondary: true };
  });

  // Single-pass extraction: compute both samples & stats from ONE extractCleanSamples call
  const extractedList = resolvedInputs.map((input) => {
    const extracted = extractCleanSamples(input.payload, input.seasonYear ?? seasonYear);
    const stats = computeLapSummaryStatsFromExtracted(extracted);
    return { input, extracted, stats };
  });

  const ref = extractedList[0];
  if (!ref || ref.extracted.samples.length < 2) {
    return { stepMeters: validStep, maxDistance: 0, distances: [], drivers: [] };
  }

  const refFirst = ref.extracted.samples[0];
  const refLast = ref.extracted.samples[ref.extracted.samples.length - 1];
  const refMaxDist = Math.max(refLast.distance - refFirst.distance, validStep);

  const maxGridDist = Math.max(validStep, Math.floor(refMaxDist / validStep) * validStep);

  const distances: number[] = [];
  for (let d = 0; d <= maxGridDist; d += validStep) {
    distances.push(d);
  }
  if (refMaxDist - maxGridDist > 1e-3) {
    distances.push(refMaxDist);
  }

  const finalMaxDistance = distances[distances.length - 1] ?? refMaxDist;

  const alignedDrivers: AlignedDriverTelemetry[] = extractedList.map((item, idx) => {
    const { extracted, stats, input } = item;
    const { hasElevation, hasAcceleration, hasDirtyAir } = extracted;
    const samples = normalizeSamplesOntoRefTrack(extracted, refMaxDist);
    const len = distances.length;

    const time = new Array<number>(len);
    const speed = new Array<number>(len);
    const throttle = new Array<number>(len);
    const brake = new Array<number>(len);
    const drs = new Array<number>(len);
    const gear = new Array<number>(len);
    const rpm = new Array<number>(len);
    const x = new Array<number>(len);
    const y = new Array<number>(len);
    const z = new Array<number>(len);
    const accX = new Array<number>(len);
    const accY = new Array<number>(len);
    const accZ = new Array<number>(len);
    const driverAhead = new Array<string | null>(len);
    const distanceToAhead = new Array<number | null>(len);

    if (samples.length === 0) {
      time.fill(0);
      speed.fill(0);
      throttle.fill(0);
      brake.fill(0);
      drs.fill(0);
      gear.fill(0);
      rpm.fill(0);
      x.fill(0);
      y.fill(0);
      z.fill(0);
      accX.fill(0);
      accY.fill(0);
      accZ.fill(0);
      driverAhead.fill(null);
      distanceToAhead.fill(null);
    } else {
      const first = samples[0];
      const last = samples[samples.length - 1];

      for (let i = 0; i < len; i++) {
        const d = distances[i];

        if (d <= first.normDistance) {
          const speedMs = Math.max(first.speed / 3.6, 15);
          time[i] = Math.max(0, first.time - (first.normDistance - d) / speedMs);
          speed[i] = first.speed;
          throttle[i] = first.throttle;
          brake[i] = first.brake;
          drs[i] = first.drs;
          gear[i] = first.gear;
          rpm[i] = first.rpm;
          x[i] = first.x;
          y[i] = first.y;
          z[i] = first.z;
          accX[i] = first.accX;
          accY[i] = first.accY;
          accZ[i] = first.accZ;
          driverAhead[i] = first.driverAhead;
          distanceToAhead[i] = first.distanceToAhead;
          continue;
        }

        if (d >= last.normDistance) {
          const speedMs = Math.max(last.speed / 3.6, 15);
          time[i] = last.time + (d - last.normDistance) / speedMs;
          speed[i] = last.speed;
          throttle[i] = last.throttle;
          brake[i] = last.brake;
          drs[i] = last.drs;
          gear[i] = last.gear;
          rpm[i] = last.rpm;
          x[i] = last.x;
          y[i] = last.y;
          z[i] = last.z;
          accX[i] = last.accX;
          accY[i] = last.accY;
          accZ[i] = last.accZ;
          driverAhead[i] = last.driverAhead;
          distanceToAhead[i] = last.distanceToAhead;
          continue;
        }

        const lo = findBracketIndex(samples, d);
        const hi = Math.min(samples.length - 1, lo + 1);
        const a = samples[lo];
        const b = samples[hi];
        const span = b.normDistance - a.normDistance;
        const frac = span > 1e-9 ? (d - a.normDistance) / span : 0;

        // Linear interpolation for continuous telemetry channels
        time[i] = a.time + (b.time - a.time) * frac;
        speed[i] = a.speed + (b.speed - a.speed) * frac;
        throttle[i] = Math.max(0, Math.min(100, a.throttle + (b.throttle - a.throttle) * frac));
        rpm[i] = a.rpm + (b.rpm - a.rpm) * frac;
        x[i] = a.x + (b.x - a.x) * frac;
        y[i] = a.y + (b.y - a.y) * frac;
        z[i] = a.z + (b.z - a.z) * frac;
        accX[i] = a.accX + (b.accX - a.accX) * frac;
        accY[i] = a.accY + (b.accY - a.accY) * frac;
        accZ[i] = a.accZ + (b.accZ - a.accZ) * frac;

        // Nearest-neighbor for discrete channels
        const nearest = frac < 0.5 ? a : b;
        gear[i] = nearest.gear;
        brake[i] = nearest.brake;
        drs[i] = nearest.drs;
        driverAhead[i] = nearest.driverAhead;

        // Slipstream gap ahead interpolation (avoid interpolating across driver-ahead jumps)
        if (
          a.distanceToAhead != null &&
          b.distanceToAhead != null &&
          Math.abs(b.distanceToAhead - a.distanceToAhead) < 90
        ) {
          distanceToAhead[i] = a.distanceToAhead + (b.distanceToAhead - a.distanceToAhead) * frac;
        } else {
          distanceToAhead[i] = nearest.distanceToAhead;
        }
      }
    }

    const resolvedSeasonYear = input.seasonYear ?? seasonYear ?? null;
    const slotId = input.slotId ?? input.driverCode;
    const displayCode = input.displayCode ?? input.driverCode;
    const aeroMode: AeroMode =
      resolvedSeasonYear != null && resolvedSeasonYear >= 2026 && extracted.maxDrs === 0
        ? "active-aero-zones"
        : extracted.maxDrs > 0
          ? "drs"
          : "none";

    return {
      slotId,
      displayCode,
      driverCode: input.driverCode,
      driverName: input.driverName,
      team: input.team,
      teamColor: input.teamColor,
      traceColor: input.traceColor,
      isTeammateSecondary: input.isTeammateSecondary,
      seasonYear: resolvedSeasonYear,
      aeroMode,
      lapNumber: input.lapNumber,
      lapMeta: input.lapMeta,
      isReference: idx === 0,
      distances,
      time,
      delta: new Array<number>(len).fill(0),
      speed,
      throttle,
      brake,
      drs,
      gear,
      rpm,
      x,
      y,
      z,
      accX,
      accY,
      accZ,
      driverAhead,
      distanceToAhead,
      hasElevation,
      hasAcceleration,
      hasDirtyAir,
      stats,
    };
  });

  // Continuous time delta vs reference driver: Δt(d) = t_driver(d) - t_ref(d)
  const refAligned = alignedDrivers[0];
  if (refAligned) {
    for (let dIdx = 1; dIdx < alignedDrivers.length; dIdx++) {
      const drv = alignedDrivers[dIdx];
      for (let i = 0; i < distances.length; i++) {
        drv.delta[i] = drv.time[i] - refAligned.time[i];
      }
    }
  }

  return {
    stepMeters: validStep,
    maxDistance: finalMaxDistance,
    distances,
    drivers: alignedDrivers,
  };
}

export function sampleAlignedDriverAtDistance(
  driver: AlignedDriverTelemetry,
  distance: number,
): SampledTelemetryPoint {
  const { distances } = driver;
  const n = distances.length;
  if (n === 0) {
    return {
      distance: 0,
      time: 0,
      delta: 0,
      speed: 0,
      throttle: 0,
      brake: 0,
      drs: 0,
      gear: 0,
      rpm: 0,
      x: 0,
      y: 0,
      z: 0,
      accX: 0,
      accY: 0,
      driverAhead: null,
      distanceToAhead: null,
    };
  }

  const clamped = Math.max(distances[0], Math.min(distances[n - 1], distance));
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (distances[mid] <= clamped) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const span = distances[hi] - distances[lo];
  const t = span > 1e-9 ? (clamped - distances[lo]) / span : 0;
  const nearestIdx = t < 0.5 ? lo : hi;

  const gapLo = driver.distanceToAhead[lo];
  const gapHi = driver.distanceToAhead[hi];
  const distanceToAhead =
    gapLo != null && gapHi != null && Math.abs(gapHi - gapLo) < 90
      ? gapLo + (gapHi - gapLo) * t
      : driver.distanceToAhead[nearestIdx];

  return {
    distance: clamped,
    time: driver.time[lo] + (driver.time[hi] - driver.time[lo]) * t,
    delta: driver.delta[lo] + (driver.delta[hi] - driver.delta[lo]) * t,
    speed: driver.speed[lo] + (driver.speed[hi] - driver.speed[lo]) * t,
    throttle: driver.throttle[lo] + (driver.throttle[hi] - driver.throttle[lo]) * t,
    brake: driver.brake[nearestIdx],
    drs: driver.drs[nearestIdx],
    gear: driver.gear[nearestIdx],
    rpm: driver.rpm[lo] + (driver.rpm[hi] - driver.rpm[lo]) * t,
    x: driver.x[lo] + (driver.x[hi] - driver.x[lo]) * t,
    y: driver.y[lo] + (driver.y[hi] - driver.y[lo]) * t,
    z: driver.z[lo] + (driver.z[hi] - driver.z[lo]) * t,
    accX: driver.accX[lo] + (driver.accX[hi] - driver.accX[lo]) * t,
    accY: driver.accY[lo] + (driver.accY[hi] - driver.accY[lo]) * t,
    driverAhead: driver.driverAhead[nearestIdx],
    distanceToAhead,
  };
}

/**
 * Time-synced interpolation helper for 60fps Ghost Car Lap Replay.
 * Given elapsed time `t` (seconds), returns exact physical position & telemetry state.
 */
export function sampleDriverAtTime(
  driver: AlignedDriverTelemetry,
  elapsedSec: number,
): SampledTelemetryPoint {
  const { time, distances } = driver;
  const n = time.length;
  if (n === 0) {
    return {
      distance: 0,
      time: 0,
      delta: 0,
      speed: 0,
      throttle: 0,
      brake: 0,
      drs: 0,
      gear: 0,
      rpm: 0,
      x: 0,
      y: 0,
      z: 0,
      accX: 0,
      accY: 0,
      driverAhead: null,
      distanceToAhead: null,
    };
  }

  const clampedT = Math.max(time[0], Math.min(time[n - 1], elapsedSec));
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (time[mid] <= clampedT) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const span = time[hi] - time[lo];
  const frac = span > 1e-9 ? (clampedT - time[lo]) / span : 0;
  const nearestIdx = frac < 0.5 ? lo : hi;

  const gapLo = driver.distanceToAhead[lo];
  const gapHi = driver.distanceToAhead[hi];
  const distanceToAhead =
    gapLo != null && gapHi != null && Math.abs(gapHi - gapLo) < 90
      ? gapLo + (gapHi - gapLo) * frac
      : driver.distanceToAhead[nearestIdx];

  return {
    distance: distances[lo] + (distances[hi] - distances[lo]) * frac,
    time: clampedT,
    delta: driver.delta[lo] + (driver.delta[hi] - driver.delta[lo]) * frac,
    speed: driver.speed[lo] + (driver.speed[hi] - driver.speed[lo]) * frac,
    throttle: driver.throttle[lo] + (driver.throttle[hi] - driver.throttle[lo]) * frac,
    brake: driver.brake[nearestIdx],
    drs: driver.drs[nearestIdx],
    gear: driver.gear[nearestIdx],
    rpm: driver.rpm[lo] + (driver.rpm[hi] - driver.rpm[lo]) * frac,
    x: driver.x[lo] + (driver.x[hi] - driver.x[lo]) * frac,
    y: driver.y[lo] + (driver.y[hi] - driver.y[lo]) * frac,
    z: driver.z[lo] + (driver.z[hi] - driver.z[lo]) * frac,
    accX: driver.accX[lo] + (driver.accX[hi] - driver.accX[lo]) * frac,
    accY: driver.accY[lo] + (driver.accY[hi] - driver.accY[lo]) * frac,
    driverAhead: driver.driverAhead[nearestIdx],
    distanceToAhead,
  };
}

// ============================================================================
// Speed-Regime Pace DNA
// ============================================================================

const REGIME_ORDER: Array<{ key: SpeedRegimeKey; label: string }> = [
  { key: "Straight", label: "Straight (>275)" },
  { key: "High", label: "High (210–275)" },
  { key: "Medium", label: "Med (140–210)" },
  { key: "Low", label: "Low (<140)" },
];

function parseSectionRegime(raw: string | undefined): SpeedRegimeKey | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === "none") return null;
  if (lower.includes("straight") || lower.includes("flat")) return "Straight";
  if (lower.includes("high") || lower.includes("fast")) return "High";
  if (lower.includes("med")) return "Medium";
  if (lower.includes("low") || lower.includes("slow") || lower.includes("hairpin") || lower.includes("chicane")) {
    return "Low";
  }
  return null;
}

function classifySpeedBucket(speedKph: number): SpeedRegimeKey {
  if (speedKph > 275) return "Straight";
  if (speedKph >= 210) return "High";
  if (speedKph >= 140) return "Medium";
  return "Low";
}

export function computeSpeedRegimeDna(
  alignedDrivers: AlignedDriverTelemetry[],
  corners: TiCornersRaw | null | undefined,
): DriverSpeedRegimeDna[] {
  if (alignedDrivers.length === 0 || alignedDrivers[0].distances.length < 2) {
    return [];
  }

  const ref = alignedDrivers[0];
  const distances = ref.distances;
  const maxDist = Math.max(distances[distances.length - 1] ?? 1, 1);

  // Extract official circuit section classifications if available in corners.json
  const sections: Array<{ dStart: number; dEnd: number; regime: SpeedRegimeKey }> = [];
  if (corners?.SectionType && corners.SectionType.length >= 2) {
    const hasDist =
      Array.isArray(corners.SectionStartDistance) && Array.isArray(corners.SectionEndDistance);
    const hasPct =
      Array.isArray(corners.SectionStartPercent) && Array.isArray(corners.SectionEndPercent);

    if (hasDist || hasPct) {
      const len = corners.SectionType.length;
      for (let i = 0; i < len; i++) {
        const regime = parseSectionRegime(corners.SectionType[i]);
        if (!regime) continue;

        let dStart = hasDist ? toFiniteNumber(corners.SectionStartDistance?.[i]) : null;
        let dEnd = hasDist ? toFiniteNumber(corners.SectionEndDistance?.[i]) : null;

        if ((dStart == null || dEnd == null) && hasPct) {
          const pStart = toFiniteNumber(corners.SectionStartPercent?.[i]);
          const pEnd = toFiniteNumber(corners.SectionEndPercent?.[i]);
          if (pStart != null && pEnd != null) {
            const mult = pEnd <= 1.05 ? maxDist : maxDist / 100;
            dStart = pStart * mult;
            dEnd = pEnd * mult;
          }
        }

        if (dStart != null && dEnd != null && dEnd > dStart) {
          sections.push({ dStart, dEnd, regime });
        }
      }
    }
  }

  const segCount = distances.length - 1;
  const intervalRegimes = new Array<SpeedRegimeKey>(segCount);
  let sectionMatchedDist = 0;

  if (sections.length >= 2) {
    for (let i = 0; i < segCount; i++) {
      const midD = (distances[i] + distances[i + 1]) * 0.5;
      let matched: SpeedRegimeKey | null = null;
      for (let s = 0; s < sections.length; s++) {
        if (midD >= sections[s].dStart && midD <= sections[s].dEnd) {
          matched = sections[s].regime;
          break;
        }
      }
      if (matched) {
        intervalRegimes[i] = matched;
        sectionMatchedDist += distances[i + 1] - distances[i];
      } else {
        const avgSpd = (ref.speed[i] + ref.speed[i + 1]) * 0.5;
        intervalRegimes[i] = classifySpeedBucket(avgSpd);
      }
    }
  }

  const useSections = sections.length >= 2 && sectionMatchedDist >= maxDist * 0.5;
  if (!useSections) {
    for (let i = 0; i < segCount; i++) {
      const avgSpd = (ref.speed[i] + ref.speed[i + 1]) * 0.5;
      intervalRegimes[i] = classifySpeedBucket(avgSpd);
    }
  }

  return alignedDrivers.map((drv) => {
    const distByRegime: Record<SpeedRegimeKey, number> = {
      Straight: 0,
      High: 0,
      Medium: 0,
      Low: 0,
    };
    const deltaByRegime: Record<SpeedRegimeKey, number> = {
      Straight: 0,
      High: 0,
      Medium: 0,
      Low: 0,
    };

    for (let i = 0; i < segCount; i++) {
      const regime = intervalRegimes[i];
      const segDist = distances[i + 1] - distances[i];
      const dtRef = ref.time[i + 1] - ref.time[i];
      const dtDrv = drv.time[i + 1] - drv.time[i];
      distByRegime[regime] += segDist;
      deltaByRegime[regime] += drv.isReference ? 0 : dtDrv - dtRef;
    }

    const buckets: SpeedRegimeBucket[] = REGIME_ORDER.map(({ key, label }) => ({
      regime: key,
      label: useSections ? key : label,
      distanceM: Math.round(distByRegime[key]),
      pctLap: (distByRegime[key] / maxDist) * 100,
      deltaSec: deltaByRegime[key],
    }));

    const totalDeltaSec = buckets.reduce((sum, b) => sum + b.deltaSec, 0);

    return {
      slotId: drv.slotId,
      displayCode: drv.displayCode,
      driverCode: drv.driverCode,
      seasonYear: drv.seasonYear,
      traceColor: drv.traceColor,
      isReference: drv.isReference,
      source: useSections ? "sections" : "speed-buckets",
      buckets,
      totalDeltaSec,
    };
  });
}

// ============================================================================
// Straight Mode Distance Ranges (for Cockpit Speed Trace markArea bands)
// ============================================================================

export function computeStraightModeDistanceRanges(
  refDriver: AlignedDriverTelemetry | null | undefined,
  corners: TiCornersRaw | null | undefined,
): StraightModeDistanceRange[] {
  if (
    !refDriver ||
    refDriver.distances.length < 10 ||
    !corners?.StraightModeStartX ||
    !corners?.StraightModeStartY ||
    !corners?.StraightModeEndX ||
    !corners?.StraightModeEndY
  ) {
    return [];
  }

  const n = refDriver.distances.length;
  const maxDist = refDriver.distances[n - 1] ?? 1;

  // Estimate circuit spatial scale to reject mismatched coordinate spaces
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < n; i++) {
    if (refDriver.x[i] < minX) minX = refDriver.x[i];
    if (refDriver.x[i] > maxX) maxX = refDriver.x[i];
    if (refDriver.y[i] < minY) minY = refDriver.y[i];
    if (refDriver.y[i] > maxY) maxY = refDriver.y[i];
  }
  const spatialSpan = Math.max(maxX - minX, maxY - minY, 1);
  const maxSnapDist = spatialSpan * 0.09;

  const findNearest = (tx: number, ty: number): { idx: number; dist: number } => {
    let bestIdx = 0;
    let bestSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      const dx = refDriver.x[i] - tx;
      const dy = refDriver.y[i] - ty;
      const sq = dx * dx + dy * dy;
      if (sq < bestSq) {
        bestSq = sq;
        bestIdx = i;
      }
    }
    return { idx: bestIdx, dist: Math.sqrt(bestSq) };
  };

  const zCount = Math.min(
    corners.StraightModeStartX.length,
    corners.StraightModeStartY.length,
    corners.StraightModeEndX.length,
    corners.StraightModeEndY.length,
  );

  const out: StraightModeDistanceRange[] = [];

  for (let z = 0; z < zCount; z++) {
    const sx = toFiniteNumber(corners.StraightModeStartX[z]);
    const sy = toFiniteNumber(corners.StraightModeStartY[z]);
    const ex = toFiniteNumber(corners.StraightModeEndX[z]);
    const ey = toFiniteNumber(corners.StraightModeEndY[z]);
    if (sx == null || sy == null || ex == null || ey == null) continue;

    const startSnap = findNearest(sx, sy);
    const endSnap = findNearest(ex, ey);
    if (startSnap.dist > maxSnapDist || endSnap.dist > maxSnapDist) continue;

    const dStart = refDriver.distances[startSnap.idx];
    const dEnd = refDriver.distances[endSnap.idx];
    const zoneNum = Math.round(toFiniteNumber(corners.StraightModeZoneNumber?.[z]) ?? z + 1);
    const label = `SM${zoneNum}`;

    if (dEnd > dStart + 40 && dEnd - dStart <= maxDist * 0.45) {
      out.push({ zoneNumber: zoneNum, label, dStart, dEnd });
    } else if (dStart > dEnd + 40) {
      // Wrap-around across Start/Finish line
      const wrapLen = maxDist - dStart + dEnd;
      if (wrapLen <= maxDist * 0.45) {
        if (maxDist - dStart > 30) {
          out.push({ zoneNumber: zoneNum, label, dStart, dEnd: maxDist });
        }
        if (dEnd > 30) {
          out.push({ zoneNumber: zoneNum, label, dStart: 0, dEnd });
        }
      }
    }
  }

  return out;
}

// ============================================================================
// Track Dominance Computation (Adaptive Mini-Sectors)
// ============================================================================

export function computeTrackDominance(
  alignedDrivers: AlignedDriverTelemetry[],
  miniSectorCount?: number,
): TrackDominanceResult {
  if (alignedDrivers.length === 0 || alignedDrivers[0].distances.length < 2) {
    return {
      miniSectorCount: miniSectorCount ? Math.max(4, Math.round(miniSectorCount)) : 24,
      miniSectors: [],
      driverSummaries: [],
      points: [],
    };
  }

  const ref = alignedDrivers[0];
  const distances = ref.distances;
  const maxDist = distances[distances.length - 1];
  const count = Math.max(
    4,
    Math.round(miniSectorCount ?? computeAdaptiveMiniSectorCount(maxDist)),
  );
  const sectorLen = maxDist / count;

  const miniSectors: MiniSectorDominance[] = [];
  const winCounts = new Map<string, number>();
  for (const drv of alignedDrivers) {
    winCounts.set(drv.slotId, 0);
  }

  for (let s = 0; s < count; s++) {
    const dStart = s * sectorLen;
    const dEnd = s === count - 1 ? maxDist : (s + 1) * sectorLen;

    const driverTimes: Record<string, number> = {};
    const driverAvgSpeeds: Record<string, number> = {};

    const ranked: Array<{
      slotId: string;
      displayCode: string;
      color: string;
      dt: number;
      avgSpeed: number;
    }> = [];

    for (const drv of alignedDrivers) {
      const tStart = interpolateNumberArrayAt(drv.distances, drv.time, dStart);
      const tEnd = interpolateNumberArrayAt(drv.distances, drv.time, dEnd);
      const dt = Math.max(0.001, tEnd - tStart);
      driverTimes[drv.slotId] = dt;

      let speedSum = 0;
      let speedCount = 0;
      for (let i = 0; i < drv.distances.length; i++) {
        const d = drv.distances[i];
        if (d >= dStart && d <= dEnd) {
          speedSum += drv.speed[i];
          speedCount++;
        }
      }
      const avgSpeed =
        speedCount > 0
          ? speedSum / speedCount
          : interpolateNumberArrayAt(drv.distances, drv.speed, (dStart + dEnd) / 2);
      driverAvgSpeeds[drv.slotId] = avgSpeed;

      ranked.push({
        slotId: drv.slotId,
        displayCode: drv.displayCode,
        color: drv.traceColor,
        dt,
        avgSpeed,
      });
    }

    ranked.sort((a, b) => {
      if (Math.abs(a.dt - b.dt) > 0.0005) return a.dt - b.dt;
      return b.avgSpeed - a.avgSpeed;
    });

    const winner = ranked[0];
    const runnerUp = ranked[1];
    const marginSec = runnerUp ? Math.max(0, runnerUp.dt - winner.dt) : 0;

    winCounts.set(winner.slotId, (winCounts.get(winner.slotId) ?? 0) + 1);

    miniSectors.push({
      index: s,
      dStart,
      dEnd,
      winnerSlotId: winner.slotId,
      winnerCode: winner.displayCode,
      winnerColor: winner.color,
      winnerTimeSec: winner.dt,
      marginSec,
      driverTimes,
      driverAvgSpeeds,
    });
  }

  const driverSummaries: DriverDominanceSummary[] = alignedDrivers.map((drv) => {
    const sectorsWon = winCounts.get(drv.slotId) ?? 0;
    return {
      slotId: drv.slotId,
      displayCode: drv.displayCode,
      driverCode: drv.driverCode,
      driverName: drv.driverName,
      seasonYear: drv.seasonYear,
      traceColor: drv.traceColor,
      teamColor: drv.teamColor,
      sectorsWon,
      totalSectors: count,
      sharePct: count > 0 ? (sectorsWon / count) * 100 : 0,
    };
  });

  const points: TrackDominancePoint[] = ref.distances.map((d, idx) => {
    const msIdx = Math.min(count - 1, Math.max(0, Math.floor((d / Math.max(maxDist, 1)) * count)));
    const ms = miniSectors[msIdx];
    return {
      x: ref.x[idx],
      y: ref.y[idx],
      distance: d,
      miniSectorIndex: msIdx,
      winnerSlotId: ms?.winnerSlotId ?? ref.slotId,
      winnerCode: ms?.winnerCode ?? ref.displayCode,
      winnerColor: ms?.winnerColor ?? ref.traceColor,
    };
  });

  return {
    miniSectorCount: count,
    miniSectors,
    driverSummaries,
    points,
  };
}

// ============================================================================
// Canonical Corner Distance Snapping (MVDistance Drift Guard for Baku / Suzuka)
// ============================================================================

/**
 * Resolves a corner's canonical lap distance onto [0, maxDistance].
 * When MultiViewer `MVDistance` is available and FastF1 `Distance` is missing or deviates
 * by > 55m (e.g. Baku 2,796m parallel-straight snap drift or Suzuka 421m figure-8 crossover drift),
 * scales `MVDistance` proportionally onto `maxDistance`.
 */
export function resolveCanonicalCornerDistance(
  corners: TiCornersRaw | null | undefined,
  idx: number,
  maxDistance: number,
): number | null {
  if (!corners || idx < 0) return null;

  const rawDist = toFiniteNumber(corners.Distance?.[idx]);
  const rawMv = toFiniteNumber(corners.MVDistance?.[idx]);
  const hasValidLimit = Number.isFinite(maxDistance) && maxDistance > 0;

  if (rawMv == null || rawMv < 0) {
    if (rawDist == null || rawDist < 0) return null;
    return hasValidLimit ? Math.min(rawDist, maxDistance) : rawDist;
  }

  if (!hasValidLimit) {
    return rawDist != null && rawDist >= 0 ? rawDist : rawMv;
  }

  // Determine the unit scale of MVDistance across all valid corners
  const mvArr = corners.MVDistance ?? [];
  const distArr = corners.Distance ?? [];
  let maxMv = 0;
  const ratios: number[] = [];

  for (let i = 0; i < mvArr.length; i++) {
    const mv = toFiniteNumber(mvArr[i]);
    if (mv == null || mv < 0) continue;
    if (mv > maxMv) maxMv = mv;
    const d = toFiniteNumber(distArr[i]);
    if (d != null && d > 100 && mv > 100 && d <= maxDistance * 1.15) {
      ratios.push(d / mv);
    }
  }

  if (maxMv <= 0) {
    return rawDist != null && rawDist >= 0 ? Math.min(rawDist, maxDistance) : 0;
  }

  let medRatio: number | null = null;
  if (ratios.length > 0) {
    ratios.sort((a, b) => a - b);
    const mid = Math.floor(ratios.length / 2);
    medRatio =
      ratios.length % 2 === 1 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) * 0.5;
  }

  let mvScale: number;
  if (maxMv <= 1.05) {
    // Normalized [0..1] track progress
    mvScale = maxDistance;
  } else if (maxMv <= 105) {
    // Percentage [0..100] track progress
    mvScale = maxDistance / 100;
  } else if (maxMv > maxDistance * 4) {
    // Decimeters / FastF1 raw XY arc units (~10x meters)
    let polyLen = 0;
    if (corners.TrackX && corners.TrackY) {
      const tLen = Math.min(corners.TrackX.length, corners.TrackY.length);
      for (let i = 1; i < tLen; i++) {
        const x0 = toFiniteNumber(corners.TrackX[i - 1]);
        const y0 = toFiniteNumber(corners.TrackY[i - 1]);
        const x1 = toFiniteNumber(corners.TrackX[i]);
        const y1 = toFiniteNumber(corners.TrackY[i]);
        if (x0 != null && y0 != null && x1 != null && y1 != null) {
          polyLen += Math.hypot(x1 - x0, y1 - y0);
        }
      }
    }
    if (polyLen > maxMv * 0.85 && polyLen < maxMv * 2.5) {
      mvScale = maxDistance / polyLen;
    } else if (medRatio != null && medRatio >= 0.04 && medRatio <= 0.25) {
      mvScale = medRatio;
    } else {
      mvScale = maxDistance / maxMv;
    }
  } else {
    // Meters along MultiViewer canonical centerline
    let maxSecEnd = 0;
    if (corners.SectionEndDistance) {
      for (const v of corners.SectionEndDistance) {
        const n = toFiniteNumber(v);
        if (n != null && n > maxSecEnd) maxSecEnd = n;
      }
    }

    if (
      maxSecEnd >= maxDistance * 0.7 &&
      maxSecEnd <= maxDistance * 1.3 &&
      maxMv <= maxSecEnd * 1.08
    ) {
      mvScale = maxDistance / maxSecEnd;
    } else if (medRatio != null && medRatio >= 0.88 && medRatio <= 1.12) {
      mvScale = medRatio;
    } else if (maxMv > maxDistance) {
      mvScale = maxDistance / maxMv;
    } else {
      mvScale = 1;
    }
  }

  const scaledMv = Math.max(0, Math.min(maxDistance, rawMv * mvScale));

  if (rawDist == null || rawDist < 0 || rawDist > maxDistance * 1.05) {
    return scaledMv;
  }

  if (Math.abs(rawDist - scaledMv) > 55) {
    return scaledMv;
  }

  return Math.min(rawDist, maxDistance);
}

// ============================================================================
// Corner-by-Corner Analysis (Midpoint-Clamped Chicane Windows + Trail-Brake Safe)
// ============================================================================

export function computeCornerMetrics(
  alignedDrivers: AlignedDriverTelemetry[],
  corners: TiCornersRaw | null | undefined,
): CornerComparisonRow[] {
  if (
    !corners ||
    !corners.CornerNumber ||
    (!corners.Distance && !corners.MVDistance) ||
    alignedDrivers.length === 0
  ) {
    return [];
  }

  const count = corners.CornerNumber.length;
  if (count === 0) return [];

  const maxDist = alignedDrivers[0].distances[alignedDrivers[0].distances.length - 1] ?? 0;
  if (maxDist <= 0) return [];

  // Collect and sort corners by canonical distance FIRST so adjacent midpoint clamping works on tight chicanes
  const parsedCorners: Array<{
    cornerNumber: number;
    label: string;
    distance: number;
    x: number | null;
    y: number | null;
    angle: number | null;
  }> = [];

  for (let i = 0; i < count; i++) {
    const cornerNumber = toFiniteNumber(corners.CornerNumber[i]);
    const cornerDistance = resolveCanonicalCornerDistance(corners, i, maxDist);
    if (cornerNumber == null || cornerDistance == null) continue;

    const letterRaw = corners.CornerLetter?.[i];
    const labelRaw = corners.CornerLabel?.[i];
    const letter =
      letterRaw && String(letterRaw).trim() !== "" && String(letterRaw).trim() !== "None"
        ? String(letterRaw).trim()
        : "";
    let label = `T${Math.round(cornerNumber)}${letter}`;
    if (labelRaw && String(labelRaw).trim() !== "" && String(labelRaw).trim() !== "None") {
      const cleaned = String(labelRaw).trim();
      label = cleaned.toUpperCase().startsWith("T") ? cleaned : `T${cleaned}`;
    }

    parsedCorners.push({
      cornerNumber: Math.round(cornerNumber),
      label,
      distance: cornerDistance,
      x: toFiniteNumber(corners.X?.[i]),
      y: toFiniteNumber(corners.Y?.[i]),
      angle: toFiniteNumber(corners.Angle?.[i]),
    });
  }

  parsedCorners.sort((a, b) => a.distance - b.distance || a.cornerNumber - b.cornerNumber);

  const rows: CornerComparisonRow[] = [];

  for (let i = 0; i < parsedCorners.length; i++) {
    const corner = parsedCorners[i];
    const cornerDistance = corner.distance;

    // Clamp search window to midpoint between adjacent corners (never exceeding ±80m)
    const prevMid = i > 0 ? (parsedCorners[i - 1].distance + cornerDistance) * 0.5 : 0;
    const nextMid =
      i < parsedCorners.length - 1
        ? (cornerDistance + parsedCorners[i + 1].distance) * 0.5
        : maxDist;

    const winStart = Math.max(0, Math.min(cornerDistance, Math.max(prevMid, cornerDistance - 80)));
    const winEnd = Math.min(maxDist, Math.max(cornerDistance, Math.min(nextMid, cornerDistance + 80)));

    const entryDist = Math.max(0, cornerDistance - 120);
    const exitDist = Math.min(maxDist, cornerDistance + 100);

    const metrics: Record<string, CornerDriverMetric> = {};
    let fastestSlotId: string | null = null;
    let fastestDriverCode: string | null = null;
    let bestApexSpeed = -1;

    for (const drv of alignedDrivers) {
      let minSpeedKph = Number.POSITIVE_INFINITY;
      let apexDistance = cornerDistance;
      let minGear = 8;
      let foundInWindow = false;

      for (let k = 0; k < drv.distances.length; k++) {
        const d = drv.distances[k];
        if (d < winStart || d > winEnd) continue;
        foundInWindow = true;
        if (drv.speed[k] < minSpeedKph) {
          minSpeedKph = drv.speed[k];
          apexDistance = d;
        }
        if (drv.gear[k] > 0 && drv.gear[k] < minGear) {
          minGear = drv.gear[k];
        }
      }

      if (!foundInWindow) {
        const sample = sampleAlignedDriverAtDistance(drv, cornerDistance);
        minSpeedKph = sample.speed;
        apexDistance = cornerDistance;
        minGear = sample.gear || 1;
      }

      const entrySpeedKph = interpolateNumberArrayAt(drv.distances, drv.speed, entryDist);
      const exitSpeedKph = interpolateNumberArrayAt(drv.distances, drv.speed, exitDist);

      // Braking initiation scan within [cornerDistance - 240m, apexDistance + 10m]
      // Allows 1-sample trail-braking flickers without truncating braking zone
      const brakeScanStart = Math.max(0, cornerDistance - 240);
      const brakeScanEnd = Math.min(maxDist, apexDistance + 10);
      let brakingPointDistance: number | null = null;

      let lastBrakeIdx = -1;
      for (let k = drv.distances.length - 1; k >= 0; k--) {
        const d = drv.distances[k];
        if (d > brakeScanEnd) continue;
        if (d < brakeScanStart) break;
        if (drv.brake[k] > 0) {
          lastBrakeIdx = k;
          break;
        }
      }

      if (lastBrakeIdx >= 0) {
        let startIdx = lastBrakeIdx;
        while (startIdx > 0 && drv.distances[startIdx - 1] >= brakeScanStart) {
          if (drv.brake[startIdx - 1] > 0) {
            startIdx--;
          } else if (
            startIdx > 1 &&
            drv.distances[startIdx - 2] >= brakeScanStart &&
            drv.brake[startIdx - 2] > 0
          ) {
            startIdx -= 2;
          } else {
            break;
          }
        }
        brakingPointDistance = drv.distances[startIdx];
      }

      const brakingBeforeCornerM =
        brakingPointDistance != null ? Math.round(cornerDistance - brakingPointDistance) : null;

      metrics[drv.slotId] = {
        slotId: drv.slotId,
        displayCode: drv.displayCode,
        driverCode: drv.driverCode,
        traceColor: drv.traceColor,
        teamColor: drv.teamColor,
        minSpeedKph,
        apexDistance,
        entrySpeedKph,
        exitSpeedKph,
        minGear,
        brakingPointDistance,
        brakingBeforeCornerM,
      };

      if (minSpeedKph > bestApexSpeed) {
        bestApexSpeed = minSpeedKph;
        fastestSlotId = drv.slotId;
        fastestDriverCode = drv.displayCode;
      }
    }

    const orderedDrivers = alignedDrivers.map((d) => d.slotId);
    const d1 = orderedDrivers[0] ? metrics[orderedDrivers[0]] : undefined;
    const d2 = orderedDrivers[1] ? metrics[orderedDrivers[1]] : undefined;
    const d3 = orderedDrivers[2] ? metrics[orderedDrivers[2]] : undefined;

    rows.push({
      cornerNumber: corner.cornerNumber,
      label: corner.label,
      distance: Math.round(cornerDistance),
      x: corner.x,
      y: corner.y,
      angle: corner.angle,
      metrics,
      orderedDrivers,
      fastestSlotId,
      fastestDriverCode,
      deltaD2VsD1Kph: d1 && d2 ? d2.minSpeedKph - d1.minSpeedKph : null,
      deltaD3VsD1Kph: d1 && d3 ? d3.minSpeedKph - d1.minSpeedKph : null,
    });
  }

  return rows;
}
