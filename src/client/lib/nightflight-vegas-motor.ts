import type { EngineControls } from "./nightflight-engine-synth";

export interface VegasMotorControls extends EngineControls {
  team: string;
  onboard: number;
}

const CYCLE_SAMPLES = 256;
const ROW_SAMPLES = CYCLE_SAMPLES * 128;
const ONBOARD_RPM = [7800, 10000, 11200, 12300];
const EXTERIOR_RPM = [6800, 10200, 12000];
// [Onboard mic, exterior exhaust family] in the upstream motors.json row order.
const TEAMS: Record<string, readonly [number, number]> = {
  redbull: [0, 0], racingbulls: [0, 0], alphatauri: [0, 0], tororosso: [0, 0], rb: [0, 0],
  mercedes: [1, 1], williams: [1, 1], forceindia: [1, 1], racingpoint: [1, 1],
  mclaren: [2, 1], ferrari: [3, 2], cadillac: [3, 2],
  alpine: [4, 1], renault: [4, 1], astonmartin: [4, 4],
  audi: [5, 3], sauber: [5, 3], alfaromeo: [5, 3], haas: [6, 2],
};
const FIRST_EXTERIOR_ROW = 7 * ONBOARD_RPM.length * 2;
export const VEGAS_BANK_BYTES = (FIRST_EXTERIOR_ROW + 5 * EXTERIOR_RPM.length * 2) * ROW_SAMPLES * 2;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function vegasMotorRows(team: string): readonly [number, number] {
  const key = team.toLowerCase().replace(/[^a-z]/g, "");
  const family = TEAMS[key] ?? TEAMS[Object.keys(TEAMS).find((name) => name.length > 2 && key.includes(name)) ?? "mercedes"];
  return [family[0] * ONBOARD_RPM.length * 2, FIRST_EXTERIOR_ROW + family[1] * EXTERIOR_RPM.length * 2];
}

/** Reads the original Vegas Replay motor bank at a common phase across throttle and RPM layers. */
export class VegasMotor {
  private readonly pcm: Int16Array;
  private readonly ease: number;
  private readonly fade: number;
  private readonly delay: number;
  private controls: VegasMotorControls = { rpm: 8000, gear: 0, throttle: 0, brake: 0, speedKph: 0, playing: false, team: "", onboard: 0 };
  private rows = vegasMotorRows("");
  private previousRows = this.rows;
  private teamFade = 1;
  private age = 0;
  private phase = 0;
  private rpm = 8000;
  private load = 0;
  private onboard = 0;
  private level = 0;
  private shift = 0;
  private blip = 0;

  constructor(bank: ArrayBuffer, private readonly sampleRate: number) {
    if (bank.byteLength !== VEGAS_BANK_BYTES) throw new Error("Invalid Vegas Replay motor bank");
    this.pcm = new Int16Array(bank);
    this.ease = 1 - Math.exp(-1 / (sampleRate * 0.028));
    this.fade = 1 - Math.exp(-1 / (sampleRate * 0.055));
    this.delay = Math.exp(-1 / (sampleRate * 0.055));
  }

  set(next: VegasMotorControls): void {
    const previous = this.controls;
    if (next.playing && previous.playing && next.gear > 0 && previous.gear > 0) {
      if (next.gear > previous.gear) this.shift = 0.6 * next.throttle;
      if (next.gear < previous.gear) this.blip = 0.66;
    }
    if (next.team !== previous.team) {
      this.previousRows = this.rows;
      this.rows = vegasMotorRows(next.team);
      this.teamFade = this.level > 0.001 ? 0 : 1;
    }
    this.controls = next;
    this.age = 0;
  }

  private sample(row: number, position: number, next: number, fraction: number): number {
    const offset = row * ROW_SAMPLES;
    return lerp(this.pcm[offset + position], this.pcm[offset + next], fraction);
  }

  private texture(row: number, rpms: readonly number[], position: number, next: number, fraction: number, load: number): number {
    let band = 0;
    while (band < rpms.length - 2 && this.rpm > rpms[band + 1]) band++;
    const amount = clamp01((this.rpm - rpms[band]) / (rpms[band + 1] - rpms[band]));
    const coast = row + band, power = coast + rpms.length;
    const off = lerp(this.sample(coast, position, next, fraction), this.sample(coast + 1, position, next, fraction), amount);
    const on = lerp(this.sample(power, position, next, fraction), this.sample(power + 1, position, next, fraction), amount);
    return lerp(off, on, load) * (1 + 0.37 * (amount * (1 - amount) + load * (1 - load))) / 4096;
  }

  private microphone(rows: readonly [number, number], pos: number, next: number, frac: number, load: number): number {
    const onCar = this.texture(rows[0], ONBOARD_RPM, pos, next, frac, load);
    const outside = this.texture(rows[1], EXTERIOR_RPM, pos, next, frac, load);
    return lerp(outside, onCar, this.onboard);
  }

  render(out: Float32Array): void {
    this.age += out.length;
    const on = this.controls.playing && this.age < this.sampleRate ? 1 : 0;
    if (!on && this.level < 0.0001) { out.fill(0); return; }
    const { rpm, throttle, onboard } = this.controls;
    const targetRpm = Math.min(13400, Math.max(3000, rpm));

    for (let i = 0; i < out.length; i++) {
      this.level += (on - this.level) * this.fade;
      this.rpm += (targetRpm - this.rpm) * this.ease;
      this.load += (throttle - this.load) * this.ease;
      this.onboard += (onboard - this.onboard) * this.fade;
      this.shift *= this.delay;
      this.blip *= this.delay;
      const load = Math.max(this.load, this.blip) * (1 - this.shift);

      const index = Math.floor(this.phase), frac = this.phase - index;
      const pos = index & (ROW_SAMPLES - 1), next = (index + 1) & (ROW_SAMPLES - 1);
      let motor = this.microphone(this.rows, pos, next, frac, load);
      if (this.teamFade < 1) {
        motor = lerp(this.microphone(this.previousRows, pos, next, frac, load), motor, this.teamFade);
        this.teamFade = Math.min(1, this.teamFade + 1 / (this.sampleRate * 0.09));
      }
      this.phase += this.rpm * CYCLE_SAMPLES / (120 * this.sampleRate);
      if (this.phase >= ROW_SAMPLES) this.phase -= ROW_SAMPLES;

      const amp = (0.34 + 0.52 * this.rpm / 13000) * (0.48 + 0.52 * load) * (1 - 0.48 * this.shift);
      out[i] = 0.75 * Math.tanh(motor * amp * 0.38) * this.level;
    }
  }
}
