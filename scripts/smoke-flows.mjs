// Smoke flows: user paths through the race, season and radio UI, each with a real assertion.
// Usage: BASE=http://localhost:5173 node scripts/smoke-flows.mjs
// Exit code 1 when any flow fails.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = (process.env.BASE || "http://localhost:5173").replace(/\/$/, "");

// (a) Driver focus: ?drivers=VER,PIA selects exactly those two pills in the pace picker.
async function focusFlow(page) {
  await page.goto(`${BASE}/2026/race/23?session=Race&tab=pace&drivers=VER,PIA`);
  // The pills have no aria-pressed; the selected ones draw their team dot at full opacity (0.45 otherwise).
  const row = page.locator("span", { hasText: /^Drivers \(/ }).locator("..");
  await row.waitFor();
  const pressed = await row.locator("button").evaluateAll((buttons) =>
    buttons
      .filter((b) => b.querySelector("span.rounded-full")?.style.opacity === "1")
      .map((b) => b.textContent.trim()),
  );
  assert.deepEqual(pressed.sort(), ["PIA", "VER"], "exactly VER and PIA are pressed in the pace picker");
  return `pressed: ${pressed.sort().join(", ")}`;
}

// (b) Replay link: the first visible "Replay lap N" link opens the Replay tab at that lap.
async function replayFlow(page) {
  await page.goto(`${BASE}/2026/race/23?session=Race&tab=overtakes-pits`);
  // Wait for the feed to settle first: its rows re-render for a moment after load.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);
  // Bind the label and the click to one element: a locator re-resolves on click and can pick a different row.
  await page.locator('a[aria-label^="Replay lap"]:visible').first().waitFor();
  const link = await page.locator('a[aria-label^="Replay lap"]:visible').first().elementHandle();
  const label = await link.getAttribute("aria-label");
  const expectedLap = label.match(/(\d+)$/)?.[1];
  await link.click();
  await page.waitForURL((u) => new URL(u).searchParams.get("tab") === "replay");
  const url = new URL(page.url());
  assert.equal(url.searchParams.get("tab"), "replay");
  assert.equal(url.searchParams.get("lap"), expectedLap, `URL lap should match "${label}"`);
  return `${label} -> ${url.search}`;
}

// (c) Season switch: the "Select season" control moves to 2025 and keeps tab=strategy.
async function seasonFlow(page) {
  await page.goto(`${BASE}/2026/race/23?session=Race&tab=strategy`);
  await page.getByLabel("Select season").click();
  await page.getByRole("option", { name: /^2025 Season/ }).click();
  await page.waitForURL((u) => new URL(u).pathname.startsWith("/2025/race/"));
  const url = new URL(page.url());
  assert.ok(url.pathname.startsWith("/2025/race/"), `path is ${url.pathname}`);
  assert.equal(url.searchParams.get("tab"), "strategy", "tab=strategy is kept");
  return `${url.pathname}${url.search}`;
}

// (d) Radio archive: a suggested search highlights the phrase in every result and is kept in the URL.
async function radioFlow(page) {
  await page.goto(`${BASE}/radio`);
  await page.getByRole("button", { name: "puncture", exact: true }).click();
  await page.getByText(/with “puncture”/).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("q"), "puncture");
  const rows = page.locator("li", { has: page.getByRole("button", { name: /^Play / }) });
  const count = await rows.count();
  assert.ok(count > 0, "the search has results");
  assert.equal(await rows.filter({ has: page.locator("mark") }).count(), count, "every result highlights the phrase");
  return `${count} results, all highlighted`;
}

const flows = [
  ["focus", focusFlow],
  ["replay link", replayFlow],
  ["season switch", seasonFlow],
  ["radio search", radioFlow],
];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let failed = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(30000);
  for (const [name, run] of flows) {
    const page = await context.newPage();
    try {
      const detail = await run(page);
      console.log(`PASS ${name}: ${detail}`);
    } catch (err) {
      failed++;
      console.log(`FAIL ${name}: ${err.message.split("\n")[0]}`);
    } finally {
      await page.close();
    }
  }
  await context.close();
} finally {
  await browser.close();
}

console.log(`\n${flows.length - failed}/${flows.length} flows passed`);
process.exitCode = failed > 0 ? 1 : 0;
