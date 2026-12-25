// Race start in the device's time zone. The race date and time from the API are UTC.

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
// Accepts "14:00", "14:00:00", "14:00:00Z" and fractional seconds. Anything else counts as missing.
const TIME = /^(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z?$/;

/** UTC midnight of an ISO date (YYYY-MM-DD), or null when the date does not exist. */
function utcDay(date: string): Date | null {
  const m = DATE.exec(date.trim());
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d : null;
}

/** Race start instant, or null when the date or time is missing or malformed. */
export function raceStartInstant(date: string, time: string | null): Date | null {
  const day = utcDay(date);
  const t = time == null ? null : TIME.exec(time.trim());
  if (!day || !t) return null;
  const [h, min, sec] = [Number(t[1]), Number(t[2]), Number(t[3] ?? 0)];
  if (h > 23 || min > 59 || sec > 59) return null;
  return new Date(day.getTime() + ((h * 60 + min) * 60 + sec) * 1000);
}

/**
 * "Mar 8 · 21:00 GMT+7 · 14:00 UTC", with the local date added when it differs from the UTC date
 * ("Mar 8 · Mar 9, 01:30 GMT+7 · 18:30 UTC"). Without a valid time: date only. Invalid date: "—".
 * `timeZone` is an IANA name for tests; omit it to use the device's zone.
 */
export function formatRaceStart(date: string, time: string | null, timeZone?: string): string {
  const day = utcDay(date);
  if (!day) return "—";
  const dayText = day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const start = raceStartInstant(date, time);
  if (!start) return dayText;

  const pad = (n: number) => String(n).padStart(2, "0");
  const utc = `${pad(start.getUTCHours())}:${pad(start.getUTCMinutes())} UTC`;
  const local = start.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZoneName: "short", timeZone });
  // en-CA formats as YYYY-MM-DD, so it compares directly with the race date.
  const sameLocalDay = start.toLocaleDateString("en-CA", { timeZone }) === date.trim();
  const localDay = sameLocalDay ? "" : `${start.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone })}, `;
  return `${dayText} · ${localDay}${local} · ${utc}`;
}
