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
}

export const RENDER_QUALITY: Record<RenderQuality, RenderQualityPreset> = {
  hemat: { label: "Hemat", maxDpr: 1, shadowPx: 512, msaa: 2 },
  seimbang: { label: "Seimbang", maxDpr: 1.25, shadowPx: 1024, msaa: 4 },
  // Same values as before the presets existed, so the default looks the same as it did
  tinggi: { label: "Tinggi", maxDpr: 1.5, shadowPx: 2048, msaa: 4 },
};

export const DEFAULT_RENDER_QUALITY: RenderQuality = "tinggi";
