import { FIRST_TELEMETRY_SEASON } from "../../src/shared/f1-constants.ts";
import { normalizeKey } from "./normalize.ts";
import type { F1dbConstructorStanding, F1dbDriver, F1dbRaceResult } from "./f1db.ts";

export function deriveDriverCode(abbreviation: string | null | undefined, lastName: string): string {
  if (abbreviation && abbreviation.trim().length > 0) {
    return abbreviation.trim().toUpperCase();
  }
  const clean = normalizeKey(lastName).replace(/\s+/g, "");
  return clean.slice(0, 3).toUpperCase() || "DRV";
}

/**
 * F1DB abbreviations repeat (Graham and Phil Hill are both HIL), but the app tells drivers in a
 * race apart by code. Gives every driver one code that no other driver of the same season has.
 * Drivers of 2018 or later keep theirs, then drivers with more starts go first.
 */
export function buildUniqueDriverCodes(
  drivers: readonly F1dbDriver[],
  entries: ReadonlyArray<{ year: number; driverId: string }>,
): Map<string, string> {
  const yearsByDriver = new Map<string, Set<number>>();
  for (const { year, driverId } of entries) {
    const years = yearsByDriver.get(driverId) ?? new Set<number>();
    years.add(year);
    yearsByDriver.set(driverId, years);
  }
  const isModern = (d: F1dbDriver) =>
    [...(yearsByDriver.get(d.id) ?? [])].some((year) => year >= FIRST_TELEMETRY_SEASON);

  const taken = new Set<string>(); // `${year}|${code}`
  const codes = new Map<string, string>();
  const ordered = [...drivers].sort(
    (a, b) =>
      Number(isModern(b)) - Number(isModern(a)) ||
      b.totalRaceStarts - a.totalRaceStarts ||
      a.id.localeCompare(b.id),
  );
  for (const driver of ordered) {
    const years = [...(yearsByDriver.get(driver.id) ?? [])];
    const base = deriveDriverCode(driver.abbreviation, driver.lastName);
    const isFree = (code: string) => years.every((year) => !taken.has(`${year}|${code}`));
    const code = isModern(driver) ? base : [base, ...alternativeCodes(driver)].find(isFree);
    if (!code) throw new Error(`No free code for ${driver.id}`);
    codes.set(driver.id, code);
    for (const year of years) taken.add(`${year}|${code}`);
  }
  return codes;
}

/** Phil Hill: PHI, then PHL, PIL and so on. */
function alternativeCodes(driver: F1dbDriver): string[] {
  const first = normalizeKey(driver.firstName).replace(/\s+/g, "").toUpperCase();
  const last = normalizeKey(driver.lastName).replace(/\s+/g, "").toUpperCase();
  const pairs = (word: string) =>
    [...word].flatMap((a, i) => [...word.slice(i + 1)].map((b) => a + b));
  return [
    ...pairs(last).map((pair) => first.charAt(0) + pair),
    ...pairs(last.slice(1)).map((pair) => last.charAt(0) + pair),
  ];
}

export interface MergedRaceResult extends F1dbRaceResult {
  /** Plain sentence about a shared car or a second car, or null. */
  note: string | null;
}

const NON_START = new Set(["DNS", "DNQ", "DNPQ", "DNP", "EX"]);

const describeFinish = (r: F1dbRaceResult) => (r.positionNumber !== null ? `P${r.positionNumber}` : r.positionText);

/**
 * One row per driver and race. Until 1964 drivers could hand over or share a car, so F1DB can list
 * a driver twice. The best classified drive stays, points are added up, and `note` tells the rest.
 */
export function mergeSharedDrives(
  rows: readonly F1dbRaceResult[],
  driverName: (driverId: string) => string,
): MergedRaceResult[] {
  const byDriver = new Map<string, F1dbRaceResult[]>();
  const byCar = new Map<string, F1dbRaceResult[]>();
  const carKey = (r: F1dbRaceResult) => `${r.round}|${r.driverNumber}|${r.constructorId}`;
  for (const row of rows) {
    const driverKey = `${row.round}|${row.driverId}`;
    byDriver.set(driverKey, [...(byDriver.get(driverKey) ?? []), row]);
    byCar.set(carKey(row), [...(byCar.get(carKey(row)) ?? []), row]);
  }

  return [...byDriver.values()].map((drives) => {
    const [main, ...others] = [...drives].sort(
      (a, b) =>
        Number(a.positionNumber === null) - Number(b.positionNumber === null) ||
        Number(NON_START.has(a.positionText)) - Number(NON_START.has(b.positionText)) ||
        a.positionDisplayOrder - b.positionDisplayOrder,
    );
    // Reused numbers also give several drivers per car, so F1DB's sharedCar flag must be present.
    const crew = byCar.get(carKey(main))!;
    const partners = crew.some((r) => r.sharedCar)
      ? [...new Set(crew.filter((r) => r.driverId !== main.driverId).map((r) => driverName(r.driverId)))]
      : [];
    const notes = [
      partners.length > 0 ? `Shared car ${main.driverNumber} with ${partners.join(" and ")}.` : null,
      ...others.map((r) =>
        NON_START.has(r.positionText)
          ? `Also entered car ${r.driverNumber} (${r.positionText}).`
          : `Also drove car ${r.driverNumber} (${describeFinish(r)}).`,
      ),
    ].filter(Boolean);
    return {
      ...main,
      points: drives.some((r) => r.points !== null)
        ? Number(drives.reduce((sum, r) => sum + (r.points ?? 0), 0).toFixed(2))
        : null,
      polePosition: drives.some((r) => r.polePosition),
      fastestLap: drives.some((r) => r.fastestLap),
      gridPositionNumber: main.gridPositionNumber ?? others.find((r) => r.gridPositionNumber !== null)?.gridPositionNumber ?? null,
      gridPositionText: main.gridPositionText ?? others.find((r) => r.gridPositionText !== null)?.gridPositionText ?? null,
      note: notes.length > 0 ? notes.join(" ") : null,
    };
  });
}

/**
 * Until 1985 a chassis with another engine was a separate championship entry, for example
 * Cooper-Climax and Cooper-Maserati. The table keeps one row per constructor, so the best entry
 * stays and this text names the others.
 */
export function describeEngineEntries(
  best: F1dbConstructorStanding,
  others: readonly F1dbConstructorStanding[],
  engineName: (engineManufacturerId: string | null) => string,
): string | null {
  if (others.length === 0) return null;
  const rest = others.map(
    (o) => `${engineName(o.engineManufacturerId)} engines, ${o.points} ${o.points === 1 ? "point" : "points"} (P${o.positionNumber ?? o.positionDisplayOrder})`,
  );
  return `Counts the cars with ${engineName(best.engineManufacturerId)} engines. Counted separately: ${rest.join("; ")}.`;
}
