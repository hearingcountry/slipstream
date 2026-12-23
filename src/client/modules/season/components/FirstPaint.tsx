import type { ReactNode } from "react";

// Captured at import time, before React clears the Worker-rendered #root.
const node = document.getElementById("first-paint");
const painted = node && { year: Number(node.dataset.year), html: node.innerHTML };

/** Keeps the Worker-painted champion banner on screen while the app is still loading that season. */
export function FirstPaint({ year, fallback = null }: { year: number; fallback?: ReactNode }) {
  return painted?.year === year ? <div className="space-y-4" dangerouslySetInnerHTML={{ __html: painted.html }} /> : fallback;
}
