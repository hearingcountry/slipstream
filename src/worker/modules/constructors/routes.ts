import { createRoute } from "@hono/zod-openapi";
import type { ConstructorHistory } from "@shared/types";
import {
  ConstructorHistoryResponseSchema,
  ConstructorIdParamSchema,
  createOpenAPIApp,
  ErrorResponseSchema,
} from "../../schemas/openapi";
import { D1_CACHE_CONTROL } from "../../services/db-queries";

const getConstructorHistoryRoute = createRoute({
  method: "get",
  path: "/constructors/{constructorId}/history",
  tags: ["Constructors"],
  summary: "All-time totals, former names and season positions of a constructor",
  description:
    "Returns the F1DB career totals for the constructor under its current name, the names the team raced under before, and its championship position in every season of that lineage.",
  request: { params: ConstructorIdParamSchema },
  responses: {
    200: {
      description: "Constructor history",
      content: { "application/json": { schema: ConstructorHistoryResponseSchema } },
    },
    400: {
      description: "Invalid constructor ID",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Constructor not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const constructorsRoutes = createOpenAPIApp();

constructorsRoutes.openapi(getConstructorHistoryRoute, async (c) => {
  const { constructorId } = c.req.valid("param");
  const row = await c.env.DB.prepare("SELECT country_id, history_json FROM constructors WHERE id = ?")
    .bind(constructorId)
    .first<{ country_id: string | null; history_json: string | null }>();
  if (!row) return c.json({ error: `Constructor '${constructorId}' not found` }, 404);

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json(
    {
      constructorId,
      countryId: row.country_id,
      history: row.history_json ? (JSON.parse(row.history_json) as ConstructorHistory) : null,
    },
    200,
  );
});
