// Quality presets for the 3D view. Values from the S01 roadmap row and the 3D log: the frame target stays HalfFloat at every
// level, because R11F made a black screen on this build (docs/PROGRESS-3D.md).

export type RenderQuality = "hemat" | "seimbang" | "tinggi";

export interface RenderQualityPreset {
  label: string;
  /** Upper bound on devicePixelRatio for the canvas. */
  maxDpr: number;
  /** Side of the square sun shadow map, in texels. */
  shadowPx: number;
  /** Samples of the off-screen MSAA target. Below 2 the fences and trees alias. */
  msaa: number;
  /** Which copy of each aerial photo is downloaded: "" is the original, the others come from scripts/make-photo-tiers.mjs. */
  photo: "" | "-mid" | "-low";
}

export const RENDER_QUALITY: Record<RenderQuality, RenderQualityPreset> = {
  hemat: { label: "Hemat", maxDpr: 1, shadowPx: 512, msaa: 2, photo: "-low" },
  seimbang: { label: "Seimbang", maxDpr: 1.25, shadowPx: 1024, msaa: 4, photo: "-mid" },
  // Same values as before the presets existed, so the default looks the same as it did
  tinggi: { label: "Tinggi", maxDpr: 1.5, shadowPx: 2048, msaa: 4, photo: "" },
};

/** The file of an aerial photo for a preset: monaco-town.webp becomes monaco-town-low.webp on Hemat. */
export const photoFile = (file: string, quality: RenderQuality) => file.replace(/\.webp$/, `${RENDER_QUALITY[quality].photo}.webp`);

export function detectDefaultRenderQuality(): RenderQuality {
  if (typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches) {
    return "seimbang";
  }
  return "tinggi";
}

export const DEFAULT_RENDER_QUALITY: RenderQuality = detectDefaultRenderQuality();

/** Lowest first: an automatic step-down walks left, a recovery walks right. */
export const QUALITY_LADDER: readonly RenderQuality[] = ["hemat", "seimbang", "tinggi"];

// Automatic step-down. Mean frame time over a window, measured while the picture moves.
/** Mean frame slower than this (about 30 fps) over STEP_WINDOW_MS steps down one preset. */
export const STEP_BUDGET_MS = 1000 / 30;
export const STEP_WINDOW_MS = 3000;
/** Mean frame faster than this (about 50 fps) over RECOVER_WINDOW_MS steps back up one preset. */
export const RECOVER_BUDGET_MS = 1000 / 50;
export const RECOVER_WINDOW_MS = 20000;
/** Longer gaps are a sleeping machine or a stalled tab, not frame cost. A slow GPU's frame can take seconds, so this is high. */
const MAX_FRAME_GAP_MS = 10000;
/** The first frames after a canvas is made are skipped: the shader compile on a slow GPU can take seconds, and it is not frame cost. */
const SETTLE_FRAMES = 3;

export interface QualityBudget {
  slowMs: number; slowN: number; calmMs: number; calmN: number; settleFrames: number;
  /** A step-up is in its first window. A step-down inside it means the higher preset does not fit. */
  probing: boolean;
  /** Set after a failed step-up: the page stays lower until a reload or a manual choice. */
  noRecover: boolean;
}

export const newQualityBudget = (): QualityBudget => ({
  slowMs: 0, slowN: 0, calmMs: 0, calmN: 0, settleFrames: SETTLE_FRAMES, probing: false, noRecover: false,
});

/** Feed one frame gap. Returns a step when a window closes over (or under) budget. */
export function pushFrameGap(b: QualityBudget, gapMs: number): "down" | "up" | null {
  if (gapMs > MAX_FRAME_GAP_MS) return null;
  if (b.settleFrames > 0) { b.settleFrames--; return null; }
  b.slowMs += gapMs; b.slowN++; b.calmMs += gapMs; b.calmN++;
  if (b.slowMs >= STEP_WINDOW_MS) {
    const slow = b.slowMs / b.slowN > STEP_BUDGET_MS;
    b.slowMs = b.slowN = 0;
    if (slow) return "down";
    b.probing = false; // the higher preset has held for one full window
  }
  if (b.calmMs >= RECOVER_WINDOW_MS) {
    const calm = b.calmMs / b.calmN < RECOVER_BUDGET_MS;
    b.calmMs = b.calmN = 0;
    if (calm && !b.noRecover) return "up";
  }
  return null;
}

/** The budget after a step is applied: a fresh measurement, and a failed step-up blocks further recovery. */
export function afterStep(b: QualityBudget, step: "down" | "up"): QualityBudget {
  return { ...newQualityBudget(), probing: step === "up", noRecover: b.noRecover || (step === "down" && b.probing) };
}
