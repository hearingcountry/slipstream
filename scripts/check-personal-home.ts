// Self-check: the personal home layout (E06) starts at the default, repairs bad stored data, reorders, toggles and resets.
import assert from "node:assert/strict";
import {
  DEFAULT_HOME_LAYOUT,
  HOME_BLOCKS,
  homeShortcutLinks,
  isDefaultHomeLayout,
  moveHomeBlock,
  sanitizeHomeLayout,
  toggleHomeShortcut,
} from "../src/client/lib/personal-home";

// First visit: nothing stored (undefined, null, empty object) gives the default layout.
for (const raw of [undefined, null, {}, "junk", 7, []]) {
  assert.deepEqual(sanitizeHomeLayout(raw), DEFAULT_HOME_LAYOUT, `first visit / unusable input ${JSON.stringify(raw)}`);
}
assert.ok(isDefaultHomeLayout(DEFAULT_HOME_LAYOUT));

// Bad stored data is repaired: unknown ids and repeats dropped, missing blocks appended in default order.
const repaired = sanitizeHomeLayout({ order: ["shortcuts", "nope", "shortcuts", 3], shortcuts: ["radio", "radio", "x"] });
assert.deepEqual(repaired.order, ["shortcuts", "favorite", "latest"]);
assert.deepEqual(repaired.shortcuts, ["radio"]);
// An empty shortcut list is a choice ("none"), not a first visit.
assert.deepEqual(sanitizeHomeLayout({ order: [...HOME_BLOCKS], shortcuts: [] }).shortcuts, []);
// A layout from an older version without shortcuts keeps its order and gets default shortcuts.
assert.deepEqual(sanitizeHomeLayout({ order: ["latest", "favorite", "shortcuts"] }).shortcuts, DEFAULT_HOME_LAYOUT.shortcuts);

// Reorder: moves one place, stays put at either end, never mutates the input.
const moved = moveHomeBlock(DEFAULT_HOME_LAYOUT, "latest", -1);
assert.deepEqual(moved.order, ["latest", "favorite", "shortcuts"]);
assert.deepEqual(DEFAULT_HOME_LAYOUT.order, ["favorite", "latest", "shortcuts"], "default is not mutated");
assert.equal(moveHomeBlock(DEFAULT_HOME_LAYOUT, "favorite", -1), DEFAULT_HOME_LAYOUT, "top block cannot move up");
assert.equal(moveHomeBlock(DEFAULT_HOME_LAYOUT, "shortcuts", 1), DEFAULT_HOME_LAYOUT, "bottom block cannot move down");
assert.ok(!isDefaultHomeLayout(moved));

// Shortcuts toggle on and off and always come back in catalogue order.
const withRadio = toggleHomeShortcut(DEFAULT_HOME_LAYOUT, "radio");
assert.deepEqual(withRadio.shortcuts, ["latestRace", "compare", "atlas", "radio"]);
assert.deepEqual(toggleHomeShortcut(withRadio, "radio").shortcuts, DEFAULT_HOME_LAYOUT.shortcuts);
assert.deepEqual(toggleHomeShortcut(toggleHomeShortcut(DEFAULT_HOME_LAYOUT, "constructors"), "latestRace").shortcuts, ["constructors", "compare", "atlas"]);

// Reset: sanitising the default again, or a customised layout's default, gives the default order and shortcuts.
const customised = toggleHomeShortcut(moveHomeBlock(DEFAULT_HOME_LAYOUT, "shortcuts", -1), "radio");
assert.ok(!isDefaultHomeLayout(customised));
assert.ok(isDefaultHomeLayout(sanitizeHomeLayout(DEFAULT_HOME_LAYOUT)));
assert.ok(isDefaultHomeLayout({ order: ["favorite", "latest", "shortcuts"], shortcuts: ["latestRace", "compare", "atlas"] }));

// Links: the latest-race shortcut is dropped when the season has no finished race, never pointed at a made-up round.
assert.deepEqual(homeShortcutLinks(DEFAULT_HOME_LAYOUT, 2026, 5).map((l) => l.to), ["/2026/race/5?session=Race", "/compare", "/atlas"]);
assert.deepEqual(homeShortcutLinks(DEFAULT_HOME_LAYOUT, 2026, null).map((l) => l.to), ["/compare", "/atlas"]);
assert.deepEqual(homeShortcutLinks({ ...DEFAULT_HOME_LAYOUT, shortcuts: [] }, 2026, 5), []);

console.log("personal home checks passed");
