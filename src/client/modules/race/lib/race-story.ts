import type { DhlPitStopRow, RaceResultRow } from "@shared/types";
import type { ParsedLap, TrackStatusBand } from "@/modules/race/components/race-utils";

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
  pitStops: Pick<DhlPitStopRow, "driverSurname" | "lap" | "durationSec">[];
  laps: Pick<ParsedLap, "driverCode" | "lap" | "position" | "timeSec">[];
  bands: Pick<TrackStatusBand, "startLap" | "endLap" | "status">[];
  hasRain: boolean;
  rainShare: number;
}


const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function surname(name: string): string {
  // Keeps "de Angelis", "von Trips" and "Sainz Jr." whole.
  return name.trim().match(/\s((?:(?:d[aei]|del|van|von|der|den|la)\s+)*\S+(?:\s+[JS]r\.?)?)$/i)?.[1] ?? name;
}

function parseLapTime(text: string | null): number | null {
  const m = text?.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : null;
}

function margin(second: RaceResultRow | undefined): string | null {
  if (!second) return null;
  if (second.gapMillis != null && second.gapMillis > 0) return `${(second.gapMillis / 1000).toFixed(3)}s`;
  const lapsDown = second.gapText?.match(/^\+?(\d+) laps?$/i);
  return lapsDown ? plural(Number(lapsDown[1]), "lap") : null;
}

/** Facts for the top of the Result tab. Every line is derived from data present for this session, otherwise omitted. */
export function buildRaceStory(input: RaceStoryInput): StoryLine[] {
  const { session, results, pitStops, laps, bands } = input;
  if (session !== "Race" && session !== "Sprint") return [];
  // Two drivers can win one race: until 1957 they could share a car.
  const [winner, ...coWinners] = results.filter((r) => r.positionNumber === 1);
  if (!winner) return [];
  const lines: StoryLine[] = [];
  const noun = session.toLowerCase();

  // Winner, margin and where they started.
  const grid = winner.gridPosition != null && winner.gridPosition > 0 ? winner.gridPosition : null;
  const gap = margin(results.find((r) => r.positionNumber === 2));
  let head = `${[winner, ...coWinners].map((r) => surname(r.driverName)).join(" and ")} won the ${noun}`;
  if (grid === 1) head += " from pole";
  if (gap) head += ` by ${gap}`;
  if (grid != null && grid > 1) head += `, up ${plural(grid - 1, "place")} from P${grid}`;
  // "Led" is claimed only when the lap-by-lap data has a P1 entry for every lap of the winner's race.
  const total = winner.laps ?? 0;
  const ahead = new Set(laps.filter((l) => l.driverCode === winner.driverCode && l.position === 1).map((l) => l.lap));
  const leadAtEnd = grid === 1 && total > 0 && Array.from({ length: total }, (_, i) => i + 1).every((n) => ahead.has(n));
  if (leadAtEnd) head += `, ahead at the end of all ${total} laps`;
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
      text: `Biggest climb: ${surname(mover.driverName)}, P${mover.gridPosition} to P${mover.positionNumber} (+${best}).`,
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
    return `${plural(n, "lap")}: ${ranges.join(", ")}${list.length > 3 ? ", …" : ""}`;
  };
  const parts = [
    sc.length > 0 && `${plural(sc.length, "safety car")} (${span(sc)})`,
    vsc.length > 0 && `${plural(vsc.length, "VSC")} (${span(vsc)})`,
    red.length > 0 && `${plural(red.length, "red flag")} (${span(red)})`,
  ].filter(Boolean);
  if (parts.length > 0) {
    const first = [...sc, ...vsc, ...red].sort((a, b) => a.startLap - b.startLap)[0];
    lines.push({ key: "neutral", text: `${parts.join(", ")}.`, lap: first.startLap });
  }

  // Fastest pit stop (Grand Prix only).
  if (session === "Race") {
    const stop = pitStops.filter((s) => s.durationSec > 0).sort((a, b) => a.durationSec - b.durationSec)[0];
    if (stop) {
      lines.push({ key: "pit", text: `Fastest pit stop: ${stop.driverSurname}, ${stop.durationSec.toFixed(2)}s.`, lap: stop.lap });
    }
  }

  // Fastest lap holder; the lap number only when the lap data holds a matching time.
  const fl = results.find((r) => r.fastestLap && r.fastestLapTime);
  if (fl) {
    const target = parseLapTime(fl.fastestLapTime);
    const hit = target == null ? null : laps.find((l) => l.driverCode === fl.driverCode && l.timeSec != null && Math.abs(l.timeSec - target) < 0.002);
    lines.push({ key: "fastest", text: `Fastest lap: ${surname(fl.driverName)}, ${fl.fastestLapTime}.`, lap: hit?.lap ?? null });
  }

  if (input.hasRain) {
    lines.push({ key: "wet", text: `Wet ${noun}: rain in ${Math.round(input.rainShare * 100)}% of the weather readings.`, lap: null });
  }

  // Points for the top three classified scorers. Championship standings are not in this input, so no lead change is claimed.
  const scorers = results
    .filter((r) => r.positionNumber != null && r.points > 0)
    .sort((a, b) => (a.positionNumber ?? 0) - (b.positionNumber ?? 0))
    .slice(0, 3);
  if (scorers.length > 0) {
    lines.push({ key: "points", text: `Points: ${scorers.map((r) => `${surname(r.driverName)} ${r.points}`).join(", ")}.`, lap: null });
  }
  return lines;
}
