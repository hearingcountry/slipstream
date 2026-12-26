import type {
  AlignedDriverTelemetry,
  CornerComparisonRow,
  DriverSpeedRegimeDna,
  SpeedRegimeKey,
} from "../../../lib/telemetry-math";
import { DEFAULT_LOCALE, formatNumber, t, type Locale, type MessageKey } from "../../../lib/i18n";

/** A Formula 1 car is roughly 5.5 m long; used to make gaps tangible. */
const CAR_LENGTH_M = 5.5;

export interface StoryDriver {
  code: string;
  name: string;
  color: string;
}

export interface StoryCorner {
  label: string;
  winner: StoryDriver;
  loser: StoryDriver;
  apexDeltaKph: number;
  winnerApexKph: number;
  text: string;
}

export interface LapStory {
  faster: StoryDriver;
  slower: StoryDriver;
  gapSec: number;
  /** Distance the slower car is behind at the line, assuming the lap-average speed. */
  gapMeters: number | null;
  headline: string;
  gapExplainer: string | null;
  findings: Array<{ tone: "gain" | "loss" | "neutral"; text: string }>;
  corners: StoryCorner[];
  fact: string | null;
}

function regimePhrase(regime: SpeedRegimeKey, locale: Locale): string {
  return t(`lab.story.regime.${regime}` as MessageKey, locale);
}

function surname(name: string, fallback: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : name || fallback;
}

function toStoryDriver(driver: AlignedDriverTelemetry, color: string): StoryDriver {
  return {
    code: driver.displayCode || driver.driverCode,
    name: surname(driver.driverName, driver.driverCode),
    color,
  };
}

function secs(value: number, locale: Locale): string {
  return `${formatNumber(Math.abs(value), 3, locale)}s`;
}

/**
 * Turn two aligned laps into a short, jargon-free explanation of why one was
 * quicker. Everything is derived from numbers already on screen so the story
 * can never disagree with the charts.
 */
