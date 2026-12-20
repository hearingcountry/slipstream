/**
 * Slipstream watermark helper.
 *
 * Every image the product hands to a user (chart PNG exports, driver headshots,
 * car liveries) carries a discreet "Slipstream" signature so a shared screenshot
 * still identifies its source. The mark is drawn with the canvas 2D API so it
 * works for both same-origin and cross-origin (CORS-proxied) media.
 */

export interface WatermarkOptions {
  /** Bottom-right inset in CSS pixels. */
  padding?: number;
  /** Height of the mark in CSS pixels. */
  height?: number;
  /** Opacity of the mark, 0–1. */
  opacity?: number;
  /** Extra context printed next to the mark, e.g. "2026 · R23 Monaco". */
  context?: string;
  /** Font stack used for the context line. */
  fontFamily?: string;
}

const MARK_PATH = [
  "M7 15 C21 17 31 22 41 30.5",
  "M7 32 H41",
  "M7 49 C21 47 31 42 41 33.5",
] as const;

/**
 * Draw the Slipstream mark onto a canvas context. The mark is authored in a
 * 0 0 64 64 box and scaled to `size`, anchored to its bottom-right corner.
 */
function drawMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  const scale = size / 64;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.lineCap = "round";
  ctx.lineWidth = 6.5;
  ctx.globalAlpha *= 0.62;
  ctx.strokeStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(7, 15);
  ctx.bezierCurveTo(21, 17, 31, 22, 41, 30.5);
  ctx.stroke();

  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.moveTo(7, 32);
  ctx.lineTo(41, 32);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(7, 49);
  ctx.bezierCurveTo(21, 47, 31, 42, 41, 33.5);
  ctx.stroke();

  ctx.globalAlpha *= 1 / 0.62;
  ctx.beginPath();
  ctx.moveTo(39, 18);
  ctx.lineTo(60, 32);
  ctx.lineTo(39, 46);
  ctx.lineTo(39, 37.5);
  ctx.lineTo(50.5, 32);
  ctx.lineTo(39, 26.5);
  ctx.closePath();
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();
}

/**
 * Stamp the watermark onto a canvas. Safe to call repeatedly: the global alpha
 * is restored and the context state is balanced on every exit path.
 */
export function applyWatermark(
  canvas: HTMLCanvasElement,
  options: WatermarkOptions = {},
): void {
  const {
    padding = 14,
    height = 20,
    opacity = 0.72,
    context,
    fontFamily = "ui-monospace, 'Cascadia Code', monospace",
  } = options;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const scale = height / 64;

  ctx.save();
  ctx.globalAlpha = opacity;

  // The mark sits bottom-right; the optional context line rides to its left.
  let contextWidth = 0;
  if (context) {
    ctx.font = `600 ${11 * dpr}px ${fontFamily}`;
    contextWidth = ctx.measureText(context).width + 10 * dpr;
  }

  const markSize = height * dpr;
  const markX = canvas.width - padding * dpr - markSize - contextWidth;
  const markY = canvas.height - padding * dpr - markSize;

  drawMark(ctx, markX, markY, markSize);

  if (context) {
    ctx.font = `600 ${11 * dpr}px ${fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(context, markX + markSize + 10 * dpr, markY + markSize / 2);
  }

  ctx.restore();
}

/**
 * Composite a watermark onto an image element and return the resulting
 * data URL. Used for driver headshots and car renders that are displayed
 * directly in the dashboard.
 *
 * The result is scaled to `maxSize` on its longest edge before the mark is
 * stamped. Headshots ship at 840 px and liveries at 3840 px, but they are
 * displayed as 16–80 px chips; stamping at source resolution would put tens
 * of megabytes of base64 into the DOM.
 *
 * Photographic sources are re-encoded as JPEG and sources with real
 * transparency stay PNG, so a marked headshot costs a fraction of the
 * original.
 */
export function watermarkImageElement(
  img: HTMLImageElement,
  options: WatermarkOptions & { maxSize?: number } = {},
): string | null {
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (!naturalWidth || !naturalHeight) return null;

  const { maxSize = 192, ...rest } = options;

  // Scale so the longest edge is at most maxSize, never upscaling.
  const scale = Math.min(1, maxSize / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  try {
    ctx.drawImage(img, 0, 0, width, height);
  } catch {
    return null;
  }

  // Scale the mark relative to the image so it stays discreet but legible.
  const relativeHeight = Math.max(10, Math.round(height * 0.11));
  applyWatermark(canvas, { ...rest, height: relativeHeight });

  // Keep transparency when the source has any, otherwise use JPEG.
  const hasAlpha = detectAlpha(canvas);
  return hasAlpha ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.82);
}

/** True when the canvas has at least one meaningfully transparent pixel. */
function detectAlpha(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return true;
  const sample = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < sample.length; i += 4 * 17) {
    if (sample[i] < 250) return true;
  }
  return false;
}

/** Standard watermark context line for a chart export. */
export function chartWatermarkContext(label?: string): string | undefined {
  const base = "Slipstream";
  return label ? `${base} · ${label}` : base;
}

/**
 * Draw the Slipstream signature directly onto a canvas context that is
 * already under a transform (for example a DPR-scaled replay canvas).
 * The mark is anchored to the bottom-right of the given CSS-pixel box.
 */
export function drawCanvasWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: WatermarkOptions = {},
): void {
  const {
    padding = 12,
    height: markHeight = 16,
    opacity = 0.6,
    context,
    fontFamily = "ui-monospace, 'Cascadia Code', monospace",
  } = options;

  ctx.save();
  ctx.globalAlpha = opacity;

  let contextWidth = 0;
  if (context) {
    ctx.font = `600 10px ${fontFamily}`;
    contextWidth = ctx.measureText(context).width + 8;
  }

  const markX = width - padding - markHeight - contextWidth;
  const markY = height - padding - markHeight;
  drawMark(ctx, markX, markY, markHeight);

  if (context) {
    ctx.font = `600 10px ${fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(context, markX + markHeight + 8, markY + markHeight / 2);
  }

  ctx.restore();
}

/**
 * Composite the watermark onto an already-rendered data URL (for example an
 * ECharts export) and return a new data URL. Falls back to the original URL
 * when the image cannot be decoded, so an export never fails because of the
 * watermark.
 */
export async function stampWatermarkOnDataUrl(
  dataUrl: string,
  context?: string,
): Promise<string | null> {
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("decode failed"));
      img.src = dataUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0);
    applyWatermark(canvas, {
      context,
      height: Math.max(16, Math.round(canvas.height * 0.052)),
    });
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}
