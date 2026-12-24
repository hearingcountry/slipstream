import * as THREE from "three";
import { prefersReducedMotion } from "./motion";
import type { VenueKit } from "./nightflight-scenery";

// ============================================================================
// People as camera-facing cards. 32 small figures of cones and boxes are drawn
// once per session into a sheet, each from 8 sides and 2 heights: colour and
// cover in one texture, surface direction and "this is shirt / skin" in the
// other. So every card takes the scene's own light and its own clothes, and a
// full grandstand is one draw call with two triangles per head.
// ============================================================================

/** Someone standing about. `look` is the direction they face, as atan2(x, z); `y` is the floor, also for someone sitting (seats are 45 cm high). */
export interface Person { x: number; y: number; z: number; look: number; kind: "fan" | "marshal" | "photographer" | "crew" | "guest"; sit?: boolean }
/** A row of seats in a grandstand, from one end to the other at seat height. */
export interface StandRow { from: THREE.Vector3; to: THREE.Vector3; look: number }

type V = [x: number, y: number, z: number];
/** `top` and `skin` parts are drawn white and coloured per person. */
interface Paint { c: V; top?: boolean; skin?: boolean; cloth?: boolean; band?: [from: number, to: number] /* reflective tape, along the part */ }
/** Two balls and the skin stretched over them, or a box when `box` holds its half axes; `thin` flattens along an axis, `cut` ends it at a height. */
interface Part { a: V; b: V; ra: number; rb: number; m: Paint; thin?: [axis: V, k: number]; box?: [V, V, V]; cut?: number }

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const linear = (hex: string): V => new THREE.Color(hex).toArray() as V;
const cloth = (hex: string): Paint => ({ c: linear(hex), cloth: true });
const plain = (hex: string): Paint => ({ c: linear(hex) });
const TOP: Paint = { c: [0.92, 0.92, 0.92], top: true, cloth: true }, SKIN: Paint = { c: [0.96, 0.96, 0.96], skin: true };
const DARK = plain("#17181b"), TAPE = linear("#dcdcd2"), WHITE = plain("#e4e2dc");

// --- The figures ------------------------------------------------------------

interface Figure {
  /** Hands, measured from the middle between the shoulders: x to the person's left, y up, z forward. */
  hands: [left: V, right: V];
  sit?: boolean; woman?: boolean; lean?: number; hip?: number; gaze?: number; feet?: [left: [x: number, z: number], right: [x: number, z: number]];
  hair?: string; long?: boolean; hat?: "cap" | "sun" | "helmet" | "headset"; hatC?: string; shades?: boolean; beard?: boolean;
  sleeve?: 0 | 1 | 2; legs?: "long" | "shorts" | "skirt" | "suit"; bottom?: string; shoes?: string;
  /** Extra parts; gets both wrists and the shoulders' middle. */
  extra?: (put: (p: Part) => void, wrist: [V, V], chest: V) => void;
}

const cone = (a: V, b: V, ra: number, rb: number, m: Paint, thin?: Part["thin"]): Part => ({ a, b, ra, rb, m, thin });
const box = (at: V, half: [V, V, V], m: Paint): Part => ({ a: at, b: at, ra: 0, rb: 0, m, box: half });
/** Middle joint of a two-bone limb that bends towards `pole`. */
const joint = (from: V, to: V, l1: number, l2: number, pole: V): [mid: V, end: V] => {
  const d = add(to, from, -1), len = Math.min(Math.hypot(...d), (l1 + l2) * 0.995), dir = unit(d), along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const out = unit(add(pole, dir, -dot(pole, dir)));
  return [add(add(from, dir, along), out, Math.sqrt(Math.max(0, l1 * l1 - along * along))), add(from, dir, len)];
};
const flag = (put: (p: Part) => void, hand: V, up: V, pole: number, wide: number, tall: number, colors: Paint[]) => {
  const tip = add(hand, up, pole);
  put(cone(add(hand, up, -0.12), tip, 0.011, 0.009, WHITE));
  const strips = 9;
  for (let i = 0; i < strips; i++) colors.forEach((m, c) => {
    const x = (i + 0.5) / strips, turn = Math.cos(x * 9) * 0.75, w = wide / strips / 2, side: V = [w * 1.25, -w * 0.2, w * turn];
    put(box(add(add(tip, up, -(c + 0.5) * (tall / colors.length)), [x * wide, -x * 0.07, Math.sin(x * 9) * 0.045]), [side, [up[0] * tall / colors.length / 2, up[1] * tall / colors.length / 2, up[2] * tall / colors.length / 2], [0, 0, 0.004]], m));
  });
};

