/**
 * Query string for a link from the current page to the race or telemetry page.
 * The session always carries over; the target page falls back and says so if it lacks it.
 * Driver focus goes to both pages. Compare pair and lap numbers only go to telemetry, the one page that reads them.
 */
export function crossPageSearch(from: URLSearchParams, target: "race" | "telemetry", session: string): string {
  const next = new URLSearchParams({ session });
  const drivers = from.get("drivers");
  if (drivers) next.set("drivers", drivers);
  if (target === "telemetry") {
    for (const key of ["laps", "compare"]) {
      const value = from.get(key);
      if (value) next.set(key, value);
    }
  }
  return `?${next}`;
}
