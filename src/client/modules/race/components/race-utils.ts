import type {
  EntrantInfo,
  RaceDetailResponse,
  SessionLapsBundleResponse,
  TiDriverEntry,
  TiOvertakesRaw,
  TiRcmRaw,
  TiSessionInfo,
  TiTeamRadioRaw,
  TiWeather,
} from "@shared/types";
import {
  COMPOUND_COLORS,
  SESSION_ORDER,
  TRACK_STATUS_MAP,
  getConstructorColor,
  normalizeHexColor,
} from "@shared/f1-constants";
import { api } from "@/lib/api";
import { radioClipFilename } from "@shared/radio-clip";

// ============================================================
// Primitive Safe Coercion Helpers (TracingInsights real data)
// ============================================================

export function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") {
    return Number.isFinite(v) ? v : null;
  }
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (
      !trimmed ||
      trimmed === "None" ||
      trimmed === "null" ||
      trimmed === "NaN" ||
      trimmed === "N/A"
    ) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function toBool(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const lower = v.trim().toLowerCase();
    return lower === "true" || lower === "1" || lower === "yes";
  }
  return false;
}

export function toCleanStr(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s || s === "None" || s === "null" || s === "NaN") return null;
  return s;
}

export function normalizeCompound(raw: unknown): string {
  const s = toCleanStr(raw)?.toUpperCase();
  if (!s) return "UNKNOWN";
  if (s.startsWith("SOFT") || s === "S") return "SOFT";
  if (s.startsWith("MED") || s === "M") return "MEDIUM";
  if (s.startsWith("HARD") || s === "H") return "HARD";
  if (s.startsWith("INTER") || s === "I") return "INTERMEDIATE";
  if (s.startsWith("WET") || s === "W") return "WET";
  return COMPOUND_COLORS[s] ? s : "UNKNOWN";
}

export function isRaceLikeSession(session: string): boolean {
  return session === "Race" || session === "Sprint";
}

export function isQualifyingLikeSession(session: string): boolean {
  return (
    session === "Qualifying" ||
    session === "Sprint Qualifying" ||
    session === "Sprint Shootout"
  );
}

export function sortSessionsChronologically(sessions: string[]): string[] {
  const orderIndex = new Map<string, number>(SESSION_ORDER.map((s, idx) => [s, idx]));
  return [...sessions].sort((a, b) => {
    const ai = orderIndex.get(a) ?? 99;
    const bi = orderIndex.get(b) ?? 99;
    if (ai !== bi) return ai - bi;
    return a.localeCompare(b);
  });
}

