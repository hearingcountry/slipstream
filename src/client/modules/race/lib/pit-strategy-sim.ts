import type { TiCornersRaw, TiSessionInfo } from "@shared/types";
import {
  computeMedian,
  computeSessionMedianLap,
  getFuelCorrectedTime,
  toCleanStr,
  toNum,
  type ParsedLap,
} from "@/modules/race/components/race-utils";

// ============================================================
// Pit Strategy & Undercut Differential Counterfactual Engine
// ============================================================

export type DryCompound = "SOFT" | "MEDIUM" | "HARD";
export const DRY_COMPOUNDS: readonly DryCompound[] = ["SOFT", "MEDIUM", "HARD"] as const;

export type TrackCondition = "GREEN" | "VSC" | "SC" | "RED";

export interface TimeInterval {
  start: number;
  end: number;
}

export interface CompoundPaceModel {
  compound: DryCompound;
  /** Fresh-tyre pace offset relative to MEDIUM (s/lap; negative = faster) */
  offsetSec: number;
  /** Linear degradation slope (s/lap of tyre age) before cliff inflection */
  degSlopeSecPerLap: number;
  /** Tyre age (laps) where cliff inflection starts */
  cliffAge: number;
  /** Extra degradation slope (s/lap) beyond cliffAge */
  cliffExtraSlope: number;
  /** Number of clean green laps observed on this compound */
  sampleCount: number;
  /** Max observed clean tyre age on this compound */
  maxObservedAge: number;
  /** Raw pooled within-stint slope before Bayesian shrinkage (null if < 1 qualifying stint) */
  rawSlopeSecPerLap: number | null;
}

export interface CircuitPaceModel {
  totalLaps: number;
  session: string;
  medianGreenLapSec: number;
  cleanLapCount: number;
  abrasionScale: number;
  compounds: Record<DryCompound, CompoundPaceModel>;
  /** Fixed-effect driver baseline pace intercepts (alpha_d, fuel-corrected MEDIUM age 1) */
  driverOffsets: Record<string, number>;
  pitLossNormal: number;
  pitLossSC: number;
  pitLossVSC: number;
  /** Empirical share of total pit-loss absorbed on the pit-in lap (0..1, fallback 0.55) */
  pitInShare: number;
  /** Real SC (status === "4") sessionTimeSec intervals */
  scIntervals: TimeInterval[];
  /** Real active VSC (status === "6") sessionTimeSec intervals */
  vscIntervals: TimeInterval[];
  /** Real Red Flag (status === "5") sessionTimeSec intervals */
  redIntervals: TimeInterval[];
  /** Dominant real lap-level track condition (1..totalLaps) */
  lapConditions: Record<number, TrackCondition>;
}

export interface StrategyStint {
  compound: DryCompound;
  startLap: number;
  endLap: number;
  /** Tyre age on startLap (defaults to 1 for fresh rubber; preserved for actual used stints) */
  startAge?: number;
}

export interface SimulatedScEvent {
  type: "SC" | "VSC";
  lap: number;
  durationLaps: number;
}

export interface PitSimulationInput {
  driverCode: string;
  stints: StrategyStint[];
  simulatedScEvent?: SimulatedScEvent | null;
  applyTrafficPenalty?: boolean;
}

export interface StopRejoinInfo {
  stopNumber: number;
  pitLap: number;
  outLap: number;
  fromCompound: DryCompound;
  toCompound: DryCompound;
  condition: TrackCondition;
  pitLossSec: number;
  rejoinPosition: number | null;
  carAheadCode: string | null;
  gapAheadSec: number | null;
  carBehindCode: string | null;
  gapBehindSec: number | null;
  inDirtyAirTraffic: boolean;
  trafficPenaltyAppliedSec: number;
}

export interface LapSimulationPoint {
  lap: number;
  actualCompound: string;
  simCompound: DryCompound;
  actualTyreAge: number;
  simTyreAge: number;
  condition: TrackCondition;
  neutralScale: number;
  tyreDeltaSec: number;
  pitDeltaSec: number;
  trafficDeltaSec: number;
  lapDeltaSec: number;
  cumDeltaSec: number;
  actualPosition: number | null;
  simPosition: number | null;
  actualSesT: number | null;
  simSesT: number | null;
  isActualPitIn: boolean;
  isSimPitIn: boolean;
}

export interface PitSimulationResult {
  driverCode: string;
  driverMaxLap: number;
  actualStints: StrategyStint[];
  simStints: StrategyStint[];
  totalDeltaSec: number;
  tyrePaceDeltaSec: number;
  pitLossDeltaSec: number;
  trafficPenaltySec: number;
  actualFinishPosition: number | null;
  predictedFinishPosition: number | null;
  /** Positive = gained positions (actual - predicted) */
  positionsDelta: number;
  actualFinishSesT: number | null;
  predictedFinishSesT: number | null;
  fiaTwoCompoundValid: boolean;
  distinctCompoundsUsed: DryCompound[];
  hasPostStopRealSC: boolean;
  rejoins: StopRejoinInfo[];
  lapPoints: LapSimulationPoint[];
  isIdentityMatch: boolean;
  hasWetLaps: boolean;
}

export interface OptimalStrategiesResult {
  actual: PitSimulationResult;
  optimalOneStop: PitSimulationResult | null;
  optimalTwoStop: PitSimulationResult | null;
  evaluatedCount: number;
  computeMs: number;
}

// ============================================================
// Pirelli Physical Priors & Constants
// ============================================================

const PRIOR_DEG_SLOPE: Record<DryCompound, number> = {
  SOFT: 0.095,
  MEDIUM: 0.055,
  HARD: 0.03,
};

const PRIOR_CLIFF_AGE: Record<DryCompound, number> = {
  SOFT: 18,
  MEDIUM: 28,
  HARD: 42,
};

const PRIOR_CLIFF_EXTRA_SLOPE: Record<DryCompound, number> = {
  SOFT: 0.18,
  MEDIUM: 0.14,
  HARD: 0.1,
};

const PRIOR_COMPOUND_OFFSET: Record<DryCompound, number> = {
  SOFT: -0.55,
  MEDIUM: 0.0,
  HARD: 0.45,
};

const K_PRIOR_DEG = 2000;
const M_PRIOR_OFFSET = 12;
const FIXED_EFFECTS_ITERATIONS = 12;
const DEFAULT_PIT_LOSS_NORMAL = 21.5;
const DEFAULT_PIT_LOSS_SC = 14.0;
const DEFAULT_PIT_LOSS_VSC = 15.0;
const DEFAULT_PIT_IN_SHARE = 0.55;
const DIRTY_AIR_GAP_SEC = 1.8;
const DIRTY_AIR_PENALTY_PER_LAP = 0.35;
const DIRTY_AIR_MAX_LAPS = 3;

