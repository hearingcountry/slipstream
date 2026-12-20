import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const USER_AGENT = "slipstream-f1-etl/1.0";

let cachedGithubToken: string | null | undefined;

export function getGithubToken(): string | null {
  if (cachedGithubToken !== undefined) {
    return cachedGithubToken;
  }

  const envToken = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
  if (envToken) {
    cachedGithubToken = envToken;
    return cachedGithubToken;
  }

  try {
    const token = execFileSync("gh", ["auth", "token"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    }).trim();
    cachedGithubToken = token || null;
  } catch {
    cachedGithubToken = null;
  }

  return cachedGithubToken;
}

export function getGithubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
  };
  const token = getGithubToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchOptions {
  headers?: Record<string, string>;
  retries?: number;
  allow404?: boolean;
}

export async function fetchWithRetry(
  url: string,
  options: FetchOptions = {},
): Promise<Response | null> {
  const retries = options.retries ?? 3;
  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    ...options.headers,
  };

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.status === 404 && options.allow404) {
        return null;
      }
      if (res.ok) {
        return res;
      }
      const isTransientCdn403 = res.status === 403 && url.includes("cdn.jsdelivr.net");
      const shouldRetry = res.status === 429 || res.status >= 500 || isTransientCdn403;
      if (!shouldRetry || attempt === retries) {
        const body = await res.text().catch(() => "");
        throw new Error(
          `HTTP ${res.status} ${res.statusText} for ${url}${body ? `: ${body.slice(0, 200)}` : ""}`,
        );
      }
      const retryAfter = Number(res.headers.get("retry-after"));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 500 * Math.pow(2, attempt);
      await sleep(delayMs);
    } catch (err) {
      lastError = err;
      if (attempt === retries) {
        throw err;
      }
      await sleep(500 * Math.pow(2, attempt));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${url}`);
}

export async function fetchJson<T>(
  url: string,
  options: FetchOptions = {},
): Promise<T | null> {
  const res = await fetchWithRetry(url, options);
  if (!res) return null;
  return (await res.json()) as T;
}

export async function fetchText(
  url: string,
  options: FetchOptions = {},
): Promise<string | null> {
  const res = await fetchWithRetry(url, options);
  if (!res) return null;
  return await res.text();
}

export async function fetchJsonWithFallback<T>(
  urls: readonly string[],
  options: FetchOptions = {},
): Promise<T | null> {
  let lastError: unknown;
  for (const url of urls) {
    try {
      const res = await fetchWithRetry(url, { ...options, allow404: true });
      if (res) {
        return (await res.json()) as T;
      }
    } catch (err) {
      lastError = err;
    }
  }
  if (options.allow404) return null;
  if (lastError) throw lastError;
  return null;
}

export async function fetchTextWithFallback(
  urls: readonly string[],
  options: FetchOptions = {},
): Promise<string | null> {
  let lastError: unknown;
  for (const url of urls) {
    try {
      const res = await fetchWithRetry(url, { ...options, allow404: true });
      if (res) {
        return await res.text();
      }
    } catch (err) {
      lastError = err;
    }
  }
  if (options.allow404) return null;
  if (lastError) throw lastError;
  return null;
}

export async function downloadFileIfMissing(
  url: string,
  destPath: string,
  options: { headers?: Record<string, string>; force?: boolean } = {},
): Promise<boolean> {
  if (!options.force && fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
    return false;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const res = await fetchWithRetry(url, { headers: options.headers, retries: 3 });
  if (!res) {
    throw new Error(`Unexpected 404 downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const tmpPath = `${destPath}.tmp`;
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, destPath);
  return true;
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (true) {
      const idx = nextIndex;
      if (idx >= items.length) return;
      nextIndex++;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
