// Module boundary check for the modular monolith. Run: pnpm check:boundaries
// Rules:
//  1. A client feature module (src/client/modules/<name>) imports another module only via its index.ts.
//  2. Shared client code (ui, charts, lib, hooks, store, ...) never imports a module.
//  3. The app root (App.tsx, main.tsx) imports modules only via their index.ts.
//  4. A worker module (src/worker/modules/<name>) never imports another worker module.
//  5. Worker shared code (services, schemas) never imports a worker module; src/worker/index.ts may.
//  6. src/shared never imports app code (client or worker).
// Tooling under scripts/ is exempt.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(e.name) && !e.name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const sources = walk(path.join(ROOT, "src"));
const known = new Set(sources);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

function resolve(fromFile, spec) {
  let base;
  if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else if (spec.startsWith("@/")) base = path.join(ROOT, "src/client", spec.slice(2));
  else if (spec.startsWith("@shared/")) base = path.join(ROOT, "src/shared", spec.slice(8));
  else return null;
  for (const c of [base, base + ".ts", base + ".tsx", base + ".mjs", base + ".js", path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (known.has(c)) return rel(c);
  }
  return null;
}

const clientModule = (p) => p.match(/^src\/client\/modules\/([^/]+)\//)?.[1];
const workerModule = (p) => p.match(/^src\/worker\/modules\/([^/]+)\//)?.[1];
const isIndex = (p) => /^src\/client\/modules\/[^/]+\/index\.ts$/.test(p);
const isPages = (p) => /^src\/client\/modules\/[^/]+\/pages\.ts$/.test(p);
const APP_ROOT = new Set(["src/client/App.tsx", "src/client/main.tsx", "src/worker/index.ts"]);
const specRe = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'\n]+)\1/g;

const violations = new Set();
const fail = (file, spec, why) => violations.add(`${file}: "${spec}" — ${why}`);

for (const file of sources) {
  const r = rel(file);
  if (r.startsWith("scripts/")) continue;
  const src = fs.readFileSync(file, "utf8");
  for (const m of src.matchAll(specRe)) {
    const spec = m[2];
    const t = resolve(file, spec);
    if (!t) continue;
    const fromCM = clientModule(r), toCM = clientModule(t);
    const fromWM = workerModule(r), toWM = workerModule(t);

    if (toCM && toCM !== fromCM && !isIndex(t) && !(r === "src/client/App.tsx" && isPages(t))) {
      fail(r, spec, `use src/client/modules/${toCM}/index.ts (App.tsx may also use pages.ts)`);
    }
    if (toCM && !fromCM && !APP_ROOT.has(r)) fail(r, spec, "shared code must not import a module");
    if (toWM && fromWM && toWM !== fromWM) fail(r, spec, `worker module "${fromWM}" imports module "${toWM}"`);
    if (toWM && !fromWM && r !== "src/worker/index.ts") fail(r, spec, "worker shared code must not import a module");
    if (r.startsWith("src/shared/") && (t.startsWith("src/client/") || t.startsWith("src/worker/"))) {
      fail(r, spec, "src/shared must not import app code");
    }
    if (r.startsWith("src/worker/") && t.startsWith("src/client/")) fail(r, spec, "worker must not import client code");
  }
}

if (violations.size) {
  console.error(`check-boundaries: ${violations.size} violation(s)`);
  for (const v of violations) console.error("  " + v);
  process.exit(1);
}
console.log("check-boundaries: ok");
