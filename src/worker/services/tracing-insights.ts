import type { Context } from "hono";
import type {
  SessionLapsBundleResponse,
  TiDriverEntry,
  TiSessionInfo,
  TiSessionLaptimesRaw,
  TiWeather,
} from "@shared/types";
import { parseTiSessions } from "./db-queries";

export const TI_COMPLETED_CACHE_CONTROL = "public, max-age=86400, s-maxage=604800";
export const TI_ACTIVE_CACHE_CONTROL = "public, max-age=1800, s-maxage=43200";
export const TI_ASSET_CACHE_CONTROL = "public, max-age=86400, s-maxage=604800";

const SESSION_ALIASES: Record<string, readonly string[]> = {
  fp1: ["Practice 1"],
  fp2: ["Practice 2"],
  fp3: ["Practice 3"],
  sq: ["Sprint Qualifying", "Sprint Shootout"],
  "sprint qualifying": ["Sprint Qualifying", "Sprint Shootout"],
  "sprint shootout": ["Sprint Shootout", "Sprint Qualifying"],
  spr: ["Sprint"],
  quali: ["Qualifying"],
  q: ["Qualifying"],
  r: ["Race"],
};

const CONTEXT_MEMO_TTL_MS = 5 * 60 * 1000;
const CONTEXT_MEMO_MAX_ENTRIES = 500;

interface MemoEntry<T> {
  value: T;
  expiresAt: number;
}

interface RaceTiMeta {
  year: number;
  tiRepo: string;
  tiReleaseTag: string;
  isCompletedSeason: boolean;
  round: number;
  eventName: string;
  availableSessions: string[];
}

const seasonContextMemo = new Map<string, MemoEntry<TiRepoContext>>();
const raceTiMetaMemo = new Map<string, MemoEntry<RaceTiMeta>>();

function getMemo<T>(map: Map<string, MemoEntry<T>>, key: string, now: number): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setMemo<T>(map: Map<string, MemoEntry<T>>, key: string, value: T, now: number): void {
  if (map.size >= CONTEXT_MEMO_MAX_ENTRIES) {
    for (const [k, v] of map) {
      if (v.expiresAt <= now) map.delete(k);
    }
    if (map.size >= CONTEXT_MEMO_MAX_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey !== undefined) map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: now + CONTEXT_MEMO_TTL_MS });
}

const ASSET_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  gif: "image/gif",
  avif: "image/avif",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  json: "application/json; charset=utf-8",
};

export interface TiRepoContext {
  year: number;
  tiRepo: string;
  tiReleaseTag: string;
  isCompletedSeason: boolean;
}

export interface ResolvedTiSessionContext extends TiRepoContext {
  round: number;
  eventName: string;
  session: string;
}

interface SeasonTiDbRow {
  year: number;
  ti_repo: string;
  ti_release_tag: string;
  champion_driver_id: string | null;
}

interface RaceSessionTiDbRow extends SeasonTiDbRow {
  round: number;
  ti_event_name: string | null;
  ti_sessions_json: string;
}

export function safeWaitUntil(c: Context<{ Bindings: Env }>, promise: Promise<unknown>): void {
  const guarded = promise.catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "cache_wait_until_error",
        message: err instanceof Error ? err.message : String(err),
      }),
    );
  });
  try {
    c.executionCtx.waitUntil(guarded);
  } catch {
    // ExecutionContext unavailable outside Workers runtime; guarded handles any rejection
  }
}

export function getDefaultCache(): Cache | null {
  try {
    if (typeof caches !== "undefined" && caches.default) {
      return caches.default;
    }
  } catch {
    // Cache API unavailable outside Workers runtime
  }
  return null;
}

export function buildCacheKey(c: Context<{ Bindings: Env }>, cachePath: string): Request {
  const origin = new URL(c.req.url).origin;
  const normalizedPath = cachePath.startsWith("/") ? cachePath : `/${cachePath}`;
  return new Request(`${origin}${normalizedPath}`, { method: "GET" });
}

export async function safeCacheMatch(
  cache: Cache | null,
  cacheKey: Request,
): Promise<Response | undefined> {
  if (!cache) return undefined;
  try {
    return await cache.match(cacheKey);
  } catch (err: unknown) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "edge_cache_match_error",
        url: cacheKey.url,
        message: err instanceof Error ? err.message : String(err),
      }),
    );
    return undefined;
  }
}

