// Helper for building a 3D circuit by the guide in docs/3d-guide. `pnpm dev` must run for `data` and `measure`.
//   node scripts/circuit-3d.mjs data 2025/race/7       reads the circuit from the page: corner table, .cache/<id>.json and .cache/<id>-map.svg
//   node scripts/circuit-3d.mjs new imola A B G        writes src/client/lib/nightflight-venue-<id>.ts with those recipes and registers it
//   node scripts/circuit-3d.mjs map baku               downloads the real houses, streets and trees round the circuit to public/3d/<id>.bin (recipe L)
//   node scripts/circuit-3d.mjs measure 2025/race/7    draw calls, triangles, and how often a building hides the car from the helicopter
// Env: BASE (default http://localhost:5173), CHANNEL (browser, default chrome)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { downloadCityMap } from "./lib/city-map.mjs";

const root = fileURLToPath(new URL("..", import.meta.url)), CODE = `${root}docs/3d-guide/code/`, LIB = `${root}src/client/lib/`;
const [command, target, ...recipes] = process.argv.slice(2);
const LIVE_API = process.env.LIVE_API ?? "https://slipstream.dicky-suryananda.workers.dev";
const stop = (message) => { console.error(`STOP: ${message}`); process.exit(1); };
const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

async function withPage(work) {
  if (!/^\d{4}\/race\/\d+$/.test(target ?? "")) stop('give the race as year/race/round without a leading slash, for example "2025/race/7"');
  const { chromium } = await import("playwright-core");
  const url = `${(process.env.BASE ?? "http://localhost:5173").replace(/\/$/, "")}/${target}/3d`;
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", args: ["--ignore-gpu-blocklist", "--use-angle=default"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    // The local D1 is empty, so /api answers 500 and the 3D view never starts. Read the live API instead.
    const origin = new URL(url).origin;
    await page.route(`${origin}/api/**`, async (route) => {
      const response = await route.fetch({ url: route.request().url().replace(origin, LIVE_API) });
      await route.fulfill({ response });
    });
    await page.goto(url).catch(() => { throw new Error(`cannot open ${url}. Is "pnpm dev" running? Set BASE if it uses another port`); });
    await page.waitForFunction(() => window.__scene3d && document.querySelector("canvas"), null, { timeout: 60000 }).catch(() => { throw new Error(`no 3D view at ${url}. 3D needs telemetry, so 2018 or later, and a synced database`); });
    await page.waitForTimeout(4000);
    await work(page);
  } finally { await browser.close(); }
}

async function data(page) {
  const text = await page.evaluate(() => {
    const c = document.querySelector("canvas");
    let f = c[Object.keys(c).find((k) => k.startsWith("__reactFiber"))];
    while (!f.memoizedProps?.circuit) f = f.return;
    return JSON.stringify({ circuitId: f.memoizedProps.circuitId, circuit: f.memoizedProps.circuit });
  });
  const { circuitId, circuit } = JSON.parse(text), b = circuit.bounds, r = (v) => Math.round(v) + 0;
  mkdirSync(`${root}.cache`, { recursive: true });
  writeFileSync(`${root}.cache/${circuitId}.json`, text);
  const x0 = Math.floor(b.minX / 100) * 100 - 400, z0 = Math.floor(b.minZ / 100) * 100 - 400, w = r(b.maxX - x0) + 400, h = r(b.maxZ - z0) + 400;
  const line = (points) => points.map((p) => `${p[0].toFixed(1)},${p[2].toFixed(1)}`).join(" ");
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${z0} ${w} ${h}" font-family="sans-serif" font-size="22"><rect x="${x0}" y="${z0}" width="${w}" height="${h}" fill="#fff"/>`;
  for (let x = x0; x < x0 + w; x += 100) svg += `<path d="M${x} ${z0}v${h}" stroke="#ddd"/><text x="${x + 3}" y="${z0 + 22}" fill="#888">${x}</text>`;
  for (let z = z0; z < z0 + h; z += 100) svg += `<path d="M${x0} ${z}h${w}" stroke="#ddd"/><text x="${x0 + 3}" y="${z - 3}" fill="#888">${z}</text>`;
  svg += `<polygon points="${line(circuit.frames.map((f) => f.pos))}" fill="none" stroke="#222" stroke-width="${circuit.trackHalfWidthM * 2}"/><polyline points="${line(circuit.pitLanePoints)}" fill="none" stroke="#09c" stroke-width="5"/>`;
  for (const k of circuit.corners) svg += `<circle cx="${k.x}" cy="${k.z}" r="16" fill="#e10600"/><text x="${k.x}" y="${k.z + 7}" fill="#fff" text-anchor="middle">${k.number}${k.letter}</text><text x="${k.x + 20}" y="${k.z - 12}" fill="#e10600">${k.progress.toFixed(3)}</text>`;
  writeFileSync(`${root}.cache/${circuitId}-map.svg`, `${svg}</svg>`);
  console.table(circuit.corners.map((k) => ({ corner: k.number + k.letter, x: r(k.x), z: r(k.z), progress: +k.progress.toFixed(3), metres: r(k.distanceM), direction: k.direction })));
  console.log(`circuitId: ${circuitId}\nlength: ${r(circuit.totalLengthM)} m, half width: ${circuit.trackHalfWidthM} m, height difference: ${r(Math.max(...circuit.frames.map((f) => f.pos[1])))} m\nwritten: .cache/${circuitId}.json and .cache/${circuitId}-map.svg`);
}