export function formatSessionClock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const totalSec = Math.round(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatUtcTimeShort(isoOrStr: string | null | undefined): string {
  const clean = toCleanStr(isoOrStr);
  if (!clean) return "—";
  const match = clean.match(/(\d{2}:\d{2}:\d{2})/);
  if (match) return `${match[1]} UTC`;
  return clean;
}

export function parseIsoUtcMs(raw: string | null | undefined): number | null {
  const clean = toCleanStr(raw);
  if (!clean) return null;
  let iso = clean.replace(" ", "T");
  // Clamp microsecond precision to 3ms digits for consistent Date.parse
  iso = iso.replace(/\.(\d{3})\d+/, ".$1");
  // Append Z if no timezone offset is specified
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) {
    iso = `${iso}Z`;
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function parseMiniSectorSegment(
  raw: string | number[] | null | undefined,
): string[] {
  if (raw == null) return [];

  const mapOpenF1Code = (val: number, hasLargeCodes: boolean): string => {
    if (hasLargeCodes) {
      if (val === 2051) return "3";
      if (val === 2049) return "1";
      if (val === 2048) return "0";
      if (val === 2064) return "5";
      return "7";
    }
    const s = String(Math.round(val));
    return s === "0" || s === "1" || s === "3" || s === "5" || s === "7" ? s : "7";
  };

  if (Array.isArray(raw)) {
    const nums = raw.map((x) => toNum(x)).filter((x): x is number => x !== null);
    if (nums.length === 0) return [];
    const hasLarge = nums.some((x) => x >= 2000);
    return nums.map((x) => mapOpenF1Code(x, hasLarge));
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "None" || trimmed === "null" || trimmed === "NaN") {
      return [];
    }
    if (/^[0-9]+$/.test(trimmed)) {
      return trimmed.split("");
    }
    if (trimmed.includes(",")) {
      const nums = trimmed
        .split(",")
        .map((p) => toNum(p))
        .filter((x): x is number => x !== null);
      if (nums.length === 0) return [];
      const hasLarge = nums.some((x) => x >= 2000);
      return nums.map((x) => mapOpenF1Code(x, hasLarge));
    }
  }

  return [];
}

// ============================================================
// Normalized Domain Models for Race Explorer
// ============================================================

export interface DriverMeta {
  code: string;
  driverId: string | null;
  fullName: string;
  shortName: string;
  teamName: string;
  constructorId: string | null;
  teamColor: string;
  driverNumber: string | null;
  finishOrder: number;
  finishPositionNumber: number | null;
  finishPositionText: string | null;
  reasonRetired: string | null;
  gridPosition: number | null;
  gridPositionText: string | null;
  gridPenaltyPositions: number | null;
  isTeammateSecond: boolean;
  headshotUrl: string | null;
  driverImagePath: string | null;
  carImagePath: string | null;
}

export interface ParsedLap {
  driverCode: string;
  driverNumber: string | null;
  teamName: string;
  teamColor: string;
  lap: number;
  timeSec: number | null;
  stint: number | null;
  compound: string;
  tyreLife: number | null;
  fresh: boolean;
  position: number | null;
  status: string;
  isPersonalBest: boolean;
  sessionTimeSec: number | null;
  lapStartTimeSec: number | null;
  lapStartDate: string | null;
  pitOutSec: number | null;
  pitInSec: number | null;
  isPitIn: boolean;
  isPitOut: boolean;
  isDeleted: boolean;
  deletedReason: string | null;
  qualiSegment: string | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  ms1: string[];
  ms2: string[];
  ms3: string[];
  miniSectors: string[];
  vi1: number | null;
  vi2: number | null;
  vfl: number | null;
  vst: number | null;
}

export interface TrackStatusBand {
  startLap: number;
  endLap: number;
  status: "4" | "5" | "6";
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
}

export interface DriverStint {
  driverCode: string;
  stintNumber: number;
  compound: string;
  startLap: number;
  endLap: number;
  lapCount: number;
  startTyreLife: number | null;
  endTyreLife: number | null;
  fresh: boolean;
  pitAtEnd: boolean;
}

export interface ParsedOvertakeEvent {
  index: number;
  timeSec: number | null;
  lap: number | null;
  overtaker: string;
  overtaken: string;
  position: number | null;
  sector: number | null;
  miniSector: number | null;
  exclusionCode: number;
}

export interface DriverOvertakeNetRow {
  driverCode: string;
  made: number;
  lost: number;
  net: number;
}

export interface OvertakeSummaryStats {
  events: ParsedOvertakeEvent[];
  perLap: Map<number, number>;
  perSector: { start: number; s1: number; s2: number; s3: number };
  perMiniSector: Map<number, number>;
  topOvertakers: Array<{ driverCode: string; count: number }>;
  mostOvertaken: Array<{ driverCode: string; count: number }>;
  netLeaderboard: DriverOvertakeNetRow[];
}

export interface ParsedOvertakesResult extends OvertakeSummaryStats {
  allEventsCount: number;
  pitUndercutEvents: ParsedOvertakeEvent[];
  totalsMade: Map<string, number>;
  totalsLost: Map<string, number>;
}

export interface ParsedRcmRow {
  id: string;
  time: string;
  category: string;
  message: string;
  status: string | null;
  flag: string | null;
  scope: string | null;
  sector: number | null;
  driverNumber: string | null;
  lap: number | null;
  badgeType:
    | "RED"
    | "DOUBLE YELLOW"
    | "YELLOW"
    | "SC/VSC"
    | "CHEQUERED"
    | "CLEAR"
    | "PENALTY"
    | "INVESTIGATION"
    | "BLUE"
    | "TRACK LIMITS"
    | "INFO";
}

export interface ParsedRadioClip {
  id: string;
  driverCode: string;
  driverNumber: string | null;
  utc: string;
  audioUrl: string;
  fallbackUrl: string | null;
  transcript: string | null;
  label: string;
  sessionSec: number | null;
  lapNumber: number | null;
  position: number | null;
  compound: string | null;
  tyreLife: number | null;
  trackFlag: "SC" | "VSC" | "RED" | "YELLOW" | null;
  phase: "pre" | "live" | "post" | null;
}

export interface WeatherSummary {
  avgTrackTemp: number | null;
  minTrackTemp: number | null;
  maxTrackTemp: number | null;
  avgAirTemp: number | null;
  avgHumidity: number | null;
  maxWindSpeed: number | null;
  /** True when at least RAIN_SHARE_MIN of the active samples report rain. */
  hasRain: boolean;
  /** Share (0..1) of active samples that report rain. */
  rainShare: number;
}

// ============================================================
// Driver Metadata Builder (merges RaceDetail + Entrants + TI)
// ============================================================

export function buildDriverMetaMap(
  raceDetail: RaceDetailResponse | null,
  sessionBundle: SessionLapsBundleResponse | null,
  activeSession: string,
): Map<string, DriverMeta> {
  const map = new Map<string, DriverMeta>();

  // 1. Seed from TI session drivers
  const tiDrivers: TiDriverEntry[] = sessionBundle?.drivers ?? [];
  tiDrivers.forEach((d, idx) => {
    const code = toCleanStr(d.driver)?.toUpperCase();
    if (!code) return;
    const fn = toCleanStr(d.fn) ?? "";
    const ln = toCleanStr(d.ln) ?? "";
    const fullName = `${fn} ${ln}`.trim() || code;
    map.set(code, {
      code,
      driverId: null,
      fullName,
      shortName: ln || code,
      teamName: toCleanStr(d.team) ?? "Unknown Team",
      constructorId: null,
      teamColor: normalizeHexColor(d.tc, "#71717a"),
      driverNumber: toCleanStr(d.dn),
      finishOrder: 100 + idx,
      finishPositionNumber: null,
      finishPositionText: null,
      reasonRetired: null,
      gridPosition: null,
      gridPositionText: null,
      gridPenaltyPositions: null,
      isTeammateSecond: false,
      headshotUrl: toCleanStr(d.url),
      driverImagePath: null,
      carImagePath: null,
    });
  });

  // 2. Enrich from Season Entrants (avatars, car renders, constructor colors)
  const entrants: EntrantInfo[] = raceDetail?.entrants ?? [];
  entrants.forEach((ent, idx) => {
    const code = toCleanStr(ent.driverCode)?.toUpperCase();
    if (!code) return;
    const teamColor = getConstructorColor(ent.constructorId, ent.teamColor);
    const existing = map.get(code);
    if (existing) {
      existing.driverId = ent.driverId || existing.driverId;
      existing.fullName = ent.fullName || existing.fullName;
      existing.shortName = ent.lastName || existing.shortName;
      existing.teamName = ent.teamName || existing.teamName;
      existing.constructorId = ent.constructorId || existing.constructorId;
      existing.teamColor = teamColor;
      if (ent.driverNumber != null) existing.driverNumber = String(ent.driverNumber);
      existing.driverImagePath = toCleanStr(ent.driverImagePath) ?? existing.driverImagePath;
      existing.headshotUrl = toCleanStr(ent.headshotUrl) ?? existing.headshotUrl;
      existing.carImagePath = toCleanStr(ent.carImagePath) ?? existing.carImagePath;
    } else {
      map.set(code, {
        code,
        driverId: ent.driverId,
        fullName: ent.fullName,
        shortName: ent.lastName || code,
        teamName: ent.teamName,
        constructorId: ent.constructorId,
        teamColor,
        driverNumber: ent.driverNumber != null ? String(ent.driverNumber) : null,
        finishOrder: 300 + idx,
        finishPositionNumber: null,
        finishPositionText: null,
        reasonRetired: null,
        gridPosition: null,
        gridPositionText: null,
        gridPenaltyPositions: null,
        isTeammateSecond: false,
        headshotUrl: toCleanStr(ent.headshotUrl),
        driverImagePath: toCleanStr(ent.driverImagePath),
        carImagePath: toCleanStr(ent.carImagePath),
      });
    }
  });

  // 3. Enrich with official classification from RaceDetailResponse
  const enrichFromRaceRows = (
    rows: RaceDetailResponse["raceResults"],
    applyOrder: boolean,
  ) => {
    rows.forEach((r) => {
      const code = r.driverCode.toUpperCase();
      const existing = map.get(code);
      const teamColor = getConstructorColor(r.constructorId, r.teamColor);
      const parts = r.driverName.split(" ");
      const shortName = parts.length > 1 ? parts[parts.length - 1] : r.driverName;
      if (existing) {
        existing.driverId = r.driverId || existing.driverId;
        existing.fullName = r.driverName || existing.fullName;
        existing.shortName = shortName || existing.shortName;
        existing.teamName = r.teamName || existing.teamName;
        existing.constructorId = r.constructorId;
        existing.teamColor = teamColor;
        if (r.driverNumber != null) existing.driverNumber = String(r.driverNumber);
        if (applyOrder) {
          existing.finishOrder = r.positionDisplayOrder;
          existing.finishPositionNumber = r.positionNumber;
          existing.finishPositionText = r.positionText;
          existing.reasonRetired = r.reasonRetired;
          existing.gridPosition = r.gridPosition;
          existing.gridPositionText = toCleanStr(r.gridPositionText);
          existing.gridPenaltyPositions = r.gridPenaltyPositions ?? null;
        }
      } else {
        map.set(code, {
          code,
          driverId: r.driverId,
          fullName: r.driverName,
          shortName,
          teamName: r.teamName,
          constructorId: r.constructorId,
          teamColor,
          driverNumber: r.driverNumber != null ? String(r.driverNumber) : null,
          finishOrder: applyOrder ? r.positionDisplayOrder : 200 + r.positionDisplayOrder,
          finishPositionNumber: applyOrder ? r.positionNumber : null,
          finishPositionText: applyOrder ? r.positionText : null,
          reasonRetired: applyOrder ? r.reasonRetired : null,
          gridPosition: applyOrder ? r.gridPosition : null,
          gridPositionText: applyOrder ? toCleanStr(r.gridPositionText) : null,
          gridPenaltyPositions: applyOrder ? (r.gridPenaltyPositions ?? null) : null,
          isTeammateSecond: false,
          headshotUrl: null,
          driverImagePath: null,
          carImagePath: null,
        });
      }
    });
  };

  const enrichFromQualiRows = (
    rows: RaceDetailResponse["qualifyingResults"],
    applyOrder: boolean,
  ) => {
    rows.forEach((r) => {
      const code = r.driverCode.toUpperCase();
      const existing = map.get(code);
      const teamColor = getConstructorColor(r.constructorId, r.teamColor);
      const parts = r.driverName.split(" ");
      const shortName = parts.length > 1 ? parts[parts.length - 1] : r.driverName;
      if (existing) {
        existing.driverId = r.driverId || existing.driverId;
        existing.fullName = r.driverName || existing.fullName;
        existing.shortName = shortName || existing.shortName;
        existing.teamName = r.teamName || existing.teamName;
        existing.constructorId = r.constructorId;
        existing.teamColor = teamColor;
        if (r.driverNumber != null) existing.driverNumber = String(r.driverNumber);
        if (applyOrder) {
          existing.finishOrder = r.positionDisplayOrder;
          existing.finishPositionNumber = r.positionNumber;
          existing.finishPositionText = r.positionText;
        }
      } else {
        map.set(code, {
          code,
          driverId: r.driverId,
          fullName: r.driverName,
          shortName,
          teamName: r.teamName,
          constructorId: r.constructorId,
          teamColor,
          driverNumber: r.driverNumber != null ? String(r.driverNumber) : null,
          finishOrder: applyOrder ? r.positionDisplayOrder : 250 + r.positionDisplayOrder,
          finishPositionNumber: applyOrder ? r.positionNumber : null,
          finishPositionText: applyOrder ? r.positionText : null,
          reasonRetired: null,
          gridPosition: null,
          gridPositionText: null,
          gridPenaltyPositions: null,
          isTeammateSecond: false,
          headshotUrl: null,
          driverImagePath: null,
          carImagePath: null,
        });
      }
    });
  };

  if (raceDetail) {
    const isSprint = activeSession === "Sprint";
    const isQuali = activeSession === "Qualifying";
    const isSprintQuali =
      activeSession === "Sprint Qualifying" || activeSession === "Sprint Shootout";
    const isRace = activeSession === "Race";

    if (raceDetail.qualifyingResults.length > 0) {
      enrichFromQualiRows(raceDetail.qualifyingResults, isQuali);
    }
    if (raceDetail.sprintQualifyingResults.length > 0) {
      enrichFromQualiRows(raceDetail.sprintQualifyingResults, isSprintQuali);
    }
    if (raceDetail.sprintResults.length > 0) {
      enrichFromRaceRows(raceDetail.sprintResults, isSprint);
    }
    if (raceDetail.raceResults.length > 0) {
      enrichFromRaceRows(
        raceDetail.raceResults,
        isRace || (!isSprint && !isQuali && !isSprintQuali),
      );
    }
  }

  // 4. Assign teammate #2 flag per team (ordered by finishOrder)
  const sorted = [...map.values()].sort((a, b) => a.finishOrder - b.finishOrder);
  const seenTeams = new Set<string>();
  for (const d of sorted) {
    const teamKey = (d.constructorId ?? d.teamName).toLowerCase();
    if (seenTeams.has(teamKey)) {
      d.isTeammateSecond = true;
    } else {
      seenTeams.add(teamKey);
      d.isTeammateSecond = false;
    }
  }

  return map;
}

// ============================================================
// Columnar Session Laps Parser
// ============================================================

export function parseSessionLaps(
  bundle: SessionLapsBundleResponse | null,
  driverMap: Map<string, DriverMeta>,
): ParsedLap[] {
  if (!bundle?.laps) return [];
  const raw = bundle.laps;
  const n = Math.max(
    raw.drv?.length ?? 0,
    raw.lap?.length ?? 0,
    raw.time?.length ?? 0,
  );
  if (n === 0) return [];

  const result: ParsedLap[] = [];

  for (let i = 0; i < n; i++) {
    const drvCode = toCleanStr(raw.drv?.[i])?.toUpperCase();
    const lapNum = toNum(raw.lap?.[i]);
    if (!drvCode || lapNum == null || lapNum < 1) continue;

    const meta = driverMap.get(drvCode);
    const pitInSec = toNum(raw.pin?.[i]);
    const pitOutSec = toNum(raw.pout?.[i]);

    const ms1 = parseMiniSectorSegment(raw.ms1?.[i]);
    const ms2 = parseMiniSectorSegment(raw.ms2?.[i]);
    const ms3 = parseMiniSectorSegment(raw.ms3?.[i]);

    result.push({
      driverCode: drvCode,
      driverNumber: toCleanStr(raw.dNum?.[i]) ?? meta?.driverNumber ?? null,
      teamName: toCleanStr(raw.team?.[i]) ?? meta?.teamName ?? "Unknown",
      teamColor: meta?.teamColor ?? "#71717a",
      lap: Math.round(lapNum),
      timeSec: toNum(raw.time?.[i]),
      stint: toNum(raw.stint?.[i]),
      compound: normalizeCompound(raw.compound?.[i]),
      tyreLife: toNum(raw.life?.[i]),
      fresh: toBool(raw.fresh?.[i]),
      position: toNum(raw.pos?.[i]),
      status: toCleanStr(raw.status?.[i]) ?? "1",
      isPersonalBest: toBool(raw.pb?.[i]),
      sessionTimeSec: toNum(raw.sesT?.[i]),
      lapStartTimeSec: toNum(raw.lST?.[i]),
      lapStartDate: toCleanStr(raw.lSD?.[i]),
      pitOutSec,
      pitInSec,
      isPitIn: pitInSec !== null,
      isPitOut: pitOutSec !== null,
      isDeleted: toBool(raw.del?.[i]),
      deletedReason: toCleanStr(raw.delR?.[i]),
      qualiSegment: toCleanStr(raw.qs?.[i])?.toUpperCase() ?? null,
      s1: toNum(raw.s1?.[i]),
      s2: toNum(raw.s2?.[i]),
      s3: toNum(raw.s3?.[i]),
      ms1,
      ms2,
      ms3,
      miniSectors: ms1.length || ms2.length || ms3.length ? [...ms1, ...ms2, ...ms3] : [],
      vi1: toNum(raw.vi1?.[i]),
      vi2: toNum(raw.vi2?.[i]),
      vfl: toNum(raw.vfl?.[i]),
      vst: toNum(raw.vst?.[i]),
    });
  }

  return result;
}

/**
 * Determines driver ordering for a session (classification order for Race/Sprint/Quali,
 * or fastest valid lap time for Practice sessions).
 */
export function getOrderedDriverCodes(
  laps: ParsedLap[],
  driverMap: Map<string, DriverMeta>,
  activeSession: string,
): string[] {
  const presentCodes = new Set<string>();
  for (const l of laps) presentCodes.add(l.driverCode);
  if (presentCodes.size === 0) {
    return [...driverMap.values()]
      .sort((a, b) => a.finishOrder - b.finishOrder)
      .map((d) => d.code);
  }

  const isPractice = activeSession.toLowerCase().includes("practice");
  if (isPractice) {
    const bestByDriver = new Map<string, number>();
    for (const l of laps) {
      if (l.timeSec != null && l.timeSec > 0 && !l.isDeleted) {
        const cur = bestByDriver.get(l.driverCode);
        if (cur === undefined || l.timeSec < cur) {
          bestByDriver.set(l.driverCode, l.timeSec);
        }
      }
    }
    return [...presentCodes].sort((a, b) => {
      const ba = bestByDriver.get(a) ?? Number.POSITIVE_INFINITY;
      const bb = bestByDriver.get(b) ?? Number.POSITIVE_INFINITY;
      if (ba !== bb) return ba - bb;
      return (driverMap.get(a)?.finishOrder ?? 999) - (driverMap.get(b)?.finishOrder ?? 999);
    });
  }

  const lastLapStats = new Map<string, { maxLap: number; lastPos: number }>();
  for (const l of laps) {
    const cur = lastLapStats.get(l.driverCode);
    if (!cur || l.lap >= cur.maxLap) {
      lastLapStats.set(l.driverCode, {
        maxLap: l.lap,
        lastPos: l.position ?? cur?.lastPos ?? 99,
      });
    }
  }

  return [...presentCodes].sort((a, b) => {
    const fa = driverMap.get(a)?.finishOrder ?? 999;
    const fb = driverMap.get(b)?.finishOrder ?? 999;
    if (fa < 100 || fb < 100) {
      if (fa !== fb) return fa - fb;
    }
    const sa = lastLapStats.get(a);
    const sb = lastLapStats.get(b);
    if (sa && sb) {
      if (sa.maxLap !== sb.maxLap) return sb.maxLap - sa.maxLap;
      if (sa.lastPos !== sb.lastPos) return sa.lastPos - sb.lastPos;
    }
    return a.localeCompare(b);
  });
}

// ============================================================
// Track Status Bands (SC / VSC / Red Flag mapped onto Laps)
// ============================================================

function makeBandMeta(status: "4" | "5" | "6") {
  const info = TRACK_STATUS_MAP[status];
  if (status === "4") {
    return {
      label: info?.label ?? "Safety Car",
      shortLabel: "SC",
      color: info?.color ?? "#F97316",
      bg: "rgba(249,115,22,0.18)",
    };
  }
  if (status === "5") {
    return {
      label: info?.label ?? "Red Flag",
      shortLabel: "RED",
      color: info?.color ?? "#EF4444",
      bg: "rgba(239,68,68,0.22)",
    };
  }
  return {
    label: info?.label ?? "VSC",
    shortLabel: "VSC",
    color: info?.color ?? "#F59E0B",
    bg: "rgba(245,158,11,0.16)",
  };
}

export function extractTrackStatusBands(
  sessionInfo: TiSessionInfo | null,
  laps: ParsedLap[],
  totalLaps: number,
  activeSession = "Race",
): TrackStatusBand[] {
  // Non-race/non-sprint sessions don't have meaningful lap-based SC/VSC bands
  if (!isRaceLikeSession(activeSession)) return [];
  if (laps.length === 0 || totalLaps <= 0) return [];

  // Build representative leader/min session end time per lap
  const lapEndTimes = new Map<number, number[]>();
  for (const l of laps) {
    if (l.sessionTimeSec != null) {
      const arr = lapEndTimes.get(l.lap) ?? [];
      arr.push(l.sessionTimeSec);
      lapEndTimes.set(l.lap, arr);
    }
  }

  const leaderLapEnd: Array<{ lap: number; sesT: number }> = [];
  for (let lap = 1; lap <= totalLaps; lap++) {
    const arr = lapEndTimes.get(lap);
    if (arr && arr.length > 0) {
      arr.sort((a, b) => a - b);
      const idx = Math.min(arr.length - 1, Math.floor(arr.length * 0.1));
      leaderLapEnd.push({ lap, sesT: arr[idx] });
    }
  }

  const timeToLap = (t: number): number | null => {
    if (leaderLapEnd.length === 0) return null;
    if (t <= leaderLapEnd[0].sesT) return leaderLapEnd[0].lap;
    for (let i = 0; i < leaderLapEnd.length; i++) {
      if (t <= leaderLapEnd[i].sesT) {
        return leaderLapEnd[i].lap;
      }
    }
    return leaderLapEnd[leaderLapEnd.length - 1].lap;
  };

  const bands: TrackStatusBand[] = [];

  // Strategy 1: Use sessionInfo.track_status Time windows mapped to leader sesT
  const ts = sessionInfo?.track_status;
  if (ts && Array.isArray(ts.Time) && Array.isArray(ts.Status) && leaderLapEnd.length > 0) {
    const startRef = toNum(sessionInfo?.session_start_time);
    const raceStartTime =
      startRef != null && startRef > 0 && startRef <= leaderLapEnd[0].sesT + 30
        ? startRef
        : leaderLapEnd[0].sesT - 120;
    const raceEndTime = leaderLapEnd[leaderLapEnd.length - 1].sesT + 30;

    let openStatus: "4" | "5" | "6" | null = null;
    let openTime: number | null = null;

    for (let i = 0; i < ts.Time.length; i++) {
      const t = toNum(ts.Time[i]);
      const st = toCleanStr(ts.Status[i]);
      if (t == null || !st) continue;

      const mapped: "4" | "5" | "6" | null =
        st === "4" ? "4" : st === "5" ? "5" : st === "6" || st === "7" ? "6" : null;

      if (mapped !== openStatus) {
        if (openStatus !== null && openTime !== null) {
          if (t >= raceStartTime && openTime <= raceEndTime) {
            const startLap = timeToLap(Math.max(openTime, raceStartTime));
            const endLap = timeToLap(Math.min(t, raceEndTime));
            if (startLap != null && endLap != null) {
              const meta = makeBandMeta(openStatus);
              bands.push({
                startLap: Math.min(startLap, endLap),
                endLap: Math.max(startLap, endLap),
                status: openStatus,
                ...meta,
              });
            }
          }
        }
        openStatus = mapped;
        openTime = mapped ? t : null;
      }
    }

    if (openStatus !== null && openTime !== null && openTime <= raceEndTime) {
      const startLap = timeToLap(Math.max(openTime, raceStartTime));
      if (startLap != null) {
        const meta = makeBandMeta(openStatus);
        bands.push({
          startLap,
          // Last lap with data, not totalLaps: laps after the feed ends have no data to claim.
          endLap: leaderLapEnd[leaderLapEnd.length - 1].lap,
          status: openStatus,
          ...meta,
        });
      }
    }
  }

  // Strategy 2: Fallback using per-lap status codes if track_status yielded none
  if (bands.length === 0) {
    const lapDominantStatus = new Map<number, "4" | "5" | "6">();
    const lapCounts = new Map<number, { total: number; sc: number; red: number; vsc: number }>();

    for (const l of laps) {
      const cur = lapCounts.get(l.lap) ?? { total: 0, sc: 0, red: 0, vsc: 0 };
      cur.total += 1;
      if (l.status.includes("5")) cur.red += 1;
      if (l.status.includes("4")) cur.sc += 1;
      if (l.status.includes("6") || l.status.includes("7")) cur.vsc += 1;
      lapCounts.set(l.lap, cur);
    }

    for (const [lap, c] of lapCounts.entries()) {
      const threshold = Math.max(2, Math.floor(c.total * 0.25));
      if (c.red >= threshold) lapDominantStatus.set(lap, "5");
      else if (c.sc >= threshold) lapDominantStatus.set(lap, "4");
      else if (c.vsc >= threshold) lapDominantStatus.set(lap, "6");
    }

    let curBand: TrackStatusBand | null = null;
    for (let lap = 1; lap <= totalLaps; lap++) {
      const st = lapDominantStatus.get(lap);
      if (st) {
        if (curBand && curBand.status === st && curBand.endLap === lap - 1) {
          curBand.endLap = lap;
        } else {
          if (curBand) bands.push(curBand);
          curBand = {
            startLap: lap,
            endLap: lap,
            status: st,
            ...makeBandMeta(st),
          };
        }
      } else if (curBand) {
        bands.push(curBand);
        curBand = null;
      }
    }
    if (curBand) bands.push(curBand);
  }

  // Merge ONLY truly overlapping bands of the same status (b.startLap <= prev.endLap).
  // Never merge across an intervening AllClear / Green Flag lap!
  const sorted = bands.sort((a, b) => a.startLap - b.startLap || a.endLap - b.endLap);
  const merged: TrackStatusBand[] = [];
  for (const b of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && prev.status === b.status && b.startLap <= prev.endLap) {
      prev.endLap = Math.max(prev.endLap, b.endLap);
    } else {
      merged.push({ ...b });
    }
  }

  return merged;
}

