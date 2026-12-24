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

async function replayPauseFlow(page, path, control, timelineLabel) {
  await page.goto(`${BASE}${path}`);
  const play = page.getByRole("button", { name: `Play ${control}`, exact: true }).first();
  const pause = page.getByRole("button", { name: `Pause ${control}`, exact: true }).first();
  const timeline = page.getByRole("slider", { name: timelineLabel, exact: true }).first();
  const position = () => timeline.evaluate((element) =>
    element instanceof HTMLInputElement ? element.value : element.getAttribute("aria-valuetext"),
  );

  await play.click();
  await pause.evaluate((button) => {
    // Simulate a browser translator replacing the original text node.
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const label = walker.currentNode;
      if (label.textContent.trim() !== "Pause") continue;
      const translated = document.createElement("font");
      translated.textContent = "Jeda";
      label.replaceWith(translated);
      return;
    }
    throw new Error("Could not find the Pause label");
  });
  await pause.click();
  await play.waitFor();
  assert.equal((await play.innerText()).trim(), "Play");
  const pausedAt = await position();
  assert.notEqual(pausedAt, null, "the replay timeline is still rendered");
  await page.waitForTimeout(750);
  assert.equal(await position(), pausedAt, "the replay timeline stays paused");

  await play.click();
  await pause.waitFor();
  const slider = await timeline.elementHandle();
  await page.waitForFunction(({ element, pausedAt }) =>
    (element instanceof HTMLInputElement ? element.value : element.getAttribute("aria-valuetext")) !== pausedAt,
    { element: slider, pausedAt },
  );
  assert.equal(await page.getByText("Dashboard recovery", { exact: true }).count(), 0);
  return "pauses and resumes after the Pause label is replaced";
}

const flows = [
  ["focus", focusFlow],
  ["replay link", replayFlow],
  ["season switch", seasonFlow],
  ["radio search", radioFlow],
  ["season pause", (page) => replayPauseFlow(page, "/2025", "season playback", "Scrub championship round")],
  ["race pause", (page) => replayPauseFlow(page, "/2025/race/8?session=Race&tab=replay", "race replay", "Race replay timeline scrubber")],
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
