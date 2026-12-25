// Pure helpers for a chart's text summary and "Explain" panel. No React and no "@/" aliases,
// so scripts/check-chart-explain.ts can import this file directly.

import { DEFAULT_LOCALE, t, type Locale } from "../../lib/i18n";

export interface StandingRow {
  code: string;
  points: number;
}

export interface ChartExplanation {
  /** Plain-text summary, also used as the chart's accessible name. */
  summary: string;
  measures: string;
  howToRead: string;
  /** One finding from the plotted numbers, or null when there is nothing to say. */
  finding: string | null;
  /** Shown instead of the finding when the data is empty or has no gap to report. */
  emptyNote: string;
}

const fmtPts = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** Explain the driver championship at one round. `rows` must be the standings the chart shows. */
export function explainDriverStandings(
  rows: readonly StandingRow[],
  roundLabel: string | null,
  locale: Locale = DEFAULT_LOCALE,
): ChartExplanation {
  const where = roundLabel ? `${roundLabel}: ` : "";
  const sorted = [...rows].sort((a, b) => b.points - a.points);
  const [first, second] = sorted;
  const top3 = sorted
    .slice(0, 3)
    .map((row) => `${row.code} ${fmtPts(row.points)}`)
    .join(", ");

  let finding: string | null = null;
  let emptyNote = t("explain.noStandingsNote", locale);
  if (first && first.points > 0 && second) {
    const gap = Math.round((first.points - second.points) * 10) / 10;
    finding =
      gap === 0
        ? t("explain.level", locale, { where, a: first.code, b: second.code, pts: fmtPts(first.points) })
        : t("explain.lead", locale, { where, a: first.code, b: second.code, gap: fmtPts(gap), from: fmtPts(first.points), to: fmtPts(second.points) });
  } else if (first && first.points <= 0) {
    emptyNote = t("explain.noPoints", locale);
  } else if (first) {
    emptyNote = t("explain.oneDriver", locale);
  }

  return {
    summary: t("explain.summary", locale, { round: roundLabel ? `, ${roundLabel}` : "", top: top3 || t("explain.noStandings", locale) }),
    measures: t("explain.measures", locale),
    howToRead: t("explain.howToRead", locale),
    finding,
    emptyNote,
  };
}
