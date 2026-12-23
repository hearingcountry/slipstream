import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";

/** Drivers a reader can follow across the race tabs. */
export const MAX_FOCUS_DRIVERS = 6;

/** `VER,pia,XXXX,VER` becomes `["VER", "PIA"]`: 3-letter codes, no repeats, in order, capped. */
export function parseDriverFocus(raw: string | null | undefined): string[] {
  const out: string[] = [];
  for (const part of (raw ?? "").split(",")) {
    const code = part.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code) && !out.includes(code)) out.push(code);
  }
  return out.slice(0, MAX_FOCUS_DRIVERS);
}

/** Driver codes carried in `?drivers=`. Writes replace the history entry and leave the other params alone. */
export function useDriverFocus() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get("drivers");
  const focus = useMemo(() => parseDriverFocus(raw), [raw]);

  const update = useCallback(
    (next: (current: string[]) => string[]) =>
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          const codes = parseDriverFocus(next(parseDriverFocus(prev.get("drivers"))).join(","));
          if (codes.length > 0) updated.set("drivers", codes.join(","));
          else updated.delete("drivers");
          return updated;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  const setFocus = useCallback((codes: string[]) => update(() => codes), [update]);
  const clearFocus = useCallback(() => update(() => []), [update]);
  /** Adds the driver, or removes it when already focused. A full list drops its oldest code. */
  const toggleFocus = useCallback(
    (code: string) =>
      update((cur) =>
        cur.includes(code)
          ? cur.filter((c) => c !== code)
          : [...cur.slice(-(MAX_FOCUS_DRIVERS - 1)), code],
      ),
    [update],
  );

  return { focus, setFocus, clearFocus, toggleFocus };
}
