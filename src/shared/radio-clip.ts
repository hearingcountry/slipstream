/** The original archive filename is shared by TracingInsights and the transcript dataset. */
export function radioClipFilename(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const filename = value.split(/[?#]/, 1)[0].split("/").at(-1) ?? "";
  return /^[A-Z0-9]+_\d+_\d{8}_\d{6}\.mp3$/i.test(filename) ? filename.toUpperCase() : null;
}

/** Reads the racing number and date out of a clip name such as LEWHAM01_44_20240526_151201.MP3. */
export function parseRadioClip(filename: string): { driverNumber: number; raceDates: [string, string] } | null {
  const match = /^[A-Z0-9]+_(\d+)_(\d{4})(\d{2})(\d{2})_\d{6}\.mp3$/i.exec(filename);
  if (!match) return null;
  const [, number, year, month, day] = match;
  const next = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) + 1));
  // Clip dates are local time; a night race such as Las Vegas is listed under the next day.
  return { driverNumber: Number(number), raceDates: [`${year}-${month}-${day}`, next.toISOString().slice(0, 10)] };
}
