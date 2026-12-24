import { createRoute } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { seasonFirstPaint } from "./modules/seasons/first-paint";
import { atlasRoutes } from "./modules/atlas/routes";
import { compareRoutes } from "./modules/compare/routes";
import { constructorsRoutes } from "./modules/constructors/routes";
import { racesRoutes } from "./modules/races/routes";
import { radioRoutes } from "./modules/radio/routes";
import { searchRoutes } from "./modules/search/routes";
import { seasonsRoutes } from "./modules/seasons/routes";
import { telemetryRoutes } from "./modules/telemetry/routes";
import { createOpenAPIApp, HealthResponseSchema } from "./schemas/openapi";

const app = createOpenAPIApp();

// Structured JSON request logging on /api/*
app.use("/api/*", async (c, next) => {
  const startedAt = Date.now();
  await next();
  const durationMs = Date.now() - startedAt;
  const pathname = new URL(c.req.url).pathname;
  console.log(
    JSON.stringify({
      level: "info",
      event: "api_request",
      method: c.req.method,
      path: pathname,
      status: c.res.status,
      durationMs,
      cache: c.res.headers.get("X-Cache") ?? undefined,
      upstream: c.res.headers.get("X-Upstream-Source") ?? undefined,
    }),
  );
});

// run_worker_first also sends "/" and season pages here (see wrangler.jsonc).
app.get("/", seasonFirstPaint);
app.get("/:year{[0-9]{4}}", seasonFirstPaint);

// Health Endpoint
const healthRoute = createRoute({
  method: "get",
  path: "/api/health",
  tags: ["System"],
  summary: "API health check",
  description: "Returns service health status and the configured default championship season.",
  responses: {
    200: {
      description: "Service is healthy",
      content: { "application/json": { schema: HealthResponseSchema } },
    },
  },
});

app.openapi(healthRoute, (c) => {
  const parsed = Number.parseInt(c.env.DEFAULT_SEASON, 10);
  const defaultSeason = Number.isFinite(parsed) ? parsed : 2026;
  c.header("Cache-Control", "no-store");
  return c.json(
    {
      ok: true as const,
      service: "slipstream" as const,
      defaultSeason,
    },
    200,
  );
});

// Mount /api/v1 domain routers
app.route("/api/v1", seasonsRoutes);
app.route("/api/v1", racesRoutes);
app.route("/api/v1", telemetryRoutes);
app.route("/api/v1", compareRoutes);
app.route("/api/v1", atlasRoutes);
app.route("/api/v1", constructorsRoutes);
app.route("/api/v1", radioRoutes);
app.route("/api/v1", searchRoutes);

// Clean JSON 404 handler for unknown API routes
app.notFound((c) => {
  const pathname = new URL(c.req.url).pathname;
  return c.json({ error: `Route not found: ${c.req.method} ${pathname}` }, 404);
});

// Global error handler with structured JSON logging
app.onError((err, c) => {
  const status = err instanceof HTTPException ? err.status : 500;
  const pathname = new URL(c.req.url).pathname;
  console.error(
    JSON.stringify({
      level: "error",
      event: "api_error",
      method: c.req.method,
      path: pathname,
      status,
      message: err.message,
      stack: err.stack,
    }),
  );
  const errorMessage = status >= 500 ? "Internal server error" : err.message;
  return c.json({ error: errorMessage }, status);
});

export default app;
