import { RADIO_WORD_CHARS } from "@shared/radio-clip";

// D1 rejects LIKE and GLOB patterns over 50 bytes.
const MAX_PATTERN_BYTES = 50;

/**
 * SQL condition for transcripts that contain a phrase at the start of a word: "box" finds "boxing", not "gearbox".
 * shortcut: a phrase too long for one GLOB pattern has only its first part checked for the word start.
 */
export function phraseCondition(phrase: string): { sql: string; binds: string[] } {
  const contains = "instr(lower(transcript), lower(?)) > 0";
  if (!new RegExp(`^[${RADIO_WORD_CHARS}]`, "i").test(phrase)) return { sql: contains, binds: [phrase] };

  const encoder = new TextEncoder();
  let pattern = `*[^${RADIO_WORD_CHARS}]`;
  for (const char of phrase) {
    const next = pattern + (/[*?[]/.test(char) ? `[${char}]` : char);
    if (encoder.encode(next).length >= MAX_PATTERN_BYTES) break;
    pattern = next;
  }
  return { sql: `${contains} AND ' ' || lower(transcript) GLOB lower(?)`, binds: [phrase, `${pattern}*`] };
}
