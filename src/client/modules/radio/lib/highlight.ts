import { RADIO_WORD_CHARS } from "@shared/radio-clip";

/** Splits text around case-insensitive matches of a phrase at the start of a word. Odd entries are the matches. */
export function splitMatches(text: string, phrase: string): string[] {
  const needle = phrase.trim();
  if (!needle) return [text];
  const wordStart = new RegExp(`^[${RADIO_WORD_CHARS}]`, "i").test(needle) ? `(?<![${RADIO_WORD_CHARS}])` : "";
  return text.split(new RegExp(`${wordStart}(${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
}
