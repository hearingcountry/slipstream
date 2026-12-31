import type { Context } from "hono";
import { HERO, seasonHeadline } from "../../../shared/season-headline";
import type { SeasonOverviewResponse } from "../../../shared/types";
import { buildCacheKey, getDefaultCache, safeCacheMatch } from "../../services/tracing-insights";
import { overviewCachePath } from "./routes";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => ENTITIES[ch]!);

/**
 * The first paint is static HTML: it cannot read the reader's spoiler-free preference (P06), so it carries no result.
 * Title and meta stay; both banners are empty boxes of the same size, and React fills them once it has read the preference.
 * Placeholders mirror AppShell's sidebar, header and <main> so React replaces this without a shift.
 */
export function renderFirstPaint(year: number, overview: SeasonOverviewResponse): string {
  const { title, meta, champion, constructor: team } = seasonHeadline(overview, undefined, true);
  if (!champion) return "";
  const box = (cls: string) => `<div class="${cls} border border-border bg-card"></div>`;
  return `<div class="lg:pl-[var(--sidebar-w,248px)]"><div class="h-14 border-b border-border"></div><div class="mx-auto w-full max-w-[1520px] px-3 py-4 sm:px-5 sm:py-5"><div id="first-paint" data-year="${year}" class="space-y-4"><div class="${HERO.header}"><h1 class="${HERO.title}">${escapeHtml(title)}</h1><p class="${HERO.meta}">${escapeHtml(meta)}</p></div><div class="${team ? HERO.grid : HERO.gridSingle}">${box(HERO.banner)}${team ? box(HERO.teamBanner) : ""}</div></div></div></div>`;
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
      const overview = cached ? ((await cached.json()) as SeasonOverviewResponse) : null;
      const html = overview ? renderFirstPaint(year, overview) : "";
      if (html && overview) {
        const { title, meta } = seasonHeadline(overview, undefined, true);
        const ogTitle = `${title} — Slipstream`;
        // No conditional headers: a 304 would have no body to inject into.
        const asset = await c.env.ASSETS.fetch(new Request(c.req.url));
        if (asset.ok) {
          const page = new HTMLRewriter()
            .on("title", { element: (el) => void el.setInnerContent(escapeHtml(ogTitle)) })
            .on('meta[property="og:title"], meta[name="twitter:title"]', {
              element: (el) => void el.setAttribute("content", ogTitle),
            })
            .on('meta[property="og:description"], meta[name="twitter:description"]', {
              element: (el) => void el.setAttribute("content", meta),
            })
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
