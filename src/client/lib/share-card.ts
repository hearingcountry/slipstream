/**
 * Share cards: the text and layout values for one result, comeback, duel or circuit card,
 * in a 9:16 story or a 1:1 square. Pure, so `scripts/check-share-cards.ts` can assert it.
 *
 * Spoiler rule: while `resultVisible` is false, no winner, position, points or wins reach
 * the layout. The caller decides `resultVisible` with `isResultVisible` from spoiler-free.ts.
 */
import type { MessageKey } from "./i18n";
import type { RaceResultRow } from "@shared/types";

export const SHARE_FORMATS = ["story", "square"] as const;
export type ShareFormat = (typeof SHARE_FORMATS)[number];

/** Pixel size of each format. 9:16 is the phone story, 1:1 the square post. */
export const SHARE_FORMAT_SIZE: Record<ShareFormat, { width: number; height: number; ratio: string }> = {
  story: { width: 1080, height: 1920, ratio: "9:16" },
  square: { width: 1080, height: 1080, ratio: "1:1" },
};

/** Source line on every card. Same credit as the footer; F1DB is CC BY 4.0, so the credit must stay. */
export const SHARE_ATTRIBUTION = "Data: F1DB (CC BY 4.0) · Slipstream";

/** Same bar as the Race Story: a climb of fewer places is not a story. */
const MIN_CLIMB = 3;

export type ShareCopy = (key: MessageKey, vars?: Record<string, string | number>) => string;

export interface ShareCardRow {
  label: string;
  value: string;
}

export interface ShareDuelSide {
  name: string;
  points: number;
  wins: number;
  position: number | null;
}

export type ShareCardInput =
  | { kind: "result"; title: string; subtitle: string; winner: string | null; pole: string | null; fastestLap: string | null; podium: string[] }
  | { kind: "comeback"; title: string; subtitle: string; driver: string; grid: number; finish: number }
  | { kind: "duel"; title: string; subtitle: string; a: ShareDuelSide; b: ShareDuelSide }
  | { kind: "circuit"; title: string; subtitle: string; facts: ShareCardRow[] };

export type ShareCardKind = ShareCardInput["kind"];

/** Sizes in PNG pixels. Each format has its own set; the renderer only reads these. */
export interface ShareCardMetrics {
  pad: number;
  top: number;
  eyebrow: number;
  headline: number;
  line: number;
  rowLabel: number;
  rowValue: number;
  gap: number;
  note: number;
  attribution: number;
}

export interface ShareCardLayout {
  kind: ShareCardKind;
  format: ShareFormat;
  width: number;
  height: number;
  metrics: ShareCardMetrics;
  eyebrow: string;
  headline: string;
  lines: string[];
  rows: ShareCardRow[];
  /** Replaces the result when it is withheld. Null when nothing is withheld. */
  note: string | null;
  hidden: boolean;
  attribution: string;
}

const METRICS: Record<ShareFormat, ShareCardMetrics> = {
  story: { pad: 96, top: 360, eyebrow: 40, headline: 96, line: 44, rowLabel: 36, rowValue: 64, gap: 72, note: 40, attribution: 36 },
  square: { pad: 72, top: 150, eyebrow: 36, headline: 80, line: 38, rowLabel: 32, rowValue: 52, gap: 44, note: 36, attribution: 36 },
};

const KIND_KEY: Record<ShareCardKind, MessageKey> = {
  result: "share.kind.result",
  comeback: "share.kind.comeback",
  duel: "share.kind.duel",
  circuit: "share.kind.circuit",
};

/** The biggest climb from the grid in a race, or null when nobody gained enough places. */
export function biggestClimb(results: RaceResultRow[]): { driver: string; grid: number; finish: number } | null {
  let best: { driver: string; grid: number; finish: number; gain: number } | null = null;
  for (const row of results) {
    if (row.positionNumber == null || row.gridPosition == null || row.gridPosition < 1) continue;
    const gain = row.gridPosition - row.positionNumber;
    if (gain < MIN_CLIMB) continue;
    // Ties go to the better finish, as in the Race Story.
    if (!best || gain > best.gain || (gain === best.gain && row.positionNumber < best.finish)) {
      best = { driver: row.driverName, grid: row.gridPosition, finish: row.positionNumber, gain };
    }
  }
  return best && { driver: best.driver, grid: best.grid, finish: best.finish };
}

export function buildShareCard(input: ShareCardInput, format: ShareFormat, resultVisible: boolean, copy: ShareCopy): ShareCardLayout {
  const { width, height } = SHARE_FORMAT_SIZE[format];
  const base = {
    kind: input.kind,
    format,
    width,
    height,
    metrics: METRICS[format],
    eyebrow: copy(KIND_KEY[input.kind]),
    attribution: SHARE_ATTRIBUTION,
  };
  const withheld = (headline: string, lines: string[]): ShareCardLayout => ({
    ...base,
    headline,
    lines,
    rows: [],
    note: copy("share.hidden"),
    hidden: true,
  });
  const shown = (headline: string, lines: string[], rows: ShareCardRow[]): ShareCardLayout => ({
    ...base,
    headline,
    lines,
    rows,
    note: null,
    hidden: false,
  });

  switch (input.kind) {
    case "circuit":
      return shown(input.title, [input.subtitle], input.facts);

    case "result": {
      if (!resultVisible) return withheld(input.title, [input.subtitle]);
      const rows: ShareCardRow[] = [];
      if (input.pole) rows.push({ label: copy("share.row.pole"), value: input.pole });
      if (input.fastestLap) rows.push({ label: copy("share.row.fastestLap"), value: input.fastestLap });
      if (input.podium.length > 0) rows.push({ label: copy("share.row.podium"), value: input.podium.join(" · ") });
      if (!input.winner) return shown(input.title, [input.subtitle], rows);
      return shown(input.winner, [input.title, input.subtitle], rows);
    }

    case "comeback": {
      if (!resultVisible) return withheld(input.title, [input.subtitle]);
      const gain = input.grid - input.finish;
      const gainKey: MessageKey = gain === 1 ? "share.comeback.gain.one" : "share.comeback.gain.other";
      return shown(
        input.driver,
        [copy(gainKey, { places: gain }), input.title],
        [
          { label: copy("share.row.grid"), value: `P${input.grid}` },
          { label: copy("share.row.finish"), value: `P${input.finish}` },
        ],
      );
    }

    case "duel": {
      // The pairing is not a result, so the names stay; points, wins and positions are withheld.
      const pairing = `${input.a.name} vs ${input.b.name}`;
      if (!resultVisible) return withheld(pairing, [input.title, input.subtitle]);
      const rows: ShareCardRow[] = [
        { label: copy("share.row.points"), value: `${input.a.points} – ${input.b.points}` },
        { label: copy("share.row.wins"), value: `${input.a.wins} – ${input.b.wins}` },
      ];
      if (input.a.position != null && input.b.position != null) {
        rows.push({ label: copy("share.row.position"), value: `P${input.a.position} – P${input.b.position}` });
      }
      return shown(pairing, [input.title, input.subtitle], rows);
    }
  }
}
