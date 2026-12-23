// ============================================================================
// F1 engine voice, computed sample by sample. Runs inside an AudioWorklet, so a
// dropped video frame can never tear the sound; also runs in Node for the check.
// One crank phase drives everything: a single wave cycle holds all cylinders.
// ============================================================================

export type EngineKind = "v6" | "v8" | "v10";

export interface EngineControls {
  rpm: number;
  gear: number;
  throttle: number; // 0..1
  brake: number; // 0..1
  speedKph: number;
  playing: boolean;
}

/**
 * Levels in dB relative to the firing note, measured from the recordings credited in NOTICE.md.
 * `parts` are the uneven-cylinder tones as [multiple of the firing note, dB].
 */
const VOICES: Record<EngineKind, { cylinders: number; revScale: number; tilt: number; resonances: Array<[hz: number, q: number, gainDb: number]>; wander: number; harmonics: number[]; parts: Array<[number, number]> }> = {
  v6: {
    cylinders: 6, revScale: 1, tilt: 3.5, wander: 0, resonances: [[320, 0.8, 3], [1150, 1.1, 3], [2900, 1.2, 4]], harmonics: [0, -15, -22, -29, -36, -41, -45, -50, -51, -55],
    // 9 dB over the measurement: the half-order growl of the two banks is heard in the car, not from the fence
    parts: [[3 / 6, -19], [5 / 6, -25], [7 / 6, -17], [8 / 6, -21], [9 / 6, -20], [13 / 6, -18], [15 / 6, -23]],
  },
  // Telemetry is from 12,000 rpm hybrids; the older engines revved to 18,000 and 19,000. Their firing note is kept
  // lower than a straight rev ratio gives (it screamed above 1.5 kHz), with a body of crank-order rumble under it
  // and the pipe resonances low, so the note sits in the chest instead of the ears.
  v8: {
    cylinders: 8, revScale: 1.16, tilt: 0, wander: 1, resonances: [[190, 0.7, 5], [520, 0.9, 3], [1000, 1, -1]],
    harmonics: [0, -14, -24, -25, -29, -34, -38, -40, -42, -44],
    parts: [[1 / 8, -23], [2 / 8, -19], [3 / 8, -27], [4 / 8, -19], [6 / 8, -22], [9 / 8, -26], [10 / 8, -29], [15 / 8, -31], [23 / 8, -33]],
  },
  v10: {
    cylinders: 10, revScale: 1.08, tilt: 0, wander: 1, resonances: [[210, 0.7, 5], [600, 0.9, 3], [1100, 1, -1]],
    harmonics: [0, -12, -17, -23, -27, -32, -35, -38, -40, -41],
    parts: [[1 / 10, -25], [2 / 10, -20], [3 / 10, -28], [4 / 10, -20], [8 / 10, -27], [11 / 10, -25], [14 / 10, -26], [21 / 10, -24], [24 / 10, -23], [31 / 10, -25]],
  },
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const db = (v: number) => 10 ** (v / 20);

/** Firing note. Revs set it; road speed adds a little so that top speed is always the shrillest moment of the lap. */
export function engineFiringHz(kind: EngineKind, rpm: number, speedKph: number): number {
  const { cylinders, revScale } = VOICES[kind];
  return (rpm / 60) * (cylinders / 2) * revScale * (0.88 + 0.24 * clamp(speedKph / 340, 0, 1.1));
}

const TABLE = 2048;
const MIPS = 10;
const TOP_CYCLE_HZ = 200;
// Peak of the V6 tables (the reference voice). Louder engines are scaled to it so every one drives the saturator alike.
const DRIVE_REF = 1.71;
// Share of each mip band over which the next, lower-cut table is faded in; a hard switch steps the waveform
const BLEND = 0.1;

const peakOf = (tables: Float32Array[]) => Math.max(...tables.map((t) => t.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));

/** Wave cycles with fewer and fewer overtones, so high revs never fold back as harsh aliasing. */
function buildTables(kind: EngineKind, sampleRate: number, tiltDbPerOct: number): Float32Array[] {
  const { cylinders, harmonics, parts } = VOICES[kind];
  const tones: Array<[order: number, amp: number]> = [];
  for (let h = 1; h <= 40; h++) {
    const measured = harmonics[h - 1] ?? harmonics[9] - 9 * Math.log2(h / 10);
    tones.push([h * cylinders, db(measured + tiltDbPerOct * Math.log2(h))]);
  }
  for (const [multiple, level] of parts) tones.push([Math.round(multiple * cylinders), db(level + tiltDbPerOct * Math.max(0, Math.log2(multiple)))]);
  return Array.from({ length: MIPS }, (_, m) => {
    const cycleHz = (TOP_CYCLE_HZ * (m + 1)) / MIPS, table = new Float32Array(TABLE + 1);
    for (const [order, amp] of tones) {
      if (order * cycleHz > sampleRate * 0.42) continue;
      const step = (2 * Math.PI * order) / TABLE, phase = order * order * 0.37; // Scattered phases keep the peaks low
      for (let i = 0; i <= TABLE; i++) table[i] += amp * Math.sin(step * i + phase);
    }
    return table;
  });
}

/**
 * Wavetable value at cycle rate q (in mip bands of 20 Hz) and phase. Near the top of its band a table blends into
 * the next, lower-cut one, so the partials it drops fade out instead of stepping.
 */
export function readTable(tables: Float32Array[], q: number, phase: number): number {
  const mip = clamp(Math.ceil(q) - 1, 0, MIPS - 1), up = Math.min(mip + 1, MIPS - 1);
  const mix = clamp((q - (mip + 1) * (1 - BLEND)) / ((mip + 1) * BLEND), 0, 1);
  const pos = phase * TABLE, p = Math.floor(pos), f = pos - p;
  const a = tables[mip], b = tables[up];
  const va = a[p] + (a[p + 1] - a[p]) * f, vb = b[p] + (b[p + 1] - b[p]) * f;
  return va + (vb - va) * mix;
}

/** Peaking filter (RBJ cookbook): fixed resonances of pipe and bodywork that the note sweeps through. */
function peakFilter(sampleRate: number, hz: number, q: number, gainDb: number) {
  const a = 10 ** (gainDb / 40), w = (2 * Math.PI * hz) / sampleRate, al = Math.sin(w) / (2 * q), c = -2 * Math.cos(w), a0 = 1 + al / a;
  const b0 = (1 + al * a) / a0, b1 = c / a0, b2 = (1 - al * a) / a0, a2 = (1 - al / a) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x: number) => {
    const y = b0 * x + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

export class EngineSynth {
  private controls: EngineControls = { rpm: 5000, gear: 1, throttle: 0, brake: 0, speedKph: 0, playing: false };
  private readonly power: Float32Array[];
  private readonly coast: Float32Array[];
  private readonly filters: Array<(x: number) => number>;
  private readonly hybrid: boolean;
  private phase = 0;
  private hzA = 0; private hz = 0;
  private load = 0; private level = 0; private speed = 0; private brake = 0;
  private cut = 1; private cutLeft = 0; private blipLeft = 0; private silentFor = 0;
  private firing = 0; private gainFrom = 1; private gainTo = 1; private wob = 0;
  // Each cylinder keeps its own strength from one cycle to the next; a perfectly even engine sounds like an organ
  private readonly cylinderGain: number[];
  private low = 0; private band = 0; private wind = 0; private spool = 0; private whine = 0; private whistle = 0;

  constructor(private readonly kind: EngineKind, private readonly sampleRate: number) {
    // Trackside microphones lose the top end; the car itself is brighter under power and duller off it
    this.power = buildTables(kind, sampleRate, VOICES[kind].tilt);
    this.coast = buildTables(kind, sampleRate, -1);
    const gain = Math.min(1, DRIVE_REF / Math.max(peakOf(this.power), peakOf(this.coast)));
    for (const t of [...this.power, ...this.coast]) for (let i = 0; i < t.length; i++) t[i] *= gain;
    this.hybrid = kind === "v6";
    this.cylinderGain = Array.from({ length: VOICES[kind].cylinders }, (_, i) => 1 + 0.07 * Math.sin(i * 2.399 + 1));
    this.filters = VOICES[kind].resonances.map(([hz, q, gainDb]) => peakFilter(sampleRate, hz, q, gainDb));
  }

  set(next: EngineControls): void {
    const prev = this.controls;
    if (prev.playing && next.gear > 0 && prev.gear > 0 && next.gear !== prev.gear) {
      if (next.gear > prev.gear) this.cutLeft = 0.045 * this.sampleRate;
      else this.blipLeft = 0.11 * this.sampleRate;
    }
    this.controls = next;
    this.silentFor = 0;
  }

  render(out: Float32Array): void {
    const c = this.controls, sr = this.sampleRate, n = out.length;
    // No news for 0.3 s means a hidden tab or a frozen page: fade out instead of droning on
    this.silentFor += n;
    const on = c.playing && this.silentFor < 0.3 * sr ? 1 : 0;
    if (!on && this.level < 1e-4) { out.fill(0); return; }

    const { cylinders } = VOICES[this.kind];
    const targetHz = engineFiringHz(this.kind, clamp(c.rpm, 3800, 13000), c.speedKph);
    if (this.hz === 0) this.hz = this.hzA = targetHz;
    const glide = 1 - Math.exp(-1 / (0.014 * sr)), ease = 1 - Math.exp(-1 / (0.03 * sr)), slow = 1 - Math.exp(-1 / (0.35 * sr)), snap = 1 - Math.exp(-1 / (0.005 * sr));
    const speedNow = clamp(c.speedKph / 340, 0, 1.1);

    for (let i = 0; i < n; i++) {
      // Two smoothing stages in a row: video-rate updates leave no steps in the pitch
      this.hzA += (targetHz - this.hzA) * glide;
      this.hz += (this.hzA - this.hz) * glide;
      const wanted = this.blipLeft > 0 ? Math.max(0.65, c.throttle) : c.throttle;
      this.load += (wanted - this.load) * ease;
      this.level += (on - this.level) * ease;
      this.speed += (speedNow - this.speed) * ease;
      this.brake += (c.brake - this.brake) * ease;
      this.cut += ((this.cutLeft > 0 ? 0.3 : 1) - this.cut) * snap;
      if (this.cutLeft > 0) this.cutLeft--;
      if (this.blipLeft > 0) this.blipLeft--;

      const cycleHz = this.hz / cylinders;
      // Combustion is never perfectly steady: the note drifts by a few tenths of a percent
      this.wob += 0.0004 * (Math.random() * 2 - 1 - this.wob);
      this.phase += (cycleHz * (1 + VOICES[this.kind].wander * 0.45 * this.wob)) / sr;
      if (this.phase >= 1) this.phase -= 1;

      // No two combustions are equal; that small unevenness is what separates an engine from an organ
      const at = this.phase * cylinders, index = Math.floor(at), within = at - index;
      if (index !== this.firing) {
        this.firing = index;
        this.gainFrom = this.gainTo;
        this.gainTo = this.cylinderGain[index] * (1 + (Math.random() - 0.5) * (0.34 - 0.12 * this.load));
      }
      const uneven = this.gainFrom + (this.gainTo - this.gainFrom) * within;

      const q = (cycleHz * MIPS) / TOP_CYCLE_HZ;
      const strong = readTable(this.power, q, this.phase), soft = readTable(this.coast, q, this.phase);
      let x = (strong * this.load * 0.62 + soft * (1 - this.load) * 0.36) * uneven;

      // Gas rush, opening with each combustion
      const white = Math.random() * 2 - 1, k = 0.14 + 0.2 * this.speed;
      this.low += k * this.band;
      this.band += k * (white - this.low - 0.9 * this.band);
      const pulse = 0.35 + 0.65 * (1 - within) * (1 - within);
      x += this.band * pulse * (0.035 + 0.12 * this.load);

      for (const filter of this.filters) x = filter(x);
      x *= this.cut * (0.72 + 0.28 * this.speed);

      if (this.hybrid) {
        // Turbo spools with inertia; the electric motor is geared to the crank and sings under braking
        this.spool += (this.load * (this.hz / 650) - this.spool) * slow;
        this.whistle += (3200 + 3600 * this.spool) / sr;
        this.whine += (this.hz * 3.7) / sr;
        this.whistle %= 1; this.whine %= 1;
        x += Math.sin(2 * Math.PI * this.whistle) * 0.008 * this.spool + Math.sin(2 * Math.PI * this.whine) * (0.005 + 0.022 * this.brake) * this.speed;
      }

      this.wind += 0.07 * (white - this.wind);
      x += this.wind * 0.16 * this.speed * this.speed;
      out[i] = Math.tanh(x * 0.62) * this.level;
    }
  }
}