function figureParts(o: Figure): Part[] {
  const parts: Part[] = [], put = (p: Part) => { parts.push(p); }, legs = o.legs ?? "long", suit = legs === "suit";
  const bottom = suit ? TOP : cloth(o.bottom ?? "#39414f"), hair = plain(o.hair ?? "#2b2019"), sleeve = suit ? 2 : o.sleeve ?? 1, w = o.woman ? 1 : 0, taped = (from: number, to: number): Paint => (suit && o.hat !== "helmet" ? { ...TOP, band: [from, to] } : TOP);
  const hipY = o.sit ? 0.56 : 0.93, sway = o.hip ?? 0, lean = o.lean ?? 0, hips: V = [sway, hipY, 0], chest: V = [-sway * 0.4, hipY + 0.5, lean];
  const flat: Part["thin"] = [unit([0, -lean * 1.6, 1]), 0.66];
  // Trunk: hips, waist, chest, then the slope from neck to shoulder
  const rHip = w ? 0.158 : 0.152, rWaist = w ? 0.116 : 0.14, rChest = w ? 0.138 : 0.166, waist = mix(hips, chest, 0.38), shirt = legs === "skirt" && !o.bottom ? TOP : bottom;
  put(cone(add(hips, [0, -0.02, 0]), mix(hips, chest, 0.16), rHip, rHip * 0.98, shirt, flat));
  put(cone(mix(hips, chest, 0.14), waist, rHip + 0.004, rWaist + 0.008, TOP, flat));
  put(cone(waist, mix(hips, chest, 0.76), rWaist + 0.006, rChest, taped(0.3, 0.55), flat));
  const span = w ? 0.158 : 0.186;
  for (const s of [1, -1]) {
    put(cone(add(chest, [0, 0.035, -0.012]), add(chest, [s * span, -0.02, 0]), 0.052, 0.062, sleeve === 0 && w ? SKIN : TOP));
    if (w) put(cone(add(chest, [s * 0.05, -0.15, 0.062]), add(chest, [s * 0.05, -0.17, 0.066]), 0.052, 0.054, TOP));
  }
  // Arms
  const wrists = o.hands.map((h, i) => {
    const s = i ? -1 : 1, from = add(chest, [s * span, -0.02, 0]), pole: V = h[1] > 0 ? [s, -0.35, 0.35] : [s * 0.75, -0.5, -0.85];
    const [elbow, wrist] = joint(from, add(chest, h), 0.285, 0.255, pole), fore = unit(add(wrist, elbow, -1)), cuff = sleeve === 2 ? TOP : SKIN;
    put(cone(from, elbow, 0.05, 0.041, cuff)); put(cone(elbow, wrist, 0.042, sleeve === 2 ? 0.036 : 0.03, suit ? taped(0.3, 0.52) : cuff));
    if (sleeve === 1) put(cone(from, mix(from, elbow, 0.62), 0.061, 0.06, TOP));
    put(cone(wrist, add(wrist, fore, 0.075), 0.034, 0.03, suit ? DARK : SKIN));
    return add(wrist, fore, 0.05);
  }) as [V, V];
  // Legs
  const feet = o.feet ?? (o.sit ? [[0.12, 0.4], [-0.13, 0.34]] : [[0.12, 0.05], [-0.1, -0.03]]);
  feet.forEach(([x, z], i) => {
    const s = i ? -1 : 1, from = add(hips, [s * 0.086, -0.03, 0]), [knee, ankle] = joint(from, [x, 0.09, z], 0.415, 0.41, o.sit ? [s * 0.12, 1, 0.45] : [s * 0.1, 0, 1]);
    const bare = legs === "shorts" || legs === "skirt";
    put(cone(from, knee, bare ? 0.074 : 0.084, bare ? 0.05 : 0.062, bare ? SKIN : bottom)); put(cone(knee, ankle, bare ? 0.051 : 0.06, bare ? 0.034 : 0.05, bare ? SKIN : suit ? taped(0.35, 0.5) : bottom));
    if (legs === "shorts") put(cone(from, mix(from, knee, 0.72), 0.09, 0.08, bottom));
    put(cone([ankle[0], 0.048, ankle[2] - 0.035], [ankle[0] * 1.12, 0.036, ankle[2] + 0.14], 0.046, 0.035, plain(o.shoes ?? "#d9d6cf")));
  });
  if (legs === "skirt") {
    if (o.sit) put(cone(mix(hips, chest, 0.12), [0, 0.52, 0.4], 0.152, 0.15, shirt, [[0, 1, 0], 0.62]));
    else put({ ...cone(mix(hips, chest, 0.12), [sway * 0.5, 0.3, 0.02], 0.15, 0.25, shirt, [[0, 0, 1], 0.76]), cut: 0.46 });
  }
  // Head, turned by `gaze`
  const c = add(chest, [0, 0.215, 0.015 + lean * 0.12]), g = o.gaze ?? 0, on = (x: number, y: number, z: number): V => add(c, [x * Math.cos(g) + z * Math.sin(g), y, z * Math.cos(g) - x * Math.sin(g)]);
  const hood = o.hat === "helmet";
  put(cone(add(chest, [0, 0.02, -0.01]), on(0, -0.07, -0.02), 0.052, 0.05, hood ? DARK : SKIN));
  put(cone(on(0, -0.05, 0.022), on(0, 0.03, 0), 0.066, 0.092, SKIN));
  put(cone(on(0, -0.02, 0.09), on(0, 0.012, 0.085), 0.016, 0.01, SKIN));
  if (o.beard) put(cone(on(0, -0.066, 0.03), on(0, -0.05, 0.026), 0.064, 0.066, hair));
  if (!hood) {
    put(cone(on(0, 0.045, -0.02), on(0, 0.035, -0.028), 0.102, 0.1, hair));
    if (w) put(cone(on(0, 0.03, -0.034), o.long ? on(0, -0.2, -0.075) : on(0, -0.045, -0.05), 0.1, o.long ? 0.066 : 0.078, hair));
    if (w && !o.long && !o.hat) put(cone(on(0, 0.1, -0.11), on(0, 0.09, -0.12), 0.05, 0.05, hair));
  }
  if (o.shades) put(box(on(0, 0.022, 0.088), [mix([0, 0, 0], add(on(0.07, 0, 0), c, -1), 1), [0, 0.02, 0], add(on(0, 0, 0.014), c, -1)], DARK));
  else if (!hood) for (const s of [1, -1]) put(cone(on(s * 0.036, 0.022, 0.084), on(s * 0.034, 0.022, 0.084), 0.012, 0.012, DARK));
  const hat = o.hatC === "top" ? TOP : cloth(o.hatC ?? "#d9d6cf");
  if (o.hat === "cap") { put(cone(on(0, 0.058, -0.012), on(0, 0.052, -0.016), 0.105, 0.105, hat)); put(cone(on(0, 0.062, 0.09), on(0, 0.052, 0.135), 0.072, 0.058, hat, [unit([0, 1, 0.2]), 0.16])); }
  if (o.hat === "sun") { put(cone(on(0, 0.075, -0.012), on(0, 0.09, -0.014), 0.1, 0.092, hat)); put(cone(on(0, 0.062, -0.006), on(0, 0.063, -0.006), 0.2, 0.2, hat, [[0, 1, 0], 0.1])); }
  if (hood) { put(cone(on(0, 0.03, -0.012), on(0, -0.01, 0), 0.134, 0.128, hat)); put(cone(on(0, 0.02, 0.028), on(0, 0.01, 0.03), 0.114, 0.112, DARK, [[0, 1, 0], 0.5])); }
  if (o.hat === "headset") for (const s of [1, -1]) { put(cone(on(s * 0.088, 0.01, -0.005), on(s * 0.1, 0.01, -0.005), 0.036, 0.034, DARK)); put(cone(on(s * 0.084, 0.05, -0.008), on(0, 0.142, -0.008), 0.012, 0.012, DARK)); }
  o.extra?.(put, wrists, chest);
  return parts;
}

const phone = (put: (p: Part) => void, hand: V) => put(box(add(hand, [0, 0.045, 0.01]), [[0.075, 0, 0], [0, 0.04, 0], [0, 0, 0.008]], DARK));
const bag = (put: (p: Part) => void, c: V, m: Paint) => { put(cone(add(c, [0, -0.1, -0.17]), add(c, [0, -0.32, -0.17]), 0.12, 0.135, m, [[0, 0, 1], 0.7])); for (const s of [1, -1]) put(cone(add(c, [s * 0.11, 0.05, 0.02]), add(c, [s * 0.115, -0.24, 0.115]), 0.02, 0.02, m)); };
const vest = (put: (p: Part) => void, c: V, m: Paint) => { for (const s of [1, -1]) { put(cone(add(c, [s * 0.075, -0.03, 0.012]), add(c, [s * 0.075, -0.4, 0.02]), 0.106, 0.112, m)); put(box(add(c, [s * 0.1, -0.33, 0.118]), [[0.045, 0, 0], [0, 0.04, 0], [0, 0, 0.016]], m)); } };
const UP: V = [0.32, 0.47, 0.06], DOWN: V = [0.27, -0.5, 0.05], LAP: V = [0.12, -0.39, 0.3];
const other = ([x, y, z]: V): V => [-x, y, z];

