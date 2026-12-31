import { createRoute, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { radioClipFilename } from "../../../shared/radio-clip";
import type { TiTeamRadioRaw } from "../../../shared/types";
import {
  createOpenAPIApp,
  ErrorResponseSchema,
  formatZodError,
  SessionLapsBundleResponseSchema,
  SessionParamSchema,
  TelemetryParamSchema,
  TiAssetParamSchema,
  TiCornersRawSchema,
  TiOvertakesRawSchema,
  TiRcmRawSchema,
  TiTeamRadioRawSchema,
  TiTelemetryPayloadSchema,
  YearParamSchema,
} from "../../schemas/openapi";
import {
  buildTiCacheControl,
  fetchSessionLapsBundleCached,
  fetchTiResponseCached,
  resolveTiSeasonContext,
  resolveTiSessionContext,
  validateAndNormalizeAssetPath,
} from "../../services/tracing-insights";

function getDefaultSeason(env: Env): number {
  const parsed = Number.parseInt(env.DEFAULT_SEASON, 10);
  return Number.isFinite(parsed) ? parsed : 2026;
}

function safeDecodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// ============================================================
// OpenAPI Route Definitions (registered into OpenAPI 3.1 spec)
// ============================================================

const getSessionLapsRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races/{round}/{session}/laps",
  tags: ["Telemetry & Sessions"],
  summary: "Get bundled session lap times, drivers, track status & weather",
  description:
    "Edge-cached bundle assembling TracingInsights drivers.json, session_info.json, weather.json, and session_laptimes.json in parallel.",
  request: { params: SessionParamSchema },
  responses: {
    200: {
      description: "Bundled session lap times and metadata",
      content: { "application/json": { schema: SessionLapsBundleResponseSchema } },
    },
    400: {
      description: "Invalid route parameters",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Race, session, or lap times not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    502: {
      description: "Upstream TracingInsights data source unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getSessionOvertakesRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races/{round}/{session}/overtakes",
  tags: ["Telemetry & Sessions"],
  summary: "Get session overtakes feed",
  description:
    "Edge-cached pass-through of TracingInsights overtakes.json for a session. Returns { events: {}, totals: {} } gracefully if the session lacks overtakes data.",
  request: { params: SessionParamSchema },
  responses: {
    200: {
      description: "Session overtakes event timeline and totals",
      content: { "application/json": { schema: TiOvertakesRawSchema } },
    },
    400: {
      description: "Invalid route parameters",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Race or session not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    502: {
      description: "Upstream TracingInsights data source unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getSessionCornersRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races/{round}/{session}/corners",
  tags: ["Telemetry & Sessions"],
  summary: "Get circuit corner coordinates, track map & pit loss geometry",
  description: "Edge-cached pass-through of TracingInsights corners.json for a session.",
  request: { params: SessionParamSchema },
  responses: {
    200: {
      description: "Circuit track X/Y coordinates, corner labels, sectors, and pit loss data",
      content: { "application/json": { schema: TiCornersRawSchema } },
    },
    400: {
      description: "Invalid route parameters",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Race, session, or corners dataset not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    502: {
      description: "Upstream TracingInsights data source unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getSessionRcmRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races/{round}/{session}/rcm",
  tags: ["Telemetry & Sessions"],
  summary: "Get FIA Race Control Messages (RCM)",
  description: "Edge-cached pass-through of TracingInsights rcm.json for a session.",
  request: { params: SessionParamSchema },
  responses: {
    200: {
      description: "Session Race Control Messages (flags, penalties, track limits, SC/VSC)",
      content: { "application/json": { schema: TiRcmRawSchema } },
    },
    400: {
      description: "Invalid route parameters",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Race, session, or RCM dataset not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    502: {
      description: "Upstream TracingInsights data source unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getSessionRadioRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races/{round}/{session}/radio",
  tags: ["Telemetry & Sessions"],
  summary: "Get team radio clip index for a session",
  description:
    "Edge-cached pass-through of TracingInsights team_radio.json. Returns { clips: [] } gracefully if the session lacks radio archives.",
  request: { params: SessionParamSchema },
  responses: {
    200: {
      description: "Team radio clip metadata list",
      content: { "application/json": { schema: TiTeamRadioRawSchema } },
    },
    400: {
      description: "Invalid route parameters",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Race or session not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    502: {
      description: "Upstream TracingInsights data source unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getLapTelemetryRoute = createRoute({
  method: "get",
  path: "/seasons/{year}/races/{round}/{session}/telemetry/{driver}/{lap}",
  tags: ["Telemetry & Sessions"],
  summary: "Get high-frequency single-lap car telemetry trace",
  description:
    "Zero-parse edge-cached streaming proxy for TracingInsights {driver}/{lap}_tel.json (speed, throttle, brake, gear, RPM, DRS, distance, X/Y coordinates).",
  request: { params: TelemetryParamSchema },
  responses: {
    200: {
      description: "High-frequency lap telemetry channels",
      content: { "application/json": { schema: TiTelemetryPayloadSchema } },
    },
    400: {
      description: "Invalid route parameters",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Race, session, or driver lap telemetry not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    502: {
      description: "Upstream TracingInsights data source unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

const getTiAssetRoute = createRoute({
  method: "get",
  path: "/assets/ti/{year}/{assetPath}",
  tags: ["Assets"],
  summary: "Proxy edge-cached TracingInsights media assets (images & radio audio)",
  description:
    "Streams driver headshots, car renders, and team radio MP3 clips from TracingInsights via jsDelivr with raw GitHub fallback and Cloudflare edge caching. Supports multi-segment paths.",
  request: { params: TiAssetParamSchema },
  responses: {
    200: {
      description: "Binary image or audio asset stream",
      content: {
        "application/octet-stream": {
          schema: z.string().openapi({ format: "binary" }),
        },
      },
    },
    400: {
      description: "Invalid year or unsafe asset path",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    404: {
      description: "Season or asset not found",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    502: {
      description: "Upstream asset CDN unavailable",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

// ============================================================
// Streaming Pass-Through Helpers
// ============================================================

async function handleSessionJsonProxy(
  c: Context<{ Bindings: Env }>,
  fileName: string,
  label: string,
  emptyOn404?: Record<string, unknown>,
): Promise<Response> {
  const parsed = SessionParamSchema.safeParse({
    year: c.req.param("year"),
    round: c.req.param("round"),
    session: safeDecodeParam(c.req.param("session") ?? ""),
  });

  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const { year, round, session } = parsed.data;
  const resolved = await resolveTiSessionContext(
    c.env.DB,
    year,
    round,
    session,
    getDefaultSeason(c.env),
  );

  if (!resolved.ok) {
    return c.json({ error: resolved.error }, 404);
  }

  const result = await fetchTiResponseCached({
    c,
    repoCtx: resolved.context,
    pathSegments: [resolved.context.eventName, resolved.context.session, fileName],
    contentType: "application/json; charset=utf-8",
    isAsset: false,
  });

  if (result.ok) {
    return result.response;
  }

  if (result.status === 404) {
    if (emptyOn404) {
      c.header("Cache-Control", buildTiCacheControl(resolved.context.isCompletedSeason, false));
      return c.json(emptyOn404, 200);
    }
    return c.json(
      {
        error: `${label} not found for ${year} Round ${round} (${resolved.context.session})`,
      },
      404,
    );
  }

  return c.json(
    {
      error: `Upstream TracingInsights unavailable for ${label} (status ${result.status})`,
    },
    502,
  );
}

// ============================================================
// Router Registration
// ============================================================

export const telemetryRoutes = createOpenAPIApp();

// Register all telemetry & asset schemas into OpenAPI 3.1 registry
telemetryRoutes.openAPIRegistry.registerPath(getSessionLapsRoute);
telemetryRoutes.openAPIRegistry.registerPath(getSessionOvertakesRoute);
telemetryRoutes.openAPIRegistry.registerPath(getSessionCornersRoute);
telemetryRoutes.openAPIRegistry.registerPath(getSessionRcmRoute);
telemetryRoutes.openAPIRegistry.registerPath(getSessionRadioRoute);
telemetryRoutes.openAPIRegistry.registerPath(getLapTelemetryRoute);
telemetryRoutes.openAPIRegistry.registerPath(getTiAssetRoute);

// 1. Session Laps Bundle (parallel fetch + edge-cached assembled response)
telemetryRoutes.get("/seasons/:year/races/:round/:session/laps", async (c) => {
  const parsed = SessionParamSchema.safeParse({
    year: c.req.param("year"),
    round: c.req.param("round"),
    session: safeDecodeParam(c.req.param("session") ?? ""),
  });

  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const { year, round, session } = parsed.data;
  const resolved = await resolveTiSessionContext(
    c.env.DB,
    year,
    round,
    session,
    getDefaultSeason(c.env),
  );

  if (!resolved.ok) {
    return c.json({ error: resolved.error }, 404);
  }

  const bundleRes = await fetchSessionLapsBundleCached(c, resolved.context);
  if (!bundleRes.ok) {
    const status = bundleRes.status === 404 ? 404 : 502;
    return c.json({ error: bundleRes.error }, status);
  }

  return bundleRes.response;
});

// 2. Overtakes (graceful { events: {}, totals: {} } fallback when upstream returns 404)
telemetryRoutes.get("/seasons/:year/races/:round/:session/overtakes", (c) =>
  handleSessionJsonProxy(c, "overtakes.json", "Overtakes dataset", {
    events: {},
    totals: {},
  }),
);

// 3. Corners & Track Geometry
telemetryRoutes.get("/seasons/:year/races/:round/:session/corners", (c) =>
  handleSessionJsonProxy(c, "corners.json", "Corners geometry"),
);

// 4. Race Control Messages
telemetryRoutes.get("/seasons/:year/races/:round/:session/rcm", (c) =>
  handleSessionJsonProxy(c, "rcm.json", "Race Control Messages"),
);

// 5. Team Radio (graceful { clips: [] } fallback when upstream returns 404)
telemetryRoutes.get("/seasons/:year/races/:round/:session/radio", async (c) => {
  const response = await handleSessionJsonProxy(c, "team_radio.json", "Team radio archive", { clips: [] });
  if (!response.ok || !response.body) return response;

  try {
    const payload = await response.clone().json<TiTeamRadioRaw | NonNullable<TiTeamRadioRaw["clips"]>>();
    const radio: TiTeamRadioRaw = Array.isArray(payload) ? { clips: payload } : payload;
    const filenames = new Set<string>();
    for (const value of [...(radio.file ?? []), ...(radio.url ?? [])]) {
      const filename = radioClipFilename(value);
      if (filename) filenames.add(filename);
    }
    for (const clip of radio.clips ?? []) {
      const filename = radioClipFilename(clip.file ?? clip.File ?? clip.filename ?? clip.path ?? clip.Path ?? clip.url ?? clip.recording_url);
      if (filename) filenames.add(filename);
    }
    if (filenames.size === 0) return response;

    const keys = [...filenames];
    const statements = [];
    for (let offset = 0; offset < keys.length; offset += 80) {
      const batch = keys.slice(offset, offset + 80);
      statements.push(c.env.DB.prepare(
        `SELECT clip_file, transcript, source FROM radio_transcripts
         WHERE season_year = ? AND clip_file IN (${batch.map(() => "?").join(", ")})`,
      ).bind(Number(c.req.param("year")), ...batch));
    }
    const results = await c.env.DB.batch<{ clip_file: string; transcript: string; source: string }>(statements);
    const rows = results.flatMap((result) => result.results);
    const transcripts = Object.fromEntries(rows.map(({ clip_file, transcript }) => [clip_file, transcript]));
    const transcriptSources = [...new Set(rows.map((row) => row.source))].sort();
    void response.body.cancel().catch(() => {});
    const headers = new Headers(response.headers);
    headers.delete("Content-Length");
    headers.set("Cache-Control", "public, max-age=300");
    return new Response(JSON.stringify({ ...radio, transcripts, transcriptSources }), { headers });
  } catch (error) {
    // Preserve radio playback if the optional transcript index or upstream JSON fails.
    console.warn("[radio] Transcript lookup unavailable", error);
    return response;
  }
});

// 6. Single-Lap High-Frequency Telemetry (zero-parse pass-through stream)
telemetryRoutes.get("/seasons/:year/races/:round/:session/telemetry/:driver/:lap", async (c) => {
  const parsed = TelemetryParamSchema.safeParse({
    year: c.req.param("year"),
    round: c.req.param("round"),
    session: safeDecodeParam(c.req.param("session") ?? ""),
    driver: c.req.param("driver"),
    lap: c.req.param("lap"),
  });

  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const { year, round, session, lap } = parsed.data;
  const driverCode = parsed.data.driver.toUpperCase();

  const resolved = await resolveTiSessionContext(
    c.env.DB,
    year,
    round,
    session,
    getDefaultSeason(c.env),
  );

  if (!resolved.ok) {
    return c.json({ error: resolved.error }, 404);
  }

  const result = await fetchTiResponseCached({
    c,
    repoCtx: resolved.context,
    pathSegments: [
      resolved.context.eventName,
      resolved.context.session,
      driverCode,
      `${lap}_tel.json`,
    ],
    contentType: "application/json; charset=utf-8",
    isAsset: false,
  });

  if (result.ok) {
    return result.response;
  }

  if (result.status === 404) {
    return c.json(
      {
        error: `Telemetry not found for ${driverCode} lap ${lap} (${year} Round ${round} ${resolved.context.session})`,
      },
      404,
    );
  }

  return c.json(
    {
      error: `Upstream TracingInsights telemetry unavailable (status ${result.status})`,
    },
    502,
  );
});

// 7. Media Asset Proxy (images & team radio audio)
telemetryRoutes.get("/assets/ti/:year/*", async (c) => {
  const rawYear = c.req.param("year") ?? "";
  const parsedYear = YearParamSchema.safeParse({ year: rawYear });
  if (!parsedYear.success) {
    return c.json({ error: formatZodError(parsedYear.error) }, 400);
  }

  const pathname = new URL(c.req.url).pathname;
  const marker = `/assets/ti/${rawYear}/`;
  const markerIdx = pathname.indexOf(marker);
  const rawSuffix = markerIdx >= 0 ? pathname.slice(markerIdx + marker.length) : "";

  const segments = validateAndNormalizeAssetPath(rawSuffix);
  if (!segments) {
    return c.json({ error: "Invalid or unsafe TracingInsights asset path" }, 400);
  }

  const seasonCtx = await resolveTiSeasonContext(
    c.env.DB,
    parsedYear.data.year,
    getDefaultSeason(c.env),
  );
  if (!seasonCtx) {
    return c.json({ error: `Season ${parsedYear.data.year} not found` }, 404);
  }

  const requestedWidth = Number(c.req.query("w"));
  const WIDTH_BUCKETS = [64, 96, 160, 320, 640, 1280] as const;
  const widthBucket =
    Number.isInteger(requestedWidth) && requestedWidth >= 16 && requestedWidth <= 1280
      ? (WIDTH_BUCKETS.find((b) => b >= requestedWidth) ?? 1280)
      : null;

  const cache = (caches as unknown as { default: Cache }).default;
  const resizedCacheKey =
    widthBucket && c.env.IMAGES
      ? new Request(new URL(`/__img_cache/${seasonCtx.year}/${segments.join("/")}?w=${widthBucket}`, c.req.url).toString())
      : null;

  if (resizedCacheKey && c.req.method === "GET") {
    const hit = await cache.match(resizedCacheKey);
    if (hit) return hit;
  }

  const result = await fetchTiResponseCached({
    c,
    repoCtx: seasonCtx,
    pathSegments: segments,
    isAsset: true,
  });

  if (result.ok) {
    // Optional on-the-fly downscale: ?w=96 returns a small WebP instead of a
    // multi-hundred-kilobyte original. Any failure serves the original.
    const isImage = (result.response.headers.get("content-type") ?? "").startsWith("image/");
    if (isImage && widthBucket && resizedCacheKey && c.env.IMAGES && result.response.body) {
      try {
        const out = await c.env.IMAGES.input(result.response.clone().body as ReadableStream)
          .transform({ width: widthBucket })
          .output({ format: "image/webp", quality: 80 });
        const resized = new Response(out.image(), {
          headers: {
            "content-type": "image/webp",
            "cache-control": "public, max-age=86400, s-maxage=604800",
          },
        });
        c.executionCtx.waitUntil(cache.put(resizedCacheKey, resized.clone()));
        return resized;
      } catch {
        return result.response;
      }
    }
    return result.response;
  }

  if (result.status === 404) {
    return c.json({ error: `Asset not found: ${segments.join("/")}` }, 404);
  }

  return c.json({ error: `Upstream asset source unavailable (status ${result.status})` }, 502);
});
