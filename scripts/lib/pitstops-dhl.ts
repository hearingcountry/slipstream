import {
  fetchJson,
  fetchJsonWithFallback,
  getGithubHeaders,
  mapWithConcurrency,
} from "./http.ts";
import {
  matchConstructorId,
  matchDriverBySurname,
  matchEventName,
  parseFloatSafe,
  parseInteger,
  type DriverMatchCandidate,
  type RaceMatchContext,
} from "./normalize.ts";

interface GithubContentEntry {
  name: string;
  type: string;
  size?: number;
}

interface RawDhlPitStopRow {
  "Pos."?: number | string;
  Pos?: number | string;
  Position?: number | string;
  Team?: string;
  Driver?: string;
  "Time (sec)"?: number | string;
  Time?: number | string;
  Lap?: number | string;
  Points?: number | string;
}

export interface NormalizedDhlPitStop {
  seasonYear: number;
  round: number;
  position: number;
  driverId: string | null;
  driverCode: string | null;
  driverSurname: string;
  constructorId: string | null;
  teamName: string;
  lap: number;
  durationSec: number;
  dhlPoints: number;
}

export interface DhlPitStopsResult {
  rows: NormalizedDhlPitStop[];
  raceFileByRound: Map<number, string>;
  unmatchedDrivers: string[];
  unmatchedTeams: string[];
  skippedEmptyFiles: string[];
}

export async function loadDhlPitStopsForSeason(
  season: number,
  races: ReadonlyArray<RaceMatchContext & { round: number }>,
  seasonConstructors: ReadonlyMap<string, { id: string; name: string; fullName: string }>,
  driverCandidates: readonly DriverMatchCandidate[],
): Promise<DhlPitStopsResult> {
  const entries = await fetchJson<GithubContentEntry[]>(
    `https://api.github.com/repos/TracingInsights-Archive/PitStops/contents/${season}`,
    { headers: getGithubHeaders(), allow404: true },
  );

  if (!entries || entries.length === 0) {
    console.warn(`[dhl] No pit stop files found for season ${season} in TracingInsights-Archive/PitStops`);
    return {
      rows: [],
      raceFileByRound: new Map(),
      unmatchedDrivers: [],
      unmatchedTeams: [],
      skippedEmptyFiles: [],
    };
  }

  const jsonFiles = entries
    .filter((e) => e.type === "file" && e.name.endsWith(".json"))
    .map((e) => e.name);

  console.log(`[dhl] Found ${jsonFiles.length} JSON files for ${season}`);

  // Map each race to its PitStops filename
  const raceFileByRound = new Map<number, string>();
  const fileToRound = new Map<string, number>();

  for (const race of races) {
    const matched = matchEventName(race, jsonFiles);
    if (matched) {
      raceFileByRound.set(race.round, matched);
      fileToRound.set(matched, race.round);
    }
  }

  const rows: NormalizedDhlPitStop[] = [];
  const unmatchedDriversSet = new Set<string>();
  const unmatchedTeamsSet = new Set<string>();
  const skippedEmptyFiles: string[] = [];

  await mapWithConcurrency(jsonFiles, 6, async (fileName) => {
    const urls = [
      `https://raw.githubusercontent.com/TracingInsights-Archive/PitStops/main/${season}/${encodeURIComponent(fileName)}`,
      `https://cdn.jsdelivr.net/gh/TracingInsights-Archive/PitStops@main/${season}/${encodeURIComponent(fileName)}`,
    ];

    const data = await fetchJsonWithFallback<RawDhlPitStopRow[]>(urls, {
      allow404: true,
      retries: 3,
    });

    if (!Array.isArray(data) || data.length === 0) {
      skippedEmptyFiles.push(fileName);
      return;
    }

    const round = fileToRound.get(fileName);
    if (round === undefined) {
      console.warn(`[dhl] Warning: Non-empty pit stop file "${fileName}" did not match any ${season} race`);
      return;
    }

    for (let idx = 0; idx < data.length; idx++) {
      const raw = data[idx];
      const position =
        parseInteger(raw["Pos."] ?? raw.Pos ?? raw.Position) ?? idx + 1;
      const teamName = String(raw.Team ?? "").trim();
      const driverSurname = String(raw.Driver ?? "").trim();
      const lap = parseInteger(raw.Lap) ?? 0;
      const durationSec = parseFloatSafe(raw["Time (sec)"] ?? raw.Time);
      const dhlPoints = parseInteger(raw.Points) ?? 0;

      if (!driverSurname || durationSec === null) {
        continue;
      }

      const constructorId = matchConstructorId(teamName, seasonConstructors);
      if (!constructorId && teamName) {
        unmatchedTeamsSet.add(teamName);
      }

      const matchedDriver = matchDriverBySurname(
        driverSurname,
        constructorId,
        driverCandidates,
      );
      if (!matchedDriver) {
        unmatchedDriversSet.add(`${driverSurname} (${teamName})`);
      }

      rows.push({
        seasonYear: season,
        round,
        position,
        driverId: matchedDriver?.driverId ?? null,
        driverCode: matchedDriver?.driverCode ?? null,
        driverSurname,
        constructorId,
        teamName,
        lap,
        durationSec: Number(durationSec.toFixed(3)),
        dhlPoints,
      });
    }
  });

  // Sort deterministically by round, position, lap
  rows.sort((a, b) => a.round - b.round || a.position - b.position || a.lap - b.lap);

  // Remove skipped empty files from raceFileByRound if any accidentally mapped
  const skippedSet = new Set(skippedEmptyFiles);
  for (const [round, fName] of [...raceFileByRound.entries()]) {
    if (skippedSet.has(fName)) {
      raceFileByRound.delete(round);
    }
  }

  console.log(
    `[dhl] Loaded ${rows.length} pit stop rows across ${raceFileByRound.size} races (skipped empty: ${skippedEmptyFiles.join(", ") || "none"})`,
  );

  return {
    rows,
    raceFileByRound,
    unmatchedDrivers: [...unmatchedDriversSet],
    unmatchedTeams: [...unmatchedTeamsSet],
    skippedEmptyFiles,
  };
}
