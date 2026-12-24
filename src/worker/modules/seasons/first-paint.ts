import type { Context } from "hono";
import { HERO, heroBackground, seasonHeadline } from "../../../shared/season-headline";
import type { SeasonOverviewResponse } from "../../../shared/types";
import { buildCacheKey, getDefaultCache, safeCacheMatch } from "../../services/tracing-insights";
import { overviewCachePath } from "./routes";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => ENTITIES[ch]!);

// Placeholders mirror AppShell's sidebar, header and <main> so React replaces this without a shift.
function renderFirstPaint(year: number, overview: SeasonOverviewResponse): string {
  const { title, meta, champion, constructor: team } = seasonHeadline(overview);
  if (!champion) return "";
  const span = (cls: string, text: string) => `<span class="${cls}">${escapeHtml(text)}</span>`;
  const { image } = champion;
  const banner = [
    champion.number != null ? span(HERO.number, String(champion.number)) : "",
    image ? `<img src="${escapeHtml(image.src)}" alt="" fetchpriority="high" class="${image.cutout ? HERO.cutout : HERO.photo}">` : "",
    span(HERO.shade, ""),
    span(HERO.label, champion.label),
    `<h2>${span(HERO.first, champion.firstName)} ${span(HERO.last, champion.lastName)}</h2>`,
    `<p class="${HERO.stats}"><span><b class="${HERO.points}">${champion.points}</b> points</span>`,
    ...[champion.wins, champion.teamName, champion.gap].map((text) => (text ? span("", text) : "")),
    "</p>",
  ].join("");
  // Same box and text as the React constructors' banner; only the car image arrives later.
  const teamBanner = team
    ? `<div class="${HERO.teamBanner}" style="background:${escapeHtml(heroBackground(team.color))}">${span(HERO.label, team.label)}<h2 class="${HERO.teamName}">${escapeHtml(team.name)}</h2><div class="min-h-0 flex-1"></div><p class="${HERO.teamStats}"><span><b class="${HERO.points}">${team.points}</b> points</span>${span("", team.wins)}</p></div>`
    : "";
  return `<div class="lg:pl-[var(--sidebar-w,248px)]"><div class="h-14 border-b border-border"></div><div class="mx-auto w-full max-w-[1520px] px-3 py-4 sm:px-5 sm:py-5"><div id="first-paint" data-year="${year}" class="space-y-4"><div class="${HERO.header}"><h1 class="${HERO.title}">${escapeHtml(title)}</h1><p class="${HERO.meta}">${escapeHtml(meta)}</p></div><div class="${team ? HERO.grid : HERO.gridSingle}"><div class="${HERO.banner}" style="background:${escapeHtml(heroBackground(champion.color))}">${banner}</div>${teamBanner}</div></div></div></div>`;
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
