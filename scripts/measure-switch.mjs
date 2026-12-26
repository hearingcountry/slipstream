// S07.2: opens several 3D circuits one after the other in ONE page (client-side navigation, like the round picker) and
// writes down, after each switch, the bytes that came over the network and what the renderer still holds.
//   node scripts/measure-switch.mjs 2026/race/6 2026/race/15 2026/race/9 2026/race/6
// Env: BASE (default http://localhost:5173), CHANNEL (browser, default chrome), LIVE_API, NO_CACHE=1 (every switch pays its full transfer),
//      QUALITY=hemat|seimbang|tinggi (the stored quality choice; default is what the app defaults to, Tinggi)
// What it is: bytes from the Chrome network layer (encoded body + headers) and renderer.info counts (geometries, textures,
// programs). What it is not: GPU memory. Software GL and a loaded machine make the times relative, not absolute.
// A circuit that is visited twice must end with the same scene geometries (2 of slack for late arrivals) and textures; more means something stayed behind (it exits 1).

const races = process.argv.slice(2);
const base = (process.env.BASE ?? "http://localhost:5173").replace(/\/$/, "");
const LIVE_API = process.env.LIVE_API ?? "https://slipstream.dicky-suryananda.workers.dev";
const stop = (message) => { console.error(`STOP: ${message}`); process.exit(1); };
if (races.length < 2 || races.some((r) => !/^\d{4}\/race\/\d+$/.test(r))) stop('give two or more races as year/race/round, for example "2026/race/6 2026/race/15"');

