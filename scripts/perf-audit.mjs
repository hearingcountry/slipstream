// Lab measurement for V01: LCP, CLS, load time, JavaScript weight, horizontal overflow,
// text under 12px and tap targets under 24 CSS px (WCAG 2.2 AA minimum), per route and viewport.
// Each cell is a fresh browser context (cold cache). Phone-width viewports run with CPU 4x
// slowdown and fast-3g as a mid-range phone proxy; desktop runs unthrottled.
// Lab numbers only: field (CrUX) data and INP need real users and real interaction.
// Usage: BASE=https://example.workers.dev OUT=.cache/perf.json node scripts/perf-audit.mjs [/path ...]
// Exit code 1 when a page fails to load or throws a page error. Threshold misses are reported, not failed.
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = (process.env.BASE || "http://localhost:5173").replace(/\/$/, "");
const OUT = process.env.OUT || "";
const VIEWPORTS = [
  { name: "320x568", width: 320, height: 568, phone: true },
  { name: "360x800", width: 360, height: 800, phone: true },
  { name: "390x844", width: 390, height: 844, phone: true },
  { name: "430x932", width: 430, height: 932, phone: true },
  { name: "844x390 landscape", width: 844, height: 390, phone: true },
  { name: "1440x900", width: 1440, height: 900, phone: false },
];
const PAGES = process.argv.length > 2 ? process.argv.slice(2) : [
  "/2026",
  "/2026?tab=calendar",
  "/2026/race/23?session=Race&tab=result",
  "/2026/race/23?session=Race&tab=strategy",
  "/2026/race/23?session=Race&tab=pace",
  "/2026/race/23?session=Race&tab=replay",
  "/2026/race/23/telemetry?session=Race",
  "/compare",
  "/atlas",
  "/constructors",
];
const THRESHOLDS = { lcp: 2500, cls: 0.1 };

// Runs before any page script: collects LCP and CLS for the page's lifetime.
const COLLECT = () => {
  window.__v = { lcp: 0, cls: 0 };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__v.lcp = e.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (!e.hadRecentInput) window.__v.cls += e.value;
  }).observe({ type: "layout-shift", buffered: true });
};

// Text nodes whose visible element is under 12px, weighted by character count.
function inspect() {
  let total = 0;
  let small = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const len = node.nodeValue.trim().length;
    const el = node.parentElement;
    if (!len || !el || el.closest("script, style, noscript")) continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibility: true })) continue;
    total += len;
    if (parseFloat(getComputedStyle(el).fontSize) < 12) small += len;
  }
  let targets = 0;
  let under24 = 0;
  const controls = document.querySelectorAll("button, a[href], [role=button], [role=tab], input, select");
  for (const el of controls) {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibility: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    targets++;
    if (r.width < 24 || r.height < 24) under24++;
  }
  const res = performance.getEntriesByType("resource");
  const nav = performance.getEntriesByType("navigation")[0];
  const kb = (filter) => Math.round(res.filter(filter).reduce((s, r) => s + (r.transferSize || 0), 0) / 1024);
  return {
    load: Math.round(nav.loadEventEnd),
    jsKB: kb((r) => /\.js(\?|$)/.test(r.name)),
    allKB: kb(() => true),
    scrollWidth: document.documentElement.scrollWidth,
    smallShare: total ? small / total : 0,
    targets,
    under24,
    lcp: Math.round(window.__v.lcp),
    cls: Number(window.__v.cls.toFixed(3)),
  };
}

async function measure(browser, path, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.addInitScript(COLLECT);
  if (viewport.phone && process.env.NOTHROTTLE !== "1") {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
  }
  const row = { path, viewport: viewport.name, phone: viewport.phone, pageErrors, loadError: null };
  try {
    await page.goto(BASE + path, { waitUntil: "load", timeout: 90000 });
    await page.waitForLoadState("networkidle", { timeout: 45000 }).catch(() => {});
    await page.waitForTimeout(1000);
    Object.assign(row, await page.evaluate(inspect));
    row.overflow = Math.max(0, row.scrollWidth - viewport.width);
  } catch (err) {
    row.loadError = err.message.split("\n")[0];
  } finally {
    await context.close();
  }
  return row;
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const rows = [];
let failures = 0;
try {
  for (const path of PAGES) {
    for (const viewport of VIEWPORTS) {
      const r = await measure(browser, path, viewport);
      rows.push(r);
      const failed = r.loadError || r.pageErrors.length > 0;
      if (failed) failures++;
      if (r.loadError) {
        console.log(`FAIL ${viewport.name} ${path} load: ${r.loadError}`);
        continue;
      }
      const lcpOk = r.lcp <= THRESHOLDS.lcp ? "ok" : "OVER";
      const clsOk = r.cls <= THRESHOLDS.cls ? "ok" : "OVER";
      console.log(
        `${failed ? "FAIL" : "ok  "} ${viewport.name.padEnd(18)} ${path.padEnd(40)} ` +
          `lcp=${r.lcp}ms(${lcpOk}) cls=${r.cls}(${clsOk}) load=${r.load}ms ` +
          `js=${r.jsKB}KB all=${r.allKB}KB overflow=${r.overflow > 0 ? `+${r.overflow}px` : "no"} ` +
          `under12=${(r.smallShare * 100).toFixed(1)}% targets<24=${r.under24}/${r.targets}`,
      );
      for (const msg of r.pageErrors) console.log(`    page error: ${msg}`);
    }
  }
} finally {
  await browser.close();
}

if (OUT) writeFileSync(OUT, JSON.stringify({ base: BASE, measuredAt: new Date().toISOString(), rows }, null, 2));
const over = rows.filter((r) => !r.loadError && (r.lcp > THRESHOLDS.lcp || r.cls > THRESHOLDS.cls)).length;
console.log(`\n${rows.length} cells: ${failures} FAIL, ${over} over LCP/CLS threshold`);
process.exitCode = failures > 0 ? 1 : 0;
