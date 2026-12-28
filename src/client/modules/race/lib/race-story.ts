import type { DhlPitStopRow, DriverStandingRound, RaceResultRow } from "@shared/types";
import { buildDriverStints, type ParsedLap, type TrackStatusBand } from "@/modules/race/components/race-utils";
import { compoundName, count, DEFAULT_LOCALE, formatNumber, t, type Locale } from "@/lib/i18n";

export interface StoryLine {
  key: string;
  text: string;
  /** Lap the line points at, shown as a small "Lap N" tag. */
  lap: number | null;
}

export interface RaceStoryInput {
  session: string;
  results: RaceResultRow[];
  /** Official DHL pit stops belong to the Grand Prix only, never the Sprint. */
  pitStops: Pick<DhlPitStopRow, "driverCode" | "driverSurname" | "lap" | "durationSec">[];
  laps: Pick<ParsedLap, "driverCode" | "lap" | "position" | "timeSec" | "stint" | "compound" | "tyreLife" | "fresh" | "isPitIn" | "isPitOut">[];
  bands: Pick<TrackStatusBand, "startLap" | "endLap" | "status">[];
  hasRain: boolean;
  rainShare: number;
  /** Round of this race, and the season's per-round driver standings (the championship line; omitted without them). */
  round?: number;
  standings?: Pick<DriverStandingRound, "round" | "position" | "driverId" | "driverName" | "points">[];
}

type StandingsRow = Pick<DriverStandingRound, "round" | "position" | "driverId" | "driverName" | "points">;

/**
 * Leader's points lead over second after `round`, from the official positions. Null when either row is missing or the top two are tied.
 */
function leadAfter(standings: readonly StandingsRow[], round: number): { lead: StandingsRow; gap: number } | null {
  const rows = standings.filter((s) => s.round === round);
  const lead = rows.find((s) => s.position === 1);
  const next = rows.find((s) => s.position === 2);
  if (!lead || !next) return null;
  const gap = Math.round((lead.points - next.points) * 1000) / 1000;
  return gap > 0 ? { lead, gap } : null;
}

/**
 * Championship line for a Race: who leads after this round and by how much, and how that lead moved from the round before.
 * The "from" part is left out when the round before has no standings (round 1, or a gap in the data).
 */
export function championshipLine(standings: readonly StandingsRow[], round: number, locale: Locale): StoryLine | null {
  const now = leadAfter(standings, round);
  if (!now) return null;
  const before = leadAfter(standings, round - 1);
  const name = surname(now.lead.driverName);
  // shortcut: half points (1950s) are printed with a dot even in Indonesian, when the old seasons need a comma.
  const gap = count("point", now.gap, locale);
  let text: string;
  if (!before) text = t("story.champLead", locale, { name, gap });
  else if (before.lead.driverId !== now.lead.driverId) text = t("story.champTakes", locale, { name, gap });
  else if (before.gap === now.gap) text = t("story.champSame", locale, { name, gap });
  else text = t(now.gap > before.gap ? "story.champUp" : "story.champDown", locale, { name, gap, before: before.gap });
  return { key: "championship", text, lap: null };
}


function surname(name: string): string {
  // Keeps "de Angelis", "von Trips" and "Sainz Jr." whole.
  return name.trim().match(/\s((?:(?:d[aei]|del|van|von|der|den|la)\s+)*\S+(?:\s+[JS]r\.?)?)$/i)?.[1] ?? name;
}

function parseLapTime(text: string | null): number | null {
  const m = text?.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : null;
}

function margin(second: RaceResultRow | undefined, locale: Locale): string | null {
  if (!second) return null;
  if (second.gapMillis != null && second.gapMillis > 0) return `${formatNumber(second.gapMillis / 1000, 3, locale)}s`;
  const lapsDown = second.gapText?.match(/^\+?(\d+) laps?$/i);
  return lapsDown ? count("lap", Number(lapsDown[1]), locale) : null;
}

/**
 * Facts for the top of the Result tab. Every line is derived from data present for this session, otherwise omitted.
 * `locale` only changes the wording and number format; the facts are the same.
 */