// ============================================================
// Fuel-Corrected & Clean Lap Calculations
// ============================================================

export function getFuelCorrectedTime(
  timeSec: number,
  lap: number,
  totalLaps: number,
  session: string,
): number {
  if (!isRaceLikeSession(session)) return timeSec;
  const initialFuel = session === "Sprint" ? 30 : 100;
  const safeTotal = Math.max(totalLaps, 1);
  const remainingFuel = Math.max(0, initialFuel * (1 - lap / safeTotal));
  return timeSec - remainingFuel * 0.03;
}

export function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function computeSessionMedianLap(laps: ParsedLap[]): number | null {
  const valid = laps
    .filter(
      (l) =>
        l.timeSec != null &&
        l.timeSec > 0 &&
        !l.isPitIn &&
        !l.isPitOut &&
        !l.isDeleted &&
        l.lap > 1 &&
        !l.status.includes("4") &&
        !l.status.includes("5") &&
        !l.status.includes("6"),
    )
    .map((l) => l.timeSec as number);

  if (valid.length > 0) return computeMedian(valid);

  const fallback = laps
    .filter((l) => l.timeSec != null && l.timeSec > 0)
    .map((l) => l.timeSec as number);
  return computeMedian(fallback);
}

export function isCleanLap(
  lap: ParsedLap,
  sessionMedianSec: number | null,
  isRaceLike: boolean,
): boolean {
  if (lap.timeSec == null || lap.timeSec <= 0) return false;
  if (isRaceLike && lap.lap === 1) return false;
  if (lap.isPitIn || lap.isPitOut) return false;
  if (lap.isDeleted) return false;
  if (
    lap.status.includes("4") ||
    lap.status.includes("5") ||
    lap.status.includes("6") ||
    lap.status.includes("7")
  ) {
    return false;
  }
  if (sessionMedianSec != null && lap.timeSec > sessionMedianSec * 1.07) {
    return false;
  }
  return true;
}

