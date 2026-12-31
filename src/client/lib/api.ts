import { tiAssetUrl } from "@shared/season-headline";
import type {
  CircuitAtlasResponse,
  CircuitRacesResponse,
  ConstructorHistoryResponse,
  CrossSeasonCompareResponse,
  DhlPitStopRow,
  DriverDossierResponse,
  DriverPenaltyPointsEntry,
  StewardDocsResponse,
  DriverStandingRound,
  RaceDetailResponse,
  RadioSearchResponse,
  SearchHit,
  RaceSummary,
  SeasonOverviewResponse,
  SeasonSummary,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiOvertakesRaw,
  TiRcmRaw,
  TiTeamRadioRaw,
  TiTelemetryPayload,
} from "@shared/types";

declare global {
  interface Window {
    __early?: { url: string; res: Promise<Response> };
  }
}

const MAX_CACHE_ENTRIES = 60;
const responseCache = new Map<string, Promise<unknown>>();

function setCacheEntry(url: string, promise: Promise<unknown>) {
  if (responseCache.has(url)) {
    responseCache.delete(url);
  } else if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(url, promise);
}

async function fetchJson<T>(url: string, useCache = true): Promise<T> {
  if (useCache && responseCache.has(url)) {
    const cached = responseCache.get(url) as Promise<T>;
    // Refresh LRU recency
    responseCache.delete(url);
    responseCache.set(url, cached);
    return cached;
  }

  // index.html may already have this request in flight.
  const early = window.__early;
  if (early?.url === url) window.__early = undefined;
  const req = (early?.url === url ? early.res : fetch(url, { headers: { Accept: "application/json" } }))
    .then(async (res) => {
      if (!res.ok) {
        let detail = `${res.status} ${res.statusText}`;
        try {
          const body = (await res.json()) as { error?: string; message?: string };
          if (body.error || body.message) detail = body.error || body.message || detail;
        } catch {
          // ignore JSON parse failure
        }
        throw new Error(`API error (${url}): ${detail}`);
      }
      return (await res.json()) as T;
    })
    .catch((err) => {
      // Never poison cache with failed/timed-out promises
      responseCache.delete(url);
      throw err;
    });

  if (useCache) {
    setCacheEntry(url, req);
  }
  return req;
}

export const api = {
  getSeasons: () => fetchJson<{ seasons: SeasonSummary[] }>("/api/v1/seasons"),

  getSeasonOverview: (year: number) =>
    fetchJson<SeasonOverviewResponse>(`/api/v1/seasons/${year}/overview`),

  getSeasonRaces: (year: number, includeSvg = false) =>
    fetchJson<{ seasonYear: number; races: RaceSummary[] }>(
      `/api/v1/seasons/${year}/races${includeSvg ? "" : "?includeSvg=0"}`,
    ),

  getSeasonStandings: (year: number) =>
    fetchJson<{ seasonYear: number; driverProgression: DriverStandingRound[] }>(`/api/v1/seasons/${year}/standings`),

  getSeasonPitStops: (year: number) =>
    fetchJson<{ seasonYear: number; dhlPitStops: DhlPitStopRow[] }>(`/api/v1/seasons/${year}/pitstops`),

  getRaceDetail: (year: number, round: number) =>
    fetchJson<RaceDetailResponse>(`/api/v1/seasons/${year}/races/${round}`),

  getSessionLaps: (year: number, round: number, session: string) =>
    fetchJson<SessionLapsBundleResponse>(
      `/api/v1/seasons/${year}/races/${round}/${encodeURIComponent(session)}/laps`,
    ),

  getSessionOvertakes: (year: number, round: number, session: string) =>
    fetchJson<TiOvertakesRaw>(
      `/api/v1/seasons/${year}/races/${round}/${encodeURIComponent(session)}/overtakes`,
    ),

  getSessionCorners: (year: number, round: number, session: string) =>
    fetchJson<TiCornersRaw>(
      `/api/v1/seasons/${year}/races/${round}/${encodeURIComponent(session)}/corners`,
    ),

  getSessionRcm: (year: number, round: number, session: string) =>
    fetchJson<TiRcmRaw>(
      `/api/v1/seasons/${year}/races/${round}/${encodeURIComponent(session)}/rcm`,
    ),

  getSessionRadio: (year: number, round: number, session: string) =>
    fetchJson<TiTeamRadioRaw>(
      `/api/v1/seasons/${year}/races/${round}/${encodeURIComponent(session)}/radio?transcripts=1`,
    ),

  search: (q: string) => fetchJson<{ hits: SearchHit[] }>(`/api/v1/search?${new URLSearchParams({ q })}`),

  searchRadio: (params: { q?: string; year?: string; driver?: string; session?: string; page?: number }) => {
    const sp = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) sp.set(key, String(value));
    return fetchJson<RadioSearchResponse>(`/api/v1/radio/search?${sp}`);
  },

  getLapTelemetry: (year: number, round: number, session: string, driver: string, lap: number) =>
    fetchJson<TiTelemetryPayload>(
      `/api/v1/seasons/${year}/races/${round}/${encodeURIComponent(session)}/telemetry/${encodeURIComponent(driver)}/${lap}`,
    ),

  getCircuitRaces: (circuitId: string) =>
    fetchJson<CircuitRacesResponse>(`/api/v1/circuits/${encodeURIComponent(circuitId)}/races`),

  getConstructorHistory: (constructorId: string) =>
    fetchJson<ConstructorHistoryResponse>(`/api/v1/constructors/${encodeURIComponent(constructorId)}/history`),

  compareDrivers: (params: {
    driverA?: string;
    yearA?: number;
    driverB?: string;
    yearB?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.driverA) sp.set("driverA", params.driverA);
    if (params.yearA != null) sp.set("yearA", String(params.yearA));
    if (params.driverB) sp.set("driverB", params.driverB);
    if (params.yearB != null) sp.set("yearB", String(params.yearB));
    const q = sp.toString();
    return fetchJson<CrossSeasonCompareResponse>(`/api/v1/compare/drivers${q ? `?${q}` : ""}`);
  },

  getDriverDossier: (driverId: string) =>
    fetchJson<DriverDossierResponse>(`/api/v1/drivers/${encodeURIComponent(driverId)}`),

  getWorldAtlas: (year: number) =>
    fetchJson<CircuitAtlasResponse>(`/api/v1/atlas?year=${year}`),

  getCircuitGeoJson: () =>
    fetchJson<GeoJSON.FeatureCollection>("/api/v1/external/circuit-geojson"),

  getPenaltyPoints: () =>
    fetchJson<{ drivers: DriverPenaltyPointsEntry[] }>("/api/v1/external/penalty-points"),

  getStewardDocs: (params: { year: number; gp?: string; round?: number }) => {
    const sp = new URLSearchParams({ year: String(params.year) });
    if (params.gp) sp.set("gp", params.gp);
    if (params.round != null) sp.set("round", String(params.round));
    return fetchJson<StewardDocsResponse>(`/api/v1/external/steward-docs?${sp.toString()}`);
  },

  getTiAssetUrl: tiAssetUrl,
};
