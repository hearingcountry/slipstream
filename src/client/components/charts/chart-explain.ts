// Pure helpers for a chart's text summary and "Explain" panel. No React and no "@/" aliases,
// so scripts/check-chart-explain.ts can import this file directly.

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
): ChartExplanation {
  const where = roundLabel ? `${roundLabel}: ` : "";
  const sorted = [...rows].sort((a, b) => b.points - a.points);
  const [first, second] = sorted;
  const top3 = sorted
    .slice(0, 3)
    .map((row) => `${row.code} ${fmtPts(row.points)}`)
    .join(", ");

  let finding: string | null = null;
  let emptyNote = "No standings for this view, so there is no finding.";
  if (first && first.points > 0 && second) {
    const gap = Math.round((first.points - second.points) * 10) / 10;
    finding =
      gap === 0
        ? `${where}${first.code} and ${second.code} are level on ${fmtPts(first.points)} pts.`
        : `${where}${first.code} leads ${second.code} by ${fmtPts(gap)} pts (${fmtPts(first.points)} to ${fmtPts(second.points)}).`;
  } else if (first && first.points <= 0) {
    emptyNote = "No points have been scored yet, so there is no finding.";
  } else if (first) {
    emptyNote = "Only one driver is in this view, so there is no gap to report.";
  }

  return {
    summary: `Drivers' championship points${roundLabel ? `, ${roundLabel}` : ""}: ${top3 || "no standings"}.`,
    measures:
      "Championship points for each driver, added up round by round. A driver's line rises when they score.",
    howToRead:
      "Each line is one driver, and higher is better. Move the slider or press Play to step through rounds. The dashed red line marks the round shown, and the standings table beside the chart gives the same numbers.",
    finding,
    emptyNote,
  };
}