/** Sitting people come in pairs: at ease, then the same person cheering. */
const FIGURES: Figure[] = [
  { sit: true, hands: [[0.17, -0.38, 0.33], [-0.17, -0.38, 0.33]], bottom: "#4a5a74" },
  { sit: true, hands: [UP, other(UP)], bottom: "#4a5a74", feet: [[0.14, 0.32], [-0.14, 0.32]] },
  { sit: true, woman: true, long: true, shades: true, hands: [LAP, [-0.05, -0.38, 0.3]], sleeve: 0, legs: "shorts", bottom: "#c9c2b2", hair: "#4a3020", gaze: 0.25 },
  { sit: true, woman: true, long: true, shades: true, hands: [[0.3, 0.45, 0.1], [-0.2, -0.05, 0.3]], sleeve: 0, legs: "shorts", bottom: "#c9c2b2", hair: "#4a3020", gaze: 0.1 },
  { sit: true, hat: "cap", hatC: "#24304a", beard: true, hands: [[-0.1, -0.24, 0.17], [0.1, -0.2, 0.2]], legs: "shorts", bottom: "#8d8468", lean: -0.05, gaze: -0.3 },
  { sit: true, hat: "cap", hatC: "#24304a", beard: true, hands: [[0.05, -0.02, 0.36], [-0.04, -0.02, 0.36]], legs: "shorts", bottom: "#8d8468", lean: 0.05 },
  { sit: true, woman: true, hat: "sun", hatC: "#e0d3b4", shades: true, hands: [[0.07, 0.12, 0.33], [-0.06, 0.12, 0.33]], sleeve: 1, legs: "skirt", bottom: "#d5d0c6", hair: "#6b4a2c", extra: (put, w) => phone(put, mix(w[0], w[1], 0.5)) },
  { sit: true, woman: true, hat: "sun", hatC: "#e0d3b4", shades: true, hands: [[0.17, -0.38, 0.3], [-0.34, 0.45, 0.05]], sleeve: 1, legs: "skirt", bottom: "#d5d0c6", hair: "#6b4a2c" },
  { sit: true, lean: 0.24, hair: "#8c877f", hands: [[0.1, -0.33, 0.33], [-0.04, -0.34, 0.34]], sleeve: 2, bottom: "#2c2f36", shades: true },
  { sit: true, lean: 0.05, hair: "#8c877f", hands: [[0.26, 0.5, 0.05], [-0.3, 0.42, 0.12]], sleeve: 2, bottom: "#2c2f36", shades: true },
  { sit: true, woman: true, hair: "#a67c49", hands: [[0.14, -0.37, 0.32], [-0.13, -0.12, 0.24]], legs: "shorts", bottom: "#3f5272", gaze: 0.5, extra: (put, w) => put(cone(add(w[1], [0, -0.03, 0.02]), add(w[1], [0, 0.07, 0.02]), 0.03, 0.036, WHITE)) },
  { sit: true, woman: true, hair: "#a67c49", hands: [[0.33, 0.42, 0.12], [-0.33, 0.45, 0.05]], legs: "shorts", bottom: "#3f5272" },
  // Standing spectators
  { hat: "cap", hatC: "#a33029", hands: [[0.24, -0.36, 0.02], DOWN].map((h, i) => (i ? other(h as V) : h)) as [V, V], legs: "shorts", bottom: "#6d6a5c", hip: 0.03, gaze: 0.35 },
  { woman: true, long: true, hair: "#33231a", shades: true, hands: [[0.1, 0.19, 0.16], [-0.23, -0.46, 0.08]], legs: "skirt", sleeve: 0, hip: -0.035, gaze: 0.2, shoes: "#b48a64" },
  { beard: true, hands: [[0.07, 0.17, 0.32], [-0.06, 0.17, 0.32]], bottom: "#34445f", hip: 0.02, lean: -0.03, extra: (put, w) => phone(put, mix(w[0], w[1], 0.5)) },
  { woman: true, hat: "sun", hatC: "#dccfae", hands: [[0.34, 0.45, 0.03], [-0.25, -0.45, 0.05]], legs: "shorts", bottom: "#e2ded4", hair: "#7a5332", hip: 0.03 },
  { hands: [[-0.1, -0.23, 0.19], [0.1, -0.19, 0.22]], shades: true, bottom: "#23262d", hair: "#1d1713", hip: -0.025, lean: -0.02, gaze: -0.35, shoes: "#3a2f28" },
  { hands: [UP, other(UP)], bottom: "#4b5f80", hat: "cap", hatC: "top", feet: [[0.16, 0.06], [-0.17, -0.02]] },
  { hands: [DOWN, [-0.25, 0.42, 0.12]], legs: "shorts", bottom: "#2f3a4c", hair: "#56391f", extra: (put, w) => flag(put, w[1], unit([-0.12, 1, 0.05]), 0.6, 0.5, 0.34, [TOP, WHITE]) },
  { woman: true, long: true, hair: "#8a5f35", hands: [[0.12, -0.06, 0.16], other(DOWN)], bottom: "#5d7394", hip: 0.04, gaze: -0.5, extra: (put, _w, c) => bag(put, c, cloth("#4d5a48")) },
  // Marshals: orange overalls, reflective tape, gloves
  { legs: "suit", hands: [[-0.1, -0.23, 0.2], [0.1, -0.19, 0.23]], hat: "cap", hatC: "#e8e4da", shoes: "#1d1d1f", feet: [[0.15, 0.04], [-0.15, 0]] },
  { legs: "suit", hands: [[0.24, -0.46, 0.08], [-0.24, -0.15, 0.24]], hat: "cap", hatC: "top", shoes: "#1d1d1f", hip: 0.02, gaze: 0.3, extra: (put, w) => { put(cone(add(w[1], [0, -0.35, 0]), add(w[1], [-0.03, 0.62, 0.05]), 0.011, 0.01, WHITE)); put(cone(add(w[1], [-0.005, 0.12, 0.012]), add(w[1], [-0.028, 0.58, 0.048]), 0.032, 0.022, cloth("#e6c22e"))); } },
  { legs: "suit", hands: [[0.09, -0.02, 0.17], other(DOWN)], hat: "headset", shades: true, beard: true, shoes: "#1d1d1f", hip: -0.02, extra: (put, w) => put(cone(add(w[0], [0, -0.03, 0.02]), add(w[0], [0, 0.13, 0.01]), 0.022, 0.014, DARK)) },
  { legs: "suit", woman: true, long: true, hands: [[0.46, -0.02, 0.2], [-0.2, -0.36, 0.02]], hat: "cap", hatC: "#e8e4da", hair: "#5a3c22", shoes: "#1d1d1f", hip: -0.03, gaze: 0.6 },
  // Photographers: vest, camera with a long lens
  { hands: [[0.06, 0.1, 0.34], [-0.09, 0.13, 0.17]], bottom: "#5c5848", hat: "cap", hatC: "#2b2d31", shoes: "#2c2a28", feet: [[0.16, 0.14], [-0.14, -0.12]], extra: (put, _w, c) => { vest(put, c, cloth("#8f8a76")); put(box(add(c, [0, 0.215, 0.17]), [[0.068, 0, 0], [0, 0.05, 0], [0, 0, 0.04]], DARK)); put(cone(add(c, [0, 0.215, 0.22]), add(c, [0, 0.2, 0.46]), 0.042, 0.056, plain("#d2d0c9"))); } },
  { hands: [[0.09, -0.3, 0.28], [-0.1, -0.24, 0.2]], bottom: "#3c4048", hair: "#241b15", beard: true, shoes: "#2c2a28", hip: 0.03, gaze: -0.4, extra: (put, _w, c) => { vest(put, c, cloth("#55594f")); put(box(add(c, [0, -0.24, 0.23]), [[0.07, 0, 0], [0, 0.052, 0], [0, 0, 0.042]], DARK)); put(cone(add(c, [0, -0.25, 0.28]), add(c, [0.02, -0.34, 0.46]), 0.04, 0.054, DARK)); bag(put, c, cloth("#1f2126")); } },
  // Pit crew
  { legs: "suit", hat: "helmet", hatC: "#e6e6e4", hands: [DOWN, other(DOWN)], shoes: "#141416", feet: [[0.17, 0.05], [-0.16, 0]] },
  { legs: "suit", hat: "helmet", hatC: "top", hands: [[0.24, -0.37, 0.02], [-0.24, -0.37, 0.02]], shoes: "#141416", feet: [[0.19, 0.04], [-0.18, 0.02]], gaze: 0.35 },
  { hat: "headset", hands: [[0.1, -0.22, 0.27], [-0.05, -0.18, 0.3]], bottom: "#1c1e23", shoes: "#141416", hip: 0.02, extra: (put, w) => put(box(add(w[0], [-0.07, 0.03, 0.03]), [[0.13, 0, 0], [0, 0.06, 0.07], [0, 0.007, -0.006]], DARK)) },
  // Guests on terraces and yachts
  { hands: [[0.24, -0.36, 0.02], [-0.13, -0.13, 0.26]], sleeve: 2, bottom: "#cbbfa6", shades: true, hair: "#3a2a1e", hip: 0.035, shoes: "#6b4a32", gaze: 0.3, extra: (put, w) => put(cone(add(w[1], [0, 0.0, 0.02]), add(w[1], [0, 0.09, 0.02]), 0.018, 0.032, plain("#e6d7a8"))) },
  { woman: true, long: true, hat: "sun", hatC: "#ece5d6", shades: true, hands: [[0.2, -0.36, 0.02], [-0.13, -0.12, 0.24]], legs: "skirt", sleeve: 0, hair: "#5b3a22", hip: -0.04, shoes: "#c7a27a", gaze: -0.2 },
  { hands: [DOWN, [-0.06, -0.38, 0.17]], sleeve: 2, bottom: "#d8d2c4", beard: true, hair: "#2b2019", hip: 0.02, shoes: "#4c3626", gaze: -0.35, extra: (put, _w, c) => { for (const s of [1, -1]) put(cone(add(c, [s * 0.085, -0.02, -0.004]), add(c, [s * 0.1, -0.5, 0]), 0.112, 0.122, cloth("#2e3d5c"))); } },
];
const FAN_SIT = 12, SEATED = [0, 0, 2, 2, 4, 4, 6, 8, 8, 10, 10], FAN_STAND = [12, 12, 13, 14, 14, 15, 16, 16, 17, 18, 19, 19], CAST = { marshal: [20, 21, 22, 23], photographer: [24, 25], crew: [26, 27, 28], guest: [29, 30, 31, 13, 16] };
const FAIR = new Set([10, 11]), FLAG = 18; // blond people, and the one with the flag