export function computeBoxplotStats(
  values: number[],
): [number, number, number, number, number] | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (p: number) => {
    const pos = (sorted.length - 1) * p;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
  };
  const q1 = quantile(0.25);
  const med = quantile(0.5);
  const q3 = quantile(0.75);
  const iqr = q3 - q1;
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;
  const whiskerLow = sorted.find((v) => v >= lowFence) ?? sorted[0];
  let whiskerHigh = sorted[sorted.length - 1];
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i] <= highFence) {
      whiskerHigh = sorted[i];
      break;
    }
  }
  return [whiskerLow, q1, med, q3, whiskerHigh];
}

// ============================================================
// Tyre Stints Builder (tracks lastKnownStintId across null laps)
// ============================================================

export function buildDriverStints(
  laps: Pick<ParsedLap, "driverCode" | "lap" | "stint" | "compound" | "tyreLife" | "fresh" | "isPitIn" | "isPitOut">[],
  orderedDriverCodes: string[],
): Map<string, DriverStint[]> {
  const lapsByDriver = new Map<string, typeof laps>();
  for (const l of laps) {
    const arr = lapsByDriver.get(l.driverCode) ?? [];
    arr.push(l);
    lapsByDriver.set(l.driverCode, arr);
  }

  const result = new Map<string, DriverStint[]>();

  for (const code of orderedDriverCodes) {
    const drvLaps = (lapsByDriver.get(code) ?? []).sort((a, b) => a.lap - b.lap);
    if (drvLaps.length === 0) continue;

    const stints: DriverStint[] = [];
    let current: DriverStint | null = null;
    let lastKnownStintId: number | null = null;

    for (let i = 0; i < drvLaps.length; i++) {
      const l = drvLaps[i];
      const nextLap = drvLaps[i + 1];
      const stintId = l.stint;

      const stintIdChanged =
        stintId != null && lastKnownStintId != null && stintId !== lastKnownStintId;
      const compoundChangedWhenNull =
        stintId == null &&
        current != null &&
        l.compound !== "UNKNOWN" &&
        current.compound !== "UNKNOWN" &&
        l.compound !== current.compound;
      const pitOutSplitWhenNull =
        stintId == null &&
        current != null &&
        l.isPitOut &&
        l.lap > current.startLap;

      const isNewStint =
        !current || stintIdChanged || compoundChangedWhenNull || pitOutSplitWhenNull;

      if (isNewStint) {
        if (current) {
          current.pitAtEnd = true;
          stints.push(current);
        }
        current = {
          driverCode: code,
          stintNumber: stintId ?? stints.length + 1,
          compound: l.compound,
          startLap: l.lap,
          endLap: l.lap,
          lapCount: 1,
          startTyreLife: l.tyreLife,
          endTyreLife: l.tyreLife,
          fresh: l.fresh,
          pitAtEnd: l.isPitIn && Boolean(nextLap),
        };
      } else if (current) {
        current.endLap = l.lap;
        current.lapCount = current.endLap - current.startLap + 1;
        if (l.tyreLife != null) current.endTyreLife = l.tyreLife;
        if (current.compound === "UNKNOWN" && l.compound !== "UNKNOWN") {
          current.compound = l.compound;
        }
        if (l.isPitIn && Boolean(nextLap)) {
          current.pitAtEnd = true;
        }
      }

      if (stintId != null) {
        lastKnownStintId = stintId;
      }
    }

    if (current) {
      stints.push(current);
    }

    result.set(code, stints);
  }

  return result;
}