export function safeCachePut(
  c: Context<{ Bindings: Env }>,
  cache: Cache | null,
  cacheKey: Request,
  response: Response,
): void {
  if (!cache) return;
  const putPromise = cache.put(cacheKey, response).catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "edge_cache_put_error",
        url: cacheKey.url,
        message: err instanceof Error ? err.message : String(err),
      }),
    );
  });
  safeWaitUntil(c, putPromise);
}

export function buildTiCacheControl(isCompletedSeason: boolean, isAsset = false): string {
  if (isAsset) return TI_ASSET_CACHE_CONTROL;
  return isCompletedSeason ? TI_COMPLETED_CACHE_CONTROL : TI_ACTIVE_CACHE_CONTROL;
}

export function encodePathSegments(segments: readonly string[]): string {
  return segments
    .flatMap((seg) => seg.split("/"))
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

function encodeReleaseTag(tag: string): string {
  return tag
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export function buildJsDelivrUrl(
  tiRepo: string,
  tiReleaseTag: string,
  encodedRelativePath: string,
): string {
  return `https://cdn.jsdelivr.net/gh/${tiRepo}@${encodeReleaseTag(tiReleaseTag)}/${encodedRelativePath}`;
}

export function buildRawGitHubUrl(tiRepo: string, encodedRelativePath: string): string {
  return `https://raw.githubusercontent.com/${tiRepo}/main/${encodedRelativePath}`;
}

export function inferAssetContentType(
  filePath: string,
  upstreamContentType: string | null,
): string {
  const cleanPath = filePath.split("?")[0] ?? filePath;
  const dotIdx = cleanPath.lastIndexOf(".");
  if (dotIdx >= 0 && dotIdx < cleanPath.length - 1) {
    const ext = cleanPath.slice(dotIdx + 1).toLowerCase();
    const mapped = ASSET_MIME_BY_EXT[ext];
    if (mapped) return mapped;
  }
  if (
    upstreamContentType &&
    upstreamContentType !== "application/octet-stream" &&
    !upstreamContentType.startsWith("text/plain")
  ) {
    return upstreamContentType;
  }
  return upstreamContentType || "application/octet-stream";
}

export function validateAndNormalizeAssetPath(rawPath: string): string[] | null {
  if (!rawPath || rawPath.includes("\\") || rawPath.includes("\0")) {
    return null;
  }
  // Support OpenAPI / Scalar `{assetPath}` template requests where `/` is percent-encoded as `%2F`
  const normalizedSlashes = rawPath.replace(/%2f/gi, "/");
  const trimmed = normalizedSlashes.replace(/^\/+/, "");
  if (!trimmed || trimmed.includes("\\") || trimmed.includes("\0")) {
    return null;
  }
  const rawSegments = trimmed.split("/");
  const decodedSegments: string[] = [];
  for (const segment of rawSegments) {
    if (!segment) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (
      !decoded ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      decoded.includes("\0")
    ) {
      return null;
    }
    decodedSegments.push(decoded);
  }
  return decodedSegments.length > 0 ? decodedSegments : null;
}

export async function resolveTiSeasonContext(
  db: D1Database,
  year: number,
  defaultSeason: number,
): Promise<TiRepoContext | null> {
  const now = Date.now();
  const memoKey = `${year}:${defaultSeason}`;
  const memoized = getMemo(seasonContextMemo, memoKey, now);
  if (memoized) {
    return memoized;
  }

  const row = await db
    .prepare(
      `SELECT year, ti_repo, ti_release_tag, champion_driver_id
       FROM seasons
       WHERE year = ?`,
    )
    .bind(year)
    .first<SeasonTiDbRow>();

  // Seasons before 2018 have no upstream repository.
  if (!row?.ti_repo) return null;

  const ctx: TiRepoContext = {
    year: row.year,
    tiRepo: row.ti_repo,
    tiReleaseTag: row.ti_release_tag,
    isCompletedSeason: row.champion_driver_id !== null || row.year < defaultSeason,
  };

  setMemo(seasonContextMemo, memoKey, ctx, now);
  return ctx;
}

export function matchTiSessionName(requested: string, available: readonly string[]): string | null {
  const trimmed = requested.trim();
  if (!trimmed || available.length === 0) return null;

  const exact = available.find((s) => s === trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const ci = available.find((s) => s.toLowerCase() === lower);
  if (ci) return ci;

  const aliasCandidates = SESSION_ALIASES[lower];
  if (aliasCandidates) {
    for (const candidate of aliasCandidates) {
      const aliasMatch = available.find((s) => s.toLowerCase() === candidate.toLowerCase());
      if (aliasMatch) return aliasMatch;
    }
  }

  return null;
}

export async function resolveTiSessionContext(
  db: D1Database,
  year: number,
  round: number,
  requestedSession: string,
  defaultSeason: number,
): Promise<
  | { ok: true; context: ResolvedTiSessionContext }
  | { ok: false; error: string }
> {
  const now = Date.now();
  const memoKey = `${year}:${round}:${defaultSeason}`;
  let raceMeta = getMemo(raceTiMetaMemo, memoKey, now);

  if (!raceMeta) {
    const row = await db
      .prepare(
        `SELECT
           s.year,
           s.ti_repo,
           s.ti_release_tag,
           s.champion_driver_id,
           r.round,
           r.ti_event_name,
           r.ti_sessions_json
         FROM seasons s
         INNER JOIN races r ON r.season_year = s.year
         WHERE s.year = ? AND r.round = ?`,
      )
      .bind(year, round)
      .first<RaceSessionTiDbRow>();

    if (!row) {
      return { ok: false, error: `Race not found for season ${year} round ${round}` };
    }

    if (!row.ti_event_name) {
      return {
        ok: false,
        error: `Telemetry data is not mapped for season ${year} round ${round}`,
      };
    }

    const isCompletedSeason = row.champion_driver_id !== null || row.year < defaultSeason;
    const availableSessions = parseTiSessions(row.ti_sessions_json);
    raceMeta = {
      year: row.year,
      tiRepo: row.ti_repo,
      tiReleaseTag: row.ti_release_tag,
      isCompletedSeason,
      round: row.round,
      eventName: row.ti_event_name,
      availableSessions,
    };

    if (availableSessions.length > 0) {
      setMemo(raceTiMetaMemo, memoKey, raceMeta, now);
    }
    setMemo(
      seasonContextMemo,
      `${year}:${defaultSeason}`,
      {
        year: raceMeta.year,
        tiRepo: raceMeta.tiRepo,
        tiReleaseTag: raceMeta.tiReleaseTag,
        isCompletedSeason: raceMeta.isCompletedSeason,
      },
      now,
    );
  }

  let resolvedSession = matchTiSessionName(requestedSession, raceMeta.availableSessions);
  if (!resolvedSession && raceMeta.year === 2021) {
    const lowerReq = requestedSession.trim().toLowerCase();
    if (lowerReq === "sprint" || lowerReq === "spr") {
      resolvedSession = matchTiSessionName("Sprint Qualifying", raceMeta.availableSessions);
    }
  }
  if (!resolvedSession) {
    return {
      ok: false,
      error: `Session '${requestedSession}' is not available for season ${year} round ${round}`,
    };
  }

  // In 2021, TracingInsights stores Sprint sessions under the "Sprint Qualifying" folder
  const upstreamSession =
    raceMeta.year === 2021 && resolvedSession === "Sprint"
      ? "Sprint Qualifying"
      : resolvedSession;

  return {
    ok: true,
    context: {
      year: raceMeta.year,
      tiRepo: raceMeta.tiRepo,
      tiReleaseTag: raceMeta.tiReleaseTag,
      isCompletedSeason: raceMeta.isCompletedSeason,
      round: raceMeta.round,
      eventName: raceMeta.eventName,
      session: upstreamSession,
    },
  };
}

async function fetchFromTiUpstream(
  repoCtx: TiRepoContext,
  encodedRelativePath: string,
): Promise<
  | { ok: true; response: Response; source: "jsdelivr" | "github-raw" }
  | { ok: false; status: number }
> {
  const primaryUrl = buildJsDelivrUrl(repoCtx.tiRepo, repoCtx.tiReleaseTag, encodedRelativePath);
  try {
    const primaryRes = await fetch(primaryUrl, {
      headers: { "User-Agent": "Slipstream-Worker/1.0" },
      signal: AbortSignal.timeout(8000),
    });

    if (primaryRes.status === 200) {
      return { ok: true, response: primaryRes, source: "jsdelivr" };
    }

    // Explicitly cancel unused body before falling back to raw GitHub
    await primaryRes.body?.cancel().catch(() => {});
  } catch {
    // Network error / timeout on jsDelivr — fall through to raw GitHub
  }

  const fallbackUrl = buildRawGitHubUrl(repoCtx.tiRepo, encodedRelativePath);
  try {
    const fallbackRes = await fetch(fallbackUrl, {
      headers: { "User-Agent": "Slipstream-Worker/1.0" },
      signal: AbortSignal.timeout(8000),
    });

    if (fallbackRes.status === 200) {
      return { ok: true, response: fallbackRes, source: "github-raw" };
    }

    const status = fallbackRes.status;
    await fallbackRes.body?.cancel().catch(() => {});
    return { ok: false, status };
  } catch {
    return { ok: false, status: 502 };
  }
}

export interface FetchTiResponseOptions {
  c: Context<{ Bindings: Env }>;
  repoCtx: TiRepoContext;
  pathSegments: readonly string[];
  contentType?: string;
  isAsset?: boolean;
}

export type FetchTiResponseResult =
  | { ok: true; response: Response; cacheHit: boolean }
  | { ok: false; status: number };

export async function finalizeMethodResponse(
  c: Context<{ Bindings: Env }>,
  res: Response,
): Promise<Response> {
  if (c.req.method === "HEAD") {
    await res.body?.cancel().catch(() => {});
    return new Response(null, { status: res.status, headers: res.headers });
  }
  return res;
}

async function fetchTiResponseCachedRaw(
  options: FetchTiResponseOptions,
): Promise<FetchTiResponseResult> {
  const { c, repoCtx, pathSegments, contentType, isAsset = false } = options;
  const encodedPath = encodePathSegments(pathSegments);
  const cacheControl = buildTiCacheControl(repoCtx.isCompletedSeason, isAsset);
  const cache = getDefaultCache();
  const cacheKey = buildCacheKey(
    c,
    `/__ti_cache/ti/${repoCtx.year}/${encodeReleaseTag(repoCtx.tiReleaseTag)}/${encodedPath}`,
  );

  const cached = await safeCacheMatch(cache, cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Cache", "HIT");
    return {
      ok: true,
      response: new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers,
      }),
      cacheHit: true,
    };
  }

  const upstreamRes = await fetchFromTiUpstream(repoCtx, encodedPath);
  if (!upstreamRes.ok) {
    return { ok: false, status: upstreamRes.status };
  }

  const { response: upstream, source } = upstreamRes;

  const headers = new Headers();
  const resolvedContentType =
    contentType ??
    inferAssetContentType(
      pathSegments[pathSegments.length - 1] ?? "",
      upstream.headers.get("Content-Type"),
    );
  headers.set("Content-Type", resolvedContentType);
  headers.set("Cache-Control", cacheControl);
  headers.set("X-Upstream-Source", source);
  headers.set("X-Cache", "MISS");
  // Preserve upstream Content-Length only on uncompressed assets (e.g. MP3 radio clips so
  // Safari/iOS <audio> displays duration & supports seeking). Workers fetch() auto-decompresses
  // gzip/br bodies, so NEVER copy Content-Length when Content-Encoding is present.
  if (isAsset && !upstream.headers.get("Content-Encoding")) {
    const contentLength = upstream.headers.get("Content-Length")?.trim();
    if (contentLength && /^\d+$/.test(contentLength)) {
      headers.set("Content-Length", contentLength);
    }
  }

  const outResponse = new Response(upstream.body, {
    status: 200,
    headers,
  });

  if (cache) {
    safeCachePut(c, cache, cacheKey, outResponse.clone());
  }

  return { ok: true, response: outResponse, cacheHit: false };
}

export async function fetchTiResponseCached(
  options: FetchTiResponseOptions,
): Promise<FetchTiResponseResult> {
  const result = await fetchTiResponseCachedRaw(options);
  if (!result.ok) {
    return result;
  }
  return {
    ...result,
    response: await finalizeMethodResponse(options.c, result.response),
  };
}

export async function fetchTiJsonCached<T>(
  options: Omit<FetchTiResponseOptions, "contentType" | "isAsset">,
): Promise<{ ok: true; data: T; cacheHit: boolean } | { ok: false; status: number }> {
  const result = await fetchTiResponseCachedRaw({
    ...options,
    contentType: "application/json; charset=utf-8",
    isAsset: false,
  });

  if (!result.ok) {
    return result;
  }

  try {
    const data = (await result.response.json()) as T;
    return { ok: true, data, cacheHit: result.cacheHit };
  } catch {
    return { ok: false, status: 502 };
  }
}

function normalizeDriversPayload(raw: unknown): TiDriverEntry[] {
  if (Array.isArray(raw)) {
    return raw as TiDriverEntry[];
  }
  if (raw && typeof raw === "object" && "drivers" in raw) {
    const nested = (raw as { drivers?: unknown }).drivers;
    if (Array.isArray(nested)) {
      return nested as TiDriverEntry[];
    }
  }
  return [];
}

export async function fetchSessionLapsBundleCached(
  c: Context<{ Bindings: Env }>,
  sessionCtx: ResolvedTiSessionContext,
): Promise<
  | { ok: true; response: Response; cacheHit: boolean }
  | { ok: false; status: number; error: string }
> {
  const cacheControl = buildTiCacheControl(sessionCtx.isCompletedSeason, false);
  const cache = getDefaultCache();
  const bundleKey = buildCacheKey(
    c,
    `/__ti_cache/ti-bundle/${sessionCtx.year}/${encodeReleaseTag(sessionCtx.tiReleaseTag)}/${sessionCtx.round}/${encodeURIComponent(sessionCtx.session)}/laps`,
  );

  const cached = await safeCacheMatch(cache, bundleKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Cache", "HIT");
    const hitResponse = new Response(cached.body, {
      status: cached.status,
      statusText: cached.statusText,
      headers,
    });
    return {
      ok: true,
      response: await finalizeMethodResponse(c, hitResponse),
      cacheHit: true,
    };
  }

  const baseSegments = [sessionCtx.eventName, sessionCtx.session] as const;

  const [driversRes, sessionInfoRes, weatherRes, lapsRes] = await Promise.all([
    fetchTiJsonCached<unknown>({
      c,
      repoCtx: sessionCtx,
      pathSegments: [...baseSegments, "drivers.json"],
    }),
    fetchTiJsonCached<TiSessionInfo>({
      c,
      repoCtx: sessionCtx,
      pathSegments: [...baseSegments, "session_info.json"],
    }),
    fetchTiJsonCached<TiWeather>({
      c,
      repoCtx: sessionCtx,
      pathSegments: [...baseSegments, "weather.json"],
    }),
    fetchTiJsonCached<TiSessionLaptimesRaw>({
      c,
      repoCtx: sessionCtx,
      pathSegments: [...baseSegments, "session_laptimes.json"],
    }),
  ]);

  if (!lapsRes.ok) {
    const status = lapsRes.status === 404 ? 404 : 502;
    return {
      ok: false,
      status,
      error:
        status === 404
          ? `Session lap times not found for ${sessionCtx.year} Round ${sessionCtx.round} (${sessionCtx.session})`
          : `Failed to fetch session lap times from TracingInsights (upstream ${lapsRes.status})`,
    };
  }

  // Never cache a degraded bundle where optional siblings failed due to transient upstream errors (non-404)
  const isDegraded =
    (!driversRes.ok && driversRes.status !== 404) ||
    (!sessionInfoRes.ok && sessionInfoRes.status !== 404) ||
    (!weatherRes.ok && weatherRes.status !== 404);

  const payload: SessionLapsBundleResponse = {
    seasonYear: sessionCtx.year,
    round: sessionCtx.round,
    eventName: sessionCtx.eventName,
    session: sessionCtx.session,
    releaseTag: sessionCtx.tiReleaseTag,
    drivers: driversRes.ok ? normalizeDriversPayload(driversRes.data) : [],
    sessionInfo: sessionInfoRes.ok ? sessionInfoRes.data : null,
    weather: weatherRes.ok ? weatherRes.data : null,
    laps: lapsRes.data,
  };

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": isDegraded ? "no-store" : cacheControl,
    "X-Cache": isDegraded ? "BYPASS" : "MISS",
  });
  const outResponse = new Response(JSON.stringify(payload), { status: 200, headers });

  if (cache && !isDegraded) {
    safeCachePut(c, cache, bundleKey, outResponse.clone());
  }

  return {
    ok: true,
    response: await finalizeMethodResponse(c, outResponse),
    cacheHit: false,
  };
}
