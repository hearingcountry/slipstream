/** Personal home layout (E06): which summaries show, in what order, and which shortcuts. Pure; no React. Saved on this device only. */

export const HOME_BLOCKS = ["favorite", "latest", "shortcuts"] as const;
export type HomeBlockId = (typeof HOME_BLOCKS)[number];

export const HOME_SHORTCUTS = ["latestRace", "constructors", "compare", "atlas", "radio"] as const;
export type HomeShortcutId = (typeof HOME_SHORTCUTS)[number];

export interface HomeLayout {
  order: HomeBlockId[];
  shortcuts: HomeShortcutId[];
}

/** The order a first-time visitor sees. Reset returns here. */
export const DEFAULT_HOME_LAYOUT: HomeLayout = {
  order: [...HOME_BLOCKS],
  shortcuts: ["latestRace", "compare", "atlas"],
};

const keepKnown = <T extends string>(raw: unknown, known: readonly T[]): T[] =>
  Array.isArray(raw) ? raw.filter((v, i): v is T => known.includes(v) && raw.indexOf(v) === i) : [];

/**
 * Turns whatever was stored (nothing, an older shape, hand-edited text) into a valid layout.
 * Unknown and repeated entries are dropped, blocks that went missing are appended, and a
 * missing shortcut list means "never chosen" (defaults), while an empty list means "none".
 */
export function sanitizeHomeLayout(raw: unknown): HomeLayout {
  const obj = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const order = keepKnown(obj.order, HOME_BLOCKS);
  return {
    order: [...order, ...HOME_BLOCKS.filter((b) => !order.includes(b))],
    shortcuts: Array.isArray(obj.shortcuts) ? keepKnown(obj.shortcuts, HOME_SHORTCUTS) : [...DEFAULT_HOME_LAYOUT.shortcuts],
  };
}

/** Moves a block one place up (-1) or down (+1). At either end the layout stays as it is. */
export function moveHomeBlock(layout: HomeLayout, id: HomeBlockId, delta: -1 | 1): HomeLayout {
  const from = layout.order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= layout.order.length) return layout;
  const order = [...layout.order];
  [order[from], order[to]] = [order[to]!, order[from]!];
  return { ...layout, order };
}

/** Adds or removes a shortcut. Shortcuts always show in catalogue order. */
export function toggleHomeShortcut(layout: HomeLayout, id: HomeShortcutId): HomeLayout {
  const on = layout.shortcuts.includes(id);
  return { ...layout, shortcuts: HOME_SHORTCUTS.filter((s) => (s === id ? !on : layout.shortcuts.includes(s))) };
}

export function isDefaultHomeLayout(layout: HomeLayout): boolean {
  return (
    layout.order.join() === DEFAULT_HOME_LAYOUT.order.join() &&
    layout.shortcuts.join() === DEFAULT_HOME_LAYOUT.shortcuts.join()
  );
}

const STATIC_SHORTCUT_PATH: Record<Exclude<HomeShortcutId, "latestRace">, string> = {
  constructors: "/constructors",
  compare: "/compare",
  atlas: "/atlas",
  radio: "/radio",
};

/** Links for the chosen shortcuts. "latestRace" is left out when the season has no finished race, so no link points at a race that does not exist. */
export function homeShortcutLinks(layout: HomeLayout, year: number, latestRound: number | null): { id: HomeShortcutId; to: string }[] {
  const links: { id: HomeShortcutId; to: string }[] = [];
  for (const id of layout.shortcuts) {
    if (id !== "latestRace") links.push({ id, to: STATIC_SHORTCUT_PATH[id] });
    else if (latestRound != null) links.push({ id, to: `/${year}/race/${latestRound}?session=Race` });
  }
  return links;
}
