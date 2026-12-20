/** The original archive filename is shared by TracingInsights and the transcript dataset. */
export function radioClipFilename(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const filename = value.split(/[?#]/, 1)[0].split("/").at(-1) ?? "";
  return /^[A-Z0-9]+_\d+_\d{8}_\d{6}\.mp3$/i.test(filename) ? filename.toUpperCase() : null;
}