// --- Drawing them, once -----------------------------------------------------

const CW = 64, CH = 128, YAWS = 8, COLS = 4, ROWS = FIGURES.length / COLS, W = CW * YAWS * COLS, H = CH * 2 * ROWS, PITCH = [0.1, 0.72];
const PARTS = FIGURES.map(figureParts);
/** Height of a figure's picture in metres (it is half as wide), and where its middle lies above and in front of the feet. */
const FRAMES = PARTS.map((parts) => {
  const ends = parts.flatMap((p): Array<[V, number]> => { const r = p.box ? Math.hypot(...p.box.map((h) => Math.hypot(...h))) : 0; return [[p.a, p.ra + r], [p.b, p.rb + r]]; });
  const span = (k: number) => { const lo = Math.min(...ends.map(([p, r]) => p[k] - r)), hi = Math.max(...ends.map(([p, r]) => p[k] + r)); return [(lo + hi) / 2, (hi - lo) / 2]; };
  const [middle, half] = span(1), [forward] = span(2), round = Math.max(...ends.map(([p, r]) => Math.hypot(p[0], p[2] - forward) + r));
  return new THREE.Vector3(Math.max(half * 2.1, round * 4.1), middle, forward);
});

function drawFigure(id: number, color: Uint8Array, shape: Uint8Array) {
  const parts = PARTS[id], { x: tall, y: middle, z: forward } = FRAMES[id], mid: V = [0, middle, forward], most = CW * CH * 4;
  const depth = new Float32Array(most), owner = new Uint8Array(most), nor = new Float32Array(most * 2);
  for (let view = 0; view < YAWS * 2; view++) {
    const a = ((view % YAWS) / YAWS) * Math.PI * 2, e = PITCH[Math.floor(view / YAWS)], right: V = [Math.cos(a), 0, -Math.sin(a)], cam: V = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
    const up: V = [cam[1] * right[2], cam[2] * right[0] - cam[0] * right[2], -cam[1] * right[0]];
    const ss = view < YAWS ? 2 : 1, nx = CW * ss, ny = CH * ss, step = tall / ny, last = ss - 1; // from above people are never seen close by: one sample does
    depth.fill(-9);
    // Nearest first, so most of what is hidden is skipped before the costly part
    const front = parts.map((p) => (p.box ? 9 : Math.max(dot(add(p.a, mid, -1), cam) + p.ra, dot(add(p.b, mid, -1), cam) + p.rb))), order = parts.map((_, k) => k).sort((q, k) => front[k] - front[q]);
    for (const k of order) {
      const p = parts[k], ahead = front[k], A = add(p.a, mid, -1), B = add(p.b, mid, -1), reach = (d: V) => (p.box ? Math.abs(dot(p.box[0], d)) + Math.abs(dot(p.box[1], d)) + Math.abs(dot(p.box[2], d)) : 0);
      const range = (d: V, n: number) => { const a0 = dot(A, d), b0 = dot(B, d), r = reach(d); return [Math.max(0, Math.floor((Math.min(a0 - p.ra, b0 - p.rb) - r) / step + n / 2)), Math.min(n - 1, Math.ceil((Math.max(a0 + p.ra, b0 + p.rb) + r) / step + n / 2))]; };
      const [x0, x1] = range(right, nx), [y0, y1] = range(up, ny);
      if (p.box) {
        const axes = p.box.map(unit), half = p.box.map((h) => Math.hypot(...h)), slope = axes.map((u) => -dot(u, cam) || 1e-6);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const at = add(add([-A[0], -A[1], -A[2]], right, (x + 0.5 - nx / 2) * step), up, (y + 0.5 - ny / 2) * step), i = y * nx + x;
          let near = -1e9, far = 1e9, face = 0;
          for (let q = 0; q < 3; q++) {
            const m = -dot(axes[q], at) / slope[q], w = half[q] / Math.abs(slope[q]);
            if (m - w > near) { near = m - w; face = q; }
            far = Math.min(far, m + w);
          }
          if (near < far && -near > depth[i]) { const s = -Math.sign(slope[face]); depth[i] = -near; owner[i] = k; nor[i * 2] = dot(axes[face], right) * s; nor[i * 2 + 1] = dot(axes[face], up) * s; }
        }
        continue;
      }
      // Ray against a round cone, after Inigo Quilez; flattened parts are met in stretched space. Written out in numbers: this runs ten million times
      const axis = p.thin?.[0] ?? right, squash = p.thin ? 1 / p.thin[1] - 1 : 0, S = (v: V): V => add(v, axis, dot(v, axis) * squash);
      const ray = S([-cam[0], -cam[1], -cam[2]]), len = Math.hypot(...ray), [dx, dy, dz] = unit(ray), [ax, ay, az] = S(A), [bx, by, bz] = S(add(B, A, -1)), [ux, uy, uz] = S(right), [vx, vy, vz] = S(up);
      const { ra, rb } = p, r = Math.max(ra, rb), sx = dot(A, right), sy = dot(A, up), ex = dot(B, right) - sx, ey = dot(B, up) - sy, rr = ra - rb, m0 = bx * bx + by * by + bz * bz + 1e-9, m2 = bx * dx + by * dy + bz * dz, d2 = m0 - rr * rr, k2 = d2 - m2 * m2;
      for (let y = y0; y <= y1; y++) {
        const v = (y + 0.5 - ny / 2) * step, end = (w: number) => sx + ex * (Math.abs(ey) < 1e-6 ? (w > 0 ? 1 : 0) : Math.min(1, Math.max(0, (v + w - sy) / ey))), e0 = end(r), e1 = end(-r);
        const from = Math.max(x0, Math.floor((Math.min(e0, e1) - r) / step + nx / 2)), to = Math.min(x1, Math.ceil((Math.max(e0, e1) + r) / step + nx / 2)); // only where this row can meet the part
        for (let x = from; x <= to; x++) {
          const i = y * nx + x;
          if (depth[i] >= ahead) continue;
          const u = (x + 0.5 - nx / 2) * step, ox = ux * u + vx * v - ax, oy = uy * u + vy * v - ay, oz = uz * u + vz * v - az;
          const m1 = bx * ox + by * oy + bz * oz, m3 = dx * ox + dy * oy + dz * oz, m5 = ox * ox + oy * oy + oz * oz, k1 = d2 * m3 - m1 * m2 + m2 * rr * ra, h = k1 * k1 - (d2 * m5 - m1 * m1 + 2 * m1 * rr * ra - m0 * ra * ra) * k2;
          let t = 1e9, gx = 0, gy = 0, gz = 0;
          if (d2 > 1e-6 && h >= 0) {
            const s = (-Math.sqrt(h) - k1) / k2, along = m1 - ra * rr + s * m2;
            if (along > 0 && along < d2) { t = s; gx = d2 * (ox + dx * s) - bx * along; gy = d2 * (oy + dy * s) - by * along; gz = d2 * (oz + dz * s) - bz * along; }
          }
          if (t > 1e8) {
            const h1 = m3 * m3 - m5 + ra * ra, m6 = m3 - m2, h2 = m6 * m6 - (m5 - 2 * m1 + m0) + rb * rb;
            if (h1 > 0) { t = -m3 - Math.sqrt(h1); gx = ox + dx * t; gy = oy + dy * t; gz = oz + dz * t; }
            if (h2 > 0) { const s = -m6 - Math.sqrt(h2); if (s < t) { t = s; gx = ox - bx + dx * t; gy = oy - by + dy * t; gz = oz - bz + dz * t; } }
          }
          const z = -t / len;
          if (t > 1e8 || z <= depth[i] || (p.cut && up[1] * v + cam[1] * z + middle < p.cut)) continue;
          const g = (axis[0] * gx + axis[1] * gy + axis[2] * gz) * squash, qx = gx + axis[0] * g, qy = gy + axis[1] * g, qz = gz + axis[2] * g, l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz);
          depth[i] = z; owner[i] = k; nor[i * 2] = (qx * right[0] + qz * right[2]) * l; nor[i * 2 + 1] = (qx * up[0] + qy * up[1] + qz * up[2]) * l;
        }
      }
    }
    // Up to four samples make one pixel, everything multiplied with the cover, so smaller mip levels stay right. Colour holds the fixed colours; shirt and skin go apart, as light only
    const left = ((id % COLS) * YAWS + (view % YAWS)) * CW, bottom = (Math.floor(id / COLS) * 2 + Math.floor(view / YAWS)) * CH;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const i0 = y * ss * nx + x * ss, z = Math.max(depth[i0], depth[i0 + last], depth[i0 + last * nx], depth[i0 + last * nx + last]);
      if (z < -8) continue;
      let shut = 0, cover = 0, r = 0, g = 0, b = 0, px = 0, py = 0, top = 0, skin = 0;
      for (let q = 0; q < NEARBY.length; q += 2) {
        const qx = x * ss + NEARBY[q] * ss, qy = y * ss + NEARBY[q + 1] * ss;
        if (qx < 0 || qy < 0 || qx >= nx || qy >= ny) continue;
        const gap = depth[qy * nx + qx] - z;
        if (gap > 0.015) shut += Math.min(1, gap * 9) * (gap > 0.5 ? 0.3 : 1); // something close by stands in front: a crease
      }
      const u = ((x + 0.5) * ss - nx / 2) * step, v = ((y + 0.5) * ss - ny / 2) * step, wx = right[0] * u + up[0] * v + cam[0] * z, wy = up[1] * v + cam[1] * z + middle, wz = right[2] * u + up[2] * v + cam[2] * z + forward;
      const shade = 1 - (1.44 * shut) / NEARBY.length, fold = 0.9 + 0.1 * Math.sin(wy * 46 + Math.sin(wx * 31 + wz * 17) * 2.2) * Math.sin(wx * 37 - wz * 29 + wy * 9);
      for (let q = 0; q < 4; q++) {
        const i = i0 + (q & last) + ((q >> 1) & last) * nx;
        if (depth[i] < -8) continue;
        const p = parts[owner[i]], m = p.m, light = m.cloth ? shade * fold : shade;
        let c = m.c, tape = false;
        if (m.band) { const d = add(p.b, p.a, -1), run = ((wx - p.a[0]) * d[0] + (wy - p.a[1]) * d[1] + (wz - p.a[2]) * d[2]) / dot(d, d); tape = run > m.band[0] && run < m.band[1]; if (tape) c = TAPE; }
        cover++; px += nor[i * 2] * 0.5 + 0.5; py += nor[i * 2 + 1] * 0.5 + 0.5;
        if (m.skin) skin += c[0] * light; else if (m.top && !tape) top += c[0] * light; else { r += c[0] * light; g += c[1] * light; b += c[2] * light; }
      }
      const o = ((bottom + y) * W + left + x) * 4;
      color[o] = SRGB[(r * 1023.75) | 0]; color[o + 1] = SRGB[(g * 1023.75) | 0]; color[o + 2] = SRGB[(b * 1023.75) | 0]; color[o + 3] = byte(cover / 4);
      shape[o] = byte(px / 4); shape[o + 1] = byte(py / 4); shape[o + 2] = byte(top / 4); shape[o + 3] = byte(skin / 4);
    }
  }
}
const NEARBY = [-2, 0, 2, 1, 0, 3, 1, -2, -4, 3, 4, 3, -3, -3, 3, -4, 0, 6, 1, 9]; // x, y, x, y, ...
const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const byte = (v: number) => (v < 0 ? 0 : v > 1 ? 255 : (v * 255 + 0.5) | 0);
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => byte(srgb(i / 4095)));

