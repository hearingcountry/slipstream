import type { Context } from "hono";
import type {
  CircuitContractInfo,
  DriverPenaltyPointsEntry,
  PirelliAllocationInfo,
  StewardDocCategory,
  StewardDocEntry,
  StewardDocsResponse,
} from "@shared/types";
import {
  buildCacheKey,
  finalizeMethodResponse,
  getDefaultCache,
  safeCacheMatch,
  safeCachePut,
} from "./tracing-insights";

const EXTERNAL_JSON_TTL_MS = 60 * 60 * 1000; // 1 hour isolate memo TTL
const EXTERNAL_JSON_CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";
const GEOJSON_CACHE_CONTROL = "public, max-age=86400, s-maxage=604800"; // 7 days edge cache
const UPSTREAM_TIMEOUT_MS = 6000;
const USER_AGENT = "Slipstream-Worker/1.0";

export const CONTRACTS_ATTRIBUTION =
  "Contract data via Wikipedia contributors (CC BY-SA 4.0) & TracingInsights/circuit-contracts";

// Verified static mapping from f1db circuit_id -> bacinger/f1-circuits GeoJSON feature id
export const F1DB_TO_BACINGER_ID: Readonly<Record<string, string>> = {
  melbourne: "au-1953",
  shanghai: "cn-2004",
  suzuka: "jp-1962",
  miami: "us-2022",
  montreal: "ca-1978",
  monaco: "mc-1929",
  catalunya: "es-1991",
  spielberg: "at-1969",
  silverstone: "gb-1948",
  "spa-francorchamps": "be-1925",
  hungaroring: "hu-1986",
  zandvoort: "nl-1948",
  monza: "it-1922",
  madring: "es-2026",
  baku: "az-2016",
  sepang: "my-1999",
  "marina-bay": "sg-2008",
  austin: "us-2012",
  "mexico-city": "mx-1962",
  interlagos: "br-1940",
  "las-vegas": "us-2023",
  lusail: "qa-2004",
  "yas-marina": "ae-2009",
  bahrain: "bh-2002",
  jeddah: "sa-2021",
  imola: "it-1953",
  portimao: "pt-2008",
  istanbul: "tr-2005",
  "paul-ricard": "fr-1969",
  hockenheimring: "de-1932",
  nurburgring: "de-1927",
  mugello: "it-1914",
  sirius: "ru-2014",
};

// Explicit TracingInsights/circuit-contracts id -> f1db circuit_id map
const CONTRACT_ID_TO_F1DB: Readonly<Record<string, string>> = {
  esp_ma: "madring",
  esp_ba: "catalunya",
  nld: "zandvoort",
  bel: "spa-francorchamps",
  gbr: "silverstone",
  ita: "monza",
  aus: "melbourne",
  chn: "shanghai",
  jpn: "suzuka",
  usa_mi: "miami",
  can: "montreal",
  mco: "monaco",
  aut: "spielberg",
  hun: "hungaroring",
  aze: "baku",
  sgp: "marina-bay",
  usa_au: "austin",
  mex: "mexico-city",
  bra: "interlagos",
  usa_lv: "las-vegas",
  qat: "lusail",
  are: "yas-marina",
  uae: "yas-marina",
  bhr: "bahrain",
  sau: "jeddah",
  prt: "portimao",
  tur: "istanbul",
};

