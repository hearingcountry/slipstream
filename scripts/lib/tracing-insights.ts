import { SESSION_ORDER } from "../../src/shared/f1-constants.ts";
import type { RaceSessionData } from "../../src/shared/types.ts";
import {
  fetchJson,
  fetchJsonWithFallback,
  getGithubHeaders,
  mapWithConcurrency,
} from "./http.ts";
import { matchEventName, type RaceMatchContext } from "./normalize.ts";

interface JsDelivrResolved {
  version?: string;
}

interface GithubContentEntry {
  name: string;
  type: "dir" | "file" | string;
  sha: string;
}

interface GithubTree {
  tree: Array<{ path: string; type: string; size?: number }>;
  truncated: boolean;
}

interface GithubReleaseLite {
  tag_name: string;
  draft: boolean;
}

export interface TiDriverRaw {
  driver: string;
  team: string;
  dn?: string | number;
  fn?: string;
  ln?: string;
  tc?: string;
  url?: string;
}

interface TiDriversFile {
  drivers?: TiDriverRaw[];
}

interface TiOvertakesFile {
  events?: {
    t?: number[];
    x?: number[];
  };
  totals?: {
    made?: number[];
    lost?: number[];
  };
}

export interface TiManifestDriver {
  driver: string;
  team: string;
  fn?: string;
  ln?: string;
  file: string;
  source?: string;
}

export interface TiManifestCar {
  team: string;
  file: string;
  source?: string;
}

export interface TiImagesManifest {
  drivers?: TiManifestDriver[];
  headshots?: TiManifestDriver[];
  cars?: TiManifestCar[];
}

export interface TiRaceEnrichment {
  round: number;
  eventName: string | null;
  sessions: string[];
  raceData: RaceSessionData | null;
  overtakesCount: number | null;
}

export interface TiSeasonBundle {
  repo: string;
  releaseTag: string;
  raceEnrichments: Map<number, TiRaceEnrichment>;
  driverEntries: TiDriverRaw[];
  manifest: TiImagesManifest | null;
}

const IGNORED_ROOT_DIRS = new Set([
  "cache",
  "cache_preseason",
  "fastf1_cache",
  "images",
  "schemas",
  "sections",
]);

const VALID_SESSIONS_SET = new Set<string>(SESSION_ORDER);
const SESSION_ORDER_INDEX = new Map<string, number>(
  SESSION_ORDER.map((s, idx) => [s, idx]),
);

function buildTiUrls(season: number, tag: string, repoRelativePath: string): string[] {
  const encodedPath = repoRelativePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return [
    `https://cdn.jsdelivr.net/gh/TracingInsights/${season}@${encodeURIComponent(tag)}/${encodedPath}`,
    `https://raw.githubusercontent.com/TracingInsights/${season}/${encodeURIComponent(tag)}/${encodedPath}`,
  ];
}

export async function resolveTiReleaseTag(season: number): Promise<string> {
  // Prefer the upstream release list before falling back to CDN metadata.
  try {
    const releases = await fetchJson<GithubReleaseLite[]>(
      `https://api.github.com/repos/TracingInsights/${season}/releases?per_page=10`,
      { headers: getGithubHeaders(), allow404: true, retries: 2 },
    );
    const nonDraft = releases?.find((r) => !r.draft);
    if (nonDraft?.tag_name) {
      return nonDraft.tag_name;
    }
  } catch {
    // fallback below
  }

  try {
    const resolved = await fetchJson<JsDelivrResolved>(
      `https://data.jsdelivr.com/v1/packages/gh/TracingInsights/${season}/resolved?specifier=latest`,
      { allow404: true, retries: 2 },
    );
    if (resolved?.version) {
      return resolved.version;
    }
  } catch {
    // fallback below
  }

  return "main";
}

function computeOfficialOvertakeCount(raw: TiOvertakesFile | null): number | null {
  if (!raw) return null;

  // Prefer validated official totals.made sum (excludes pits, SC, retirements, flicker)
  if (Array.isArray(raw.totals?.made) && raw.totals.made.length > 0) {
    let sum = 0;
    for (const v of raw.totals.made) {
      const n = Number(v);
      if (Number.isFinite(n)) sum += n;
    }
    return sum;
  }

  // Fallback: count non-excluded candidate events (x === 0)
  if (Array.isArray(raw.events?.x)) {
    return raw.events.x.filter((code) => code === 0).length;
  }

  // Final fallback for older formats without exclusion codes
  if (Array.isArray(raw.events?.t)) {
    return raw.events.t.length;
  }

  return null;
}