interface Sheet { color: THREE.DataTexture; shape: THREE.DataTexture; ready: Promise<void> }
let sheet: Sheet | null = null;
/** The same two textures serve every circuit. They fill in small steps after the first call, so nothing waits for them; until then nobody is there. */
function peopleSheet(): Sheet {
  if (sheet) return sheet;
  const browser = typeof window !== "undefined", make = (colorSpace: THREE.ColorSpace) => {
    const t = new THREE.DataTexture(new Uint8Array(browser ? W * H * 4 : 4), browser ? W : 1, browser ? H : 1);
    t.colorSpace = colorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  };
  const color = make(THREE.SRGBColorSpace), shape = make(THREE.NoColorSpace);
  const ready = new Promise<void>((done) => {
    let id = 0;
    const next = () => {
      if (id < FIGURES.length) { drawFigure(id++, color.image.data as Uint8Array, shape.image.data as Uint8Array); setTimeout(next); return; }
      color.needsUpdate = shape.needsUpdate = true;
      done();
    };
    if (browser) setTimeout(next);
  });
  return (sheet = { color, shape, ready });
}

// --- Cards ------------------------------------------------------------------

const VERTEX = /* glsl */ `
  attribute vec4 aLook; attribute vec3 aTop, aSkin; // aLook: figure, chance number, 1 or -1 when mirrored, height scale
  uniform vec3 uFrame[${FIGURES.length}]; uniform float uTime, uLive;
  varying vec2 vCard; varying vec3 vTop, vSkin, vRight, vUp, vBack; varying float vHeight, vMirror, vShade;
  flat varying vec4 vView; flat varying float vFigure;
  vec3 personPoint() {
    vec3 foot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, facing = mat3(modelMatrix) * instanceMatrix[2].xyz;
    float figure = aLook.x, seed = aLook.y, sitting = 1.0 - step(${FAN_SIT.toFixed(1)}, figure), hop = 0.0, sway = 0.0;
    #ifdef PEOPLE_SHADOW
      vec3 back = normalize(vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z)); float dist = 0.0;
    #else
      vec3 back = cameraPosition - foot - vec3(0.0, 1.0, 0.0); float dist = length(back); back /= dist;
    #endif
    if (sitting > 0.5) {
      // Arms go up one by one now and then, and in a wave that rolls along the stand; more of them where the cars are
      float wave = smoothstep(0.86, 0.97, sin(uTime * 0.21 - foot.x * 0.014 - foot.z * 0.011)) * 0.75, near = 0.16 * (1.0 - smoothstep(25.0, 110.0, dist)) * uLive;
      float turn = fract(uTime * (0.03 + 0.02 * seed) + seed * 17.0), up = step(turn, 0.05 + near) + step(fract(seed * 53.0), wave);
      figure += min(up, 1.0); hop = min(up, 1.0) * uLive;
    }
    vec3 frame = uFrame[int(figure + 0.5)] * aLook.w;
    foot += normalize(facing) * frame.z;
    sway = uLive * (1.0 - smoothstep(60.0, 120.0, dist)) * (0.012 * sin(uTime * (0.9 + seed) + seed * 40.0) + hop * 0.02 * sin(uTime * (5.0 + 2.0 * seed) + seed * 90.0));
    vec3 h = normalize(vec3(back.x, 0.0, back.z) + vec3(1e-4, 0.0, 0.0));
    float elev = asin(clamp(back.y, -1.0, 1.0)), tilt = max(0.0, elev - 0.9), high = smoothstep(0.3, 0.52, elev);
    float turn = (atan(h.x, h.z) - atan(facing.x, facing.z)) * aLook.z * ${(YAWS / Math.PI / 2).toFixed(6)}, side = floor(turn);
    // Two neighbouring views blend into each other, quickly when close (a double image would show) and all the way when far (a jump would sparkle)
    float band = mix(0.1, 0.5, smoothstep(18.0, 60.0, dist));
    vView = vec4(mod(side, ${YAWS}.0), mod(side + 1.0, ${YAWS}.0), smoothstep(0.5 - band, 0.5 + band, turn - side), high);
    vFigure = figure; vMirror = aLook.z;
    vec2 corner = uv * 2.0 - 1.0;
    // The card stands upright on the person's own axis, so a view from above foreshortens it by itself; it only leans back when seen from the top
    vRight = vec3(h.z, 0.0, -h.x);
    vec3 axis = vec3(0.0, cos(tilt), 0.0) - h * sin(tilt), p = foot + vec3(0.0, frame.y, 0.0) + vRight * corner.x * frame.x * 0.25;
    float pitch = mix(${PITCH[0].toFixed(3)}, ${PITCH[1].toFixed(3)}, high), tall = frame.x * 0.5 / cos(pitch);
    vBack = h * cos(pitch) + vec3(0.0, sin(pitch), 0.0); vUp = cross(vBack, vRight);
    p += axis * corner.y * tall + vRight * sway * (corner.y + 1.0);
    vCard = vec2(corner.x * aLook.z, corner.y * frame.x * 0.5 / cos(pitch)) / vec2(1.0, frame.x * 0.5);
    vShade = mix(0.72, 0.45, sitting);
    vHeight = (frame.y + corner.y * tall) / aLook.w - sitting * 0.45;
    float far = smoothstep(70.0, 420.0, dist);
    vTop = mix(aTop, vec3(0.21, 0.2, 0.195), far * 0.6); vSkin = mix(aSkin, vec3(0.3, 0.21, 0.16), far * 0.6);
    #ifdef PEOPLE_SHADOW
      return p - back * 0.03;
    #else
      // Towards the camera without moving on the screen: shoes stay in front of the floor and heads in front of the row behind
      return p + (cameraPosition - p) * min(0.5, (0.06 + 0.3 * max(back.y, 0.0)) / dist);
    #endif
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uColor, uShape;
  varying vec2 vCard; varying vec3 vTop, vSkin, vRight, vUp, vBack; varying float vHeight, vMirror, vShade;
  flat varying vec4 vView; flat varying float vFigure;
  vec4 colorSum, shapeSum; float level;
  void addView(float yaw, float pitch, float weight, vec2 dx, vec2 dy) {
    if (weight < 0.004) return;
    vec2 q = vec2(vCard.x, vCard.y * (pitch > 0.5 ? ${Math.cos(PITCH[1]).toFixed(4)} : ${Math.cos(PITCH[0]).toFixed(4)}));
    if (max(abs(q.x), abs(q.y)) > 1.0) return;
    vec2 cell = vec2(mod(vFigure + 0.5, ${COLS}.0) - 0.5, floor((vFigure + 0.5) / ${COLS}.0)) * vec2(${YAWS}.0, 2.0) + vec2(yaw, pitch), rim = min(0.5 * exp2(level), 10.0) / vec2(${CW}.0, ${CH}.0);
    vec2 at = (cell + clamp(q * 0.5 + 0.5, rim, 1.0 - rim)) / vec2(${YAWS * COLS}.0, ${ROWS * 2}.0);
    colorSum += weight * textureGrad(uColor, at, dx, dy); shapeSum += weight * textureGrad(uShape, at, dx, dy);
  }
  void readPerson() {
    vec2 dx = dFdx(vCard) * 0.5 / vec2(${YAWS * COLS}.0, ${ROWS * 2}.0), dy = dFdy(vCard) * 0.5 / vec2(${YAWS * COLS}.0, ${ROWS * 2}.0), px = vec2(${W}.0, ${H}.0);
    float wide = max(length(dx * px), length(dy * px)), cap = min(1.0, 16.0 / max(wide, 1e-4)); // past the fifth level neighbours would mix
    level = clamp(log2(max(wide, 1.0)), 0.0, 4.0);
    dx *= cap; dy *= cap; colorSum = shapeSum = vec4(0.0);
    addView(vView.x, 0.0, (1.0 - vView.z) * (1.0 - vView.w), dx, dy); addView(vView.y, 0.0, vView.z * (1.0 - vView.w), dx, dy);
    addView(vView.x, 1.0, (1.0 - vView.z) * vView.w, dx, dy); addView(vView.y, 1.0, vView.z * vView.w, dx, dy);
  }
`;