// Canonical alias map from normalized city/event/circuit strings -> f1db circuit_id
const NORMALIZED_NAME_TO_CIRCUIT_ID: Readonly<Record<string, string>> = {
  melbourne: "melbourne",
  australia: "melbourne",
  australian: "melbourne",
  "albert park": "melbourne",
  shanghai: "shanghai",
  china: "shanghai",
  chinese: "shanghai",
  suzuka: "suzuka",
  japan: "suzuka",
  japanese: "suzuka",
  sakhir: "bahrain",
  bahrain: "bahrain",
  jeddah: "jeddah",
  "saudi arabia": "jeddah",
  "saudi arabian": "jeddah",
  miami: "miami",
  "miami gardens": "miami",
  imola: "imola",
  "emilia romagna": "imola",
  "emilia-romagna": "imola",
  monaco: "monaco",
  "monte carlo": "monaco",
  montreal: "montreal",
  canada: "montreal",
  canadian: "montreal",
  barcelona: "catalunya",
  catalunya: "catalunya",
  montmelo: "catalunya",
  "barcelona catalunya": "catalunya",
  madrid: "madring",
  madring: "madring",
  spielberg: "spielberg",
  austria: "spielberg",
  austrian: "spielberg",
  styria: "spielberg",
  styrian: "spielberg",
  silverstone: "silverstone",
  britain: "silverstone",
  british: "silverstone",
  "great britain": "silverstone",
  spa: "spa-francorchamps",
  "spa francorchamps": "spa-francorchamps",
  "spa-francorchamps": "spa-francorchamps",
  belgium: "spa-francorchamps",
  belgian: "spa-francorchamps",
  budapest: "hungaroring",
  hungaroring: "hungaroring",
  hungary: "hungaroring",
  hungarian: "hungaroring",
  zandvoort: "zandvoort",
  netherlands: "zandvoort",
  dutch: "zandvoort",
  monza: "monza",
  italy: "monza",
  italian: "monza",
  baku: "baku",
  azerbaijan: "baku",
  "marina bay": "marina-bay",
  "marina-bay": "marina-bay",
  singapore: "marina-bay",
  austin: "austin",
  americas: "austin",
  cota: "austin",
  "united states": "austin",
  usa: "austin",
  "mexico city": "mexico-city",
  "mexico-city": "mexico-city",
  mexico: "mexico-city",
  mexican: "mexico-city",
  "sao paulo": "interlagos",
  interlagos: "interlagos",
  brazil: "interlagos",
  brazilian: "interlagos",
  "las vegas": "las-vegas",
  "las-vegas": "las-vegas",
  lusail: "lusail",
  losail: "lusail",
  qatar: "lusail",
  "yas island": "yas-marina",
  "yas marina": "yas-marina",
  "yas-marina": "yas-marina",
  "abu dhabi": "yas-marina",
  portimao: "portimao",
  portugal: "portimao",
  portuguese: "portimao",
  istanbul: "istanbul",
  turkey: "istanbul",
  turkish: "istanbul",
  "paul ricard": "paul-ricard",
  "le castellet": "paul-ricard",
  france: "paul-ricard",
  french: "paul-ricard",
  sochi: "sirius",
  russia: "sirius",
  russian: "sirius",
  sepang: "sepang",
  malaysia: "sepang",
  malaysian: "sepang",
};

const URLS = {
  contractsPrimary:
    "https://cdn.jsdelivr.net/gh/TracingInsights/circuit-contracts@latest/data/contracts.json",
  contractsFallback:
    "https://raw.githubusercontent.com/TracingInsights/circuit-contracts/main/data/contracts.json",
  bacingerLocationsPrimary:
    "https://cdn.jsdelivr.net/gh/bacinger/f1-circuits@master/f1-locations.geojson",
  bacingerLocationsFallback:
    "https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-locations.geojson",
  bacingerGeoJsonPrimary:
    "https://cdn.jsdelivr.net/gh/bacinger/f1-circuits@master/f1-circuits.geojson",
  bacingerGeoJsonFallback:
    "https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson",
  arisPrimary:
    "https://cdn.jsdelivr.net/gh/AnassNadeem/ARIS@main/data/compounds/nominations.json",
  arisFallback:
    "https://raw.githubusercontent.com/AnassNadeem/ARIS/main/data/compounds/nominations.json",
  stratLabPrimary:
    "https://cdn.jsdelivr.net/gh/VforVitorio/F1-StratLab@main/data/tire_compounds_by_race.json",
  stratLabFallback:
    "https://raw.githubusercontent.com/VforVitorio/F1-StratLab/main/data/tire_compounds_by_race.json",
  penaltyPointsPrimary:
    "https://cdn.jsdelivr.net/gh/TracingInsights/PenaltyPoints@main/data/penalty_points.json",
  penaltyPointsFallback:
    "https://raw.githubusercontent.com/TracingInsights/PenaltyPoints/main/data/penalty_points.json",
} as const;

interface IsolateMemoEntry<T> {
  value: T;
  expiresAt: number;
}

const isolateMemo = new Map<string, IsolateMemoEntry<unknown>>();

function getIsolateMemo<T>(key: string): T | null {
  const entry = isolateMemo.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    isolateMemo.delete(key);
    return null;
  }
  return entry.value as T;
}

