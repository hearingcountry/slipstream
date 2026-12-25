// Self-check: availability maps to one data origin label, and every label is distinct and explained.
import assert from "node:assert/strict";
import { DATA_ORIGIN_LABELS, originOf } from "../src/client/components/ui/data-origin-badge";

assert.equal(originOf(true), "official", "published data is official");
assert.equal(originOf(false), "unavailable", "no record is unavailable");
assert.equal(originOf(null), "unknown", "a failed check is unknown, not unavailable");
assert.equal(originOf(undefined), "unknown", "a missing flag is unknown");

const labels = Object.values(DATA_ORIGIN_LABELS).map((o) => o.label);
assert.equal(new Set(labels).size, labels.length, "labels are distinct");
for (const o of Object.values(DATA_ORIGIN_LABELS)) {
  assert.ok(o.label.length > 0 && o.description.length > 0, "each label has text and a description");
}

console.log("check-data-origin: ok");