function material(kit: VenueKit) {
  const { color, shape } = peopleSheet(), still = prefersReducedMotion();
  kit.keep(color); kit.keep(shape);
  const uniforms = { uColor: { value: color }, uShape: { value: shape }, uFrame: { value: FRAMES }, uTime: still ? { value: 0 } : kit.uTime, uLive: { value: still ? 0 : 1 } };
  const place = (sh: THREE.WebGLProgramParametersWithUniforms, define = "") => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${define}${VERTEX}`)
      .replace("#include <project_vertex>", "vec3 person = personPoint(); vec4 mvPosition = viewMatrix * vec4(person, 1.0); gl_Position = projectionMatrix * mvPosition;")
      .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));")
      .replace("#include <worldpos_vertex>", /* glsl */ `
        vec4 worldPosition = vec4(person, 1.0);
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          // Asks for the shadow a little nearer to the sun, or a person's own shadow card would shade them
          worldPosition.xyz -= 0.4 * normalize(vec3(directionalShadowMatrix[0][0].z, directionalShadowMatrix[0][1].z, directionalShadowMatrix[0][2].z));
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${FRAGMENT}`);
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, alphaToCoverage: true, shadowSide: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    place(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <map_fragment>", /* glsl */ `
        readPerson();
        float cover = clamp((colorSum.a * (1.0 + 0.2 * level) - 0.45) / max(fwidth(colorSum.a), 0.04) + 0.5, 0.0, 1.0);
        if (cover < 0.06) discard;
        vec4 what = shapeSum / colorSum.a;
        diffuseColor = vec4(colorSum.rgb / colorSum.a + vTop * what.b + vSkin * what.a, cover);
        diffuseColor.rgb *= mix(vShade, 1.0, smoothstep(-0.3, 0.45, vHeight)); // neighbours and the floor keep the light off the lower half`)
      .replace("#include <normal_fragment_begin>", /* glsl */ `
        vec2 bend = clamp(what.rg * 2.0 - 1.0, -1.0, 1.0); bend.x *= vMirror;
        vec3 normal = normalize(mat3(viewMatrix) * (vRight * bend.x + vUp * bend.y + vBack * sqrt(max(0.05, 1.0 - dot(bend, bend)))));
        vec3 nonPerturbedNormal = normal;`)
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = material.specularColorBlended = vec3(0.0); material.specularF90 = 0.0;");
  };
  mat.customProgramCacheKey = () => "people";
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (sh) => {
    place(sh, "#define PEOPLE_SHADOW\n");
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "readPerson(); if (colorSum.a < 0.4) discard;");
  };
  depth.customProgramCacheKey = () => "people-depth";
  return { mat, depth };
}
const materials = new WeakMap<VenueKit, ReturnType<typeof material>>();