export function isDryCompound(c: string | null | undefined): c is DryCompound {
  return c === "SOFT" || c === "MEDIUM" || c === "HARD";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Evaluates modelled fuel-corrected tyre lap-time penalty psi(compound, age)
 * relative to a fresh (age 1) MEDIUM tyre (psi(MEDIUM, 1) === 0).
 */
export function evalTyrePenalty(
  model: CircuitPaceModel,
  compound: DryCompound,
  tyreAge: number,
): number {
  const cp = model.compounds[compound];
  const age = Math.max(1, tyreAge);
  const linearDeg = cp.degSlopeSecPerLap * (age - 1);
  const cliffDeg =
    age > cp.cliffAge ? cp.cliffExtraSlope * (age - cp.cliffAge) : 0;
  return cp.offsetSec + linearDeg + cliffDeg;
}

export function getNeutralScale(condition: TrackCondition): number {
  if (condition === "GREEN") return 1.0;
  if (condition === "VSC") return 0.25;
  return 0.0; // SC or RED
}

export function getPitLossForCondition(
  model: CircuitPaceModel,
  condition: TrackCondition,
): number {
  if (condition === "RED") return 0;
  if (condition === "SC") return model.pitLossSC;
  if (condition === "VSC") return model.pitLossVSC;
  return model.pitLossNormal;
}

// ============================================================
// Track Status Interval Extraction & Overlap Helpers
// ============================================================

function extractStatusIntervals(
  sessionInfo: TiSessionInfo | null,
  maxSessionTime: number,
): {
  scIntervals: TimeInterval[];
  vscIntervals: TimeInterval[];
  redIntervals: TimeInterval[];
} {
  const scIntervals: TimeInterval[] = [];
  const vscIntervals: TimeInterval[] = [];
  const redIntervals: TimeInterval[] = [];

  const ts = sessionInfo?.track_status;
  if (!ts || !Array.isArray(ts.Time) || !Array.isArray(ts.Status)) {
    return { scIntervals, vscIntervals, redIntervals };
  }

  const events: Array<{ t: number; status: string }> = [];
  const n = Math.min(ts.Time.length, ts.Status.length);
  for (let i = 0; i < n; i++) {
    const t = toNum(ts.Time[i]);
    const st = toCleanStr(ts.Status[i]);
    if (t != null && st) {
      events.push({ t, status: st });
    }
  }
  events.sort((a, b) => a.t - b.t);

  let openType: "SC" | "VSC" | "RED" | null = null;
  let openStart = 0;

  const closeOpen = (endTime: number) => {
    if (!openType) return;
    if (endTime > openStart) {
      const iv: TimeInterval = { start: openStart, end: endTime };
      if (openType === "SC") scIntervals.push(iv);
      else if (openType === "VSC") vscIntervals.push(iv);
      else redIntervals.push(iv);
    }
    openType = null;
  };

  for (const ev of events) {
    // Strictly match: "4" = SC, "6" = active VSC (NOT "7" VSC Ending!), "5" = RED
    const nextType: "SC" | "VSC" | "RED" | null =
      ev.status === "4"
        ? "SC"
        : ev.status === "6"
          ? "VSC"
          : ev.status === "5"
            ? "RED"
            : null;

    if (nextType !== openType) {
      closeOpen(ev.t);
      if (nextType) {
        openType = nextType;
        openStart = ev.t;
      }
    }
  }

  if (openType) {
    closeOpen(Math.max(maxSessionTime + 60, openStart + 60));
  }

  return { scIntervals, vscIntervals, redIntervals };
}

function intervalOverlapSec(
  aStart: number,
  aEnd: number,
  intervals: TimeInterval[],
): number {
  let total = 0;
  for (const iv of intervals) {
    const lo = Math.max(aStart, iv.start);
    const hi = Math.min(aEnd, iv.end);
    if (hi > lo) total += hi - lo;
  }
  return total;
}

function pointInIntervals(t: number, intervals: TimeInterval[], pad = 0): boolean {
  for (const iv of intervals) {
    if (t >= iv.start - pad && t <= iv.end + pad) return true;
  }
  return false;
}

function resolveRealLapCondition(
  lap: ParsedLap | undefined,
  lapNum: number,
  model: CircuitPaceModel,
): TrackCondition {
  if (lap) {
    if (lap.status.includes("5")) return "RED";
    const endT = lap.sessionTimeSec;
    const startT =
      lap.lapStartTimeSec ??
      (endT != null && lap.timeSec != null ? endT - lap.timeSec : null);

    if (startT != null && endT != null && endT > startT) {
      const dur = endT - startT;
      const redOv = intervalOverlapSec(startT, endT, model.redIntervals);
      if (redOv >= Math.min(10, dur * 0.15)) return "RED";
      const scOv = intervalOverlapSec(startT, endT, model.scIntervals);
      if (scOv >= Math.min(12, dur * 0.2)) return "SC";
      const vscOv = intervalOverlapSec(startT, endT, model.vscIntervals);
      if (vscOv >= Math.min(10, dur * 0.18)) return "VSC";
    }

    if (lap.status.includes("4")) return "SC";
    if (lap.status.includes("6")) return "VSC";
    if (lap.status === "1") return "GREEN";
  }

  return model.lapConditions[lapNum] ?? "GREEN";
}

function resolveRealPitCondition(
  lap: ParsedLap | undefined,
  lapNum: number,
  model: CircuitPaceModel,
): TrackCondition {
  if (lap) {
    if (lap.status.includes("5")) return "RED";
    // Use exact pit-in timestamp if available; else ~12s before end of lap
    const tPit =
      lap.pitInSec ??
      (lap.sessionTimeSec != null ? lap.sessionTimeSec - 12 : null);

    if (tPit != null) {
      if (pointInIntervals(tPit, model.redIntervals, 6)) return "RED";
      if (pointInIntervals(tPit, model.scIntervals, 6)) return "SC";
      if (pointInIntervals(tPit, model.vscIntervals, 6)) return "VSC";
    }

    // If sessionInfo intervals exist and pit entry wasn't inside any of them, check status fallback only when no intervals exist
    const hasIntervalFeed =
      model.scIntervals.length > 0 ||
      model.vscIntervals.length > 0 ||
      model.redIntervals.length > 0;
    if (!hasIntervalFeed) {
      if (lap.status.includes("4")) return "SC";
      if (lap.status.includes("6")) return "VSC";
    }
    return "GREEN";
  }

  return model.lapConditions[lapNum] ?? "GREEN";
}

function applySimulatedScToCondition(
  realCondition: TrackCondition,
  lapNum: number,
  simulatedScEvent?: SimulatedScEvent | null,
): TrackCondition {
  if (realCondition === "RED") return "RED";
  if (
    simulatedScEvent &&
    lapNum >= simulatedScEvent.lap &&
    lapNum < simulatedScEvent.lap + Math.max(1, simulatedScEvent.durationLaps)
  ) {
    if (realCondition === "SC") return "SC";
    return simulatedScEvent.type;
  }
  return realCondition;
}

// ============================================================
// Internal Stint Grouping & Clean Lap Helpers
// ============================================================

interface InternalLapWithStint {
  lap: ParsedLap;
  stintSeq: number;
  inferredAge: number;
}

function groupDriverLapsChronologically(
  laps: ParsedLap[],
): Map<string, ParsedLap[]> {
  const byDriver = new Map<string, ParsedLap[]>();
  for (const l of laps) {
    const arr = byDriver.get(l.driverCode);
    if (arr) arr.push(l);
    else byDriver.set(l.driverCode, [l]);
  }
  for (const [code, arr] of byDriver.entries()) {
    arr.sort((a, b) => a.lap - b.lap);
    // Deduplicate any repeated lap numbers (keep last entry)
    const deduped: ParsedLap[] = [];
    for (const item of arr) {
      if (deduped.length > 0 && deduped[deduped.length - 1].lap === item.lap) {
        deduped[deduped.length - 1] = item;
      } else {
        deduped.push(item);
      }
    }
    byDriver.set(code, deduped);
  }
  return byDriver;
}

function annotateDriverStintSequence(drvLaps: ParsedLap[]): InternalLapWithStint[] {
  const out: InternalLapWithStint[] = [];
  let stintSeq = 0;
  let lastKnownStintId: number | null = null;
  let curCompound = "UNKNOWN";
  let curStartLap = 1;
  let curStartAge = 1;

  for (let i = 0; i < drvLaps.length; i++) {
    const l = drvLaps[i];
    const stintId = l.stint;

    const stintIdChanged =
      stintId != null && lastKnownStintId != null && stintId !== lastKnownStintId;
    const compoundChangedWhenNull =
      stintId == null &&
      out.length > 0 &&
      l.compound !== "UNKNOWN" &&
      curCompound !== "UNKNOWN" &&
      l.compound !== curCompound;
    const pitOutSplitWhenNull =
      stintId == null &&
      out.length > 0 &&
      l.isPitOut &&
      l.lap > curStartLap;

    const isNewStint =
      out.length === 0 ||
      stintIdChanged ||
      compoundChangedWhenNull ||
      pitOutSplitWhenNull;

    if (isNewStint) {
      stintSeq += 1;
      curStartLap = l.lap;
      curCompound = l.compound;
      curStartAge =
        l.tyreLife != null && l.tyreLife >= 1 ? Math.round(l.tyreLife) : 1;
    } else if (curCompound === "UNKNOWN" && l.compound !== "UNKNOWN") {
      curCompound = l.compound;
    }

    const inferredAge =
      l.tyreLife != null && l.tyreLife >= 1
        ? Math.round(l.tyreLife)
        : curStartAge + (l.lap - curStartLap);

    out.push({
      lap: l,
      stintSeq,
      inferredAge,
    });

    if (stintId != null) {
      lastKnownStintId = stintId;
    }
  }

  return out;
}

// ============================================================
// STAGE 1: fitCircuitPaceModel
// ============================================================

export function fitCircuitPaceModel(
  laps: ParsedLap[],
  corners: TiCornersRaw | null,
  sessionInfo: TiSessionInfo | null,
  totalLaps: number,
  session = "Race",
): CircuitPaceModel {
  const safeTotalLaps = Math.max(
    1,
    totalLaps,
    laps.reduce((m, l) => (l.lap > m ? l.lap : m), 0),
  );

  // 1. Compute median green lap time
  const greenDryTimes: number[] = [];
  let maxSessionTime = 0;
  for (const l of laps) {
    if (l.sessionTimeSec != null && l.sessionTimeSec > maxSessionTime) {
      maxSessionTime = l.sessionTimeSec;
    }
    if (
      l.lap > 2 &&
      !l.isPitIn &&
      !l.isPitOut &&
      !l.isDeleted &&
      l.status === "1" &&
      l.timeSec != null &&
      l.timeSec > 0 &&
      isDryCompound(l.compound)
    ) {
      greenDryTimes.push(l.timeSec);
    }
  }

  const medianGreenLapSec =
    computeMedian(greenDryTimes) ?? computeSessionMedianLap(laps) ?? 90.0;
  const maxCleanTimeSec = medianGreenLapSec * 1.07;

  // 2. Group laps per driver & collect clean green laps with stint IDs
  const lapsByDriver = groupDriverLapsChronologically(laps);

  interface CleanObs {
    driverCode: string;
    compound: DryCompound;
    stintKey: string;
    age: number;
    fcTime: number;
    lapNum: number;
  }

  const cleanObs: CleanObs[] = [];
  const sampleCount: Record<DryCompound, number> = { SOFT: 0, MEDIUM: 0, HARD: 0 };
  const maxObservedCleanAge: Record<DryCompound, number> = { SOFT: 0, MEDIUM: 0, HARD: 0 };
  const stintGroups = new Map<string, { compound: DryCompound; pts: Array<{ age: number; y: number }> }>();

  for (const [driverCode, drvLaps] of lapsByDriver.entries()) {
    const annotated = annotateDriverStintSequence(drvLaps);
    for (const item of annotated) {
      const l = item.lap;
      if (
        l.lap <= 2 ||
        l.isPitIn ||
        l.isPitOut ||
        l.isDeleted ||
        l.status !== "1" ||
        l.timeSec == null ||
        l.timeSec <= 0 ||
        l.timeSec > maxCleanTimeSec ||
        !isDryCompound(l.compound)
      ) {
        continue;
      }

      const compound = l.compound;
      const age = Math.max(1, item.inferredAge);
      const fcTime = getFuelCorrectedTime(l.timeSec, l.lap, safeTotalLaps, session);
      const stintKey = `${driverCode}#${item.stintSeq}#${compound}`;

      cleanObs.push({
        driverCode,
        compound,
        stintKey,
        age,
        fcTime,
        lapNum: l.lap,
      });

      sampleCount[compound] += 1;
      if (age > maxObservedCleanAge[compound]) {
        maxObservedCleanAge[compound] = age;
      }

      const grp = stintGroups.get(stintKey);
      if (grp) {
        grp.pts.push({ age, y: fcTime });
      } else {
        stintGroups.set(stintKey, { compound, pts: [{ age, y: fcTime }] });
      }
    }
  }

  // 3. Pooled within-stint degradation regression (stints >= 5 clean laps)
  const sxx: Record<DryCompound, number> = { SOFT: 0, MEDIUM: 0, HARD: 0 };
  const sxy: Record<DryCompound, number> = { SOFT: 0, MEDIUM: 0, HARD: 0 };

  for (const grp of stintGroups.values()) {
    if (grp.pts.length < 5) continue;
    const n = grp.pts.length;
    let sumA = 0;
    let sumY = 0;
    for (const p of grp.pts) {
      sumA += p.age;
      sumY += p.y;
    }
    const meanA = sumA / n;
    const meanY = sumY / n;
    let localXX = 0;
    let localXY = 0;
    for (const p of grp.pts) {
      const da = p.age - meanA;
      const dy = p.y - meanY;
      localXX += da * da;
      localXY += da * dy;
    }
    if (localXX > 1e-6) {
      sxx[grp.compound] += localXX;
      sxy[grp.compound] += localXY;
    }
  }

  // Circuit abrasion scaling in [0.65, 1.65] across observed compounds
  let abrNum = 0;
  let abrDen = 0;
  for (const c of DRY_COMPOUNDS) {
    if (sxx[c] > 0) {
      const pSlope = PRIOR_DEG_SLOPE[c];
      abrNum += pSlope * sxy[c];
      abrDen += pSlope * pSlope * sxx[c];
    }
  }
  const abrPriorWeight = K_PRIOR_DEG * PRIOR_DEG_SLOPE.MEDIUM * PRIOR_DEG_SLOPE.MEDIUM;
  const abrasionScale = clamp(
    (abrNum + abrPriorWeight * 1.0) / (abrDen + abrPriorWeight),
    0.65,
    1.65,
  );

  // Bayesian shrinkage (k_prior = 2000) toward abrasion-scaled Pirelli priors
  const rawSlope: Record<DryCompound, number | null> = {
    SOFT: sxx.SOFT > 0 ? sxy.SOFT / sxx.SOFT : null,
    MEDIUM: sxx.MEDIUM > 0 ? sxy.MEDIUM / sxx.MEDIUM : null,
    HARD: sxx.HARD > 0 ? sxy.HARD / sxx.HARD : null,
  };

  const shrunkDeg: Record<DryCompound, number> = {
    SOFT:
      (sxy.SOFT + K_PRIOR_DEG * (abrasionScale * PRIOR_DEG_SLOPE.SOFT)) /
      (sxx.SOFT + K_PRIOR_DEG),
    MEDIUM:
      (sxy.MEDIUM + K_PRIOR_DEG * (abrasionScale * PRIOR_DEG_SLOPE.MEDIUM)) /
      (sxx.MEDIUM + K_PRIOR_DEG),
    HARD:
      (sxy.HARD + K_PRIOR_DEG * (abrasionScale * PRIOR_DEG_SLOPE.HARD)) /
      (sxx.HARD + K_PRIOR_DEG),
  };

  // Enforce monotonicity: degM >= degH + 0.012, degS >= degM + 0.020
  let degH = clamp(shrunkDeg.HARD, 0.01, 0.14);
  let degM = clamp(shrunkDeg.MEDIUM, 0.022, 0.2);
  let degS = clamp(shrunkDeg.SOFT, 0.042, 0.3);

  if (degM < degH + 0.012) {
    if (sxx.MEDIUM > sxx.HARD * 1.5 && degM - 0.012 >= 0.01) {
      degH = degM - 0.012;
    } else {
      degM = degH + 0.012;
    }
  }
  if (degS < degM + 0.02) {
    if (sxx.SOFT > sxx.MEDIUM * 1.5 && degS - 0.02 >= degH + 0.012) {
      degM = degS - 0.02;
    } else {
      degS = degM + 0.02;
    }
  }

  const finalDeg: Record<DryCompound, number> = {
    SOFT: degS,
    MEDIUM: degM,
    HARD: degH,
  };

  // 4. Dynamic observed cliff age: max(priorCliff, maxObservedCleanAge + 2)
  const finalCliffAge: Record<DryCompound, number> = {
    SOFT: Math.max(PRIOR_CLIFF_AGE.SOFT, maxObservedCleanAge.SOFT + 2),
    MEDIUM: Math.max(PRIOR_CLIFF_AGE.MEDIUM, maxObservedCleanAge.MEDIUM + 2),
    HARD: Math.max(PRIOR_CLIFF_AGE.HARD, maxObservedCleanAge.HARD + 2),
  };

  // 5. Alternating fixed-effects solver (12 iterations) for driver pace alpha_d & compound offset beta_c
  const beta: Record<DryCompound, number> = {
    SOFT: PRIOR_COMPOUND_OFFSET.SOFT,
    MEDIUM: 0.0,
    HARD: PRIOR_COMPOUND_OFFSET.HARD,
  };
  const driverOffsets: Record<string, number> = {};

  if (cleanObs.length > 0) {
    // Precompute degradation-adjusted residual r_i = fcTime - deg(c, a)
    const obsWithR = cleanObs.map((o) => {
      const lin = finalDeg[o.compound] * (o.age - 1);
      const cliff =
        o.age > finalCliffAge[o.compound]
          ? PRIOR_CLIFF_EXTRA_SLOPE[o.compound] * (o.age - finalCliffAge[o.compound])
          : 0;
      return {
        driverCode: o.driverCode,
        compound: o.compound,
        r: o.fcTime - lin - cliff,
      };
    });

    for (let iter = 0; iter < FIXED_EFFECTS_ITERATIONS; iter++) {
      // Step A: Solve driver fixed effects alpha_d
      const dSum = new Map<string, number>();
      const dCnt = new Map<string, number>();
      for (const o of obsWithR) {
        const val = o.r - beta[o.compound];
        dSum.set(o.driverCode, (dSum.get(o.driverCode) ?? 0) + val);
        dCnt.set(o.driverCode, (dCnt.get(o.driverCode) ?? 0) + 1);
      }
      for (const [drv, sum] of dSum.entries()) {
        driverOffsets[drv] = sum / (dCnt.get(drv) ?? 1);
      }

      // Step B: Solve compound fixed effects beta_c relative to MEDIUM = 0
      const cSum: Record<DryCompound, number> = { SOFT: 0, MEDIUM: 0, HARD: 0 };
      const cCnt: Record<DryCompound, number> = { SOFT: 0, MEDIUM: 0, HARD: 0 };
      for (const o of obsWithR) {
        cSum[o.compound] += o.r - driverOffsets[o.driverCode];
        cCnt[o.compound] += 1;
      }

      const medMean = cCnt.MEDIUM > 0 ? cSum.MEDIUM / cCnt.MEDIUM : 0;

      if (cCnt.SOFT > 0) {
        const rawSoft = cSum.SOFT / cCnt.SOFT - medMean;
        const shrunkSoft =
          (cCnt.SOFT * rawSoft + M_PRIOR_OFFSET * PRIOR_COMPOUND_OFFSET.SOFT) /
          (cCnt.SOFT + M_PRIOR_OFFSET);
        beta.SOFT = clamp(shrunkSoft, -1.2, -0.2);
      } else {
        beta.SOFT = PRIOR_COMPOUND_OFFSET.SOFT;
      }

      beta.MEDIUM = 0.0;

      if (cCnt.HARD > 0) {
        const rawHard = cSum.HARD / cCnt.HARD - medMean;
        const shrunkHard =
          (cCnt.HARD * rawHard + M_PRIOR_OFFSET * PRIOR_COMPOUND_OFFSET.HARD) /
          (cCnt.HARD + M_PRIOR_OFFSET);
        beta.HARD = clamp(shrunkHard, 0.18, 1.2);
      } else {
        beta.HARD = PRIOR_COMPOUND_OFFSET.HARD;
      }
    }

    // Final alpha_d update consistent with final clamped beta_c
    const dSum = new Map<string, number>();
    const dCnt = new Map<string, number>();
    for (const o of obsWithR) {
      const val = o.r - beta[o.compound];
      dSum.set(o.driverCode, (dSum.get(o.driverCode) ?? 0) + val);
      dCnt.set(o.driverCode, (dCnt.get(o.driverCode) ?? 0) + 1);
    }
    for (const [drv, sum] of dSum.entries()) {
      driverOffsets[drv] = sum / (dCnt.get(drv) ?? 1);
    }
  }

  // 6. Empirically derive pitInShare in [0, 1] from clean green stops (fallback 0.55)
  const shareSamples: number[] = [];
  for (const drvLaps of lapsByDriver.values()) {
    const lapLookup = new Map<number, ParsedLap>();
    for (const l of drvLaps) lapLookup.set(l.lap, l);

    for (const inLap of drvLaps) {
      if (
        !inLap.isPitIn ||
        inLap.lap <= 2 ||
        inLap.lap >= safeTotalLaps - 1 ||
        inLap.status !== "1" ||
        inLap.timeSec == null ||
        inLap.timeSec <= 0
      ) {
        continue;
      }
      const outLap = lapLookup.get(inLap.lap + 1);
      if (
        !outLap ||
        !outLap.isPitOut ||
        outLap.status !== "1" ||
        outLap.timeSec == null ||
        outLap.timeSec <= 0
      ) {
        continue;
      }

      const prevClean = lapLookup.get(inLap.lap - 1);
      const nextClean = lapLookup.get(inLap.lap + 2);

      const refIn =
        prevClean &&
        prevClean.timeSec != null &&
        prevClean.status === "1" &&
        !prevClean.isPitIn &&
        !prevClean.isPitOut &&
        prevClean.timeSec <= maxCleanTimeSec
          ? prevClean.timeSec
          : medianGreenLapSec;

      const refOut =
        nextClean &&
        nextClean.timeSec != null &&
        nextClean.status === "1" &&
        !nextClean.isPitIn &&
        !nextClean.isPitOut &&
        nextClean.timeSec <= maxCleanTimeSec
          ? nextClean.timeSec
          : refIn;

      const inExcess = inLap.timeSec - refIn;
      const outExcess = outLap.timeSec - refOut;
      const totalExcess = inExcess + outExcess;

      if (totalExcess >= 10 && totalExcess <= 48 && inExcess >= 0 && outExcess >= 0) {
        shareSamples.push(inExcess / totalExcess);
      }
    }
  }

  const empiricalShare =
    shareSamples.length >= 2 ? computeMedian(shareSamples) : null;
  const pitInShare =
    empiricalShare != null ? clamp(empiricalShare, 0.15, 0.85) : DEFAULT_PIT_IN_SHARE;

  // 7. Extract pit losses from corners (fallbacks 21.5 / 14.0 / 15.0)
  const rawNormal = toNum(corners?.PitLossNormal);
  const rawSC = toNum(corners?.PitLossSC);
  const rawVSC = toNum(corners?.PitLossVSC);

  const pitLossNormal =
    rawNormal != null && rawNormal >= 8 && rawNormal <= 50
      ? rawNormal
      : DEFAULT_PIT_LOSS_NORMAL;
  const pitLossSC =
    rawSC != null && rawSC >= 4 && rawSC <= pitLossNormal
      ? rawSC
      : Math.min(DEFAULT_PIT_LOSS_SC, pitLossNormal * 0.65);
  const pitLossVSC =
    rawVSC != null && rawVSC >= 4 && rawVSC <= pitLossNormal
      ? rawVSC
      : Math.min(DEFAULT_PIT_LOSS_VSC, pitLossNormal * 0.72);

  // 8. Extract real SC / active VSC / RED intervals & lap-level condition map
  const { scIntervals, vscIntervals, redIntervals } = extractStatusIntervals(
    sessionInfo,
    maxSessionTime,
  );

  // Build dominant lap condition map across all drivers for fallback & visual shading
  const lapConditions: Record<number, TrackCondition> = {};
  const lapVotes = new Map<number, { total: number; red: number; sc: number; vsc: number }>();

  for (const l of laps) {
    const v = lapVotes.get(l.lap) ?? { total: 0, red: 0, sc: 0, vsc: 0 };
    v.total += 1;

    let cond: TrackCondition = "GREEN";
    if (l.status.includes("5")) {
      cond = "RED";
    } else if (
      l.sessionTimeSec != null &&
      l.timeSec != null &&
      l.timeSec > 0 &&
      (scIntervals.length > 0 || vscIntervals.length > 0 || redIntervals.length > 0)
    ) {
      const startT = l.lapStartTimeSec ?? l.sessionTimeSec - l.timeSec;
      const endT = l.sessionTimeSec;
      const dur = Math.max(1, endT - startT);
      if (intervalOverlapSec(startT, endT, redIntervals) >= Math.min(10, dur * 0.15)) {
        cond = "RED";
      } else if (intervalOverlapSec(startT, endT, scIntervals) >= Math.min(12, dur * 0.2)) {
        cond = "SC";
      } else if (intervalOverlapSec(startT, endT, vscIntervals) >= Math.min(10, dur * 0.18)) {
        cond = "VSC";
      }
    } else if (l.status.includes("4")) {
      cond = "SC";
    } else if (l.status.includes("6")) {
      cond = "VSC";
    }

    if (cond === "RED") v.red += 1;
    else if (cond === "SC") v.sc += 1;
    else if (cond === "VSC") v.vsc += 1;
    lapVotes.set(l.lap, v);
  }

  for (let lap = 1; lap <= safeTotalLaps; lap++) {
    const v = lapVotes.get(lap);
    if (!v || v.total === 0) {
      lapConditions[lap] = "GREEN";
      continue;
    }
    const thresh = Math.max(2, Math.floor(v.total * 0.25));
    if (v.red >= thresh) lapConditions[lap] = "RED";
    else if (v.sc >= thresh) lapConditions[lap] = "SC";
    else if (v.vsc >= thresh) lapConditions[lap] = "VSC";
    else lapConditions[lap] = "GREEN";
  }

  const compounds: Record<DryCompound, CompoundPaceModel> = {
    SOFT: {
      compound: "SOFT",
      offsetSec: beta.SOFT,
      degSlopeSecPerLap: finalDeg.SOFT,
      cliffAge: finalCliffAge.SOFT,
      cliffExtraSlope: PRIOR_CLIFF_EXTRA_SLOPE.SOFT,
      sampleCount: sampleCount.SOFT,
      maxObservedAge: maxObservedCleanAge.SOFT,
      rawSlopeSecPerLap: rawSlope.SOFT,
    },
    MEDIUM: {
      compound: "MEDIUM",
      offsetSec: beta.MEDIUM,
      degSlopeSecPerLap: finalDeg.MEDIUM,
      cliffAge: finalCliffAge.MEDIUM,
      cliffExtraSlope: PRIOR_CLIFF_EXTRA_SLOPE.MEDIUM,
      sampleCount: sampleCount.MEDIUM,
      maxObservedAge: maxObservedCleanAge.MEDIUM,
      rawSlopeSecPerLap: rawSlope.MEDIUM,
    },
    HARD: {
      compound: "HARD",
      offsetSec: beta.HARD,
      degSlopeSecPerLap: finalDeg.HARD,
      cliffAge: finalCliffAge.HARD,
      cliffExtraSlope: PRIOR_CLIFF_EXTRA_SLOPE.HARD,
      sampleCount: sampleCount.HARD,
      maxObservedAge: maxObservedCleanAge.HARD,
      rawSlopeSecPerLap: rawSlope.HARD,
    },
  };

  return {
    totalLaps: safeTotalLaps,
    session,
    medianGreenLapSec,
    cleanLapCount: cleanObs.length,
    abrasionScale,
    compounds,
    driverOffsets,
    pitLossNormal,
    pitLossSC,
    pitLossVSC,
    pitInShare,
    scIntervals,
    vscIntervals,
    redIntervals,
    lapConditions,
  };
}

// ============================================================
// STAGE 2: extractDriverActualStints
// ============================================================

export function extractDriverActualStints(
  laps: ParsedLap[],
  driverCode: string,
): StrategyStint[] {
  const code = driverCode.toUpperCase();
  const drvLaps = laps
    .filter((l) => l.driverCode === code)
    .sort((a, b) => a.lap - b.lap);

  if (drvLaps.length === 0) return [];

  // Deduplicate by lap number
  const deduped: ParsedLap[] = [];
  for (const l of drvLaps) {
    if (deduped.length > 0 && deduped[deduped.length - 1].lap === l.lap) {
      deduped[deduped.length - 1] = l;
    } else {
      deduped.push(l);
    }
  }

  const annotated = annotateDriverStintSequence(deduped);
  const rawStints: Array<{
    compoundRaw: string;
    startLap: number;
    endLap: number;
    startAge: number;
  }> = [];

  for (let idx = 0; idx < annotated.length; idx++) {
    const item = annotated[idx];
    const l = item.lap;
    const prev = rawStints[rawStints.length - 1];
    const isNew = !prev || item.stintSeq !== annotated[idx - 1].stintSeq;

    if (isNew) {
      rawStints.push({
        compoundRaw: l.compound,
        startLap: l.lap,
        endLap: l.lap,
        startAge: Math.max(1, item.inferredAge),
      });
    } else if (prev) {
      prev.endLap = l.lap;
      if (!isDryCompound(prev.compoundRaw) && isDryCompound(l.compound)) {
        prev.compoundRaw = l.compound;
      }
    }
  }

  // Normalize stints to contiguous 1..maxLap coverage with dry compound fallback
  const maxLap = deduped[deduped.length - 1].lap;
  const stints: StrategyStint[] = [];

  for (let i = 0; i < rawStints.length; i++) {
    const rs = rawStints[i];
    const nextStart = i < rawStints.length - 1 ? rawStints[i + 1].startLap : maxLap + 1;
    const startLap = i === 0 ? 1 : stints[i - 1].endLap + 1;
    const endLap = i === rawStints.length - 1 ? maxLap : Math.max(startLap, nextStart - 1);

    const compound: DryCompound = isDryCompound(rs.compoundRaw)
      ? rs.compoundRaw
      : "MEDIUM";

    stints.push({
      compound,
      startLap,
      endLap,
      startAge: rs.startAge,
    });
  }

  return stints;
}

// ============================================================
// Helper: Build Contiguous Normalized Stints for Any Pit Laps
// ============================================================

export function buildNormalizedStints(
  compounds: DryCompound[],
  pitLaps: number[],
  maxLap: number,
  actualFirstStint?: StrategyStint | null,
): StrategyStint[] {
  const safeMax = Math.max(1, maxLap);
  const stopCount = Math.max(0, Math.min(pitLaps.length, compounds.length - 1));
  const sortedPits = pitLaps
    .slice(0, stopCount)
    .map((p) => clamp(Math.round(p), 2, Math.max(2, safeMax - 1)))
    .sort((a, b) => a - b);

  // Ensure strictly increasing pit laps with at least 1 lap per stint
  const cleanPits: number[] = [];
  for (let i = 0; i < sortedPits.length; i++) {
    const minAllowed = i === 0 ? 2 : cleanPits[i - 1] + 2;
    const remainingStops = sortedPits.length - 1 - i;
    const maxAllowed = safeMax - 1 - remainingStops * 2;
    if (minAllowed <= maxAllowed) {
      cleanPits.push(clamp(sortedPits[i], minAllowed, maxAllowed));
    }
  }

  const stints: StrategyStint[] = [];
  let cursor = 1;

  for (let i = 0; i <= cleanPits.length; i++) {
    const endLap = i < cleanPits.length ? cleanPits[i] : safeMax;
    const comp = compounds[i] ?? "MEDIUM";
    const startAge =
      i === 0 && actualFirstStint && actualFirstStint.compound === comp
        ? (actualFirstStint.startAge ?? 1)
        : 1;

    stints.push({
      compound: comp,
      startLap: cursor,
      endLap: Math.max(cursor, endLap),
      startAge,
    });
    cursor = endLap + 1;
  }

  return stints;
}

// ============================================================
// STAGE 3: simulatePitStrategy (Differential Counterfactual)
// ============================================================

export function simulatePitStrategy(
  model: CircuitPaceModel,
  laps: ParsedLap[],
  input: PitSimulationInput,
): PitSimulationResult {
  const code = input.driverCode.toUpperCase();
  const lapsByDriver = groupDriverLapsChronologically(laps);
  const drvLaps = lapsByDriver.get(code) ?? [];
  const actualStints = extractDriverActualStints(laps, code);

  if (drvLaps.length === 0 || actualStints.length === 0) {
    return {
      driverCode: code,
      driverMaxLap: 0,
      actualStints: [],
      simStints: input.stints,
      totalDeltaSec: 0,
      tyrePaceDeltaSec: 0,
      pitLossDeltaSec: 0,
      trafficPenaltySec: 0,
      actualFinishPosition: null,
      predictedFinishPosition: null,
      positionsDelta: 0,
      actualFinishSesT: null,
      predictedFinishSesT: null,
      fiaTwoCompoundValid: false,
      distinctCompoundsUsed: [],
      hasPostStopRealSC: false,
      rejoins: [],
      lapPoints: [],
      isIdentityMatch: true,
      hasWetLaps: false,
    };
  }

  const driverMaxLap = drvLaps[drvLaps.length - 1].lap;
  const actualLapMap = new Map<number, ParsedLap>();
  let hasWetLaps = false;
  for (const l of drvLaps) {
    actualLapMap.set(l.lap, l);
    if (l.compound === "INTERMEDIATE" || l.compound === "WET") {
      hasWetLaps = true;
    }
  }

  // Normalize simulated stints to span 1..driverMaxLap seamlessly
  const simStints: StrategyStint[] =
    input.stints.length > 0
      ? input.stints.map((s, idx) => ({
          compound: s.compound,
          startLap: idx === 0 ? 1 : Math.max(1, s.startLap),
          endLap:
            idx === input.stints.length - 1
              ? driverMaxLap
              : clamp(s.endLap, 1, driverMaxLap),
          startAge: s.startAge ?? 1,
        }))
      : actualStints;

  // Check exact strategy identity (same stints + no injected simulated SC)
  const isSameStints =
    simStints.length === actualStints.length &&
    simStints.every((s, idx) => {
      const a = actualStints[idx];
      return (
        s.compound === a.compound &&
        s.startLap === a.startLap &&
        s.endLap === a.endLap &&
        (s.startAge ?? 1) === (a.startAge ?? 1)
      );
    });
  const isIdentityMatch = isSameStints && !input.simulatedScEvent;

  // Map per-lap actual compound & tyre age from actualStints (consistent age progression avoids telemetry jitter)
  const actualCompByLap = new Array<DryCompound>(driverMaxLap + 1).fill("MEDIUM");
  const actualAgeByLap = new Array<number>(driverMaxLap + 1).fill(1);
  for (const st of actualStints) {
    const baseAge = st.startAge ?? 1;
    for (let l = st.startLap; l <= Math.min(driverMaxLap, st.endLap); l++) {
      actualCompByLap[l] = st.compound;
      actualAgeByLap[l] = baseAge + (l - st.startLap);
    }
  }

  // Map per-lap simulated compound & tyre age from simStints
  const simCompByLap = new Array<DryCompound>(driverMaxLap + 1).fill("MEDIUM");
  const simAgeByLap = new Array<number>(driverMaxLap + 1).fill(1);
  for (const st of simStints) {
    const baseAge = st.startAge ?? 1;
    for (let l = st.startLap; l <= Math.min(driverMaxLap, st.endLap); l++) {
      simCompByLap[l] = st.compound;
      simAgeByLap[l] = baseAge + (l - st.startLap);
    }
  }

  // Actual & Simulated pit-in lap lookups
  const actualPitLaps = new Set<number>();
  for (let i = 0; i < actualStints.length - 1; i++) {
    const p = actualStints[i].endLap;
    if (p >= 1 && p < driverMaxLap) actualPitLaps.add(p);
  }

  interface SimStopMeta {
    stopNumber: number;
    pitLap: number;
    fromCompound: DryCompound;
    toCompound: DryCompound;
  }
  const simPitMap = new Map<number, SimStopMeta>();
  for (let i = 0; i < simStints.length - 1; i++) {
    const p = simStints[i].endLap;
    if (p >= 1 && p < driverMaxLap) {
      simPitMap.set(p, {
        stopNumber: i + 1,
        pitLap: p,
        fromCompound: simStints[i].compound,
        toCompound: simStints[i + 1].compound,
      });
    }
  }

  // Pre-index all rivals' sessionTimeSec per lap for exact rejoin & position computation
  interface RivalLapEntry {
    code: string;
    sesT: number;
    compound: string;
    tyreLife: number | null;
    position: number | null;
  }
  const rivalsByLap = new Map<number, RivalLapEntry[]>();
  const rivalMaxLap = new Map<string, number>();

  for (const [rCode, rLaps] of lapsByDriver.entries()) {
    if (rCode === code || rLaps.length === 0) continue;
    rivalMaxLap.set(rCode, rLaps[rLaps.length - 1].lap);
    for (const rl of rLaps) {
      if (rl.sessionTimeSec == null) continue;
      const arr = rivalsByLap.get(rl.lap);
      const entry: RivalLapEntry = {
        code: rCode,
        sesT: rl.sessionTimeSec,
        compound: rl.compound,
        tyreLife: rl.tyreLife,
        position: rl.position,
      };
      if (arr) arr.push(entry);
      else rivalsByLap.set(rl.lap, [entry]);
    }
  }
  for (const arr of rivalsByLap.values()) {
    arr.sort((a, b) => a.sesT - b.sesT);
  }

  // Precompute pit losses per lap (real vs simulated)
  const actualPitLossByLap = new Float64Array(driverMaxLap + 1);
  const simPitLossByLap = new Float64Array(driverMaxLap + 1);
  const simPitConditionByLap = new Array<TrackCondition>(driverMaxLap + 1).fill("GREEN");
  const realLapCondByLap = new Array<TrackCondition>(driverMaxLap + 1).fill("GREEN");

  for (let l = 1; l <= driverMaxLap; l++) {
    const lapObj = actualLapMap.get(l);
    realLapCondByLap[l] = resolveRealLapCondition(lapObj, l, model);

    const realPitCond = resolveRealPitCondition(lapObj, l, model);
    const simPitCond = applySimulatedScToCondition(
      realPitCond,
      l,
      input.simulatedScEvent,
    );
    simPitConditionByLap[l] = simPitCond;
    actualPitLossByLap[l] = getPitLossForCondition(model, realPitCond);
    simPitLossByLap[l] = getPitLossForCondition(model, simPitCond);
  }

  const inShare = model.pitInShare;
  const outShare = 1 - inShare;

  // Step through laps 1..driverMaxLap sequentially
  let cumDeltaSec = 0;
  let totalTyreDelta = 0;
  let totalPitDelta = 0;
  let totalTrafficDelta = 0;

  let remainingTrafficLaps = 0;
  let activeTrafficStopRef: StopRejoinInfo | null = null;
  const cumDeltaBeforeStopMap = new Map<number, number>();

  const rejoins: StopRejoinInfo[] = [];
  const lapPoints: LapSimulationPoint[] = [];

  for (let l = 1; l <= driverMaxLap; l++) {
    const realLap = actualLapMap.get(l);
    const condition = applySimulatedScToCondition(
      realLapCondByLap[l],
      l,
      input.simulatedScEvent,
    );
    const neutralScale = getNeutralScale(condition);

    // Record cumDelta right before a simulated pit-in lap so we know whether this stop matches actual arrival timing
    if (simPitMap.has(l)) {
      cumDeltaBeforeStopMap.set(l, cumDeltaSec);
    }

    // 1. Tyre pace delta
    const actualIsWet =
      realLap?.compound === "INTERMEDIATE" || realLap?.compound === "WET";
    const tyreDeltaSec =
      actualIsWet && isIdentityMatch
        ? 0
        : (evalTyrePenalty(model, simCompByLap[l], simAgeByLap[l]) -
            evalTyrePenalty(model, actualCompByLap[l], actualAgeByLap[l])) *
          neutralScale;

    // 2. Pit-loss delta split across pitLap (inShare) and pitLap + 1 (1 - inShare)
    const actualPitOnL =
      (actualPitLaps.has(l) ? actualPitLossByLap[l] * inShare : 0) +
      (actualPitLaps.has(l - 1) ? actualPitLossByLap[l - 1] * outShare : 0);

    const simPitOnL =
      (simPitMap.has(l) ? simPitLossByLap[l] * inShare : 0) +
      (simPitMap.has(l - 1) ? simPitLossByLap[l - 1] * outShare : 0);

    const pitDeltaSec = simPitOnL - actualPitOnL;

    // 3. Rejoin traffic evaluation at out-lap (pitLap + 1)
    const finishedStop = simPitMap.get(l - 1);
    if (finishedStop) {
      const pitLap = finishedStop.pitLap;
      const tentativeCum = cumDeltaSec + tyreDeltaSec + pitDeltaSec;
      const outSesT =
        realLap?.sessionTimeSec != null
          ? realLap.sessionTimeSec + tentativeCum
          : null;

      let rejoinPosition: number | null = null;
      let carAheadCode: string | null = null;
      let gapAheadSec: number | null = null;
      let carBehindCode: string | null = null;
      let gapBehindSec: number | null = null;
      let inDirtyAirTraffic = false;

      const rivalsOnOutLap = rivalsByLap.get(l) ?? [];
      if (outSesT != null && rivalsOnOutLap.length > 0) {
        let countAhead = 0;
        let closestAhead: RivalLapEntry | null = null;
        let closestBehind: RivalLapEntry | null = null;

        for (const r of rivalsOnOutLap) {
          if (r.sesT < outSesT - 1e-6) {
            countAhead += 1;
            closestAhead = r; // array is sorted ascending, so last one < outSesT is closest ahead
          } else if (!closestBehind) {
            closestBehind = r;
          }
        }

        rejoinPosition = countAhead + 1;
        if (closestAhead) {
          carAheadCode = closestAhead.code;
          gapAheadSec = Math.max(0, outSesT - closestAhead.sesT);
        }
        if (closestBehind) {
          carBehindCode = closestBehind.code;
          gapBehindSec = Math.max(0, closestBehind.sesT - outSesT);
        }

        // Check dirty-air traffic: rejoining < 1.8s behind a slower car
        if (
          closestAhead &&
          gapAheadSec != null &&
          gapAheadSec < DIRTY_AIR_GAP_SEC
        ) {
          const ourAlpha =
            model.driverOffsets[code] ?? model.medianGreenLapSec;
          const ourPace =
            ourAlpha + evalTyrePenalty(model, finishedStop.toCompound, 2);

          const aheadAlpha =
            model.driverOffsets[closestAhead.code] ?? model.medianGreenLapSec;
          const aheadTyrePen = isDryCompound(closestAhead.compound)
            ? evalTyrePenalty(
                model,
                closestAhead.compound,
                closestAhead.tyreLife ?? 1,
              )
            : 0;
          const aheadPace = aheadAlpha + aheadTyrePen;

          // Slower or comparable car blocking our fresh-tyre pace
          if (aheadPace >= ourPace - 0.15) {
            inDirtyAirTraffic = true;
          }
        }
      }

      const stopRejoin: StopRejoinInfo = {
        stopNumber: finishedStop.stopNumber,
        pitLap,
        outLap: l,
        fromCompound: finishedStop.fromCompound,
        toCompound: finishedStop.toCompound,
        condition: simPitConditionByLap[pitLap],
        pitLossSec: simPitLossByLap[pitLap],
        rejoinPosition,
        carAheadCode,
        gapAheadSec,
        carBehindCode,
        gapBehindSec,
        inDirtyAirTraffic,
        trafficPenaltyAppliedSec: 0,
      };
      rejoins.push(stopRejoin);

      // Apply counterfactual dirty-air penalty ONLY if enabled and stop isn't identical to actual real stop
      const priorDelta = cumDeltaBeforeStopMap.get(pitLap) ?? 0;
      const isIdenticalRealStop =
        actualPitLaps.has(pitLap) &&
        Math.abs(priorDelta) < 0.25 &&
        !input.simulatedScEvent;

      if (input.applyTrafficPenalty && inDirtyAirTraffic && !isIdenticalRealStop) {
        remainingTrafficLaps = DIRTY_AIR_MAX_LAPS;
        activeTrafficStopRef = stopRejoin;
      }
    }

    // 4. Traffic penalty on current lap
    let trafficDeltaSec = 0;
    if (remainingTrafficLaps > 0) {
      if (simPitMap.has(l) || condition === "SC" || condition === "RED") {
        remainingTrafficLaps = 0;
        activeTrafficStopRef = null;
      } else if (condition === "GREEN") {
        trafficDeltaSec = DIRTY_AIR_PENALTY_PER_LAP;
        remainingTrafficLaps -= 1;
        if (activeTrafficStopRef) {
          activeTrafficStopRef.trafficPenaltyAppliedSec += trafficDeltaSec;
        }
        if (remainingTrafficLaps === 0) {
          activeTrafficStopRef = null;
        }
      }
    }

    const lapDeltaSec = tyreDeltaSec + pitDeltaSec + trafficDeltaSec;
    cumDeltaSec += lapDeltaSec;
    totalTyreDelta += tyreDeltaSec;
    totalPitDelta += pitDeltaSec;
    totalTrafficDelta += trafficDeltaSec;

    const actualSesT = realLap?.sessionTimeSec ?? null;
    const simSesT = actualSesT != null ? actualSesT + cumDeltaSec : null;
    const actualPos =
      realLap?.position != null ? Math.round(realLap.position) : null;

    // Simulated track position at end of lap l
    let simPos: number | null = actualPos;
    if (simSesT != null && actualSesT != null) {
      if (Math.abs(cumDeltaSec) < 1e-6 && actualPos != null) {
        simPos = actualPos;
      } else {
        const rivalsAtL = rivalsByLap.get(l) ?? [];
        if (rivalsAtL.length > 0) {
          let actualAhead = 0;
          let simAhead = 0;
          for (const r of rivalsAtL) {
            if (r.sesT < actualSesT - 1e-6) actualAhead += 1;
            if (r.sesT < simSesT - 1e-6) simAhead += 1;
          }
          const rankOffset =
            actualPos != null ? actualPos - (actualAhead + 1) : 0;
          simPos = Math.max(1, simAhead + 1 + rankOffset);
        }
      }
    }

    lapPoints.push({
      lap: l,
      actualCompound: realLap?.compound ?? actualCompByLap[l],
      simCompound: simCompByLap[l],
      actualTyreAge: actualAgeByLap[l],
      simTyreAge: simAgeByLap[l],
      condition,
      neutralScale,
      tyreDeltaSec,
      pitDeltaSec,
      trafficDeltaSec,
      lapDeltaSec,
      cumDeltaSec,
      actualPosition: actualPos,
      simPosition: simPos,
      actualSesT,
      simSesT,
      isActualPitIn: actualPitLaps.has(l),
      isSimPitIn: simPitMap.has(l),
    });
  }

  // Final finish position & gap
  const lastPoint = lapPoints[lapPoints.length - 1];
  const actualFinishSesT = lastPoint?.actualSesT ?? null;
  const predictedFinishSesT = lastPoint?.simSesT ?? null;
  let actualFinishPosition = lastPoint?.actualPosition ?? null;
  let predictedFinishPosition = lastPoint?.simPosition ?? actualFinishPosition;

  // Double check finish rank including any rivals who finished ahead on more laps (if our driver was lapped)
  if (actualFinishSesT != null && predictedFinishSesT != null) {
    const rivalsAtLast = rivalsByLap.get(driverMaxLap) ?? [];
    const rivalCodesAtLast = new Set(rivalsAtLast.map((r) => r.code));
    let extraLapsAhead = 0;
    for (const [rCode, rMax] of rivalMaxLap.entries()) {
      if (rMax > driverMaxLap && !rivalCodesAtLast.has(rCode)) {
        extraLapsAhead += 1;
      }
    }

    let actualAhead = extraLapsAhead;
    let simAhead = extraLapsAhead;
    for (const r of rivalsAtLast) {
      if (r.sesT < actualFinishSesT - 1e-6) actualAhead += 1;
      if (r.sesT < predictedFinishSesT - 1e-6) simAhead += 1;
    }

    if (actualFinishPosition == null) {
      actualFinishPosition = actualAhead + 1;
    }

    if (isIdentityMatch || Math.abs(cumDeltaSec) < 1e-6) {
      predictedFinishPosition = actualFinishPosition;
    } else {
      const rankOffset = actualFinishPosition - (actualAhead + 1);
      predictedFinishPosition = Math.max(1, simAhead + 1 + rankOffset);
    }
  }

  const positionsDelta =
    actualFinishPosition != null && predictedFinishPosition != null
      ? actualFinishPosition - predictedFinishPosition
      : 0;

  // FIA 2-compound rule check
  const distinctCompoundsUsed = [...new Set(simStints.map((s) => s.compound))];
  const fiaTwoCompoundValid = distinctCompoundsUsed.length >= 2;

  // Check if any REAL Safety Car / Red Flag occurs AFTER the earliest simulated pit stop
  let hasPostStopRealSC = false;
  if (simPitMap.size > 0) {
    let earliestSimPit = driverMaxLap;
    for (const p of simPitMap.keys()) {
      if (p < earliestSimPit) earliestSimPit = p;
    }
    for (let l = earliestSimPit + 2; l <= driverMaxLap; l++) {
      if (realLapCondByLap[l] === "SC" || realLapCondByLap[l] === "RED") {
        hasPostStopRealSC = true;
        break;
      }
    }
  }

  // Exact zero snap for pure floating-point identity
  const finalDelta = isIdentityMatch ? 0 : cumDeltaSec;

  return {
    driverCode: code,
    driverMaxLap,
    actualStints,
    simStints,
    totalDeltaSec: finalDelta,
    tyrePaceDeltaSec: isIdentityMatch ? 0 : totalTyreDelta,
    pitLossDeltaSec: isIdentityMatch ? 0 : totalPitDelta,
    trafficPenaltySec: isIdentityMatch ? 0 : totalTrafficDelta,
    actualFinishPosition,
    predictedFinishPosition,
    positionsDelta: isIdentityMatch ? 0 : positionsDelta,
    actualFinishSesT,
    predictedFinishSesT: isIdentityMatch ? actualFinishSesT : predictedFinishSesT,
    fiaTwoCompoundValid,
    distinctCompoundsUsed,
    hasPostStopRealSC,
    rejoins,
    lapPoints,
    isIdentityMatch,
    hasWetLaps,
  };
}

// ============================================================
// STAGE 4: computeOptimalStrategies (O(1) 2D Stint-Cost Table)
// ============================================================

export function computeOptimalStrategies(
  model: CircuitPaceModel,
  laps: ParsedLap[],
  driverCode: string,
  simulatedScEvent?: SimulatedScEvent | null,
  applyTrafficPenalty = false,
): OptimalStrategiesResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const code = driverCode.toUpperCase();
  const actualStints = extractDriverActualStints(laps, code);

  const actualResult = simulatePitStrategy(model, laps, {
    driverCode: code,
    stints: actualStints,
    simulatedScEvent: null,
    applyTrafficPenalty: false,
  });

  const N = actualResult.driverMaxLap;
  if (N < 8 || actualStints.length === 0) {
    const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
    return {
      actual: actualResult,
      optimalOneStop: null,
      optimalTwoStop: null,
      evaluatedCount: 0,
      computeMs: t1 - t0,
    };
  }

  // Build driver lap lookup for neutralScale[l] & simPitLoss[l]
  const drvLaps = laps
    .filter((l) => l.driverCode === code)
    .sort((a, b) => a.lap - b.lap);
  const lapMap = new Map<number, ParsedLap>();
  for (const l of drvLaps) lapMap.set(l.lap, l);

  const neutralScale = new Float64Array(N + 1);
  const simPitLoss = new Float64Array(N + 1);

  for (let l = 1; l <= N; l++) {
    const lapObj = lapMap.get(l);
    const realLapCond = resolveRealLapCondition(lapObj, l, model);
    const simLapCond = applySimulatedScToCondition(
      realLapCond,
      l,
      simulatedScEvent,
    );
    neutralScale[l] = getNeutralScale(simLapCond);

    const realPitCond = resolveRealPitCondition(lapObj, l, model);
    const simPitCond = applySimulatedScToCondition(
      realPitCond,
      l,
      simulatedScEvent,
    );
    simPitLoss[l] = getPitLossForCondition(model, simPitCond);
  }

  // Precompute O(1) 2D stint-cost lookup tables: costTable[cIdx][s * stride + e]
  const stride = N + 1;
  const costTables = [
    new Float64Array(stride * stride),
    new Float64Array(stride * stride),
    new Float64Array(stride * stride),
  ];

  const actualFirst = actualStints[0];
  for (let cIdx = 0; cIdx < 3; cIdx++) {
    const comp = DRY_COMPOUNDS[cIdx];
    const table = costTables[cIdx];
    for (let s = 1; s <= N; s++) {
      const startAge =
        s === 1 && actualFirst.compound === comp
          ? (actualFirst.startAge ?? 1)
          : 1;
      let acc = 0;
      const rowOffset = s * stride;
      for (let e = s; e <= N; e++) {
        acc += evalTyrePenalty(model, comp, startAge + (e - s)) * neutralScale[e];
        table[rowOffset + e] = acc;
      }
    }
  }

  const minStint = Math.max(3, Math.min(5, Math.floor(N / 7)));
  let evaluatedCount = 0;

  // --- Search all FIA-legal 1-stop combinations ---
  interface CandidatePlan {
    cost: number;
    stints: StrategyStint[];
  }

  const topOneStops: CandidatePlan[] = [];
  const pushTop = (arr: CandidatePlan[], cand: CandidatePlan, limit: number) => {
    if (arr.length < limit) {
      arr.push(cand);
      arr.sort((a, b) => a.cost - b.cost);
    } else if (cand.cost < arr[arr.length - 1].cost) {
      arr[arr.length - 1] = cand;
      arr.sort((a, b) => a.cost - b.cost);
    }
  };

  const keepK = applyTrafficPenalty ? 5 : 1;

  for (let p1 = minStint; p1 <= N - minStint; p1++) {
    const pit1 = simPitLoss[p1];
    for (let c1 = 0; c1 < 3; c1++) {
      const cost1 = costTables[c1][1 * stride + p1];
      for (let c2 = 0; c2 < 3; c2++) {
        if (c1 === c2) continue; // FIA 2-compound legality
        evaluatedCount += 1;
        const totalCost =
          cost1 + pit1 + costTables[c2][(p1 + 1) * stride + N];

        if (
          topOneStops.length < keepK ||
          totalCost < topOneStops[topOneStops.length - 1].cost
        ) {
          const st1StartAge =
            actualFirst.compound === DRY_COMPOUNDS[c1]
              ? (actualFirst.startAge ?? 1)
              : 1;
          pushTop(
            topOneStops,
            {
              cost: totalCost,
              stints: [
                {
                  compound: DRY_COMPOUNDS[c1],
                  startLap: 1,
                  endLap: p1,
                  startAge: st1StartAge,
                },
                {
                  compound: DRY_COMPOUNDS[c2],
                  startLap: p1 + 1,
                  endLap: N,
                  startAge: 1,
                },
              ],
            },
            keepK,
          );
        }
      }
    }
  }

  // --- Search all FIA-legal 2-stop combinations (zero heap allocation inner loop) ---
  const topTwoStops: CandidatePlan[] = [];
  if (N >= minStint * 3) {
    const t0 = costTables[0];
    const t1 = costTables[1];
    const t2 = costTables[2];

    for (let p1 = minStint; p1 <= N - 2 * minStint; p1++) {
      const pit1 = simPitLoss[p1];
      const s1_0 = t0[stride + p1];
      const s1_1 = t1[stride + p1];
      const s1_2 = t2[stride + p1];
      const row2 = (p1 + 1) * stride;

      for (let p2 = p1 + minStint; p2 <= N - minStint; p2++) {
        const pitsCost = pit1 + simPitLoss[p2];
        const s2_0 = t0[row2 + p2];
        const s2_1 = t1[row2 + p2];
        const s2_2 = t2[row2 + p2];
        const row3 = (p2 + 1) * stride + N;
        const s3_0 = t0[row3];
        const s3_1 = t1[row3];
        const s3_2 = t2[row3];

        const worstCost =
          topTwoStops.length < keepK
            ? Number.POSITIVE_INFINITY
            : topTwoStops[topTwoStops.length - 1].cost;

        for (let c1 = 0; c1 < 3; c1++) {
          const base1 = (c1 === 0 ? s1_0 : c1 === 1 ? s1_1 : s1_2) + pitsCost;
          for (let c2 = 0; c2 < 3; c2++) {
            const base12 = base1 + (c2 === 0 ? s2_0 : c2 === 1 ? s2_1 : s2_2);
            for (let c3 = 0; c3 < 3; c3++) {
              if (c1 === c2 && c2 === c3) continue; // FIA 2-compound legality
              evaluatedCount += 1;
              const totalCost =
                base12 + (c3 === 0 ? s3_0 : c3 === 1 ? s3_1 : s3_2);
              if (totalCost < worstCost) {
                const st1StartAge =
                  actualFirst.compound === DRY_COMPOUNDS[c1]
                    ? (actualFirst.startAge ?? 1)
                    : 1;
                pushTop(
                  topTwoStops,
                  {
                    cost: totalCost,
                    stints: [
                      {
                        compound: DRY_COMPOUNDS[c1],
                        startLap: 1,
                        endLap: p1,
                        startAge: st1StartAge,
                      },
                      {
                        compound: DRY_COMPOUNDS[c2],
                        startLap: p1 + 1,
                        endLap: p2,
                        startAge: 1,
                      },
                      {
                        compound: DRY_COMPOUNDS[c3],
                        startLap: p2 + 1,
                        endLap: N,
                        startAge: 1,
                      },
                    ],
                  },
                  keepK,
                );
              }
            }
          }
        }
      }
    }
  }

  // Run full simulation on winning 1-stop & winning 2-stop plans
  let optimalOneStop: PitSimulationResult | null = null;
  for (const cand of topOneStops) {
    const res = simulatePitStrategy(model, laps, {
      driverCode: code,
      stints: cand.stints,
      simulatedScEvent,
      applyTrafficPenalty,
    });
    if (!optimalOneStop || res.totalDeltaSec < optimalOneStop.totalDeltaSec) {
      optimalOneStop = res;
    }
  }

  let optimalTwoStop: PitSimulationResult | null = null;
  for (const cand of topTwoStops) {
    const res = simulatePitStrategy(model, laps, {
      driverCode: code,
      stints: cand.stints,
      simulatedScEvent,
      applyTrafficPenalty,
    });
    if (!optimalTwoStop || res.totalDeltaSec < optimalTwoStop.totalDeltaSec) {
      optimalTwoStop = res;
    }
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    actual: actualResult,
    optimalOneStop,
    optimalTwoStop,
    evaluatedCount,
    computeMs: t1 - t0,
  };
}
