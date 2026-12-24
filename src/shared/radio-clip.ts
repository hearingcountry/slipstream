/** The original archive filename is shared by TracingInsights and the transcript dataset. */
export function radioClipFilename(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const filename = value.split(/[?#]/, 1)[0].split("/").at(-1) ?? "";
  return /^[A-Z0-9]+_\d+_\d{8}_\d{6}\.mp3$/i.test(filename) ? filename.toUpperCase() : null;
}

/** Regex and SQLite GLOB class body for characters inside a word. The API and the highlight must agree on it. */
export const RADIO_WORD_CHARS = "a-z0-9À-ÿ";

/** Reads the racing number and date out of a clip name such as LEWHAM01_44_20240526_151201.MP3. */
export function parseRadioClip(filename: string): { driverNumber: number; raceDates: string[] } | null {
  const match = /^[A-Z0-9]+_(\d+)_(\d{4})(\d{2})(\d{2})_\d{6}\.mp3$/i.exec(filename);
  if (!match) return null;
  const [, number, year, month, day] = match;
  // Practice, qualifying and sprints run up to three days before the race that names the weekend.
  const raceDates = [0, 1, 2, 3].map((days) =>
    new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) + days)).toISOString().slice(0, 10));
  return { driverNumber: Number(number), raceDates };
}