const SKINS = ["#dfbda4", "#d3a88b", "#c79a7d", "#e4c8b4", "#b18263", "#94694c", "#775039", "#5c3f2f"].map(linear);
/** Colour and how often it is worn: mostly quiet, a few strong ones. */
const wardrobe = (list: Array<[hex: string, share: number]>) => list.flatMap(([hex, share]) => new Array<V>(share).fill(linear(hex)));
const CLOTHES: Record<Person["kind"], V[]> = {
  fan: wardrobe([["#f1efea", 11], ["#d9d3c7", 3], ["#a9bfd6", 5], ["#c6d3df", 3], ["#2a3856", 5], ["#23252b", 3], ["#959aa1", 4], ["#4d6a94", 4], ["#a8322d", 3], ["#6b2a33", 1], ["#cf8f80", 2], ["#6d7a58", 1], ["#a3b09a", 1], ["#c7a044", 1], ["#3a7170", 1], ["#c9733a", 1]]),
  marshal: wardrobe([["#e8641c", 3], ["#dd5a18", 1]]), photographer: wardrobe([["#3b3f46", 2], ["#d8d5cd", 1], ["#5c6a7a", 1]]),
  crew: wardrobe([["#26344d", 2], ["#c4c8ce", 2], ["#8f2b2a", 1], ["#2f5a5c", 1]]), guest: wardrobe([["#ece8df", 4], ["#d9cdb8", 2], ["#b9cadb", 2], ["#33425c", 1], ["#d8b0a0", 1]]),
};
const FLAGS = ["#b3261e", "#1f4f9c", "#c9281f", "#1f7a4d", "#d9861f"].map(linear);
const CARD = new THREE.PlaneGeometry(0.56, 1.75).translate(0, 0.9, 0);