// ============================================================
// Overtakes Parser (real 2026 a/b/s/m/x/totals + legacy fallback)
// ============================================================

export function summarizeOvertakeEvents(
  events: ParsedOvertakeEvent[],
  totalsMadeOverride?: Map<string, number>,
  totalsLostOverride?: Map<string, number>,
): OvertakeSummaryStats {
  const perLap = new Map<number, number>();
  const perSector = { start: 0, s1: 0, s2: 0, s3: 0 };
  const perMiniSector = new Map<number, number>();
  const overtakerCounts = new Map<string, number>();
  const overtakenCounts = new Map<string, number>();

  for (const ev of events) {
    if (ev.lap != null && ev.lap > 0) {
      perLap.set(ev.lap, (perLap.get(ev.lap) ?? 0) + 1);
    }
    if (ev.sector === 1) perSector.s1 += 1;
    else if (ev.sector === 2) perSector.s2 += 1;
    else if (ev.sector === 3) perSector.s3 += 1;
    else if (ev.sector === 0) perSector.start += 1;

    if (ev.miniSector != null) {
      perMiniSector.set(ev.miniSector, (perMiniSector.get(ev.miniSector) ?? 0) + 1);
    }

    overtakerCounts.set(ev.overtaker, (overtakerCounts.get(ev.overtaker) ?? 0) + 1);
    overtakenCounts.set(ev.overtaken, (overtakenCounts.get(ev.overtaken) ?? 0) + 1);
  }

  const useOverride =
    totalsMadeOverride != null &&
    totalsLostOverride != null &&
    (totalsMadeOverride.size > 0 || totalsLostOverride.size > 0);

  const madeSource = useOverride ? totalsMadeOverride : overtakerCounts;
  const lostSource = useOverride ? totalsLostOverride : overtakenCounts;

  const topOvertakers = [...madeSource.entries()]
    .filter(([, count]) => count > 0)
    .map(([driverCode, count]) => ({ driverCode, count }))
    .sort((a, b) => b.count - a.count || a.driverCode.localeCompare(b.driverCode));

  const mostOvertaken = [...lostSource.entries()]
    .filter(([, count]) => count > 0)
    .map(([driverCode, count]) => ({ driverCode, count }))
    .sort((a, b) => b.count - a.count || a.driverCode.localeCompare(b.driverCode));

  const allCodes = new Set<string>([...madeSource.keys(), ...lostSource.keys()]);
  const netLeaderboard: DriverOvertakeNetRow[] = [...allCodes]
    .map((driverCode) => {
      const made = madeSource.get(driverCode) ?? 0;
      const lost = lostSource.get(driverCode) ?? 0;
      return { driverCode, made, lost, net: made - lost };
    })
    .filter((r) => r.made > 0 || r.lost > 0)
    .sort(
      (a, b) =>
        b.net - a.net ||
        b.made - a.made ||
        a.driverCode.localeCompare(b.driverCode),
    );

  return {
    events,
    perLap,
    perSector,
    perMiniSector,
    topOvertakers,
    mostOvertaken,
    netLeaderboard,
  };
}