export async function loadTracingInsightsForSeason(
  season: number,
  races: ReadonlyArray<RaceMatchContext & { round: number }>,
): Promise<TiSeasonBundle> {
  const repo = `TracingInsights/${season}`;
  const releaseTag = await resolveTiReleaseTag(season);
  console.log(`[ti] Resolved ${repo} tag: ${releaseTag}`);

  const rootContents = await fetchJson<GithubContentEntry[]>(
    `https://api.github.com/repos/${repo}/contents`,
    { headers: getGithubHeaders(), allow404: true },
  );

  if (!rootContents) {
    console.warn(`[ti] Repository ${repo} not found or empty; skipping TI enrichment`);
    return {
      repo,
      releaseTag,
      raceEnrichments: new Map(),
      driverEntries: [],
      manifest: null,
    };
  }

  const gpFolders = rootContents
    .filter((entry) => {
      if (entry.type !== "dir") return false;
      if (entry.name.startsWith(".")) return false;
      if (entry.name.startsWith("Pre-Season")) return false;
      if (entry.name.startsWith("cache")) return false;
      if (IGNORED_ROOT_DIRS.has(entry.name)) return false;
      return true;
    });
  const gpShas = new Map(gpFolders.map((entry) => [entry.name, entry.sha]));
  const gpNames = [...gpShas.keys()];

  console.log(`[ti] Discovered ${gpFolders.length} GP folders in ${repo}`);

  // Map each f1db race to its TI GP folder
  const mappedRaces = races.map((race) => {
    const matched = matchEventName(race, gpNames);
    if (!matched) {
      console.warn(
        `[ti] Warning: Could not match Round ${race.round} (grandPrixId="${race.grandPrixId}") to any TI folder`,
      );
    }
    return { round: race.round, eventName: matched };
  });

  // Fetch images/manifest.json in parallel with GP session inspection
  const manifestPromise = fetchJsonWithFallback<TiImagesManifest>(
    buildTiUrls(season, releaseTag, "images/manifest.json"),
    { allow404: true, retries: 2 },
  );

  const raceEnrichments = new Map<number, TiRaceEnrichment>();
  const allDriverEntries: TiDriverRaw[] = [];

  await mapWithConcurrency(mappedRaces, 6, async ({ round, eventName }) => {
    if (!eventName) {
      raceEnrichments.set(round, {
        round,
        eventName: null,
        sessions: [],
        raceData: null,
        overtakesCount: null,
      });
      return;
    }

    // An event-sized tree keeps the index bounded even for large season repositories.
    const tree = await fetchJson<GithubTree>(
      `https://api.github.com/repos/${repo}/git/trees/${gpShas.get(eventName)}?recursive=1`,
      { headers: getGithubHeaders(), allow404: true },
    ).catch((error: unknown) => {
      console.warn(`[ti] Coverage index unavailable for ${eventName}: ${String(error)}`);
      return null;
    });
    const completeTree = tree && !tree.truncated ? tree.tree : null;
    const sessionNames = completeTree
      ? completeTree.filter((entry) => entry.type === "tree").map((entry) => entry.path)
      : (await fetchJson<GithubContentEntry[]>(
          `https://api.github.com/repos/${repo}/contents/${encodeURIComponent(eventName)}`,
          { headers: getGithubHeaders(), allow404: true },
        ))?.filter((entry) => entry.type === "dir").map((entry) => entry.name) ?? [];
    const files = completeTree
      ? new Set(completeTree.filter((entry) => entry.type === "blob" && (entry.size ?? 0) > 0)
          .map((entry) => entry.path))
      : null;
    const raceData = files ? {
      lapTiming: files.has("Race/session_laptimes.json"),
      telemetry: [...files].some((file) => /^Race\/[^/]+\/\d+_tel\.json$/.test(file)),
      teamRadio: files.has("Race/team_radio.json"),
    } : null;
    let sessions = sessionNames.filter((name) => VALID_SESSIONS_SET.has(name));

    // 2022 (and earlier): drop stale incomplete "Sprint Qualifying" duplicate when "Sprint" exists
    if (
      season <= 2022 &&
      sessions.includes("Sprint") &&
      sessions.includes("Sprint Qualifying")
    ) {
      sessions = sessions.filter((s) => s !== "Sprint Qualifying");
    }

    // 2021: F1 called the Saturday Sprint race "Sprint Qualifying"; normalize to "Sprint"
    // (Worker maps "Sprint" back to upstream "Sprint Qualifying" when year === 2021)
    if (
      season === 2021 &&
      !sessions.includes("Sprint") &&
      sessions.includes("Sprint Qualifying")
    ) {
      sessions = sessions.map((s) => (s === "Sprint Qualifying" ? "Sprint" : s));
    }

    sessions.sort(
      (a, b) =>
        (SESSION_ORDER_INDEX.get(a) ?? 99) - (SESSION_ORDER_INDEX.get(b) ?? 99),
    );

    // 2. Fetch Race/overtakes.json & Race/drivers.json (or fallback to Qualifying/drivers.json if Race not yet run)
    const hasRace = sessions.includes("Race");
    const driverSession = hasRace
      ? "Race"
      : sessions.includes("Qualifying")
        ? "Qualifying"
        : sessions[sessions.length - 1];
    const upstreamDriverSession =
      season === 2021 && driverSession === "Sprint"
        ? "Sprint Qualifying"
        : driverSession;

    const [overtakesRaw, driversFile] = await Promise.all([
      hasRace
        ? fetchJsonWithFallback<TiOvertakesFile>(
            buildTiUrls(season, releaseTag, `${eventName}/Race/overtakes.json`),
            { allow404: true, retries: 3 },
          )
        : Promise.resolve(null),
      upstreamDriverSession
        ? fetchJsonWithFallback<TiDriversFile>(
            buildTiUrls(
              season,
              releaseTag,
              `${eventName}/${upstreamDriverSession}/drivers.json`,
            ),
            { allow404: true, retries: 3 },
          )
        : Promise.resolve(null),
    ]);

    const overtakesCount = computeOfficialOvertakeCount(overtakesRaw);
    if (driversFile?.drivers) {
      for (const d of driversFile.drivers) {
        allDriverEntries.push(d);
      }
    }

    raceEnrichments.set(round, {
      round,
      eventName,
      sessions,
      raceData,
      overtakesCount,
    });
  });

  const manifest = await manifestPromise;
  console.log(
    `[ti] Enriched ${raceEnrichments.size} rounds, collected ${allDriverEntries.length} session driver entries, manifest=${manifest ? `yes (${manifest.drivers?.length ?? 0} drivers, ${manifest.cars?.length ?? 0} cars)` : "no"}`,
  );

  return {
    repo,
    releaseTag,
    raceEnrichments,
    driverEntries: allDriverEntries,
    manifest,
  };
}
