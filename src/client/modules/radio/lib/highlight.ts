/** Splits text around case-insensitive matches of a phrase. Odd entries are the matches. */
export function splitMatches(text: string, phrase: string): string[] {
  const needle = phrase.trim();
  if (!needle) return [text];
  return text.split(new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
}
