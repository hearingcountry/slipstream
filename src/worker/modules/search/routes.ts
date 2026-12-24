import { createRoute } from "@hono/zod-openapi";
import type { SearchHit } from "@shared/types";
import {
  createOpenAPIApp,
  ErrorResponseSchema,
  SearchQuerySchema,
  SearchResponseSchema,
} from "../../schemas/openapi";
import { D1_CACHE_CONTROL } from "../../services/db-queries";

const searchRoute = createRoute({
  method: "get",
  path: "/search",
  tags: ["Search"],
  summary: "Find drivers, constructors and races in every season",
  description:
    "Matches every word against names, driver codes, circuits and years, newest first. Accents are ignored, and a year such as 1988 limits the result to that season.",
  request: { query: SearchQuerySchema },
  responses: {
    200: {
      description: "Matching drivers, constructors and races",
      content: { "application/json": { schema: SearchResponseSchema } },
    },
    400: {
      description: "Invalid query",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const searchRoutes = createOpenAPIApp();

searchRoutes.openapi(searchRoute, async (c) => {
  // IDs are plain ASCII slugs, so "Räikkönen" is matched as "raikkonen".
  const words = c.req.valid("query").q
    .normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ø/g, "o")
    .split(/[^a-z0-9]+/).filter(Boolean).slice(0, 6);
  const year = words.map(Number).find((n) => n >= 1950 && n <= 2100) ?? null;
  const names = words.filter((word) => Number(word) !== year);
  const matches = (text: string, list: string[]) => list.map(() => `${text} LIKE ?`).join(" AND ") || "1 = 1";
  const like = (list: string[]) => list.map((word) => `%${word}%`);

  // The span is looked up per matching name only, through the entrants indexes.
  const people = (table: "drivers" | "constructors", key: "driver_id" | "constructor_id", label: string, text: string) =>
    c.env.DB.prepare(
      `SELECT t.id, ${label} AS label, MIN(e.season_year) AS from_year, MAX(e.season_year) AS to_year
       FROM ${table} t CROSS JOIN season_entrants e ON e.${key} = t.id
       WHERE ${matches(text, names)} ${year ? "AND e.season_year = ?" : ""}
       GROUP BY t.id ORDER BY to_year DESC, label LIMIT 20`,
    ).bind(...like(names), ...(year ? [year] : []));

  const [drivers, constructors, races] = await c.env.DB.batch([
    people("drivers", "driver_id", "t.full_name", "(t.id || ' ' || lower(COALESCE(t.code, '')))"),
    people("constructors", "constructor_id", "t.name", "t.id"),
    c.env.DB.prepare(
      `SELECT r.season_year, r.round, r.short_name, ci.name AS circuit_name
       FROM races r LEFT JOIN circuits ci ON ci.id = r.circuit_id
       WHERE ${matches("(r.season_year || ' ' || r.grand_prix_id || ' ' || r.circuit_id || ' ' || lower(r.short_name))", words)}
       ORDER BY r.season_year DESC, r.round DESC LIMIT 20`,
    ).bind(...like(words)),
  ]);

  const span = (row: Record<string, unknown>) =>
    row.from_year === row.to_year ? String(row.to_year) : `${row.from_year}–${row.to_year}`;
  const hits: SearchHit[] = [
    ...(drivers!.results as Record<string, unknown>[]).map((row) => ({
      type: "Driver" as const,
      label: String(row.label),
      detail: span(row),
      to: `/drivers/${row.id}`,
    })),
    ...(constructors!.results as Record<string, unknown>[]).map((row) => ({
      type: "Constructor" as const,
      label: String(row.label),
      detail: span(row),
      to: `/constructors/${row.id}?year=${row.to_year}`,
    })),
    ...(races!.results as Record<string, unknown>[]).map((row) => ({
      type: "Race" as const,
      label: String(row.short_name),
      detail: [row.season_year, `Round ${row.round}`, row.circuit_name].filter(Boolean).join(" · "),
      to: `/${row.season_year}/race/${row.round}`,
    })),
  ];
  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json({ hits }, 200);
});