export function parseOvertakes(raw: TiOvertakesRaw | null): ParsedOvertakesResult {
  const emptyTotals = new Map<string, number>();
  const emptySummary = summarizeOvertakeEvents([]);
  const empty: ParsedOvertakesResult = {
    ...emptySummary,
    allEventsCount: 0,
    pitUndercutEvents: [],
    totalsMade: emptyTotals,
    totalsLost: new Map<string, number>(),
  };

  if (!raw?.events) return empty;
  const ev = raw.events;
  const driversLookup = Array.isArray(raw.drivers) ? raw.drivers : [];

  const resolveDriver = (val: unknown): string | null => {
    if (typeof val === "number" && Number.isInteger(val)) {
      const found = driversLookup[val];
      return found ? found.toUpperCase() : null;
    }
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (!trimmed || trimmed === "None") return null;
      if (/^\d+$/.test(trimmed) && driversLookup.length > 0) {
        const idx = Number(trimmed);
        if (idx >= 0 && idx < driversLookup.length) {
          return driversLookup[idx].toUpperCase();
        }
      }
      return trimmed.toUpperCase();
    }
    return null;
  };

  // Real 2026 schema uses `a` (overtaker index) & `b` (overtaken index); fallback to legacy fields
  const overtakerArr = Array.isArray(ev.a)
    ? ev.a
    : Array.isArray(ev.overtaker)
      ? ev.overtaker
      : [];
  const overtakenArr = Array.isArray(ev.b)
    ? ev.b
    : Array.isArray(ev.overtaken)
      ? ev.overtaken
      : [];
  const lapArr = Array.isArray(ev.lap) ? ev.lap : [];
  const tArr = Array.isArray(ev.t) ? ev.t : [];
  const posArr = Array.isArray(ev.pos) ? ev.pos : [];
  const sectorArr = Array.isArray(ev.s) ? ev.s : [];
  const miniArr = Array.isArray(ev.m)
    ? ev.m
    : Array.isArray(ev.loop)
      ? ev.loop
      : [];
  const exclArr = Array.isArray(ev.x) ? ev.x : null;

  const n = Math.max(overtakerArr.length, overtakenArr.length, lapArr.length);
  if (n === 0) return empty;

  const countedEvents: ParsedOvertakeEvent[] = [];
  const pitUndercutEvents: ParsedOvertakeEvent[] = [];
  let allEventsCount = 0;

  for (let i = 0; i < n; i++) {
    const overtaker = resolveDriver(overtakerArr[i]);
    const overtaken = resolveDriver(overtakenArr[i]);
    if (!overtaker || !overtaken) continue;

    allEventsCount += 1;
    const lap = toNum(lapArr[i]);
    const lapRounded = lap != null ? Math.round(lap) : null;
    const sectorNum = toNum(sectorArr[i]);
    const miniNum = toNum(miniArr[i]);
    const exclNum = exclArr ? (toNum(exclArr[i]) ?? 0) : 0;

    const parsedEv: ParsedOvertakeEvent = {
      index: i,
      timeSec: toNum(tArr[i]),
      lap: lapRounded,
      overtaker,
      overtaken,
      position: toNum(posArr[i]),
      sector: sectorNum != null ? Math.round(sectorNum) : null,
      miniSector: miniNum != null ? Math.round(miniNum) : null,
      exclusionCode: Math.round(exclNum),
    };

    if (parsedEv.exclusionCode === 0) {
      countedEvents.push(parsedEv);
    } else if (parsedEv.exclusionCode === 1) {
      pitUndercutEvents.push(parsedEv);
    }
  }

  // Parse raw.totals.made / raw.totals.lost aligned to driversLookup
  const totalsMade = new Map<string, number>();
  const totalsLost = new Map<string, number>();
  if (raw.totals && driversLookup.length > 0) {
    const madeArr = Array.isArray(raw.totals.made) ? raw.totals.made : [];
    const lostArr = Array.isArray(raw.totals.lost) ? raw.totals.lost : [];
    for (let i = 0; i < driversLookup.length; i++) {
      const code = driversLookup[i]?.toUpperCase();
      if (!code) continue;
      const m = toNum(madeArr[i]);
      const l = toNum(lostArr[i]);
      if (m != null) totalsMade.set(code, Math.round(m));
      if (l != null) totalsLost.set(code, Math.round(l));
    }
  }

  const summary = summarizeOvertakeEvents(
    countedEvents,
    totalsMade.size > 0 ? totalsMade : undefined,
    totalsLost.size > 0 ? totalsLost : undefined,
  );

  return {
    ...summary,
    allEventsCount,
    pitUndercutEvents,
    totalsMade,
    totalsLost,
  };
}

// ============================================================
// Race Control Messages Parser (Stewards classified BEFORE flags)
// ============================================================

export function parseRcmMessages(raw: TiRcmRaw | null): ParsedRcmRow[] {
  if (!raw || !Array.isArray(raw.msg)) return [];
  const n = raw.msg.length;
  const rows: ParsedRcmRow[] = [];

  for (let i = 0; i < n; i++) {
    const message = toCleanStr(raw.msg[i]);
    if (!message) continue;
    const time = toCleanStr(raw.time?.[i]) ?? "";
    const category = toCleanStr(raw.cat?.[i]) ?? "Other";
    const status = toCleanStr(raw.status?.[i]);
    const flag = toCleanStr(raw.flag?.[i]);
    const scope = toCleanStr(raw.scope?.[i]);
    const sector = toNum(raw.sector?.[i]);
    const driverNumber = toCleanStr(raw.dNum?.[i]);
    const lap = toNum(raw.lap?.[i]);

    const upperMsg = message.toUpperCase();
    const upperFlag = (flag ?? "").toUpperCase();
    const upperCat = category.toUpperCase();

    let badgeType: ParsedRcmRow["badgeType"] = "INFO";

    // 1. Stewards / Penalties / Investigations / Track Limits FIRST
    //    (prevents "PENALTY - SAFETY CAR INFRINGEMENT" or "RED FLAG INFRINGEMENT" false flag tags)
    if (
      upperMsg.includes("PENALTY") ||
      upperMsg.includes("DISQUALIFIED") ||
      upperMsg.includes("REPRIMAND")
    ) {
      badgeType = "PENALTY";
    } else if (
      upperMsg.includes("INVESTIGATION") ||
      upperMsg.includes("NOTED") ||
      upperMsg.includes("INFRINGEMENT") ||
      upperMsg.includes("FIA STEWARDS") ||
      upperMsg.includes("SUMMONED") ||
      upperMsg.includes("BLACK AND WHITE") ||
      upperMsg.includes("NO FURTHER ACTION")
    ) {
      badgeType = "INVESTIGATION";
    } else if (upperMsg.includes("DELETED") || upperMsg.includes("TRACK LIMITS")) {
      badgeType = "TRACK LIMITS";
    } else if (upperFlag.includes("RED") || upperMsg.startsWith("RED FLAG")) {
      badgeType = "RED";
    } else if (
      upperCat.includes("SAFETYCAR") ||
      upperMsg.startsWith("SAFETY CAR") ||
      upperMsg.startsWith("VIRTUAL SAFETY CAR") ||
      upperMsg.startsWith("VSC ")
    ) {
      badgeType = "SC/VSC";
    } else if (
      upperFlag.includes("DOUBLE YELLOW") ||
      upperMsg.startsWith("DOUBLE YELLOW")
    ) {
      badgeType = "DOUBLE YELLOW";
    } else if (upperFlag.includes("YELLOW")) {
      badgeType = "YELLOW";
    } else if (
      upperFlag.includes("CHEQUERED") ||
      upperMsg.includes("CHEQUERED FLAG")
    ) {
      badgeType = "CHEQUERED";
    } else if (upperFlag.includes("CLEAR") || upperFlag.includes("GREEN")) {
      badgeType = "CLEAR";
    } else if (upperFlag.includes("BLUE")) {
      badgeType = "BLUE";
    }

    rows.push({
      id: `${i}-${time}`,
      time,
      category,
      message,
      status,
      flag,
      scope,
      sector: sector != null ? Math.round(sector) : null,
      driverNumber,
      lap: lap != null ? Math.round(lap) : null,
      badgeType,
    });
  }

  return rows;
}

// ============================================================
// Team Radio Parser (Columnar + Legacy + Context Enrichment)
// ============================================================