function setIsolateMemo<T>(key: string, value: T, ttlMs = EXTERNAL_JSON_TTL_MS): void {
  isolateMemo.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export async function fetchPenaltyPoints(
  c: Context<{ Bindings: Env }>,
): Promise<DriverPenaltyPointsEntry[]> {
  const raw = await fetchExternalJsonCached<DriverPenaltyPointsEntry[]>(
    c,
    "/__ext_cache/ti/penalty_points.v1.json",
    URLS.penaltyPointsPrimary,
    URLS.penaltyPointsFallback,
  );
  return Array.isArray(raw) ? raw : [];
}

// ============================================================
// FIA Stewards Documents (TracingInsights/DDocs)
// ============================================================

interface RawDdocEventIndexItem {
  s?: string;
  n?: string;
}

interface RawDdocItem {
  f?: string;
  t?: string;
  n?: number;
  p?: string;
}

const GP_KEY_SYNONYMS: Readonly<Record<string, string[]>> = {
  australia: ["australian"],
  austria: ["austrian"],
  azerbaijan: ["azerbaijan"],
  bahrain: ["bahrain"],
  belgium: ["belgian"],
  brazil: ["sao paulo", "brazilian"],
  "sao paulo": ["sao paulo", "brazilian"],
  britain: ["british"],
  "great britain": ["british"],
  canada: ["canadian"],
  china: ["chinese"],
  "emilia romagna": ["emilia romagna"],
  hungary: ["hungarian"],
  italy: ["italian"],
  japan: ["japanese"],
  "las vegas": ["las vegas"],
  mexico: ["mexico city", "mexican"],
  "mexico city": ["mexico city", "mexican"],
  miami: ["miami"],
  monaco: ["monaco"],
  netherlands: ["dutch"],
  qatar: ["qatar"],
  "saudi arabia": ["saudi arabian"],
  singapore: ["singapore"],
  spain: ["spanish", "barcelona catalunya"],
  "barcelona catalunya": ["barcelona catalunya", "spanish"],
  "united states": ["united states"],
  usa: ["united states"],
  "abu dhabi": ["abu dhabi"],
};

function matchDdocEvent(
  events: RawDdocEventIndexItem[],
  gpHint: string,
): RawDdocEventIndexItem | null {
  const trimmed = gpHint.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const exactSlug = events.find((e) => e.s?.toLowerCase() === lower);
  if (exactSlug) return exactSlug;

  const normHint = normalizeEventKey(trimmed);
  if (!normHint) return null;

  const candidates = new Set<string>([normHint]);
  for (const syn of GP_KEY_SYNONYMS[normHint] ?? []) {
    candidates.add(syn);
  }

  for (const ev of events) {
    if (!ev.s || !ev.n) continue;
    const normN = normalizeEventKey(ev.n);
    const normS = normalizeEventKey(ev.s);
    if (candidates.has(normN) || candidates.has(normS)) {
      return ev;
    }
  }

  for (const ev of events) {
    if (!ev.s || !ev.n) continue;
    const normN = normalizeEventKey(ev.n);
    const normS = normalizeEventKey(ev.s);
    for (const cand of candidates) {
      if (
        (normN && (normN.includes(cand) || cand.includes(normN))) ||
        (normS && (normS.includes(cand) || cand.includes(normS)))
      ) {
        return ev;
      }
    }
  }

  return null;
}

function classifyStewardDoc(title: string, repoPath: string): StewardDocCategory {
  if (repoPath.endsWith(".md") || /\btranscript\b/i.test(title)) {
    return "transcript";
  }
  if (/\binfringement\b/i.test(title)) return "infringement";
  if (/\bdecision\b/i.test(title)) return "decision";
  if (/\bsummons\b/i.test(title)) return "summons";
  if (/\b(stewards|right of review|protest|reprimand|penalty)\b/i.test(title)) {
    return "stewards";
  }
  if (/\b(race director|event notes|curfew|sc2|sc1)\b/i.test(title)) {
    return "race_director";
  }
  if (
    /\b(classification|starting grid|championship points|entry list)\b/i.test(title)
  ) {
    return "classification";
  }
  if (
    /\b(scrutineering|parc ferm|pu element|technical|car presentation|parts and parameters)\b/i.test(
      title,
    )
  ) {
    return "technical";
  }
  return "other";
}

export async function fetchStewardDocs(
  c: Context<{ Bindings: Env }>,
  year: number,
  gpHint?: string | null,
): Promise<StewardDocsResponse> {
  const empty: StewardDocsResponse = {
    year,
    eventSlug: null,
    eventName: null,
    documents: [],
  };

  if (!Number.isInteger(year) || year < 2015 || year > 2100) {
    return empty;
  }

  const events = await fetchExternalJsonCached<RawDdocEventIndexItem[]>(
    c,
    `/__ext_cache/ti/ddocs/${year}/index.v1.json`,
    `https://cdn.jsdelivr.net/gh/TracingInsights/DDocs@main/documents/${year}/index.json`,
    `https://raw.githubusercontent.com/TracingInsights/DDocs/main/documents/${year}/index.json`,
  );
  if (!Array.isArray(events) || events.length === 0) {
    return empty;
  }

  if (!gpHint || !gpHint.trim()) {
    return empty;
  }

  const matched = matchDdocEvent(events, gpHint);
  if (!matched?.s) {
    return empty;
  }

  const eventSlug = matched.s;
  const eventName = matched.n ?? eventSlug;
  const encodedSlug = encodeURIComponent(eventSlug);

  const rawDocs = await fetchExternalJsonCached<RawDdocItem[]>(
    c,
    `/__ext_cache/ti/ddocs/${year}/${encodedSlug}/index.v1.json`,
    `https://cdn.jsdelivr.net/gh/TracingInsights/DDocs@main/documents/${year}/${encodedSlug}/index.json`,
    `https://raw.githubusercontent.com/TracingInsights/DDocs/main/documents/${year}/${encodedSlug}/index.json`,
  );

  if (!Array.isArray(rawDocs)) {
    return { year, eventSlug, eventName, documents: [] };
  }

  const documents: StewardDocEntry[] = [];
  for (const item of rawDocs) {
    const title = typeof item.t === "string" ? item.t.trim() : "";
    const rawFile = typeof item.f === "string" ? item.f.trim() : "";
    if (!title || !rawFile) continue;

    const normalized = rawFile.replace(/\\/g, "/").replace(/^\/+/, "");
    const repoPath = normalized.startsWith("documents/")
      ? normalized
      : `documents/${year}/${eventSlug}/${normalized}`;
    const filename = repoPath.split("/").pop() ?? repoPath;
    const url = `https://github.com/TracingInsights/DDocs/blob/main/${repoPath
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;

    documents.push({
      docNumber: typeof item.n === "number" && item.n > 0 ? item.n : null,
      title,
      category: classifyStewardDoc(title, repoPath),
      publishedTime:
        typeof item.p === "string" && item.p.trim() ? item.p.trim() : null,
      filename,
      url,
    });
  }

  // Show highest docNumber first (latest decisions/classifications at top)
  documents.sort((a, b) => (b.docNumber ?? -1) - (a.docNumber ?? -1));

  return {
    year,
    eventSlug,
    eventName,
    documents,
  };
}

export function getBacingerId(circuitId: string): string | null {
  return F1DB_TO_BACINGER_ID[circuitId] ?? null;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const EARTH_RADIUS_KM = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function normalizeEventKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(grand prix|gp)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function fetchWithFallback(
  primaryUrl: string,
  fallbackUrl: string,
): Promise<{ response: Response; source: "jsdelivr" | "github-raw" } | null> {
  const attempts: Array<{ url: string; source: "jsdelivr" | "github-raw" }> = [
    { url: primaryUrl, source: "jsdelivr" },
    { url: fallbackUrl, source: "github-raw" },
  ];

  for (const attempt of attempts) {
    try {
      const res = await fetch(attempt.url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (res.status === 200) {
        return { response: res, source: attempt.source };
      }
      await res.body?.cancel().catch(() => {});
    } catch {
      // Timeout or network error — try next upstream source
    }
  }

  return null;
}

async function fetchExternalJsonCached<T>(
  c: Context<{ Bindings: Env }>,
  cachePath: string,
  primaryUrl: string,
  fallbackUrl: string,
): Promise<T | null> {
  const cache = getDefaultCache();
  const cacheKey = buildCacheKey(c, cachePath);

  const cached = await safeCacheMatch(cache, cacheKey);
  if (cached) {
    try {
      return (await cached.json()) as T;
    } catch {
      // Corrupt cache entry — fall through to fresh fetch
    }
  }

  const fetched = await fetchWithFallback(primaryUrl, fallbackUrl);
  if (!fetched) return null;

  try {
    const text = await fetched.response.text();
    const parsed = JSON.parse(text) as T;
    if (cache) {
      const cacheResponse = new Response(text, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": EXTERNAL_JSON_CACHE_CONTROL,
          "X-Upstream-Source": fetched.source,
        },
      });
      safeCachePut(c, cache, cacheKey, cacheResponse);
    }
    return parsed;
  } catch {
    return null;
  }
}

// ============================================================
// 1. TracingInsights Circuit Contracts
// ============================================================

interface RawContractItem {
  id?: string;
  name?: string;
  expiry?: number | null;
  status?: string;
  type?: string | null;
  lat?: number;
  lng?: number;
  notes?: string | null;
  wikipedia?: {
    grandPrix?: string;
    circuit?: string;
  };
  source?: {
    url?: string;
  };
}

interface RawContractsPayload {
  contracts?: RawContractItem[];
}

interface IndexedContractRecord {
  info: CircuitContractInfo;
  mappedCircuitId: string | null;
  lat: number | null;
  lng: number | null;
  normalizedCircuitName: string | null;
}

export interface CircuitContractsDataset {
  byCircuitId: Map<string, CircuitContractInfo>;
  records: IndexedContractRecord[];
}

export async function loadCircuitContracts(
  c: Context<{ Bindings: Env }>,
): Promise<CircuitContractsDataset | null> {
  const memoKey = "ext:contracts:v1";
  const memoized = getIsolateMemo<CircuitContractsDataset>(memoKey);
  if (memoized) return memoized;

  const raw = await fetchExternalJsonCached<RawContractsPayload>(
    c,
    "/__ext_cache/tracinginsights/contracts.v1.json",
    URLS.contractsPrimary,
    URLS.contractsFallback,
  );
  if (!raw || !Array.isArray(raw.contracts)) return null;

  const byCircuitId = new Map<string, CircuitContractInfo>();
  const records: IndexedContractRecord[] = [];

  for (const item of raw.contracts) {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string") continue;
    const info: CircuitContractInfo = {
      id: item.id,
      name: item.name,
      expiry: typeof item.expiry === "number" && Number.isFinite(item.expiry) ? item.expiry : null,
      status: typeof item.status === "string" && item.status.trim() ? item.status.trim() : "Standard",
      type: typeof item.type === "string" && item.type.trim() ? item.type.trim() : null,
      notes: typeof item.notes === "string" && item.notes.trim() ? item.notes.trim() : null,
      sourceUrl:
        typeof item.source?.url === "string" && item.source.url.trim()
          ? item.source.url.trim()
          : null,
    };

    const mappedCircuitId = CONTRACT_ID_TO_F1DB[item.id.toLowerCase()] ?? null;
    if (mappedCircuitId) {
      byCircuitId.set(mappedCircuitId, info);
    }

    const lat = typeof item.lat === "number" && Number.isFinite(item.lat) ? item.lat : null;
    const lng = typeof item.lng === "number" && Number.isFinite(item.lng) ? item.lng : null;
    const wikiCircuit = item.wikipedia?.circuit;
    const normalizedCircuitName =
      typeof wikiCircuit === "string" && wikiCircuit.trim()
        ? normalizeEventKey(wikiCircuit)
        : null;

    records.push({ info, mappedCircuitId, lat, lng, normalizedCircuitName });
  }

  const dataset: CircuitContractsDataset = { byCircuitId, records };
  setIsolateMemo(memoKey, dataset);
  return dataset;
}

export function matchCircuitContract(
  dataset: CircuitContractsDataset | null,
  params: {
    circuitId: string;
    circuitName?: string | null;
    fullName?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  },
): CircuitContractInfo | null {
  if (!dataset) return null;

  const direct = dataset.byCircuitId.get(params.circuitId);
  if (direct) return direct;

  // Never attach another circuit's contract to Sepang or non-contracted venues via loose GP name
  // Only allow strict coordinate proximity (<= 50 km) or exact Wikipedia circuit name match
  if (
    params.latitude !== null &&
    params.latitude !== undefined &&
    params.longitude !== null &&
    params.longitude !== undefined
  ) {
    let bestRecord: IndexedContractRecord | null = null;
    let bestDist = 50; // km threshold
    for (const rec of dataset.records) {
      if (rec.mappedCircuitId && rec.mappedCircuitId !== params.circuitId) continue;
      if (rec.lat === null || rec.lng === null) continue;
      const dist = haversineDistanceKm(params.latitude, params.longitude, rec.lat, rec.lng);
      if (dist <= bestDist) {
        bestDist = dist;
        bestRecord = rec;
      }
    }
    if (bestRecord) return bestRecord.info;
  }

  const candidateNames = [params.fullName, params.circuitName]
    .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
    .map(normalizeEventKey);

  if (candidateNames.length > 0) {
    for (const rec of dataset.records) {
      if (rec.mappedCircuitId && rec.mappedCircuitId !== params.circuitId) continue;
      if (!rec.normalizedCircuitName) continue;
      if (candidateNames.includes(rec.normalizedCircuitName)) {
        return rec.info;
      }
    }
  }

  return null;
}

// ============================================================
// 2. Bacinger F1 Locations (altitude & opened year)
// ============================================================

interface RawBacingerLocationFeature {
  properties?: {
    id?: string;
    name?: string;
    location?: string;
    opened?: number;
    alt?: number;
    lat?: number;
    lon?: number;
  };
}

interface RawBacingerLocationsPayload {
  features?: RawBacingerLocationFeature[];
}

export interface BacingerLocationInfo {
  bacingerId: string;
  altitudeM: number | null;
  openedYear: number | null;
  lat: number | null;
  lon: number | null;
}

export interface BacingerLocationsDataset {
  byId: Map<string, BacingerLocationInfo>;
  all: BacingerLocationInfo[];
}

export async function loadBacingerLocations(
  c: Context<{ Bindings: Env }>,
): Promise<BacingerLocationsDataset | null> {
  const memoKey = "ext:bacinger-locations:v1";
  const memoized = getIsolateMemo<BacingerLocationsDataset>(memoKey);
  if (memoized) return memoized;

  const raw = await fetchExternalJsonCached<RawBacingerLocationsPayload>(
    c,
    "/__ext_cache/bacinger/f1-locations.v1.geojson",
    URLS.bacingerLocationsPrimary,
    URLS.bacingerLocationsFallback,
  );
  if (!raw || !Array.isArray(raw.features)) return null;

  const byId = new Map<string, BacingerLocationInfo>();
  const all: BacingerLocationInfo[] = [];

  for (const feature of raw.features) {
    const p = feature?.properties;
    if (!p || typeof p.id !== "string" || !p.id.trim()) continue;
    const info: BacingerLocationInfo = {
      bacingerId: p.id.trim(),
      altitudeM: typeof p.alt === "number" && Number.isFinite(p.alt) ? Math.round(p.alt) : null,
      openedYear:
        typeof p.opened === "number" && Number.isFinite(p.opened) ? Math.trunc(p.opened) : null,
      lat: typeof p.lat === "number" && Number.isFinite(p.lat) ? p.lat : null,
      lon: typeof p.lon === "number" && Number.isFinite(p.lon) ? p.lon : null,
    };
    byId.set(info.bacingerId, info);
    all.push(info);
  }

  const dataset: BacingerLocationsDataset = { byId, all };
  setIsolateMemo(memoKey, dataset);
  return dataset;
}

export function lookupBacingerLocation(
  dataset: BacingerLocationsDataset | null,
  circuitId: string,
  latitude?: number | null,
  longitude?: number | null,
): { bacingerId: string | null; altitudeM: number | null; openedYear: number | null } {
  const mappedId = getBacingerId(circuitId);
  if (mappedId) {
    const entry = dataset?.byId.get(mappedId) ?? null;
    return {
      bacingerId: mappedId,
      altitudeM: entry?.altitudeM ?? null,
      openedYear: entry?.openedYear ?? null,
    };
  }

  if (
    dataset &&
    latitude !== null &&
    latitude !== undefined &&
    longitude !== null &&
    longitude !== undefined
  ) {
    let best: BacingerLocationInfo | null = null;
    let bestDist = 25; // km
    for (const item of dataset.all) {
      if (item.lat === null || item.lon === null) continue;
      const dist = haversineDistanceKm(latitude, longitude, item.lat, item.lon);
      if (dist <= bestDist) {
        bestDist = dist;
        best = item;
      }
    }
    if (best) {
      return {
        bacingerId: best.bacingerId,
        altitudeM: best.altitudeM,
        openedYear: best.openedYear,
      };
    }
  }

  return { bacingerId: null, altitudeM: null, openedYear: null };
}

// ============================================================
// 3. Pirelli Dry-Tyre C1–C6 Allocations (ARIS + F1-StratLab)
// ============================================================

interface RawArisNomination {
  year?: number;
  round?: number;
  event?: string;
  hard?: string;
  medium?: string;
  soft?: string;
  era?: string;
  source_url?: string;
}

interface RawArisPayload {
  nominations?: RawArisNomination[];
}

type RawStratLabYearMap = Record<
  string,
  {
    HARD?: string;
    MEDIUM?: string;
    SOFT?: string;
  }
>;

type RawStratLabPayload = Record<string, unknown>;

interface IndexedPirelliRecord {
  info: PirelliAllocationInfo;
  inferredCircuitId: string | null;
}

export interface PirelliAllocationDataset {
  byYearRound: Map<string, IndexedPirelliRecord>;
  byYearCircuit: Map<string, PirelliAllocationInfo>;
  byYearEvent: Map<string, PirelliAllocationInfo>;
}

function inferCircuitFromEventName(normalized: string, year: number): string | null {
  if (normalized === "spain" || normalized === "spanish") {
    return year >= 2026 ? "madring" : "catalunya";
  }
  return NORMALIZED_NAME_TO_CIRCUIT_ID[normalized] ?? null;
}

export async function loadPirelliAllocations(
  c: Context<{ Bindings: Env }>,
): Promise<PirelliAllocationDataset | null> {
  const memoKey = "ext:pirelli-allocations:v1";
  const memoized = getIsolateMemo<PirelliAllocationDataset>(memoKey);
  if (memoized) return memoized;

  const [arisRaw, stratLabRaw] = await Promise.all([
    fetchExternalJsonCached<RawArisPayload>(
      c,
      "/__ext_cache/aris/nominations.v1.json",
      URLS.arisPrimary,
      URLS.arisFallback,
    ),
    fetchExternalJsonCached<RawStratLabPayload>(
      c,
      "/__ext_cache/stratlab/tire_compounds_by_race.v1.json",
      URLS.stratLabPrimary,
      URLS.stratLabFallback,
    ),
  ]);

  if (!arisRaw && !stratLabRaw) return null;

  const byYearRound = new Map<string, IndexedPirelliRecord>();
  const byYearCircuit = new Map<string, PirelliAllocationInfo>();
  const byYearEvent = new Map<string, PirelliAllocationInfo>();

  // 1. Seed from F1-StratLab first (complete 2023-2025 coverage by city/location)
  if (stratLabRaw && typeof stratLabRaw === "object") {
    for (const [yearKey, yearVal] of Object.entries(stratLabRaw)) {
      if (!/^\d{4}$/.test(yearKey) || !yearVal || typeof yearVal !== "object" || Array.isArray(yearVal)) {
        continue;
      }
      const year = Number.parseInt(yearKey, 10);
      const eventsMap = yearVal as RawStratLabYearMap;
      for (const [eventName, compounds] of Object.entries(eventsMap)) {
        if (
          !compounds ||
          typeof compounds.HARD !== "string" ||
          typeof compounds.MEDIUM !== "string" ||
          typeof compounds.SOFT !== "string"
        ) {
          continue;
        }
        const info: PirelliAllocationInfo = {
          hard: compounds.HARD.trim().toUpperCase(),
          medium: compounds.MEDIUM.trim().toUpperCase(),
          soft: compounds.SOFT.trim().toUpperCase(),
          era: year >= 2023 && year <= 2025 ? "2023-2025" : null,
          sourceUrl: "https://github.com/VforVitorio/F1-StratLab",
        };
        const norm = normalizeEventKey(eventName);
        if (norm) {
          byYearEvent.set(`${year}:${norm}`, info);
          const inferredCircuit = inferCircuitFromEventName(norm, year);
          if (inferredCircuit) {
            byYearCircuit.set(`${year}:${inferredCircuit}`, info);
          }
        }
      }
    }
  }

  // 2. Overlay ARIS nominations (2021-2026 R14; includes exact round, era, and official Pirelli press URL)
  if (arisRaw && Array.isArray(arisRaw.nominations)) {
    for (const item of arisRaw.nominations) {
      if (
        !item ||
        typeof item.year !== "number" ||
        typeof item.hard !== "string" ||
        typeof item.medium !== "string" ||
        typeof item.soft !== "string"
      ) {
        continue;
      }
      const info: PirelliAllocationInfo = {
        hard: item.hard.trim().toUpperCase(),
        medium: item.medium.trim().toUpperCase(),
        soft: item.soft.trim().toUpperCase(),
        era: typeof item.era === "string" && item.era.trim() ? item.era.trim() : null,
        sourceUrl:
          typeof item.source_url === "string" && item.source_url.trim()
            ? item.source_url.trim()
            : null,
      };
      const norm = typeof item.event === "string" ? normalizeEventKey(item.event) : "";
      const inferredCircuitId = norm ? inferCircuitFromEventName(norm, item.year) : null;

      if (typeof item.round === "number" && Number.isFinite(item.round)) {
        byYearRound.set(`${item.year}:${item.round}`, { info, inferredCircuitId });
      }
      if (norm) {
        byYearEvent.set(`${item.year}:${norm}`, info);
      }
      if (inferredCircuitId) {
        byYearCircuit.set(`${item.year}:${inferredCircuitId}`, info);
      }
    }
  }

  const dataset: PirelliAllocationDataset = {
    byYearRound,
    byYearCircuit,
    byYearEvent,
  };
  setIsolateMemo(memoKey, dataset);
  return dataset;
}

export function lookupPirelliAllocation(
  dataset: PirelliAllocationDataset | null,
  params: {
    year: number;
    round: number;
    circuitId?: string | null;
    placeName?: string | null;
    shortName?: string | null;
    tiEventName?: string | null;
  },
): PirelliAllocationInfo | null {
  if (!dataset) return null;

  // 1. Exact (year, round) lookup from ARIS (verify no circuit conflict)
  const byRound = dataset.byYearRound.get(`${params.year}:${params.round}`);
  if (byRound) {
    if (
      !params.circuitId ||
      !byRound.inferredCircuitId ||
      byRound.inferredCircuitId === params.circuitId
    ) {
      return byRound.info;
    }
  }

  // 2. Canonical (year, circuitId) lookup (covers both StratLab & ARIS reliably)
  if (params.circuitId) {
    const byCircuit = dataset.byYearCircuit.get(`${params.year}:${params.circuitId}`);
    if (byCircuit) return byCircuit;
  }

  // 3. Normalized placeName / eventName lookup (skip loose GP name fallback when circuit is Sepang)
  const candidates: Array<string | null | undefined> =
    params.circuitId === "sepang"
      ? [params.placeName]
      : [params.placeName, params.tiEventName, params.shortName];

  for (const raw of candidates) {
    if (!raw) continue;
    const norm = normalizeEventKey(raw);
    if (!norm) continue;
    const direct = dataset.byYearEvent.get(`${params.year}:${norm}`);
    if (direct) return direct;
    const mappedCircuit = NORMALIZED_NAME_TO_CIRCUIT_ID[norm];
    if (mappedCircuit && (!params.circuitId || mappedCircuit === params.circuitId)) {
      const viaAlias = dataset.byYearCircuit.get(`${params.year}:${mappedCircuit}`);
      if (viaAlias) return viaAlias;
    }
  }

  return null;
}

// ============================================================
// 4. Bacinger Circuit GeoJSON Streaming Proxy (7-day edge cache)
// ============================================================

export async function fetchBacingerCircuitGeoJsonCached(
  c: Context<{ Bindings: Env }>,
): Promise<{ ok: true; response: Response } | { ok: false; status: number }> {
  const cache = getDefaultCache();
  const cacheKey = buildCacheKey(c, "/__ext_cache/bacinger/f1-circuits.v1.geojson");

  const cached = await safeCacheMatch(cache, cacheKey);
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
    };
  }

  const fetched = await fetchWithFallback(
    URLS.bacingerGeoJsonPrimary,
    URLS.bacingerGeoJsonFallback,
  );
  if (!fetched) {
    return { ok: false, status: 502 };
  }

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": GEOJSON_CACHE_CONTROL,
    "X-Upstream-Source": fetched.source,
    "X-Cache": "MISS",
  });

  const outResponse = new Response(fetched.response.body, {
    status: 200,
    headers,
  });

  if (cache) {
    safeCachePut(c, cache, cacheKey, outResponse.clone());
  }

  return {
    ok: true,
    response: await finalizeMethodResponse(c, outResponse),
  };
}
