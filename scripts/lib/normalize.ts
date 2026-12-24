export function stripDiacritics(input: string): string {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function normalizeKey(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function parseInteger(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseFloatSafe(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const parsed = Number.parseFloat(String(value).trim());
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parses a time string such as "21.456", "1:02.123", or "1:23:06.801" into seconds.
 */
export function parseTimeTextToSeconds(timeText: string | null | undefined): number | null {
  if (!timeText) return null;
  const cleaned = timeText.trim();
  if (!cleaned) return null;

  const parts = cleaned.split(":");
  if (parts.length === 1) {
    return parseFloatSafe(parts[0]);
  }
  if (parts.length === 2) {
    const mins = parseFloatSafe(parts[0]);
    const secs = parseFloatSafe(parts[1]);
    if (mins === null || secs === null) return null;
    return Number((mins * 60 + secs).toFixed(3));
  }
  if (parts.length === 3) {
    const hours = parseFloatSafe(parts[0]);
    const mins = parseFloatSafe(parts[1]);
    const secs = parseFloatSafe(parts[2]);
    if (hours === null || mins === null || secs === null) return null;
    return Number((hours * 3600 + mins * 60 + secs).toFixed(3));
  }
  return null;
}

/**
 * Explicit GP ID -> ordered preferred TracingInsights / PitStops event folder names.
 * Handles 2026 quirks (e.g. Bahrain GP held at Sepang, Barcelona vs Spain Madrid)
 * and historical naming variations across seasons.
 */
const GP_EXPLICIT_CANDIDATES: Record<string, string[]> = {
  bahrain: ["Bahrain Grand Prix"],
  "barcelona-catalunya": ["Barcelona Grand Prix", "Barcelona-Catalunya Grand Prix"],
  barcelona: ["Barcelona Grand Prix", "Barcelona-Catalunya Grand Prix"],
  spain: ["Spanish Grand Prix"],
  "great-britain": ["British Grand Prix"],
  netherlands: ["Dutch Grand Prix"],
  "sao-paulo": ["São Paulo Grand Prix", "Sao Paulo Grand Prix", "Brazil Grand Prix", "Brazilian Grand Prix"],
  brazil: ["São Paulo Grand Prix", "Sao Paulo Grand Prix", "Brazil Grand Prix", "Brazilian Grand Prix"],
  mexico: ["Mexico City Grand Prix", "Mexican Grand Prix"],
  "mexico-city": ["Mexico City Grand Prix", "Mexican Grand Prix"],
  "united-states": ["United States Grand Prix"],
  "emilia-romagna": ["Emilia Romagna Grand Prix", "Emilia-Romagna Grand Prix"],
  "saudi-arabia": ["Saudi Arabian Grand Prix", "Saudi Arabia Grand Prix"],
  "las-vegas": ["Las Vegas Grand Prix"],
  "abu-dhabi": ["Abu Dhabi Grand Prix"],
  miami: ["Miami Grand Prix"],
  australia: ["Australian Grand Prix"],
  china: ["Chinese Grand Prix"],
  japan: ["Japanese Grand Prix"],
  canada: ["Canadian Grand Prix"],
  monaco: ["Monaco Grand Prix"],
  austria: ["Austrian Grand Prix"],
  belgium: ["Belgian Grand Prix"],
  hungary: ["Hungarian Grand Prix"],
  italy: ["Italian Grand Prix"],
  azerbaijan: ["Azerbaijan Grand Prix"],
  singapore: ["Singapore Grand Prix"],
  qatar: ["Qatar Grand Prix"],
  // 2018-2021 one-off & historical Grands Prix
  "70th-anniversary": ["70th Anniversary Grand Prix"],
  styria: ["Styrian Grand Prix", "Styria Grand Prix"],
  tuscany: ["Tuscan Grand Prix", "Tuscany Grand Prix"],
  eifel: ["Eifel Grand Prix"],
  portugal: ["Portuguese Grand Prix", "Portugal Grand Prix"],
  turkey: ["Turkish Grand Prix", "Turkey Grand Prix"],
  sakhir: ["Sakhir Grand Prix"],
  russia: ["Russian Grand Prix", "Russia Grand Prix"],
  france: ["French Grand Prix", "France Grand Prix"],
  germany: ["German Grand Prix", "Germany Grand Prix"],
};

export interface RaceMatchContext {
  grandPrixId: string;
  gpName?: string | null;
  gpFullName?: string | null;
  officialName?: string | null;
  circuitId?: string | null;
}

/**
 * Matches an f1db race against a list of candidate names (e.g., TracingInsights GP folder names
 * or PitStops JSON filenames stripped of `.json`).
 */
export function matchEventName(
  race: RaceMatchContext,
  candidates: readonly string[],
): string | null {
  if (candidates.length === 0) return null;

  const normalizedMap = new Map<string, string>();
  for (const c of candidates) {
    const clean = c.replace(/\.json$/i, "");
    normalizedMap.set(normalizeKey(clean), c);
  }

  // 1. Explicit GP ID overrides (ordered preference)
  const explicit = GP_EXPLICIT_CANDIDATES[race.grandPrixId.toLowerCase()];
  if (explicit) {
    for (const target of explicit) {
      const hit = normalizedMap.get(normalizeKey(target));
      if (hit) return hit;
    }
  }

  // 2. Direct matches on f1db Grand Prix fullName / name + "Grand Prix" / grandPrixId + "Grand Prix"
  const probes: string[] = [];
  if (race.gpFullName) probes.push(race.gpFullName);
  if (race.gpName) {
    probes.push(`${race.gpName} Grand Prix`);
    probes.push(race.gpName);
  }
  probes.push(`${race.grandPrixId.replace(/-/g, " ")} Grand Prix`);

  for (const probe of probes) {
    const hit = normalizedMap.get(normalizeKey(probe));
    if (hit) return hit;
  }

  // 3. Substring / token match against officialName (excluding ambiguous words like "grand prix", "formula")
  if (race.officialName) {
    const officialNorm = normalizeKey(race.officialName);
    for (const [normCandidate, rawCandidate] of normalizedMap.entries()) {
      const stripped = normCandidate.replace(/\bgrand prix\b/g, "").trim();
      if (stripped.length >= 4 && officialNorm.includes(stripped)) {
        return rawCandidate;
      }
    }
  }

  return null;
}

const CONSTRUCTOR_ALIASES: Record<string, string> = {
  mercedes: "mercedes",
  "mercedes amg": "mercedes",
  "mercedes amg petronas": "mercedes",
  "mercedes amg petronas f1 team": "mercedes",
  ferrari: "ferrari",
  "scuderia ferrari": "ferrari",
  "scuderia ferrari hp": "ferrari",
  mclaren: "mclaren",
  "mclaren formula 1 team": "mclaren",
  "red bull": "red-bull",
  "red bull racing": "red-bull",
  "oracle red bull racing": "red-bull",
  "aston martin": "aston-martin",
  "aston martin aramco": "aston-martin",
  "aston martin aramco f1 team": "aston-martin",
  alpine: "alpine",
  "bwt alpine": "alpine",
  "bwt alpine f1 team": "alpine",
  "bwt alpine formula one team": "alpine",
  williams: "williams",
  "williams racing": "williams",
  "atlassian williams": "williams",
  "racing bulls": "racing-bulls",
  "visa cash app racing bulls": "racing-bulls",
  "visa cash app racing bulls f1 team": "racing-bulls",
  "visa cash app rb": "racing-bulls",
  "visa cash app rb f1 team": "racing-bulls",
  rb: "rb",
  "rb f1 team": "rb",
  vcarb: "racing-bulls",
  haas: "haas",
  "haas f1 team": "haas",
  "moneygram haas": "haas",
  "moneygram haas f1 team": "haas",
  "tgr haas": "haas",
  audi: "audi",
  "audi revolut": "audi",
  cadillac: "cadillac",
  // 2018-2025 Historical Constructors
  "kick sauber": "kick-sauber",
  "kick sauber f1 team": "kick-sauber",
  "stake f1 team kick sauber": "kick-sauber",
  "stake f1 team": "kick-sauber",
  sauber: "kick-sauber",
  "sauber f1 team": "sauber",
  "alfa romeo": "alfa-romeo",
  "alfa romeo racing": "alfa-romeo",
  "alfa romeo racing orlen": "alfa-romeo",
  "alfa romeo f1 team orlen": "alfa-romeo",
  "alfa romeo f1 team stake": "alfa-romeo",
  "alfa romeo sauber": "sauber",
  alphatauri: "alphatauri",
  "alpha tauri": "alphatauri",
  "scuderia alphatauri": "alphatauri",
  "scuderia alphatauri honda": "alphatauri",
  "scuderia alphatauri rbpt": "alphatauri",
  "toro rosso": "toro-rosso",
  "scuderia toro rosso": "toro-rosso",
  "red bull toro rosso honda": "toro-rosso",
  renault: "renault",
  "renault f1 team": "renault",
  "renault sport": "renault",
  "renault sport formula one team": "renault",
  "renault dp world f1 team": "renault",
  "racing point": "racing-point",
  "racing point f1 team": "racing-point",
  "bwt racing point": "racing-point",
  "bwt racing point f1 team": "racing-point",
  "sportpesa racing point": "racing-point",
  "force india": "force-india",
  "force india f1 team": "force-india",
  "sahara force india": "force-india",
  "sahara force india f1 team": "force-india",
  "racing point force india": "force-india",
};

export function matchConstructorId(
  teamName: string | null | undefined,
  seasonConstructors: ReadonlyMap<string, { id: string; name: string; fullName: string }>,
): string | null {
  if (!teamName) return null;
  const norm = normalizeKey(teamName);
  if (!norm) return null;

  // Direct id match
  const slug = norm.replace(/\s+/g, "-");
  if (seasonConstructors.has(slug)) {
    return slug;
  }

  // Explicit alias map -> verify exists in seasonConstructors (with rb <-> racing-bulls & sauber <-> kick-sauber fallback)
  const aliased = CONSTRUCTOR_ALIASES[norm];
  if (aliased) {
    if (seasonConstructors.has(aliased)) return aliased;
    if (aliased === "racing-bulls" && seasonConstructors.has("rb")) return "rb";
    if (aliased === "rb" && seasonConstructors.has("racing-bulls")) return "racing-bulls";
    if (aliased === "kick-sauber" && seasonConstructors.has("sauber")) return "sauber";
    if (aliased === "sauber" && seasonConstructors.has("kick-sauber")) return "kick-sauber";
  }

  // Check exact / contains match against season constructor names
  for (const [id, info] of seasonConstructors.entries()) {
    const idNorm = normalizeKey(id);
    const nameNorm = normalizeKey(info.name);
    const fullNorm = normalizeKey(info.fullName);
    if (norm === idNorm || norm === nameNorm || norm === fullNorm) {
      return id;
    }
  }

  for (const [id, info] of seasonConstructors.entries()) {
    const nameNorm = normalizeKey(info.name);
    const fullNorm = normalizeKey(info.fullName);
    if (
      (nameNorm.length >= 3 && norm.includes(nameNorm)) ||
      (norm.length >= 3 && (nameNorm.includes(norm) || fullNorm.includes(norm)))
    ) {
      return id;
    }
  }

  return aliased ?? null;
}

export interface DriverMatchCandidate {
  driverId: string;
  driverCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  constructorIds: Set<string>;
}

const DRIVER_SURNAME_ALIASES: Record<string, string> = {
  mag: "magnussen",
  manussen: "magnussen",
  lerclerc: "leclerc",
};

/**
 * Matches a DHL PitStops driver surname (e.g. "Hulkenberg", "Sainz", "Perez", "Camara", "Hirakawa")
 * to an entrant driver in the season, using constructorId as tie-breaker if multiple drivers share a surname.
 */
export function matchDriverBySurname(
  surname: string,
  constructorId: string | null,
  candidates: readonly DriverMatchCandidate[],
): DriverMatchCandidate | null {
  const rawTarget = normalizeKey(surname).replace(/\bjr\b/g, "").trim();
  if (!rawTarget) return null;
  const target = DRIVER_SURNAME_ALIASES[rawTarget] ?? rawTarget;

  const exactMatches: DriverMatchCandidate[] = [];
  const partialMatches: DriverMatchCandidate[] = [];

  for (const c of candidates) {
    const lastNorm = normalizeKey(c.lastName).replace(/\bjr\b/g, "").trim();
    const fullNorm = normalizeKey(c.fullName).replace(/\bjr\b/g, "").trim();
    const idNorm = normalizeKey(c.driverId).replace(/\bjr\b/g, "").trim();

    if (lastNorm === target || fullNorm === target) {
      exactMatches.push(c);
    } else if (
      lastNorm.split(" ").includes(target) ||
      fullNorm.endsWith(` ${target}`) ||
      idNorm.endsWith(` ${target}`)
    ) {
      partialMatches.push(c);
    }
  }

  const pool = exactMatches.length > 0 ? exactMatches : partialMatches;
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  if (constructorId) {
    const teamMatch = pool.find((c) => c.constructorIds.has(constructorId));
    if (teamMatch) return teamMatch;
  }

  return pool[0];
}

export type SqlPrimitive = string | number | boolean | null | undefined;

export function sqlVal(value: SqlPrimitive): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "NULL";
  }
  return `'${value.replace(/'/g, "''")}'`;
}

export function buildInsertChunks(
  table: string,
  columns: readonly string[],
  rows: ReadonlyArray<readonly SqlPrimitive[]>,
  options: { orReplace?: boolean; orIgnore?: boolean; chunkSize?: number } = {},
): string[] {
  if (rows.length === 0) return [];
  const verb = options.orIgnore
    ? "INSERT OR IGNORE INTO"
    : options.orReplace === false
      ? "INSERT INTO"
      : "INSERT OR REPLACE INTO";
  const chunkSize = options.chunkSize ?? 25;
  const colList = columns.join(", ");
  const statements: string[] = [];

  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const valuesSql = slice
      .map((row) => `(${row.map((v) => sqlVal(v)).join(", ")})`)
      .join(",\n  ");
    statements.push(`${verb} ${table} (${colList}) VALUES\n  ${valuesSql};`);
  }

  return statements;
}