export function buildLapStory(
  drivers: AlignedDriverTelemetry[],
  corners: CornerComparisonRow[],
  dna: DriverSpeedRegimeDna[],
  colorFor: (driver: AlignedDriverTelemetry) => string,
  locale: Locale = DEFAULT_LOCALE,
): LapStory | null {
  if (drivers.length < 2) return null;
  const [a, b] = drivers;

  const timeA = a.lapMeta?.lapTimeSec ?? null;
  const timeB = b.lapMeta?.lapTimeSec ?? null;
  const tailDelta = b.delta.length > 0 ? b.delta[b.delta.length - 1] : null;
  // Positive = driver B slower than reference driver A.
  const bMinusA = timeA != null && timeB != null ? timeB - timeA : tailDelta;
  if (bMinusA == null || !Number.isFinite(bMinusA) || Math.abs(bMinusA) < 0.0005) return null;

  const bIsSlower = bMinusA > 0;
  const fasterRaw = bIsSlower ? a : b;
  const slowerRaw = bIsSlower ? b : a;
  const faster = toStoryDriver(fasterRaw, colorFor(fasterRaw));
  const slower = toStoryDriver(slowerRaw, colorFor(slowerRaw));
  const gapSec = Math.abs(bMinusA);

  const avgMps = (slowerRaw.stats.avgSpeedKph || 0) / 3.6;
  const gapMeters = avgMps > 0 ? gapSec * avgMps : null;

  const headline = t("lab.story.headline", locale, { name: faster.name, gap: secs(gapSec, locale) });
  const gapExplainer =
    gapMeters != null
      ? t("lab.story.gapExplainer", locale, {
          meters: Math.round(gapMeters),
          cars: Math.max(1, Math.round(gapMeters / CAR_LENGTH_M)),
        })
      : null;

  const findings: LapStory["findings"] = [];

  // Where did the slower driver lose or win time? Regime deltas are relative to driver A.
  const dnaB = dna.find((d) => d.slotId === b.slotId) ?? dna[1];
  if (dnaB) {
    const sign = bIsSlower ? 1 : -1; // express every delta from the slower driver's point of view
    const rows = dnaB.buckets
      .map((bucket) => ({ ...bucket, lost: bucket.deltaSec * sign }))
      .filter((bucket) => bucket.distanceM > 0);
    const biggestLoss = rows.slice().sort((x, y) => y.lost - x.lost)[0];
    const biggestGain = rows.slice().sort((x, y) => x.lost - y.lost)[0];
    if (biggestLoss && biggestLoss.lost > 0.02) {
      findings.push({
        tone: "loss",
        text: t("lab.story.loss", locale, {
          name: slower.name,
          regime: regimePhrase(biggestLoss.regime, locale),
          gap: secs(biggestLoss.lost, locale),
        }),
      });
    }
    if (biggestGain && biggestGain.lost < -0.02) {
      findings.push({
        tone: "gain",
        text: t("lab.story.gain", locale, {
          name: slower.name,
          regime: regimePhrase(biggestGain.regime, locale),
          gap: secs(biggestGain.lost, locale),
        }),
      });
    }
  }

  const topDiff = a.stats.maxSpeedKph - b.stats.maxSpeedKph;
  if (Math.abs(topDiff) >= 2) {
    const quick = topDiff > 0 ? a : b;
    findings.push({
      tone: "neutral",
      text: t("lab.story.topSpeed", locale, {
        name: toStoryDriver(quick, "").name,
        high: Math.round(Math.max(a.stats.maxSpeedKph, b.stats.maxSpeedKph)),
        low: Math.round(Math.min(a.stats.maxSpeedKph, b.stats.maxSpeedKph)),
      }),
    });
  }

  const throttleDiff = a.stats.fullThrottlePct - b.stats.fullThrottlePct;
  if (Math.abs(throttleDiff) >= 1.5) {
    const more = throttleDiff > 0 ? a : b;
    findings.push({
      tone: "neutral",
      text: t("lab.story.throttle", locale, {
        name: toStoryDriver(more, "").name,
        points: formatNumber(Math.abs(throttleDiff), 1, locale),
      }),
    });
  }

  // The three corners where apex speed differed most.
  const ranked = corners
    .filter((row) => row.deltaD2VsD1Kph != null && Math.abs(row.deltaD2VsD1Kph) >= 1)
    .slice()
    .sort((x, y) => Math.abs(y.deltaD2VsD1Kph ?? 0) - Math.abs(x.deltaD2VsD1Kph ?? 0))
    .slice(0, 3);

  const cornerStories: StoryCorner[] = ranked.map((row) => {
    const delta = row.deltaD2VsD1Kph ?? 0; // positive = B carried more speed
    const winnerRaw = delta > 0 ? b : a;
    const loserRaw = delta > 0 ? a : b;
    const winner = toStoryDriver(winnerRaw, colorFor(winnerRaw));
    const loser = toStoryDriver(loserRaw, colorFor(loserRaw));
    const winnerMetric = row.metrics[winnerRaw.slotId];
    return {
      label: row.label,
      winner,
      loser,
      apexDeltaKph: Math.abs(delta),
      winnerApexKph: winnerMetric?.minSpeedKph ?? 0,
      text: t("lab.story.corner", locale, {
        name: winner.name,
        kph: formatNumber(Math.abs(delta), 1, locale),
        label: row.label,
      }),
    };
  });

  // With three drivers, rank all laps so the third is not ignored.
  if (drivers.length >= 3) {
    const refTime = timeA;
    const relative = drivers.map((d, index) => {
      if (index === 0) return { d, t: 0 };
      const own = d.lapMeta?.lapTimeSec ?? null;
      const tail = d.delta.length > 0 ? d.delta[d.delta.length - 1] : null;
      return { d, t: refTime != null && own != null ? own - refTime : tail };
    });
    if (relative.every((row) => row.t != null && Number.isFinite(row.t))) {
      const sorted = relative.slice().sort((x, y) => (x.t as number) - (y.t as number));
      const lead = sorted[0].t as number;
      const order = sorted
        .map((row, index) =>
          index === 0
            ? toStoryDriver(row.d, "").name
            : `${toStoryDriver(row.d, "").name} (+${formatNumber((row.t as number) - lead, 3, locale)}s)`,
        )
        .join(t("lab.story.orderJoin", locale));
      findings.unshift({ tone: "neutral", text: t("lab.story.order", locale, { order }) });
    }

    // Third driver against the reference: say where the difference came from.
    const c = drivers[2];
    const cRel = relative[2]?.t;
    const dnaC = dna.find((d) => d.slotId === c.slotId) ?? dna[2];
    if (dnaC && cRel != null && Number.isFinite(cRel) && Math.abs(cRel) >= 0.005) {
      const cSlower = cRel > 0;
      const sign = cSlower ? 1 : -1;
      const rows = dnaC.buckets
        .filter((bucket) => bucket.distanceM > 0)
        .map((bucket) => ({ regime: bucket.regime, lost: bucket.deltaSec * sign }));
      const main = rows.slice().sort((x, y) => y.lost - x.lost)[0];
      const cName = toStoryDriver(c, "").name;
      const aName = toStoryDriver(a, "").name;
      if (main && main.lost > 0.02) {
        findings.push({
          tone: cSlower ? "loss" : "gain",
          text: t(cSlower ? "lab.story.slower" : "lab.story.quicker", locale, {
            name: cName,
            gap: secs(cRel, locale),
            other: aName,
            regime: regimePhrase(main.regime, locale),
            lost: secs(main.lost, locale),
          }),
        });
      }
    }
  }

  const peak = Math.max(...drivers.map((d) => d.stats.peakLatG ?? 0));
  const fact =
    peak >= 3
      ? t("lab.story.fact", locale, { g: formatNumber(peak, 1, locale), times: Math.round(peak) })
      : null;

  return {
    faster,
    slower,
    gapSec,
    gapMeters,
    headline,
    gapExplainer,
    findings,
    corners: cornerStories,
    fact,
  };
}

