import { createRoute } from "@hono/zod-openapi";
import { parseRadioClip } from "@shared/radio-clip";
import type { RadioSearchClip } from "@shared/types";
import {
  createOpenAPIApp,
  ErrorResponseSchema,
  RadioSearchQuerySchema,
  RadioSearchResponseSchema,
} from "../../schemas/openapi";
import { D1_CACHE_CONTROL, resolveTeamColor } from "../../services/db-queries";
import { phraseCondition } from "./search";

const PAGE_SIZE = 30;

const searchRadioRoute = createRoute({
  method: "get",
  path: "/radio/search",
  tags: ["Radio"],
  summary: "Search team-radio transcripts",
  description:
    "Finds a phrase, from the start of a word, in the automatic transcripts of race, qualifying and sprint team radio. Lists the newest first, with the driver, race, session and audio path of each clip. Without a phrase it lists the newest clips.",
  request: { query: RadioSearchQuerySchema },
  responses: {
    200: {
      description: "One page of matching clips",
      content: { "application/json": { schema: RadioSearchResponseSchema } },
    },
    400: {
      description: "Invalid query",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

interface TranscriptRow {
  season_year: number;
  clip_file: string;
  transcript: string;
  source: string;
  session: string;
}

interface RaceRow {
  season_year: number;
  round: number;
  short_name: string;
  ti_event_name: string | null;
  date: string;
}

interface EntrantRow {
  season_year: number;
  driver_id: string;
  driver_code: string;
  driver_number: number | null;
  full_name: string;
  constructor_id: string;
  team_color: string;
}

export const radioRoutes = createOpenAPIApp();

radioRoutes.openapi(searchRadioRoute, async (c) => {
  const { q, year, driver, session, page } = c.req.valid("query");

  const where: string[] = [];
  const binds: Array<string | number> = [];
  if (q) {
    // shortcut: this scans the whole table (about 23,000 rows). Move to FTS5 if it grows tenfold.
    const phrase = phraseCondition(q);
    where.push(phrase.sql);
    binds.push(...phrase.binds);
  }
  if (year) {
    where.push("season_year = ?");
    binds.push(year);
  }
  if (driver) {
    // Clip names carry the racing number (LEWHAM01_44_20240526_151201.MP3), which can change each season.
    where.push(
      `EXISTS (SELECT 1 FROM season_entrants se
               WHERE se.driver_id = ? AND se.season_year = radio_transcripts.season_year
                 AND radio_transcripts.clip_file LIKE '%\\_' || se.driver_number || '\\_%' ESCAPE '\\')`,
    );
    binds.push(driver);
  }
  if (session) {
    // "Sprint" also covers "Sprint Qualifying" and "Sprint Shootout".
    where.push("session LIKE ?");
    binds.push(`${session}%`);
  }
  const filter = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [countRes, rowsRes] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM radio_transcripts ${filter}`).bind(...binds),
    // The last 19 characters are the date, the time and ".MP3".
    c.env.DB.prepare(
      `SELECT season_year, clip_file, transcript, source, session FROM radio_transcripts ${filter}
       ORDER BY substr(clip_file, -19) DESC, clip_file LIMIT ? OFFSET ?`,
    ).bind(...binds, PAGE_SIZE, (page - 1) * PAGE_SIZE),
  ]);

  const rows = rowsRes.results as TranscriptRow[];
  const matchedSeasons = [...new Set(rows.map((r) => r.season_year))];
  let raceRows: RaceRow[] = [];
  let entrantRows: EntrantRow[] = [];
  if (matchedSeasons.length > 0) {
    const placeholders = matchedSeasons.map(() => "?").join(", ");
    const [racesRes, entrantsRes] = await c.env.DB.batch([
      c.env.DB.prepare(
        `SELECT season_year, round, short_name, ti_event_name, date FROM races WHERE season_year IN (${placeholders})`,
      ).bind(...matchedSeasons),
      c.env.DB.prepare(
        `SELECT se.season_year, se.driver_id, se.driver_code, se.driver_number, d.full_name, se.constructor_id, se.team_color
         FROM season_entrants se JOIN drivers d ON d.id = se.driver_id
         WHERE se.season_year IN (${placeholders})`,
      ).bind(...matchedSeasons),
    ]);
    raceRows = racesRes.results as RaceRow[];
    entrantRows = entrantsRes.results as EntrantRow[];
  }

  const raceByDate = new Map(raceRows.map((race) => [race.date, race]));
  const entrantByNumber = new Map(
    entrantRows.map((entrant) => [`${entrant.season_year}:${entrant.driver_number}`, entrant]),
  );

  const clips = rows.flatMap((row): RadioSearchClip[] => {
    const clip = parseRadioClip(row.clip_file);
    if (!clip) return [];
    const race = clip.raceDates.map((date) => raceByDate.get(date)).find(Boolean);
    const entrant = entrantByNumber.get(`${row.season_year}:${clip.driverNumber}`);
    // Upstream files the 2018 Australian GP under racing numbers instead of driver codes.
    const folder = race?.season_year === 2018 && race.round === 1 ? clip.driverNumber : entrant?.driver_code;
    return [{
      id: `${row.season_year}/${row.clip_file}`,
      seasonYear: row.season_year,
      round: race?.round ?? null,
      raceName: race?.short_name ?? null,
      session: row.session,
      date: clip.raceDates[0],
      driverId: entrant?.driver_id ?? null,
      driverCode: entrant?.driver_code ?? null,
      driverName: entrant?.full_name ?? null,
      teamColor: entrant ? resolveTeamColor(entrant.constructor_id, entrant.team_color) : null,
      transcript: row.transcript,
      source: row.source,
      audioPath: race?.ti_event_name && folder
        ? `${race.ti_event_name}/${row.session}/${folder}/radio/${row.clip_file.replace(/\.MP3$/, ".mp3")}`
        : null,
    }];
  });

  c.header("Cache-Control", D1_CACHE_CONTROL);
  return c.json({ total: (countRes.results as Array<{ total: number }>)[0]?.total ?? 0, page, pageSize: PAGE_SIZE, clips }, 200);
});
