/**
 * Draws a share-card layout onto a canvas and encodes it as PNG. One renderer serves every
 * card kind and format: all sizes and text come from the layout built by share-card.ts.
 * Everything runs in the browser; nothing is sent to a server.
 */
import type { ShareCardLayout } from "./share-card";

const FONT = "'Geist', ui-sans-serif, system-ui, sans-serif";
// Colours from the existing surfaces and text tokens; contrast on the background is above WCAG AA.
const COLOR = {
  background: "#101011",
  accent: "#c5161c",
  eyebrow: "#a8a8b3",
  headline: "#ffffff",
  line: "#d4d4d8",
  rowLabel: "#a8a8b3",
  rowValue: "#f4f4f5",
  note: "#fca5a5",
  attribution: "#a8a8b3",
};

/** Wrap `text` to `maxWidth` and draw it; returns the y below the last line. */
function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight: number,
  color: string,
): number {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  let line = "";
  let cursor = y;
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cursor);
      cursor += size * 1.25;
      line = word;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, cursor);
    cursor += size * 1.25;
  }
  return cursor;
}

/** Paints the layout. Returns null only when the browser has no 2D canvas. */
export function drawShareCard(layout: ShareCardLayout): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const m = layout.metrics;
  const maxWidth = layout.width - m.pad * 2;
  ctx.textBaseline = "top";
  ctx.fillStyle = COLOR.background;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.fillStyle = COLOR.accent;
  ctx.fillRect(0, 0, layout.width, 12);

  let y = m.top;
  y = drawWrapped(ctx, layout.eyebrow, m.pad, y, maxWidth, m.eyebrow, 600, COLOR.eyebrow) + m.gap / 2;
  y = drawWrapped(ctx, layout.headline, m.pad, y, maxWidth, m.headline, 700, COLOR.headline) + m.gap / 2;
  for (const line of layout.lines) {
    y = drawWrapped(ctx, line, m.pad, y, maxWidth, m.line, 400, COLOR.line);
  }
  if (layout.note) {
    y = drawWrapped(ctx, layout.note, m.pad, y + m.gap / 2, maxWidth, m.note, 500, COLOR.note);
  }
  for (const row of layout.rows) {
    y += m.gap / 2;
    y = drawWrapped(ctx, row.label, m.pad, y, maxWidth, m.rowLabel, 500, COLOR.rowLabel);
    y = drawWrapped(ctx, row.value, m.pad, y, maxWidth, m.rowValue, 700, COLOR.rowValue);
  }

  drawWrapped(ctx, layout.attribution, m.pad, layout.height - m.pad - m.attribution, maxWidth, m.attribution, 500, COLOR.attribution);
  return canvas;
}

/** PNG bytes of a canvas. Rejects only if the browser cannot encode PNG. */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))), "image/png");
  });
}
