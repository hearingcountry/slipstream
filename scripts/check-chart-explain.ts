// Self-check: the "Explain" finding and text summary come only from the rows the chart shows.
import assert from "node:assert/strict";
import { explainDriverStandings } from "../src/client/components/charts/chart-explain";

const rows = [
  { code: "VER", points: 120 },
  { code: "NOR", points: 108 },
  { code: "LEC", points: 95 },
];

const lead = explainDriverStandings(rows, "R05 MON");
assert.equal(
  lead.finding,
  "R05 MON: VER leads NOR by 12 pts (120 to 108).",
  "leader and gap to second come from the rows",
);
assert.equal(
  lead.summary,
  "Drivers' championship points, R05 MON: VER 120, NOR 108, LEC 95.",
  "summary lists the top three",
);
assert.ok(lead.measures.length > 0 && lead.howToRead.length > 0, "explain text is filled in");

// Unsorted input still reports the true leader.
assert.equal(
  explainDriverStandings([rows[2], rows[0], rows[1]], null).finding,
  "VER leads NOR by 12 pts (120 to 108).",
  "order of input does not matter, no round label means no prefix",
);

// Level on points.
assert.equal(
  explainDriverStandings([{ code: "HAM", points: 50 }, { code: "RUS", points: 50 }], "R02 BHR").finding,
  "R02 BHR: HAM and RUS are level on 50 pts.",
  "tie is reported as level",
);

// Half points from the 1950s rules keep one decimal.
assert.equal(
  explainDriverStandings([{ code: "FAN", points: 4.5 }, { code: "ASC", points: 3 }], null).finding,
  "FAN leads ASC by 1.5 pts (4.5 to 3).",
  "half points are shown",
);

// Empty data: no finding, a short note, and no leftover summary numbers.
const empty = explainDriverStandings([], "R01 BHR");
assert.equal(empty.finding, null, "empty data has no finding");
assert.equal(empty.emptyNote, "No standings for this view, so there is no finding.");
assert.equal(empty.summary, "Drivers' championship points, R01 BHR: no standings.");

// Filtered down to one driver: no gap, so no finding.
const single = explainDriverStandings([{ code: "VER", points: 25 }], "R01 BHR");
assert.equal(single.finding, null, "one driver has no gap to report");
assert.equal(single.emptyNote, "Only one driver is in this view, so there is no gap to report.");

// Round 1 before any points: no finding.
const none = explainDriverStandings(
  [{ code: "VER", points: 0 }, { code: "NOR", points: 0 }],
  "R01 BHR",
);
assert.equal(none.finding, null, "zero points means no finding");
assert.equal(none.emptyNote, "No points have been scored yet, so there is no finding.");

console.log("check-chart-explain: all assertions passed");
