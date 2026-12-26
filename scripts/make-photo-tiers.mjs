// S07.1: makes the smaller copies of the aerial photos that the lower quality presets load.
//   node scripts/make-photo-tiers.mjs        (needs ImageMagick `convert` with WebP support; no npm package)
// Reads every public/3d/*.bin map, takes its `photos` list and writes <name>-low.webp (1/4 side) and <name>-mid.webp (1/2 side)
// next to the original, which stays the Tinggi tier. Only our own licensed photos are resized (NOTICE.md); nothing is downloaded.
// The suffixes must match PHOTO_TIERS in src/client/lib/nightflight-quality.ts. Same input, same command: same output.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const dir = new URL("../public/3d/", import.meta.url).pathname;
const TIERS = [["low", 25], ["mid", 50]]; // suffix, percent of the side
const QUALITY = "80";
for (const bin of readdirSync(dir).filter((f) => f.endsWith(".bin"))) {
  const photos = JSON.parse(gunzipSync(readFileSync(dir + bin))).photos ?? [];
  for (const { file } of photos) {
    for (const [suffix, pct] of TIERS) {
      const out = file.replace(/\.webp$/, `-${suffix}.webp`);
      execFileSync("convert", [dir + file, "-filter", "Lanczos", "-resize", `${pct}%`, "-quality", QUALITY, "-define", "webp:method=6", dir + out]);
      console.log(`${out}: ${Math.round(statSync(dir + out).size / 1024)} KB (original ${Math.round(statSync(dir + file).size / 1024)} KB)`);
    }
  }
}