function create() {
  const id = target ?? "", file = `${LIB}nightflight-venue-${id}.ts`, venues = `${LIB}nightflight-venues.ts`, json = `${root}.cache/${id}.json`;
  if (!/^[a-z0-9-]+$/.test(id)) stop("give the circuitId, for example imola");
  if (existsSync(file)) stop(`${file} already exists; edit it by hand`);
  if (!existsSync(json)) stop(`.cache/${id}.json is missing. Run "node scripts/circuit-3d.mjs data <year>/race/<round>" first`);
  const name = id.replace(/-(.)/g, (_, c) => c.toUpperCase()), list = read(venues), end = list.lastIndexOf("\n};");
  if (new RegExp(`[ "]${id}[",:]`).test(list.slice(list.indexOf("VENUES")))) stop(`${id} already has a venue`);
  if (!/^[a-z]/.test(name) || end < 0) stop(`cannot register ${id} in nightflight-venues.ts; do it by hand`);
  const { circuit } = JSON.parse(read(json)), xz = (x, z) => `[${Math.round(x)}, ${Math.round(z)}]`;
  const corners = circuit.corners.filter((c) => !c.letter).map((c) => `${c.number}: ${xz(c.x, c.z)}`).join(", ");
  const f = circuit.frames[Math.floor(circuit.frames.length / 4)], spot = xz(f.pos[0] + f.right[0] * 90, f.pos[2] + f.right[2] * 90);
  let text = read(`${CODE}venue.ts`), imports = "", outside = "", inside = "";
  for (const letter of [...new Set(recipes.map((x) => x.toLowerCase()))].sort()) { // L comes last: the town fills what the others leave free
    const found = readdirSync(CODE).find((n) => n.startsWith(`recipe-${letter}-`));
    if (!found) stop(`there is no recipe ${letter.toUpperCase()}`);
    for (const [, kind, code] of read(CODE + found).matchAll(/^\/\/ --- (\w+):.*\n([^]*?)(?=^\/\/ --- |$(?![^]))/gm)) {
      if (kind === "imports") imports += code; else if (kind === "outside") outside += `\n${code}`; else inside += `  // ${read(CODE + found).split("\n")[0].slice(3)}\n${code.replace(/^(?=.)/gm, "  ")}\n`;
    }
  }
  text = text.replace(/(MAP_CORNERS.*= )\{.*\};/, `$1{ ${corners} };`).replace(/(LANDMARK: XZ = ).*;/, `$1${id === "imola" ? "[-560, 380]" : spot};`)
    .replace("// Imola.", `// ${id}.`).replace("export const imola:", `export const ${name}:`)
    .replace("\ntype XZ =", `${imports}\ntype XZ =`).replace("  // RECIPES GO HERE\n", `${inside}  // RECIPES GO HERE\n`) + outside;
  if (/^l$/im.test(recipes.join("\n")) && !existsSync(`${root}public/3d/${id}.bin`)) stop(`recipe L needs the map. Run "node scripts/circuit-3d.mjs map ${id}" first`);
  writeFileSync(file, text.replaceAll("imola-paving", `${id}-paving`).replaceAll("imola.load", `${name}.load`).replaceAll('"imola"', `"${id}"`));
  const gap = list.indexOf("\n\n") + 1;
  writeFileSync(venues, `${list.slice(0, gap)}import { ${name} } from "./nightflight-venue-${id}";\n${list.slice(gap, end)}\n  ${name === id ? name : `"${id}": ${name}`},${list.slice(end)}`);
  console.log(`written: src/client/lib/nightflight-venue-${id}.ts\nregistered: ${id} in src/client/lib/nightflight-venues.ts\nnext: pnpm typecheck`);
}

