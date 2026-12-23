// UI audit: page-level horizontal overflow, JavaScript page errors, HTTP 404/5xx responses
// and the share of visible text under 12px, for each page at each viewport.
// Usage: BASE=http://localhost:5173 VIEWPORTS=390x844,1440x900 node scripts/ui-audit.mjs [/path ...]
// Exit code 1 when any page overflows horizontally or throws a page error.
// Git Bash rewrites leading-slash path args; pass MSYS_NO_PATHCONV=1 when giving paths there.
import { chromium } from "playwright-core";

const BASE = (process.env.BASE || "http://localhost:5173").replace(/\/$/, "");
const VIEWPORTS = (process.env.VIEWPORTS || "390x844,1440x900").split(",").map((v) => {
  const [width, height] = v.trim().split("x").map(Number);
  return { width, height };
});
const PAGES = process.argv.length > 2 ? process.argv.slice(2) : [
  "/2026",
  "/2026?tab=calendar",
  "/2026/race/23?session=Race&tab=result",
  "/2026/race/23?session=Race&tab=strategy",
  "/2026/race/23?session=Race&tab=pace",
  "/2026/race/23?session=Race&tab=overtakes-pits",
  "/2026/race/23?session=Race&tab=replay",
  "/2026/race/23/telemetry?session=Race",
  "/compare",
  "/atlas",
  "/constructors",
];

// Text nodes whose visible element is under 12px, weighted by character count.
function measureText() {
  let total = 0;
  let small = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const len = node.nodeValue.trim().length;
    const el = node.parentElement;
    if (!len || !el || el.closest("script, style, noscript")) continue;
    const visible = el.checkVisibility
      ? el.checkVisibility({ checkOpacity: true, checkVisibility: true })
      : el.getClientRects().length > 0;
    if (!visible) continue;
    total += len;
    if (parseFloat(getComputedStyle(el).fontSize) < 12) small += len;
  }
  return { scrollWidth: document.documentElement.scrollWidth, total, small };
}

async function auditPage(context, path, viewport) {
  const page = await context.newPage();
  const pageErrors = [];
  const httpErrors = new Set();
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    const status = res.status();
    if (status === 404 || status >= 500) httpErrors.add(`HTTP ${status} ${res.url()}`);
  });

  const result = { path, ...viewport, pageErrors, httpErrors: [], overflow: 0, scrollWidth: 0, smallShare: 0, loadError: null };
  try {
    await page.goto(BASE + path, { waitUntil: "load", timeout: 60000 });
    await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(800);
    const m = await page.evaluate(measureText);
    result.scrollWidth = m.scrollWidth;
    result.overflow = Math.max(0, m.scrollWidth - viewport.width);
    result.smallShare = m.total ? m.small / m.total : 0;
  } catch (err) {
    result.loadError = err.message.split("\n")[0];
  } finally {
    result.httpErrors = [...httpErrors];
    await page.close();
  }
  return result;
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let failures = 0;
let warnings = 0;
try {
  const contexts = await Promise.all(VIEWPORTS.map((viewport) => browser.newContext({ viewport })));
  for (const path of PAGES) {
    for (const [i, viewport] of VIEWPORTS.entries()) {
      const r = await auditPage(contexts[i], path, viewport);
      const failed = r.overflow > 0 || r.pageErrors.length > 0 || r.loadError;
      const e404 = r.httpErrors.filter((l) => l.startsWith("HTTP 404")).length;
      const e5xx = r.httpErrors.length - e404;
      if (failed) failures++;
      else if (r.httpErrors.length) warnings++;
      const status = failed ? "FAIL" : r.httpErrors.length ? "WARN" : "PASS";
      console.log(
        `${status} ${viewport.width}x${viewport.height} ${path} ` +
          `scrollWidth=${r.scrollWidth} overflow=${r.overflow > 0 ? `+${r.overflow}px` : "no"} ` +
          `pageErrors=${r.pageErrors.length} http404=${e404} http5xx=${e5xx} ` +
          `under12px=${(r.smallShare * 100).toFixed(1)}%`,
      );
      if (r.loadError) console.log(`    load: ${r.loadError}`);
      for (const msg of r.pageErrors) console.log(`    page error: ${msg}`);
      for (const line of r.httpErrors) console.log(`    ${line}`);
    }
  }
  for (const context of contexts) await context.close();
} finally {
  await browser.close();
}

const checks = PAGES.length * VIEWPORTS.length;
console.log(`\n${checks} checks: ${checks - failures - warnings} PASS, ${warnings} WARN (HTTP errors only), ${failures} FAIL`);
process.exitCode = failures > 0 ? 1 : 0;