function resolveTrackFlagAtTime(
  sessionInfo: TiSessionInfo | null,
  sessionSec: number | null,
  matchedLap: ParsedLap | null,
): ParsedRadioClip["trackFlag"] {
  const ts = sessionInfo?.track_status;
  if (sessionSec != null && ts && Array.isArray(ts.Time) && Array.isArray(ts.Status)) {
    let active: string | null = null;
    for (let i = 0; i < ts.Time.length; i++) {
      const t = toNum(ts.Time[i]);
      if (t == null) continue;
      if (t <= sessionSec) {
        active = toCleanStr(ts.Status[i]);
      } else {
        break;
      }
    }
    if (active === "5") return "RED";
    if (active === "4") return "SC";
    if (active === "6" || active === "7") return "VSC";
    if (active === "2") return "YELLOW";
    if (active === "1") return null;
  }

  if (matchedLap) {
    if (matchedLap.status.includes("5")) return "RED";
    if (matchedLap.status.includes("4")) return "SC";
    if (matchedLap.status.includes("6") || matchedLap.status.includes("7")) return "VSC";
    if (matchedLap.status.includes("2")) return "YELLOW";
  }

  return null;
}

export function parseRadioClips(
  raw: TiTeamRadioRaw | unknown,
  year: number,
  eventName: string | null,
  session: string,
  driverMap: Map<string, DriverMeta>,
  sessionInfo: TiSessionInfo | null = null,
  parsedLaps: ParsedLap[] = [],
): ParsedRadioClip[] {
  if (!raw || typeof raw !== "object") return [];

  // Map driverNumber -> code fallback
  const numToCode = new Map<string, string>();
  for (const meta of driverMap.values()) {
    if (meta.driverNumber) numToCode.set(meta.driverNumber, meta.code);
  }

  // Group parsed laps by driver sorted chronologically for context enrichment
  const lapsByDriver = new Map<string, ParsedLap[]>();
  for (const l of parsedLaps) {
    const arr = lapsByDriver.get(l.driverCode) ?? [];
    arr.push(l);
    lapsByDriver.set(l.driverCode, arr);
  }
  for (const arr of lapsByDriver.values()) {
    arr.sort((a, b) => a.lap - b.lap);
  }

  const t0Ms = parseIsoUtcMs(sessionInfo?.t0_date);
  const sessionStartSec = toNum(sessionInfo?.session_start_time);

  interface RawClipCandidate {
    rawDriver: string | null;
    rawNum: string | null;
    utc: string;
    file: string | null;
    path: string | null;
    url: string | null;
  }

  const candidates: RawClipCandidate[] = [];
  const obj = raw as TiTeamRadioRaw;

  // 1. Real 2026 Columnar Format: { drv[], dNum[], date[], file[], url[] }
  if (
    Array.isArray(obj.drv) ||
    Array.isArray(obj.file) ||
    Array.isArray(obj.date) ||
    Array.isArray(obj.url)
  ) {
    const n = Math.max(
      obj.drv?.length ?? 0,
      obj.dNum?.length ?? 0,
      obj.date?.length ?? 0,
      obj.file?.length ?? 0,
      obj.url?.length ?? 0,
    );
    for (let i = 0; i < n; i++) {
      candidates.push({
        rawDriver: toCleanStr(obj.drv?.[i]),
        rawNum: toCleanStr(obj.dNum?.[i]),
        utc: toCleanStr(obj.date?.[i]) ?? "",
        file: toCleanStr(obj.file?.[i]),
        path: null,
        url: toCleanStr(obj.url?.[i]),
      });
    }
  } else {
    // 2. Legacy Array or { clips: [...] } fallback
    const rawList: Array<Record<string, unknown>> = Array.isArray(raw)
      ? (raw as Array<Record<string, unknown>>)
      : Array.isArray(obj.clips)
        ? (obj.clips as Array<Record<string, unknown>>)
        : [];

    for (const item of rawList) {
      candidates.push({
        rawDriver: toCleanStr(item.driver ?? item.Driver ?? item.code ?? item.drv),
        rawNum: toCleanStr(
          item.driver_number ?? item.driverNumber ?? item.RacingNumber ?? item.dNum,
        ),
        utc:
          toCleanStr(item.utc ?? item.Utc ?? item.date ?? item.Date ?? item.timestamp) ?? "",
        file: toCleanStr(item.file ?? item.File ?? item.filename),
        path: toCleanStr(item.path ?? item.Path),
        url: toCleanStr(item.url ?? item.Url ?? item.recording_url),
      });
    }
  }

  if (candidates.length === 0) return [];

  const clips: ParsedRadioClip[] = [];

  candidates.forEach((cand, idx) => {
    const driverCode =
      (cand.rawDriver && cand.rawDriver.length <= 4 ? cand.rawDriver.toUpperCase() : null) ??
      (cand.rawNum ? numToCode.get(cand.rawNum) : null) ??
      cand.rawDriver?.toUpperCase() ??
      (cand.rawNum ? `#${cand.rawNum}` : "UNK");

    const rawFileOrPath = cand.file ?? cand.path;
    let audioUrl: string | null = null;

    if (rawFileOrPath) {
      const cleanRel = rawFileOrPath.replace(/^\/+/, "");
      if (/^https?:\/\//i.test(cleanRel)) {
        audioUrl = cleanRel;
      } else if (eventName && !cleanRel.startsWith(`${eventName}/`)) {
        audioUrl = api.getTiAssetUrl(year, `${eventName}/${session}/${cleanRel}`);
      } else {
        audioUrl = api.getTiAssetUrl(year, cleanRel);
      }
    } else if (cand.url) {
      audioUrl = /^https?:\/\//i.test(cand.url)
        ? cand.url
        : api.getTiAssetUrl(year, cand.url);
    }

    if (!audioUrl) return;

    const fallbackUrl =
      cand.url && /^https?:\/\//i.test(cand.url) && cand.url !== audioUrl
        ? cand.url
        : null;

    // Context Enrichment: clip UTC vs t0_date -> session seconds -> match driver lap
    const clipMs = parseIsoUtcMs(cand.utc);
    const sessionSec =
      clipMs != null && t0Ms != null ? (clipMs - t0Ms) / 1000 : null;

    const drvLaps = lapsByDriver.get(driverCode) ?? [];
    let matchedLap: ParsedLap | null = null;
    let phase: ParsedRadioClip["phase"] = null;

    if (drvLaps.length > 0 && (sessionSec != null || clipMs != null)) {
      if (sessionSec != null) {
        const firstStart =
          drvLaps[0].lapStartTimeSec ??
          (drvLaps[0].sessionTimeSec != null && drvLaps[0].timeSec != null
            ? drvLaps[0].sessionTimeSec - drvLaps[0].timeSec
            : sessionStartSec);
        const lastEnd = drvLaps[drvLaps.length - 1].sessionTimeSec;

        if (firstStart != null && sessionSec < firstStart - 5) {
          phase = "pre";
        } else if (lastEnd != null && sessionSec > lastEnd + 8) {
          phase = "post";
          matchedLap = drvLaps[drvLaps.length - 1];
        } else {
          phase = "live";
          // Find exact lap interval [startSec, endSec] containing sessionSec
          let prevEnd: number | null = firstStart;
          for (const l of drvLaps) {
            const endSec = l.sessionTimeSec;
            const startSec =
              l.lapStartTimeSec ??
              (endSec != null && l.timeSec != null ? endSec - l.timeSec : prevEnd);
            if (
              startSec != null &&
              endSec != null &&
              sessionSec >= startSec - 1 &&
              sessionSec <= endSec + 1
            ) {
              matchedLap = l;
              break;
            }
            if (endSec != null && sessionSec <= endSec) {
              matchedLap = l;
              break;
            }
            if (endSec != null) prevEnd = endSec;
          }
          if (!matchedLap) {
            // Fallback to closest lap end time
            let bestDist = Number.POSITIVE_INFINITY;
            for (const l of drvLaps) {
              if (l.sessionTimeSec == null) continue;
              const dist = Math.abs(l.sessionTimeSec - sessionSec);
              if (dist < bestDist) {
                bestDist = dist;
                matchedLap = l;
              }
            }
          }
        }
      } else if (clipMs != null) {
        // Fallback matching via lapStartDate
        for (let i = drvLaps.length - 1; i >= 0; i--) {
          const lStartMs = parseIsoUtcMs(drvLaps[i].lapStartDate);
          if (lStartMs != null && clipMs >= lStartMs) {
            matchedLap = drvLaps[i];
            phase = "live";
            break;
          }
        }
      }
    }

    const trackFlag = resolveTrackFlagAtTime(sessionInfo, sessionSec, matchedLap);
    const label =
      rawFileOrPath?.split("/").pop() ?? cand.url?.split("/").pop() ?? `Clip #${idx + 1}`;
    const filename = radioClipFilename(rawFileOrPath) ?? radioClipFilename(cand.url);

    clips.push({
      id: `${driverCode}-${idx}-${cand.utc || label}`,
      driverCode,
      driverNumber: cand.rawNum ?? driverMap.get(driverCode)?.driverNumber ?? null,
      utc: cand.utc,
      audioUrl,
      fallbackUrl,
      transcript: filename ? obj.transcripts?.[filename] ?? null : null,
      label,
      sessionSec,
      lapNumber: phase === "pre" ? 0 : matchedLap?.lap ?? null,
      position: matchedLap?.position != null ? Math.round(matchedLap.position) : null,
      compound:
        matchedLap && matchedLap.compound !== "UNKNOWN" ? matchedLap.compound : null,
      tyreLife: matchedLap?.tyreLife != null ? Math.round(matchedLap.tyreLife) : null,
      trackFlag,
      phase,
    });
  });

  return clips.sort((a, b) => a.utc.localeCompare(b.utc));
}

