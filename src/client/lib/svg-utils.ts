/**
 * Sanitizes and normalizes inline F1DB circuit SVG markup for dark-theme UI cards.
 * - Ensures a proper viewBox="0 0 500 500" (F1DB SVGs ship width/height=500 with no viewBox)
 * - Rewrites BOTH dark (#000..#333) AND stark white (#fff/#ffffff/white) strokes to currentColor
 *   so Tailwind text-* & hover tinting work cleanly across all 23+ circuits.
 * - Softens overly chunky 20px strokes so miniature blueprints stay razor sharp.
 */
export function prepareCircuitSvg(rawSvg: string | null | undefined, strokeWidth = 14): string | null {
  if (!rawSvg) return null;
  const trimmed = rawSvg.trim();
  if (!trimmed.toLowerCase().includes("<svg")) return null;

  let cleaned = trimmed
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "");

  // Extract width/height from opening <svg> tag if viewBox is missing
  const svgTagMatch = cleaned.match(/<svg\b([^>]*)>/i);
  if (svgTagMatch) {
    const attrs = svgTagMatch[1];
    const hasViewBox = /\bviewBox\s*=/i.test(attrs);
    const widthMatch = attrs.match(/\bwidth\s*=\s*["']([0-9.]+)(?:px)?["']/i);
    const heightMatch = attrs.match(/\bheight\s*=\s*["']([0-9.]+)(?:px)?["']/i);
    const vbW = widthMatch ? widthMatch[1] : "500";
    const vbH = heightMatch ? heightMatch[1] : "500";

    let nextAttrs = attrs
      .replace(/\s+\bwidth\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")
      .replace(/\s+\bheight\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")
      .replace(/\s+\bpreserveAspectRatio\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");

    if (!hasViewBox) {
      nextAttrs += ` viewBox="0 0 ${vbW} ${vbH}"`;
    }
    nextAttrs += ` preserveAspectRatio="xMidYMid meet"`;
    cleaned = cleaned.replace(/<svg\b[^>]*>/i, `<svg${nextAttrs}>`);
  }

  // Rewrite hard-coded monochrome strokes (both white and black) to currentColor
  const monoColorPattern = /(?:#000(?:000)?|#111(?:111)?|#222(?:222)?|#333(?:333)?|#fff(?:fff)?|\bblack\b|\bwhite\b)/i;
  cleaned = cleaned.replace(
    new RegExp(`(stroke\\s*[:=]\\s*["']?)${monoColorPattern.source}`, "gi"),
    "$1currentColor",
  );
  // Normalize heavy F1DB stroke-width: 20 down to crisp blueprint weight
  cleaned = cleaned.replace(
    /(stroke-width\s*[:=]\s*["']?)(?:18|19|20|22|24)(?:px)?\b/gi,
    `$1${strokeWidth}`,
  );

  // Inject pathLength="100" onto vector track paths for smooth zero-JS CSS stroke-dashoffset draw-in animations
  cleaned = cleaned.replace(
    /<(path|polyline|polygon)\b(?![^>]*\bpathLength\s*=)/gi,
    '<$1 pathLength="100"',
  );

  return cleaned;
}
