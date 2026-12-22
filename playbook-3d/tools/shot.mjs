// Screenshots, frame rate and consecutive frames of a web 3D page, in headless Chrome. No dependencies; needs Node 22+.
// node shot.mjs <url> <outDir> <WxH> <step>...
//   name=js            run js in the page, then save <outDir>/<name>.jpg; helpers: scene, sleep(ms), $("button text")
//   clip:<sec>:<count> save <count> frames at 30 per second from <sec> as clip-0000.jpg...
//   fps                sample six points across the scene: mean, p95 and p99 frame time
//   gpu                print the GPU the page renders on
// Env: HOOK (page global, default __scene3d), CHROME (path to the browser), WAIT (seconds to wait for HOOK, default 60)
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, out, size, ...steps] = process.argv.slice(2);
const [w, h] = (size ?? "").split("x").map(Number);
if (!url || !w || !h || !steps.length) { console.error("usage: node shot.mjs <url> <outDir> <WxH> <step>..."); process.exit(2); }
const hook = process.env.HOOK ?? "__scene3d";
const browser = process.env.CHROME ?? [
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium",
].find(existsSync);
if (!browser) { console.error("Chrome not found; set CHROME"); process.exit(2); }

mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 500), profile = mkdtempSync(join(tmpdir(), "shot-"));
const chrome = spawn(browser, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--ignore-gpu-blocklist", "--no-first-run",
  "--autoplay-policy=no-user-gesture-required", `--window-size=${w},${h}`, "about:blank",
], { stdio: "ignore" });
let failed = false, ws;
const fail = (...msg) => { failed = true; console.log("FAIL", ...msg); };

const FPS = `const D = scene.getDuration(), f = []; let last = performance.now(), run = true;
  const tick = (t) => { f.push(t - last); last = t; if (run) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  for (let i = 0; i < 6; i++) { scene.seek((D * (i + 0.5)) / 6); await sleep(1800); }
  run = false; f.splice(0, 5); f.sort((a, b) => a - b); const q = (p) => f[Math.floor(f.length * p)].toFixed(1) + " ms";
  const c = document.querySelector("canvas");
  return { fps: Math.round((1000 * f.length) / f.reduce((a, b) => a + b)), p95: q(0.95), p99: q(0.99), canvas: c.width + "x" + c.height };`;
const GPU = `const g = document.createElement("canvas").getContext("webgl2"); return g.getParameter(g.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);`;

try {
  let tab;
  for (let i = 0; i < 50 && !tab; i++) {
    await sleep(200);
    try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* not up yet */ }
  }
  if (!tab) throw new Error("Chrome did not start");
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) return pending.get(d.id)?.(d);
    if (d.method === "Runtime.exceptionThrown") fail("exception:", d.params.exceptionDetails.exception?.description?.slice(0, 500));
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") fail("console:", d.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 500));
  };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (js) => {
    const { result } = await send("Runtime.evaluate", {
      expression: `(async () => { const scene = window[${JSON.stringify(hook)}], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const $ = (t) => [...document.querySelectorAll("button,a,[role=option]")].find((b) => b.offsetParent && ((b.getAttribute("aria-label") || "") + " " + b.textContent).toLowerCase().includes(t.toLowerCase()));
        ${js} })()`, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (result.exceptionDetails) fail(result.exceptionDetails.exception?.description);
    return result.result?.value;
  };
  const shoot = async (name) => writeFileSync(join(out, `${name}.jpg`), Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 88 })).result.data, "base64"));

  await send("Runtime.enable"); await send("Page.enable");
  const phone = Math.min(w, h) < 500;
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: phone });
  if (phone) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await send("Page.navigate", { url });
  let ready = false;
  for (let i = 0; i < Number(process.env.WAIT ?? 60) * 2 && !ready; i++) { await sleep(500); ready = await run(`return !!window[${JSON.stringify(hook)}]`); }
  if (!ready) throw new Error(`window.${hook} never appeared`);
  await sleep(5000); // Textures and shaders settle

  for (const step of steps) {
    if (step === "gpu") console.log("gpu", await run(GPU));
    else if (step === "fps") console.log("fps", JSON.stringify(await run(FPS)));
    else if (step.startsWith("clip:")) {
      const [, from, count] = step.split(":").map(Number);
      for (let k = 0; k < count; k++) {
        await run(`scene.seek(${from + k / 30}); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));`);
        await shoot(`clip-${String(k).padStart(4, "0")}`);
      }
    } else {
      const at = step.indexOf("=");
      if (at < 1) throw new Error(`unknown step: ${step}`);
      const value = await run(step.slice(at + 1));
      if (value !== undefined) console.log(step.slice(0, at), value);
      await sleep(900);
      await shoot(step.slice(0, at));
    }
  }
  const over = await run("return document.documentElement.scrollWidth - innerWidth");
  if (over > 0) fail(`page is ${over}px wider than the screen`);
} catch (e) { fail(e.message); } finally {
  ws?.close();
  chrome.kill();
  await sleep(800);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Windows may still hold a file; the temp folder is cleaned up later */ }
}
console.log(failed ? "failed" : "ok");
process.exit(failed ? 1 : 0);
