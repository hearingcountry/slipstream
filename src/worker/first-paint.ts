import type { Context } from "hono";
import { seasonHeadline } from "../shared/season-headline";
import type { SeasonOverviewResponse } from "../shared/types";
import { buildCacheKey, getDefaultCache, safeCacheMatch } from "./services/tracing-insights";
import { overviewCachePath } from "./routes/seasons";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => ENTITIES[ch]!);

// Placeholders mirror AppShell's sidebar, header and <main> so React replaces this without a shift.
function renderFirstPaint(year: number, overview: SeasonOverviewResponse): string {
  const { title, meta, summary } = seasonHeadline(overview);
  if (!summary) return "";
  return `<div class="lg:pl-[var(--sidebar-w,248px)]"><div class="h-14 border-b border-border"></div><div class="mx-auto w-full max-w-[1520px] px-3 py-4 sm:px-5 sm:py-5"><div id="first-paint" data-year="${year}"><h1 class="text-3xl font-semibold tracking-tight text-white sm:text-4xl">${escapeHtml(title)}</h1><p class="mt-1.5 text-sm text-muted-foreground">${escapeHtml(meta)}</p><p class="mt-3 max-w-3xl text-base leading-snug text-zinc-200">${escapeHtml(summary)}</p></div></div></div>`;
}

/**
 * Serves index.html with the season headline already in #root. Uses only the edge-cached
 * overview (never D1, so a cold cache costs no extra time); anything else gets the plain asset.
 */
export async function seasonFirstPaint(c: Context<{ Bindings: Env }>): Promise<Response> {
  try {
    const path = new URL(c.req.url).pathname;
    const year = path === "/" ? 2026 : Number(path.slice(1));
    if (c.req.method === "GET" && /^\/(\d{4})?$/.test(path)) {
      const cached = await safeCacheMatch(getDefaultCache(), buildCacheKey(c, overviewCachePath(year)));
      const html = cached ? renderFirstPaint(year, await cached.json()) : "";
      if (html) {
        // No conditional headers: a 304 would have no body to inject into.
        const asset = await c.env.ASSETS.fetch(new Request(c.req.url));
        if (asset.ok) {
          const page = new HTMLRewriter()
            .on("#root", { element: (el) => void el.setInnerContent(html, { html: true }) })
            .transform(asset);
          page.headers.delete("ETag");
          page.headers.delete("Content-Length");
          return page;
        }
      }
    }
  } catch (err: unknown) {
    console.error(JSON.stringify({ level: "error", event: "first_paint_error", message: String(err) }));
  }
  return c.env.ASSETS.fetch(c.req.raw);
}