async function map() {
  const line = read(`${root}src/worker/services/external-datasets.ts`).match(new RegExp(`^ {2}"?${target}"?: "([a-z]{2}-\\d{4})",$`, "m"))?.[1];
  if (!line) stop(`${target ?? "that"} is not in F1DB_TO_BACINGER_ID (src/worker/services/external-datasets.ts)`);
  if (target === "monaco") stop("the map of Monaco has surveyed land and photos that this command does not make; it would be overwritten");
  mkdirSync(`${root}public/3d`, { recursive: true });
  const m = await downloadCityMap(line, (file) => writeFileSync(`${root}public/3d/${target}.bin`, file));
  console.log(`written: public/3d/${target}.bin (${Math.round(m.bytes / 1024)} KB)\nhouses near the road: ${m.buildings}, further out: ${m.blocks}; heights guessed for ${m.guessed} houses of the whole download\nstreets: ${m.roads}, trees: ${m.trees}\ncredit: ${m.credit.join("; ")}\nnext: recipe L in docs/3d-guide/en/06-recipes.md`);
}

async function measure(page) {
  const result = await page.evaluate(async () => {
    const THREE = await import("/node_modules/three/build/three.module.js"), view = window.__scene3d, frame = () => new Promise(requestAnimationFrame);
    const canvas = document.querySelector("canvas");
    let fiber = canvas[Object.keys(canvas).find((k) => k.startsWith("__reactFiber"))], scene, camera, info;
    for (; fiber && !scene; fiber = fiber.return) for (let h = fiber.memoizedState; h && "next" in h; h = h.next) scene ??= h.memoizedState?.current?.scene;
    const before = scene.onAfterRender;
    scene.onAfterRender = function (renderer, s, c, ...rest) { if (c.isPerspectiveCamera) { camera = c; info = renderer.info; } before.call(this, renderer, s, c, ...rest); };
    // The page draws only on change, so nudge it; else info never arrives and measure waits forever.
    view.seek(0.1);
    while (!info) await frame();
    const solid = [], hidden = [], most = { calls: 0, triangles: 0 }, duration = view.getDuration(), shown = (o) => !o || (o.visible && shown(o.parent)), car = scene.getObjectByName("RealF1Car");
    scene.traverse((o) => { let p = o; while (p && !/CarsRoot|LensCarMask|SkyDome|RealF1Car/.test(p.name)) p = p.parent; if (!p && o.isMesh && o.geometry.attributes.position && !(Array.isArray(o.material) ? o.material[0] : o.material).transparent) solid.push(o); });
    info.autoReset = false;
    for (const name of ["heli", "chase"]) {
      view.setCamera(name);
      for (let i = 0; i < 60; i++) {
        const t = (duration * (i + 0.5)) / 60; view.seek(t); await frame(); await frame(); info.reset(); view.seek(t + 0.001); await frame(); await frame();
        most.calls = Math.max(most.calls, info.render.calls / 2); most.triangles = Math.max(most.triangles, info.render.triangles / 2);
        if (name !== "heli") continue;
        const to = car.position.clone(); to.y += 0.8; to.sub(camera.position); const far = to.length();
        const ray = new THREE.Raycaster(camera.position.clone(), to.normalize(), 0, far - 3); ray.camera = camera;
        const hit = solid.filter(shown).flatMap((o) => ray.intersectObject(o, false)).sort((a, b) => a.distance - b.distance)[0];
        if (hit) hidden.push(`${t.toFixed(1)} s by ${hit.object.name || hit.object.parent?.name || "?"} #${(Array.isArray(hit.object.material) ? hit.object.material[0] : hit.object.material).color?.getHexString() ?? ""}`);
      }
    }
    info.autoReset = true; scene.onAfterRender = before;
    return { ...most, hidden };
  });
  console.log(`draw calls: at most ${Math.round(result.calls)} (limit 450)\ntriangles: at most ${(result.triangles / 1e6).toFixed(2)} million (aim for 1.2)\ncar hidden from the helicopter: ${result.hidden.length} of 60 moments${result.hidden.map((x) => `\n  ${x}`).join("")}`);
}

if (command === "new") create();
else if (command === "map") await map().catch((e) => stop(e.message));
else if (command === "data" || command === "measure") await withPage(command === "data" ? data : measure).catch((e) => stop(e.message));
else stop("use data, new, map or measure; see the first lines of this file");
