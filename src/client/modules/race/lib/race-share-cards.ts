import type { RaceResultRow, RaceSummary } from "@shared/types";
import { biggestClimb, type ShareCardInput } from "@/lib/share-card";

/** Result and comeback cards for a race. Empty when the race has no classified results yet. */
export function raceShareCards(race: RaceSummary, results: RaceResultRow[], subtitle: string): ShareCardInput[] {
  if (results.length === 0) return [];
  const nameOf = (code: string | null) => (code ? (results.find((r) => r.driverCode === code)?.driverName ?? code) : null);
  const podium = results
    .filter((r) => r.positionNumber != null && r.positionNumber <= 3)
    .sort((a, b) => (a.positionNumber ?? 0) - (b.positionNumber ?? 0))
    .map((r) => r.driverName);
  const title = race.officialName;
  const cards: ShareCardInput[] = [
    {
      kind: "result",
      title,
      subtitle,
      winner: results.find((r) => r.positionNumber === 1)?.driverName ?? null,
      pole: nameOf(race.poleDriverCode),
      fastestLap: nameOf(race.fastestLapDriverCode),
      podium,
    },
  ];
  const climb = biggestClimb(results);
  if (climb) cards.push({ kind: "comeback", title, subtitle, ...climb });
  return cards;
}