const kind = (url) => (/\/api\//.test(url) ? "api" : /\/3d\/[^/]+\.(bin|webp)/.test(url) ? "city" : /\.(glb|gltf|bin)(\?|$)/.test(url) ? "car" : /\/textures\//.test(url) ? "texture" : /\.(js|css|mjs)(\?|$)|\/assets\/|node_modules|@vite|\/src\//.test(url) ? "code" : "other");

const { chromium } = await import("playwright-core");
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", args: ["--ignore-gpu-blocklist", "--use-angle=default", "--js-flags=--expose-gc"] });
const rows = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  // Every WebGL canvas that is made (weakly, so this script does not keep them alive); the ones still in the document are the live contexts
  await page.addInitScript(() => {
    window.__canvases = [];
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { if (/webgl/.test(type) && !window.__canvases.some((r) => r.deref() === this)) window.__canvases.push(new WeakRef(this)); return get.call(this, type, ...rest); };
  });
  if (process.env.QUALITY) {
    if (!["hemat", "seimbang", "tinggi"].includes(process.env.QUALITY)) stop("QUALITY is hemat, seimbang or tinggi");
    await page.addInitScript((q) => localStorage.setItem("slipstream-preferences-v2", JSON.stringify({ state: { renderQuality: q }, version: 0 })), process.env.QUALITY);
  }
  await page.route(`${base}/api/**`, async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace(base, LIVE_API) }) }));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  if (process.env.NO_CACHE) await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const urls = new Map();
  let bytes = {}, files = [];
  cdp.on("Network.requestWillBeSent", (e) => urls.set(e.requestId, e.request.url));
  cdp.on("Network.loadingFinished", (e) => { const url = urls.get(e.requestId) ?? "", k = kind(url); bytes[k] = (bytes[k] ?? 0) + e.encodedDataLength; if (k !== "code") files.push([e.encodedDataLength, url.replace(base, "")]); });

  for (const [i, race] of races.entries()) {
    bytes = {}; files = [];
    const t0 = i === 0 ? 0 : await page.evaluate(() => performance.now());
    if (i === 0) await page.goto(`${base}/${race}/3d`);
    else await page.evaluate((path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); }, `/${race}/3d`);
    await page.waitForFunction((t) => {
      const mark = (name) => performance.getEntriesByName(name).at(-1)?.startTime;
      return window.__scene3d && document.querySelector("canvas") && mark("s07-env") > t && mark("s07-first-frame") > t && mark("s07-car") > t;
    }, t0, { timeout: 240000, polling: 500 }).catch(() => stop(`${race}: the 3D view did not finish building. Is the dev server up on ${base}?`));
    // Late textures, ghost cars and the car model arrive after the first picture: sample until two samples agree
    const sample = () => page.evaluate(async (t) => {
      const frame = () => new Promise(requestAnimationFrame), canvas = document.querySelector("canvas");
      let fiber = canvas[Object.keys(canvas).find((k) => k.startsWith("__reactFiber"))], rt, info, circuitId;
      for (; fiber && !rt; fiber = fiber.return) { circuitId ??= fiber.memoizedProps?.circuitId; for (let h = fiber.memoizedState; h && "next" in h; h = h.next) if (h.memoizedState?.current?.scene) rt ??= h.memoizedState.current; }
      const before = rt.scene.onAfterRender;
      rt.scene.onAfterRender = function (renderer, s, c, ...rest) { info = renderer.info; before.call(this, renderer, s, c, ...rest); };
      window.__scene3d.seek(0.1 + Math.random() * 0.01); // the page draws only on change
      while (!info) await frame();
      rt.scene.onAfterRender = before;
      window.gc?.(); await new Promise((r) => setTimeout(r, 300)); window.gc?.();
      const at = (name) => { const m = performance.getEntriesByName(name).at(-1); return m && m.startTime > t ? Math.round(m.startTime - t) : null; };
      const geos = new Set(); let meshes = 0;
      rt.scene.traverse((o) => { if (o.geometry) { geos.add(o.geometry); meshes++; } }); // what the scene holds, drawn or not
      const all = window.__canvases.map((r) => r.deref()).filter(Boolean), gone = all.filter((c) => !c.isConnected);
      return {
        circuitId, trackMs: at("s07-track"), frameMs: at("s07-first-frame"), carMs: at("s07-car"), envStartMs: at("s07-env-start"), envMs: at("s07-env"), ghosts: rt.ghosts.size, sceneMeshes: meshes, sceneGeometries: geos.size,
        geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0,
        liveCanvases: all.length - gone.length, madeCanvases: window.__canvases.length,
        orphanContexts: gone.filter((c) => !c.getContext("webgl2")?.isContextLost()).length, // removed from the page, GPU context not released yet
        heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      };
    }, t0);
    let row = null;
    for (let n = 0; n < 6; n++) {
      await page.waitForTimeout(3000);
      const next = await sample();
      const same = row && next.geometries === row.geometries && next.textures === row.textures && next.ghosts === row.ghosts;
      row = next;
      if (same) break;
    }
    rows.push({ race, ...row, biggest: files.sort((a, b) => b[0] - a[0]).slice(0, 4).map(([n, u]) => `${Math.round(n / 1024)}KB ${u.split("?")[0]}`), ...Object.fromEntries(["api", "city", "car", "texture", "code", "other"].map((k) => [`${k}KB`, Math.round((bytes[k] ?? 0) / 1024)])) });
    console.log(JSON.stringify(rows.at(-1)));
  }
} finally { await browser.close(); }

console.table(rows.map(({ race, circuitId, trackMs, frameMs, carMs, envStartMs, envMs, geometries, textures, programs, liveCanvases, madeCanvases, orphanContexts, ghosts, sceneMeshes, sceneGeometries, heapMB, biggest, ...kb }) => ({ race, circuitId, trackMs, frameMs, carMs, envStartMs, envMs, ghosts, sceneMeshes, sceneGeometries, geometries, textures, programs, liveCanvases, madeCanvases, orphanContexts, heapMB, totalKB: Object.values(kb).reduce((a, b) => a + b, 0), ...kb })));
// Self-check: the same circuit twice must hold the same counts, and no canvas may outlive its page state
const problems = [];
for (const [i, r] of rows.entries()) {
  const first = rows.slice(0, i).find((x) => x.circuitId === r.circuitId);
  if (first && r.ghosts === first.ghosts && (Math.abs(r.sceneGeometries - first.sceneGeometries) > 2 || r.textures !== first.textures)) problems.push(`${r.race}: ${r.sceneGeometries} geometries in the scene and ${r.textures} textures, first visit had ${first.sceneGeometries} and ${first.textures}`);
  if (r.liveCanvases > 1) problems.push(`${r.race}: ${r.liveCanvases} WebGL canvases are still in the document`);
}
console.log(problems.length ? `possible leaks:\n  ${problems.join("\n  ")}` : "no growth between visits of the same circuit");
process.exit(problems.length ? 1 : 0);