export function buildRaceStory(input: RaceStoryInput, locale: Locale = DEFAULT_LOCALE): StoryLine[] {
  const { session, results, pitStops, laps, bands } = input;
  if (session !== "Race" && session !== "Sprint") return [];
  // Two drivers can win one race: until 1957 they could share a car.
  const [winner, ...coWinners] = results.filter((r) => r.positionNumber === 1);
  if (!winner) return [];
  const lines: StoryLine[] = [];
  const noun = t(session === "Race" ? "noun.race" : "noun.sprint", locale);

  // Winner, margin and where they started.
  const grid = winner.gridPosition != null && winner.gridPosition > 0 ? winner.gridPosition : null;
  const gap = margin(results.find((r) => r.positionNumber === 2), locale);
  const names = [winner, ...coWinners].map((r) => surname(r.driverName)).join(t("story.and", locale));
  let head = t("story.winner", locale, { names, noun });
  if (grid === 1) head += t("story.fromPole", locale);
  if (gap) head += t("story.byMargin", locale, { gap });
  if (grid != null && grid > 1) head += t("story.climb", locale, { places: count("place", grid - 1, locale), grid });
  // "Led" is claimed only when the lap-by-lap data has a P1 entry for every lap of the winner's race.
  const total = winner.laps ?? 0;
  const ahead = new Set(laps.filter((l) => l.driverCode === winner.driverCode && l.position === 1).map((l) => l.lap));
  const leadAtEnd = grid === 1 && total > 0 && Array.from({ length: total }, (_, i) => i + 1).every((n) => ahead.has(n));
  if (leadAtEnd) head += t("story.leadAll", locale, { total });
  // The finish is the lap the line can link to: the last lap, when the lead claim is made.
  lines.push({ key: "winner", text: `${head}.`, lap: leadAtEnd ? total : null });

  // Biggest climb from the grid among classified finishers, the winner included.
  // Ties go to the better finish, whatever the row order.
  let mover: RaceResultRow | null = null;
  let best = 2; // at least 3 places to be worth a line
  for (const r of results) {
    if (r.positionNumber == null || r.gridPosition == null || r.gridPosition < 1) continue;
    const gained = r.gridPosition - r.positionNumber;
    const tie = gained === best && mover !== null && r.positionNumber < (mover.positionNumber ?? Infinity);
    if (gained > best || tie) {
      best = gained;
      mover = r;
    }
  }
  // The winner's climb is already in the winner line ("up N places from PG"), so no second line.
  if (mover && mover !== winner) {
    lines.push({
      key: "mover",
      text: t("story.biggestClimb", locale, { name: surname(mover.driverName), from: mover.gridPosition ?? "", to: mover.positionNumber ?? "", gained: best }),
      lap: null,
    });
  }

  // Safety car, VSC and red flag periods.
  const sc = bands.filter((b) => b.status === "4").sort((a, b) => a.startLap - b.startLap);
  const vsc = bands.filter((b) => b.status === "6").sort((a, b) => a.startLap - b.startLap);
  const red = bands.filter((b) => b.status === "5");
  const span = (list: typeof bands) => {
    const n = list.reduce((s, b) => s + b.endLap - b.startLap + 1, 0);
    const ranges = list.slice(0, 3).map((b) => (b.endLap > b.startLap ? `${b.startLap}–${b.endLap}` : `${b.startLap}`));
    return `${count("lap", n, locale)}: ${ranges.join(", ")}${list.length > 3 ? ", …" : ""}`;
  };
  const parts = [
    sc.length > 0 && `${count("safetyCar", sc.length, locale)} (${span(sc)})`,
    vsc.length > 0 && `${count("vsc", vsc.length, locale)} (${span(vsc)})`,
    red.length > 0 && `${count("redFlag", red.length, locale)} (${span(red)})`,
  ].filter(Boolean);
  if (parts.length > 0) {
    const first = [...sc, ...vsc, ...red].sort((a, b) => a.startLap - b.startLap)[0];
    lines.push({ key: "neutral", text: `${parts.join(", ")}.`, lap: first.startLap });
  }

  // Winner's stop count from the official DHL list, which holds every stop. No line when the list has none for them: that could mean missing data.
  // lap stays null so the line never becomes a guess-game event.
  if (session === "Race") {
    const stops = pitStops.filter((s) => s.driverCode === winner.driverCode).length;
    if (stops > 0) lines.push({ key: "strategy", text: t("story.strategy", locale, { name: surname(winner.driverName), count: count("stop", stops, locale) }), lap: null });
  }

  // Winner's tyre order from the lap data, only when the stints cover every lap with a known compound. Otherwise no line.
  const stints = buildDriverStints(laps, [winner.driverCode]).get(winner.driverCode) ?? [];
  const covered = stints.length > 0 && total > 0 && stints[0].startLap === 1 && stints[stints.length - 1].endLap === total;
  if (covered && stints.every((s) => s.compound !== "UNKNOWN")) {
    const order = stints.map((s) => compoundName(s.compound, locale)).join(t("story.then", locale));
    lines.push({ key: "tyres", text: t("story.tyres", locale, { order }), lap: null });
  }

  // Fastest pit stop (Grand Prix only).
  if (session === "Race") {
    const stop = pitStops.filter((s) => s.durationSec > 0).sort((a, b) => a.durationSec - b.durationSec)[0];
    if (stop) {
      lines.push({ key: "pit", text: t("story.pit", locale, { name: stop.driverSurname, time: formatNumber(stop.durationSec, 2, locale) }), lap: stop.lap });
    }
  }

  // Fastest lap holder; the lap number only when the lap data holds a matching time.
  const fl = results.find((r) => r.fastestLap && r.fastestLapTime);
  if (fl) {
    const target = parseLapTime(fl.fastestLapTime);
    const hit = target == null ? null : laps.find((l) => l.driverCode === fl.driverCode && l.timeSec != null && Math.abs(l.timeSec - target) < 0.002);
    // Indonesian writes the decimal comma in lap times too; the value itself is the timing feed's.
    const time = locale === "en" ? fl.fastestLapTime : fl.fastestLapTime?.replace(".", ",");
    lines.push({ key: "fastest", text: t("story.fastest", locale, { name: surname(fl.driverName), time: time ?? "" }), lap: hit?.lap ?? null });
  }

  if (input.hasRain) {
    const pct = Math.round(input.rainShare * 100);
    lines.push({ key: "wet", text: t("story.wet", locale, { noun, pct }), lap: null });
  }

  // Points for the top three classified scorers. Championship standings are not in this input, so no lead change is claimed.
  const scorers = results
    .filter((r) => r.positionNumber != null && r.points > 0)
    .sort((a, b) => (a.positionNumber ?? 0) - (b.positionNumber ?? 0))
    .slice(0, 3);
  if (scorers.length > 0) {
    lines.push({ key: "points", text: t("story.points", locale, { list: scorers.map((r) => `${surname(r.driverName)} ${r.points}`).join(", ") }), lap: null });
  }

  // Race only: a round's standings include its sprint and its race, so a Sprint line would claim race points too.
  if (session === "Race" && input.round != null && input.standings) {
    const champ = championshipLine(input.standings, input.round, locale);
    if (champ) lines.push(champ);
  }
  return lines;
}