// ============================================================
// Weather Summary Extractor
// ============================================================

/** One stray rain sample is sensor noise; call a session wet only from this share of samples. */
export const RAIN_SHARE_MIN = 0.05;

/** The sensor reports a lone 0 in some sessions; a sample <= 0 is missing when the series median is > 10 °C. */
export function cleanTempSeries(arr: unknown[] | undefined): Array<number | null> {
  const vals = (arr ?? []).map(toNum);
  const sorted = vals.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const median = sorted.length ? (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2 : 0;
  return median > 10 ? vals.map((v) => (v !== null && v <= 0 ? null : v)) : vals;
}

export function extractWeatherSummary(
  weather: TiWeather | null,
  minSessionTimeSec?: number | null,
): WeatherSummary {
  if (!weather) {
    return {
      avgTrackTemp: null,
      minTrackTemp: null,
      maxTrackTemp: null,
      avgAirTemp: null,
      avgHumidity: null,
      maxWindSpeed: null,
      hasRain: false,
      rainShare: 0,
    };
  }

  const n = weather.wT?.length ?? 0;
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = toNum(weather.wT?.[i]);
    if (t == null) continue;
    if (minSessionTimeSec != null && t < minSessionTimeSec) continue;
    indices.push(i);
  }

  // Fallback to all samples if trim threshold excluded everything
  const activeIndices =
    indices.length >= 2
      ? indices
      : Array.from({ length: n }, (_, i) => i);

  const pickNums = (arr: unknown[] | undefined): number[] => {
    if (!arr) return [];
    const out: number[] = [];
    for (const idx of activeIndices) {
      const v = toNum(arr[idx]);
      if (v !== null) out.push(v);
    }
    return out;
  };

  const trackTemps = pickNums(cleanTempSeries(weather.wTT));
  const airTemps = pickNums(cleanTempSeries(weather.wAT));
  const humidities = pickNums(weather.wH);
  const winds = pickNums(weather.wWS);
  const rainShare = activeIndices.length
    ? activeIndices.filter((idx) => toBool(weather.wR?.[idx])).length / activeIndices.length
    : 0;

  const avg = (a: number[]) =>
    a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

  return {
    avgTrackTemp: avg(trackTemps),
    minTrackTemp: trackTemps.length ? Math.min(...trackTemps) : null,
    maxTrackTemp: trackTemps.length ? Math.max(...trackTemps) : null,
    avgAirTemp: avg(airTemps),
    avgHumidity: avg(humidities),
    maxWindSpeed: winds.length ? Math.max(...winds) : null,
    hasRain: rainShare >= RAIN_SHARE_MIN,
    rainShare,
  };
}

// ============================================================
// ECharts MarkArea 2-Tuple Helpers (with Single-Lap Visibility Fix)
// ============================================================

export type TrackStatusMarkAreaItem<TX extends string | number> = [
  {
    name: string;
    xAxis: TX;
    itemStyle: {
      color: string;
      borderColor: string;
      borderWidth: number;
      borderType: "dashed";
    };
    label: {
      show: true;
      position: "insideTop";
      color: string;
      fontSize: number;
      fontWeight: number;
      fontFamily: string;
      distance: number;
    };
  },
  {
    xAxis: TX;
  },
];

/**
 * Category-axis SC/VSC/RED markArea data.
 * Fixes 0px invisible single-lap bands (e.g. Monaco Lap 68 Red Flag, Australia Lap 34 VSC)
 * by widening single-lap bands to [startLap - 1, endLap] (exact 1-lap span on category axes).
 */
export function buildCategoryMarkAreaData(
  bands: TrackStatusBand[],
  totalLaps: number,
  fontSize = 9,
  hasGridColumn = false,
): TrackStatusMarkAreaItem<string>[] {
  return bands.map((band): TrackStatusMarkAreaItem<string> => {
    const clampedStart = Math.max(1, Math.min(totalLaps, band.startLap));
    const clampedEnd = Math.max(clampedStart, Math.min(totalLaps, band.endLap));

    let xStart: string;
    let xEnd: string;

    if (clampedStart === clampedEnd) {
      if (clampedStart > 1) {
        xStart = String(clampedStart - 1);
        xEnd = String(clampedEnd);
      } else if (hasGridColumn) {
        xStart = "Grid";
        xEnd = "1";
      } else {
        xStart = "1";
        xEnd = String(Math.min(totalLaps, 2));
      }
    } else {
      xStart = String(clampedStart > 1 ? clampedStart - 1 : hasGridColumn ? "Grid" : 1);
      xEnd = String(clampedEnd);
    }

    return [
      {
        name: band.shortLabel,
        xAxis: xStart,
        itemStyle: {
          color: band.bg,
          borderColor: band.color,
          borderWidth: 1.2,
          borderType: "dashed",
        },
        label: {
          show: true,
          position: "insideTop",
          color: band.color,
          fontSize,
          fontWeight: 700,
          fontFamily: '"Chakra Petch", sans-serif',
          distance: 5,
        },
      },
      {
        xAxis: xEnd,
      },
    ];
  });
}

/**
 * Numeric-axis SC/VSC/RED markArea data.
 * Uses [startLap - 0.5, endLap + 0.5] so single-lap Red Flags & VSCs always span 1 full lap.
 */
export function buildNumericMarkAreaData(
  bands: TrackStatusBand[],
  totalLaps: number,
  fontSize = 9,
): TrackStatusMarkAreaItem<number>[] {
  return bands.map((band): TrackStatusMarkAreaItem<number> => {
    const startX = Math.max(0, band.startLap - 0.5);
    const endX = Math.min(totalLaps, Math.max(band.endLap, band.startLap) + 0.5);
    return [
      {
        name: band.shortLabel,
        xAxis: startX,
        itemStyle: {
          color: band.bg,
          borderColor: band.color,
          borderWidth: 1.2,
          borderType: "dashed",
        },
        label: {
          show: true,
          position: "insideTop",
          color: band.color,
          fontSize,
          fontWeight: 700,
          fontFamily: '"Chakra Petch", sans-serif',
          distance: 4,
        },
      },
      {
        xAxis: endX,
      },
    ];
  });
}