const any = <T>(list: T[], rand: () => number) => list[Math.floor(rand() * list.length)];
const skinOf = (figure: number, rand: () => number) => SKINS[Math.floor(rand() ** 1.7 * (FAIR.has(figure) ? 4 : SKINS.length))];

/** People on the ground, a single draw for all of them however many there are. `parent` may stand anywhere, but not be scaled. */
export function buildPeople(kit: VenueKit, people: Person[], parent: THREE.Group): void {
  if (people.length === 0) return;
  let shared = materials.get(kit);
  if (!shared) materials.set(kit, (shared = material(kit)));
  const n = people.length, look = new Float32Array(n * 4), top = new Float32Array(n * 3), skin = new Float32Array(n * 3), rand = kit.rand;
  let last = -1;
  const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry().copy(CARD), shared.mat, n);
  people.forEach((p, i) => {
    const pool = p.sit ? SEATED : p.kind === "fan" ? FAN_STAND : CAST[p.kind];
    let figure = any(pool, rand);
    while (figure === last && pool.length > 1) figure = any(pool, rand); // no twins side by side
    last = figure;
    const child = p.kind === "fan" && rand() < 0.05, turned = p.look + (rand() - 0.5) * (p.kind === "fan" ? 0.7 : 0.4);
    mesh.setMatrixAt(i, kit.facing(p.x, p.y, p.z, Math.sin(turned), Math.cos(turned)));
    look.set([figure, rand(), rand() > 0.5 ? 1 : -1, child && !p.sit ? 0.68 + rand() * 0.14 : 0.94 + rand() * 0.11], i * 4);
    const wear = any(figure === FLAG ? FLAGS : CLOTHES[p.kind], rand), lum = 0.86 + rand() * 0.22;
    top.set([wear[0] * lum, wear[1] * lum, wear[2] * lum], i * 3);
    skin.set(skinOf(figure, rand), i * 3);
  });
  mesh.geometry.setAttribute("aLook", new THREE.InstancedBufferAttribute(look, 4));
  mesh.geometry.setAttribute("aTop", new THREE.InstancedBufferAttribute(top, 3));
  mesh.geometry.setAttribute("aSkin", new THREE.InstancedBufferAttribute(skin, 3));
  mesh.name = "People";
  mesh.customDepthMaterial = shared.depth;
  mesh.receiveShadow = true;
  mesh.castShadow = people.some((p) => !p.sit); // nobody sees the shadows inside a full stand
  parent.add(mesh);
}

/** Fills rows of seats with spectators; `fill` is the share of taken seats. */
export function buildStandCrowd(kit: VenueKit, rows: StandRow[], parent: THREE.Group, fill = 0.92): void {
  const people: Person[] = [];
  for (const { from, to, look } of rows) for (let d = 0.3, len = from.distanceTo(to); d < len; d += 0.55) {
    if (kit.rand() > fill) continue;
    const p = from.clone().lerp(to, (d + (kit.rand() - 0.5) * 0.12) / len), sit = kit.rand() > 0.05;
    people.push({ x: p.x, y: p.y - 0.45, z: p.z, look, kind: "fan", sit });
  }
  buildPeople(kit, people, parent);
}

/** Four rows of spectators from the waist up, repeating sideways, for stands that are drawn as flat strips. Null outside a browser. */
export function crowdTexture(rand: () => number): THREE.DataTexture | null {
  if (typeof window === "undefined") return null;
  const w = 2048, h = 256, row = 64, data = new Uint8Array(w * h * 4), tex = new THREE.DataTexture(data, w, h);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8;
  const { color, shape, ready } = peopleSheet(), toLinear = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  void ready.then(() => {
    const src = color.image.data as Uint8Array, form = shape.image.data as Uint8Array;
    for (let r = 0; r < 4; r++) for (let x = 6; x < w - 8; x += 29 + rand() * 6) {
      if (rand() > 0.94) continue;
      const id = any(SEATED, rand) + (rand() > 0.86 ? 1 : 0), yaw = [0, 0, 1, 7][Math.floor(rand() * 4)], top = any(CLOTHES.fan, rand), skin = skinOf(id, rand);
      const ox = ((id % COLS) * YAWS + yaw) * CW, oy = Math.floor(id / COLS) * 2 * CH, { x: tall, y: middle } = FRAMES[id], scale = (60 * tall) / CH, sink = 0.42 + rand() * 0.08; // 60 pixels to the metre, from the seat up
      for (let y = 0; y < row; y++) for (let k = -26; k < 26; k++) {
        const sx = Math.round(CW / 2 + k / scale), sy = Math.round(((y / 60 + sink - middle) / tall + 0.5) * CH);
        if (sx < 0 || sx >= CW || sy < 0 || sy >= CH) continue;
        const from = ((oy + sy) * W + ox + sx) * 4, to = ((r * row + y) * w + ((Math.floor(x) + k + w) % w)) * 4, cover = src[from + 3] / 255;
        if (cover < 0.5) continue;
        const light = 0.5 + 0.55 * (form[from + 1] / 255 / cover);
        for (let c = 0; c < 3; c++) data[to + c] = byte(srgb((light * (toLinear(src[from + c]) + (form[from + 2] / 255) * top[c] + (form[from + 3] / 255) * skin[c])) / cover));
        data[to + 3] = 255;
      }
    }
    tex.needsUpdate = true;
  });
  return tex;
}
