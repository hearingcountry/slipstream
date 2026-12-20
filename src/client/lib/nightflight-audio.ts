import type { NightFlightAudioMode } from "./nightflight-types";

// ============================================================================
// Procedural Web Audio Synth Engine for Slipstream Night Flight 3D
// - 100% native Web Audio API (zero external audio files, lazy AudioContext)
// - "surge":  Formula Nights dark minor-key bass pad + velocity-driven 16th arp
// - "engine": Procedural F1 V6 Turbo-Hybrid + turbo spool + MGU-K + shift blip
// ============================================================================

export interface NightFlightAudioTelemetry {
  speedKph: number;
  rpm: number;
  gear: number;
  throttle: number; // 0..100
  brake: number; // 0..100
  ersBoosting: boolean;
  drs?: boolean;
  lateralG?: number;
  onKerb?: boolean;
  isPlaying?: boolean;
}

// D minor 7th arpeggiator cycle: D3, F3, A3, C4, A3, F3
const SURGE_ARP_NOTES_HZ = [146.83, 174.61, 220.0, 261.63, 220.0, 174.61] as const;
const D2_HZ = 73.42;
const A2_HZ = 110.0;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function createSoftClipCurve(drive = 2.6, samples = 1024): Float32Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

function createWhiteNoiseBuffer(ctx: AudioContext, durationSec = 1.5): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export class NightFlightAudioEngine {
  private mode: NightFlightAudioMode = "off";
  private masterVolume = 0.72;
  private disposed = false;

  // Lazily initialized Web Audio graph
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private playbackGateGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // --- "surge" Synth Nodes ---
  private surgeBusGain: GainNode | null = null;
  private padSubOsc: OscillatorNode | null = null;
  private padTriOscA: OscillatorNode | null = null;
  private padTriOscB: OscillatorNode | null = null;
  private padFifthOsc: OscillatorNode | null = null;
  private padLfoOsc: OscillatorNode | null = null;
  private padLfoGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padGain: GainNode | null = null;
  private arpFilter: BiquadFilterNode | null = null;
  private arpDuckGain: GainNode | null = null;
  private arpDelay: DelayNode | null = null;
  private arpDelayFeedback: GainNode | null = null;
  private arpDelayTone: BiquadFilterNode | null = null;

  private arpTimerId: ReturnType<typeof setInterval> | null = null;
  private arpStepIndex = 0;
  private arpNextNoteTime = 0;

  // --- "engine" V6 Turbo-Hybrid Nodes ---
  private engineBusGain: GainNode | null = null;
  private shiftGateGain: GainNode | null = null;
  private v6SawPrimary: OscillatorNode | null = null;
  private v6SawSub: OscillatorNode | null = null;
  private v6TriHarmonic: OscillatorNode | null = null;
  private v6MixGain: GainNode | null = null;
  private exhaustShaper: WaveShaperNode | null = null;
  private exhaustBandpass: BiquadFilterNode | null = null;
  private exhaustBodyLowpass: BiquadFilterNode | null = null;
  private exhaustOutGain: GainNode | null = null;

  // Turbo Spool Whistle
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private turboNoiseSource: AudioBufferSourceNode | null = null;
  private turboNoiseFilter: BiquadFilterNode | null = null;
  private turboNoiseGain: GainNode | null = null;

  // MGU-K Electric Whine (ERS boost + braking harvest)
  private mgukOscPrimary: OscillatorNode | null = null;
  private mgukOscHarmonic: OscillatorNode | null = null;
  private mgukFilter: BiquadFilterNode | null = null;
  private mgukGain: GainNode | null = null;

  // Live telemetry state for scheduler & shift detection
  private liveSpeedKph = 0;
  private liveThrottle = 0;
  private liveBrake = 0;
  private liveErsBoosting = false;
  private liveIsPlaying = true;
  private turboSpoolState = 0;
  private lastGear = 1;
  private lastShiftTimestampSec = -1;
  private downshiftBlipUntilSec = 0;

  public getMode(): NightFlightAudioMode {
    return this.mode;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clamp(finiteOr(volume, 0.72), 0, 1);
    if (this.ctx && this.masterGain && this.mode !== "off") {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setMode(nextMode: NightFlightAudioMode): void {
    if (this.disposed) return;
    const prevMode = this.mode;
    this.mode = nextMode;

    if (nextMode === "off") {
      this.stopArpScheduler();
      if (this.ctx && this.masterGain && this.surgeBusGain && this.engineBusGain) {
        const now = this.ctx.currentTime;
        this.surgeBusGain.gain.setTargetAtTime(0, now, 0.06);
        this.engineBusGain.gain.setTargetAtTime(0, now, 0.06);
        this.masterGain.gain.setTargetAtTime(0, now, 0.07);
      }
      return;
    }

    // Lazily create & resume AudioContext ONLY when user enables "surge" or "engine"
    if (!this.ensureGraph() || !this.ctx || !this.masterGain || !this.surgeBusGain || !this.engineBusGain) {
      return;
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {
        // Browser may require another user gesture; keep state clean without throwing
      });
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.masterVolume, now, 0.08);

    if (nextMode === "surge") {
      this.surgeBusGain.gain.setTargetAtTime(1.0, now, 0.12);
      this.engineBusGain.gain.setTargetAtTime(0.0, now, 0.08);
      if (prevMode !== "surge" || this.arpTimerId === null) {
        this.startArpScheduler();
      }
    } else {
      // "engine" mode
      this.stopArpScheduler();
      this.surgeBusGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.engineBusGain.gain.setTargetAtTime(1.0, now, 0.1);
    }
  }

  public update(telemetry: NightFlightAudioTelemetry): void {
    if (this.disposed || this.mode === "off" || !this.ctx) return;

    const now = this.ctx.currentTime;
    const speedKph = clamp(finiteOr(telemetry.speedKph, 0), 0, 390);
    const rpm = clamp(finiteOr(telemetry.rpm, 6200), 3500, 15500);
    const gear = clamp(Math.round(finiteOr(telemetry.gear, 1)), 0, 8);
    const throttle = clamp(finiteOr(telemetry.throttle, 0) / 100, 0, 1);
    const brake = clamp(finiteOr(telemetry.brake, 0) / 100, 0, 1);
    const ersBoosting = Boolean(telemetry.ersBoosting);
    const isPlaying = telemetry.isPlaying !== false;

    this.liveSpeedKph = speedKph;
    this.liveThrottle = throttle;
    this.liveBrake = brake;
    this.liveErsBoosting = ersBoosting;
    this.liveIsPlaying = isPlaying;

    // Smooth playback gate so pausing never leaves a static drone or pop
    if (this.playbackGateGain) {
      this.playbackGateGain.gain.setTargetAtTime(isPlaying ? 1.0 : 0.0, now, 0.07);
    }

    if (this.mode === "surge") {
      this.updateSurgeParams(now, speedKph, throttle, brake, ersBoosting);
    } else if (this.mode === "engine") {
      this.updateEngineParams(now, speedKph, rpm, gear, throttle, brake, ersBoosting);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mode = "off";
    this.stopArpScheduler();

    const oscs = [
      this.padSubOsc,
      this.padTriOscA,
      this.padTriOscB,
      this.padFifthOsc,
      this.padLfoOsc,
      this.v6SawPrimary,
      this.v6SawSub,
      this.v6TriHarmonic,
      this.turboOsc,
      this.mgukOscPrimary,
      this.mgukOscHarmonic,
    ];
    for (const osc of oscs) {
      if (!osc) continue;
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore already-stopped oscillator
      }
    }

    if (this.turboNoiseSource) {
      try {
        this.turboNoiseSource.stop();
        this.turboNoiseSource.disconnect();
      } catch {
        // Ignore
      }
    }

    const nodes: Array<AudioNode | null> = [
      this.masterGain,
      this.playbackGateGain,
      this.compressor,
      this.surgeBusGain,
      this.padLfoGain,
      this.padFilter,
      this.padGain,
      this.arpFilter,
      this.arpDuckGain,
      this.arpDelay,
      this.arpDelayFeedback,
      this.arpDelayTone,
      this.engineBusGain,
      this.shiftGateGain,
      this.v6MixGain,
      this.exhaustShaper,
      this.exhaustBandpass,
      this.exhaustBodyLowpass,
      this.exhaustOutGain,
      this.turboGain,
      this.turboNoiseFilter,
      this.turboNoiseGain,
      this.mgukFilter,
      this.mgukGain,
    ];
    for (const node of nodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    }

    const ctxToClose = this.ctx;
    this.ctx = null;
    if (ctxToClose && ctxToClose.state !== "closed") {
      void ctxToClose.close().catch(() => {
        // Ignore close errors during teardown
      });
    }
  }

  // ==========================================================================
  // Private Graph Construction (Lazy, Zero Autoplay Errors)
  // ==========================================================================

  private ensureGraph(): boolean {
    if (this.ctx) return true;
    const AudioCtxCtor = getAudioContextConstructor();
    if (!AudioCtxCtor) return false;

    try {
      const ctx = new AudioCtxCtor();
      this.ctx = ctx;
      this.noiseBuffer = createWhiteNoiseBuffer(ctx, 1.5);

      // Master safety compressor -> playback gate -> master volume -> speakers
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 16;
      compressor.ratio.value = 4.5;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.14;

      const playbackGateGain = ctx.createGain();
      playbackGateGain.gain.value = 1.0;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.0;

      compressor.connect(playbackGateGain);
      playbackGateGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.compressor = compressor;
      this.playbackGateGain = playbackGateGain;
      this.masterGain = masterGain;

      this.buildSurgeSynth(ctx, compressor);
      this.buildEngineSynth(ctx, compressor);

      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  private buildSurgeSynth(ctx: AudioContext, destination: AudioNode): void {
    const surgeBus = ctx.createGain();
    surgeBus.gain.value = 0.0;
    surgeBus.connect(destination);
    this.surgeBusGain = surgeBus;

    // --- 1. Warm Dark Minor-Key Bass Pad (D2 sub-sine + detuned D2/A2 triangles) ---
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.value = 280;
    padFilter.Q.value = 1.4;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.24;

    padFilter.connect(padGain);
    padGain.connect(surgeBus);

    // Subtle slow breathing LFO on pad filter
    const padLfoOsc = ctx.createOscillator();
    padLfoOsc.type = "sine";
    padLfoOsc.frequency.value = 0.16;
    const padLfoGain = ctx.createGain();
    padLfoGain.gain.value = 55;
    padLfoOsc.connect(padLfoGain);
    padLfoGain.connect(padFilter.frequency);
    padLfoOsc.start();

    const padSubOsc = ctx.createOscillator();
    padSubOsc.type = "sine";
    padSubOsc.frequency.value = D2_HZ;
    const subLevel = ctx.createGain();
    subLevel.gain.value = 0.56;
    padSubOsc.connect(subLevel);
    subLevel.connect(padFilter);
    padSubOsc.start();

    const padTriOscA = ctx.createOscillator();
    padTriOscA.type = "triangle";
    padTriOscA.frequency.value = D2_HZ;
    padTriOscA.detune.value = -8;
    const triALevel = ctx.createGain();
    triALevel.gain.value = 0.36;
    padTriOscA.connect(triALevel);
    triALevel.connect(padFilter);
    padTriOscA.start();

    const padTriOscB = ctx.createOscillator();
    padTriOscB.type = "triangle";
    padTriOscB.frequency.value = D2_HZ;
    padTriOscB.detune.value = 8;
    const triBLevel = ctx.createGain();
    triBLevel.gain.value = 0.36;
    padTriOscB.connect(triBLevel);
    triBLevel.connect(padFilter);
    padTriOscB.start();

    const padFifthOsc = ctx.createOscillator();
    padFifthOsc.type = "triangle";
    padFifthOsc.frequency.value = A2_HZ;
    padFifthOsc.detune.value = 4;
    const fifthLevel = ctx.createGain();
    fifthLevel.gain.value = 0.22;
    padFifthOsc.connect(fifthLevel);
    fifthLevel.connect(padFilter);
    padFifthOsc.start();

    this.padSubOsc = padSubOsc;
    this.padTriOscA = padTriOscA;
    this.padTriOscB = padTriOscB;
    this.padFifthOsc = padFifthOsc;
    this.padLfoOsc = padLfoOsc;
    this.padLfoGain = padLfoGain;
    this.padFilter = padFilter;
    this.padGain = padGain;

    // --- 2. Velocity-Driven 16th-Note Pulse Arpeggiator Bus + Warm Dub Echo ---
    const arpFilter = ctx.createBiquadFilter();
    arpFilter.type = "lowpass";
    arpFilter.frequency.value = 420;
    arpFilter.Q.value = 3.2;

    const arpDuckGain = ctx.createGain();
    arpDuckGain.gain.value = 0.34;

    arpFilter.connect(arpDuckGain);
    arpDuckGain.connect(surgeBus);

    // Subtle atmospheric dotted-8th echo on the arp plucks
    const arpDelay = ctx.createDelay(0.6);
    arpDelay.delayTime.value = 0.24;
    const arpDelayTone = ctx.createBiquadFilter();
    arpDelayTone.type = "lowpass";
    arpDelayTone.frequency.value = 1450;
    const arpDelayFeedback = ctx.createGain();
    arpDelayFeedback.gain.value = 0.28;
    const arpDelayWet = ctx.createGain();
    arpDelayWet.gain.value = 0.32;

    arpDuckGain.connect(arpDelay);
    arpDelay.connect(arpDelayTone);
    arpDelayTone.connect(arpDelayFeedback);
    arpDelayFeedback.connect(arpDelay);
    arpDelayTone.connect(arpDelayWet);
    arpDelayWet.connect(surgeBus);

    this.arpFilter = arpFilter;
    this.arpDuckGain = arpDuckGain;
    this.arpDelay = arpDelay;
    this.arpDelayFeedback = arpDelayFeedback;
    this.arpDelayTone = arpDelayTone;
  }

  private buildEngineSynth(ctx: AudioContext, destination: AudioNode): void {
    const engineBus = ctx.createGain();
    engineBus.gain.value = 0.0;
    engineBus.connect(destination);
    this.engineBusGain = engineBus;

    // Torque-cut shift gate envelope node
    const shiftGateGain = ctx.createGain();
    shiftGateGain.gain.value = 1.0;
    shiftGateGain.connect(engineBus);
    this.shiftGateGain = shiftGateGain;

    // --- 1. Procedural V6 Turbo-Hybrid Core Oscillators ---
    const v6MixGain = ctx.createGain();
    v6MixGain.gain.value = 0.35;

    const v6SawPrimary = ctx.createOscillator();
    v6SawPrimary.type = "sawtooth";
    v6SawPrimary.frequency.value = 310;
    v6SawPrimary.detune.value = -4;
    const primaryGain = ctx.createGain();
    primaryGain.gain.value = 0.55;
    v6SawPrimary.connect(primaryGain);
    primaryGain.connect(v6MixGain);
    v6SawPrimary.start();

    const v6SawSub = ctx.createOscillator();
    v6SawSub.type = "sawtooth";
    v6SawSub.frequency.value = 155;
    v6SawSub.detune.value = 5;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.42;
    v6SawSub.connect(subGain);
    subGain.connect(v6MixGain);
    v6SawSub.start();

    const v6TriHarmonic = ctx.createOscillator();
    v6TriHarmonic.type = "triangle";
    v6TriHarmonic.frequency.value = 465;
    v6TriHarmonic.detune.value = 7;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.38;
    v6TriHarmonic.connect(harmGain);
    harmGain.connect(v6MixGain);
    v6TriHarmonic.start();

    // Soft-clip exhaust saturation waveshaper
    const exhaustShaper = ctx.createWaveShaper();
    exhaustShaper.curve = createSoftClipCurve(2.5, 1024);
    exhaustShaper.oversample = "4x";
    v6MixGain.connect(exhaustShaper);

    // Parallel exhaust paths: resonant bandpass bark + warm low-end exhaust body
    const exhaustBandpass = ctx.createBiquadFilter();
    exhaustBandpass.type = "bandpass";
    exhaustBandpass.frequency.value = 640;
    exhaustBandpass.Q.value = 1.85;

    const exhaustBodyLowpass = ctx.createBiquadFilter();
    exhaustBodyLowpass.type = "lowpass";
    exhaustBodyLowpass.frequency.value = 310;
    exhaustBodyLowpass.Q.value = 0.9;

    const bodyLevel = ctx.createGain();
    bodyLevel.gain.value = 0.48;

    const exhaustOutGain = ctx.createGain();
    exhaustOutGain.gain.value = 0.42;

    exhaustShaper.connect(exhaustBandpass);
    exhaustBandpass.connect(exhaustOutGain);
    exhaustShaper.connect(exhaustBodyLowpass);
    exhaustBodyLowpass.connect(bodyLevel);
    bodyLevel.connect(exhaustOutGain);
    exhaustOutGain.connect(shiftGateGain);

    this.v6SawPrimary = v6SawPrimary;
    this.v6SawSub = v6SawSub;
    this.v6TriHarmonic = v6TriHarmonic;
    this.v6MixGain = v6MixGain;
    this.exhaustShaper = exhaustShaper;
    this.exhaustBandpass = exhaustBandpass;
    this.exhaustBodyLowpass = exhaustBodyLowpass;
    this.exhaustOutGain = exhaustOutGain;

    // --- 2. High-Pitched Turbo Spool Whistle + Intake Air Whoosh ---
    const turboOsc = ctx.createOscillator();
    turboOsc.type = "sine";
    turboOsc.frequency.value = 2600;
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0.0;
    turboOsc.connect(turboGain);
    turboGain.connect(engineBus);
    turboOsc.start();

    const turboNoiseSource = ctx.createBufferSource();
    turboNoiseSource.buffer = this.noiseBuffer;
    turboNoiseSource.loop = true;
    const turboNoiseFilter = ctx.createBiquadFilter();
    turboNoiseFilter.type = "bandpass";
    turboNoiseFilter.frequency.value = 3800;
    turboNoiseFilter.Q.value = 2.8;
    const turboNoiseGain = ctx.createGain();
    turboNoiseGain.gain.value = 0.0;
    turboNoiseSource.connect(turboNoiseFilter);
    turboNoiseFilter.connect(turboNoiseGain);
    turboNoiseGain.connect(engineBus);
    turboNoiseSource.start();

    this.turboOsc = turboOsc;
    this.turboGain = turboGain;
    this.turboNoiseSource = turboNoiseSource;
    this.turboNoiseFilter = turboNoiseFilter;
    this.turboNoiseGain = turboNoiseGain;

    // --- 3. Futuristic MGU-K Electric Whine (ERS Boost & Braking Harvest) ---
    const mgukOscPrimary = ctx.createOscillator();
    mgukOscPrimary.type = "triangle";
    mgukOscPrimary.frequency.value = 1100;

    const mgukOscHarmonic = ctx.createOscillator();
    mgukOscHarmonic.type = "sine";
    mgukOscHarmonic.frequency.value = 2200;

    const mgukHarmLevel = ctx.createGain();
    mgukHarmLevel.gain.value = 0.35;

    const mgukFilter = ctx.createBiquadFilter();
    mgukFilter.type = "bandpass";
    mgukFilter.frequency.value = 1400;
    mgukFilter.Q.value = 3.2;

    const mgukGain = ctx.createGain();
    mgukGain.gain.value = 0.0;

    mgukOscPrimary.connect(mgukFilter);
    mgukOscHarmonic.connect(mgukHarmLevel);
    mgukHarmLevel.connect(mgukFilter);
    mgukFilter.connect(mgukGain);
    mgukGain.connect(engineBus);

    mgukOscPrimary.start();
    mgukOscHarmonic.start();

    this.mgukOscPrimary = mgukOscPrimary;
    this.mgukOscHarmonic = mgukOscHarmonic;
    this.mgukFilter = mgukFilter;
    this.mgukGain = mgukGain;
  }

  // ==========================================================================
  // "surge" Mode — Parameter Ramps & Lookahead 16th-Note Arpeggiator
  // ==========================================================================

  private updateSurgeParams(
    now: number,
    speedKph: number,
    throttle: number,
    brake: number,
    ersBoosting: boolean,
  ): void {
    const speedNorm = clamp(speedKph / 340, 0, 1);
    const brakeDuck = clamp((brake - 0.12) / 0.88, 0, 1);

    // Filter cutoff swells smoothly from 220Hz..2400Hz with car speed,
    // boosted slightly under ERS, and ducks cleanly under heavy braking!
    const rawCutoff = lerp(220, 2400, Math.pow(speedNorm, 1.15)) * (ersBoosting ? 1.12 : 1.0);
    const duckedCutoff = clamp(lerp(rawCutoff, 230, brakeDuck * 0.85), 220, 2400);

    if (this.arpFilter) {
      this.arpFilter.frequency.setTargetAtTime(duckedCutoff, now, 0.075);
      this.arpFilter.Q.setTargetAtTime(lerp(2.6, 4.4, speedNorm) + (ersBoosting ? 0.8 : 0), now, 0.1);
    }

    if (this.arpDuckGain) {
      const targetArpLevel = lerp(0.18, 0.38, speedNorm) * (1 - brakeDuck * 0.52) * (ersBoosting ? 1.16 : 1.0);
      this.arpDuckGain.gain.setTargetAtTime(targetArpLevel, now, 0.065);
    }

    if (this.padFilter && this.padGain) {
      const padCutoff = lerp(240, 560, speedNorm) * (1 - brakeDuck * 0.35) + (ersBoosting ? 140 : 0);
      this.padFilter.frequency.setTargetAtTime(padCutoff, now, 0.14);
      const padLevel = lerp(0.21, 0.31, speedNorm * 0.65 + throttle * 0.35);
      this.padGain.gain.setTargetAtTime(padLevel, now, 0.14);
    }

    // Keep dotted-8th delay synced smoothly to speed-driven tempo
    if (this.arpDelay) {
      const bpm = lerp(104, 144, speedNorm) + (ersBoosting ? 6 : 0);
      const dottedEighthSec = (60 / bpm) * 0.75;
      this.arpDelay.delayTime.setTargetAtTime(clamp(dottedEighthSec, 0.16, 0.45), now, 0.18);
    }
  }

  private startArpScheduler(): void {
    this.stopArpScheduler();
    if (!this.ctx) return;

    this.arpStepIndex = 0;
    this.arpNextNoteTime = this.ctx.currentTime + 0.04;

    this.arpTimerId = setInterval(() => {
      this.scheduleArpNotes();
    }, 25);
  }

  private stopArpScheduler(): void {
    if (this.arpTimerId !== null) {
      clearInterval(this.arpTimerId);
      this.arpTimerId = null;
    }
  }

  private scheduleArpNotes(): void {
    if (this.disposed || this.mode !== "surge" || !this.ctx || !this.arpFilter) return;
    if (this.ctx.state !== "running") return;

    const now = this.ctx.currentTime;
    const lookaheadSec = 0.12;

    // Prevent catch-up note bursts after browser tab backgrounding
    if (this.arpNextNoteTime < now - 0.15) {
      this.arpNextNoteTime = now + 0.02;
    }

    const speedNorm = clamp(this.liveSpeedKph / 340, 0, 1);
    const bpm = lerp(104, 144, speedNorm) + (this.liveErsBoosting ? 6 : 0);
    const sixteenthSec = 60 / bpm / 4;

    while (this.arpNextNoteTime < now + lookaheadSec) {
      if (this.liveIsPlaying) {
        this.triggerArpPluck(this.arpNextNoteTime, this.arpStepIndex, sixteenthSec, speedNorm);
      }
      this.arpStepIndex = (this.arpStepIndex + 1) % SURGE_ARP_NOTES_HZ.length;
      this.arpNextNoteTime += sixteenthSec;
    }
  }

  private triggerArpPluck(
    startTime: number,
    stepIndex: number,
    stepDurSec: number,
    speedNorm: number,
  ): void {
    if (!this.ctx || !this.arpFilter) return;

    const baseHz = SURGE_ARP_NOTES_HZ[stepIndex];
    // Shimmer up an octave on beat 0 when pushing at very high speed or ERS boost
    const octaveShift = stepIndex === 0 && (this.liveErsBoosting || speedNorm > 0.88) ? 2 : 1;
    const noteHz = baseHz * octaveShift;

    const osc = this.ctx.createOscillator();
    osc.type = stepIndex % 2 === 0 ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(noteHz, startTime);
    osc.detune.setValueAtTime((stepIndex % 2 === 0 ? -4 : 4), startTime);

    const env = this.ctx.createGain();
    const accent = stepIndex === 0 ? 1.0 : stepIndex === 3 ? 0.88 : 0.72;
    const peakGain = (0.24 + speedNorm * 0.22) * accent;
    const decayDur = clamp(stepDurSec * 1.15, 0.085, 0.18);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.007);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + decayDur);

    osc.connect(env);
    env.connect(this.arpFilter);

    const stopTime = startTime + decayDur + 0.015;
    osc.start(startTime);
    osc.stop(stopTime);
    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    };
  }

  // ==========================================================================
  // "engine" Mode — Procedural F1 V6 Turbo-Hybrid + Turbo + MGU-K + Gear Blip
  // ==========================================================================

  private updateEngineParams(
    now: number,
    speedKph: number,
    rpm: number,
    gear: number,
    throttle: number,
    brake: number,
    ersBoosting: boolean,
  ): void {
    // 1. Detect Gear Shift & Trigger Crisp Torque-Cut / Rev-Match Blip
    if (gear > 0 && this.lastGear > 0 && gear !== this.lastGear && now - this.lastShiftTimestampSec > 0.12) {
      if (gear > this.lastGear && rpm > 7200) {
        this.triggerUpshiftTorqueCut(now);
      } else if (gear < this.lastGear && speedKph > 40) {
        this.downshiftBlipUntilSec = now + 0.075;
      }
      this.lastShiftTimestampSec = now;
    }
    if (gear > 0) {
      this.lastGear = gear;
    }

    const blipActive = now < this.downshiftBlipUntilSec;
    const effectiveRpm = blipActive ? Math.min(14500, rpm * 1.12) : rpm;

    // 4-stroke V6 firing fundamental: (RPM / 60) * 3 = RPM / 20 Hz
    const fundamentalHz = clamp(effectiveRpm / 20, 160, 760);
    const rpmNorm = clamp((effectiveRpm - 5500) / 7500, 0, 1);

    if (this.v6SawPrimary && this.v6SawSub && this.v6TriHarmonic) {
      this.v6SawPrimary.frequency.setTargetAtTime(fundamentalHz, now, 0.022);
      this.v6SawSub.frequency.setTargetAtTime(fundamentalHz * 0.5, now, 0.022);
      this.v6TriHarmonic.frequency.setTargetAtTime(fundamentalHz * 1.5, now, 0.022);
    }

    // Resonant exhaust bandpass sweeps up with RPM and opens aggressively on throttle
    const loadFactor = clamp(throttle * 0.78 + (blipActive ? 0.5 : 0) + (ersBoosting ? 0.16 : 0), 0, 1);
    if (this.exhaustBandpass && this.exhaustBodyLowpass && this.exhaustOutGain && this.v6MixGain) {
      const bpFreq = lerp(420, 1980, rpmNorm * 0.78 + loadFactor * 0.22);
      this.exhaustBandpass.frequency.setTargetAtTime(bpFreq, now, 0.035);
      this.exhaustBandpass.Q.setTargetAtTime(lerp(1.55, 2.35, loadFactor), now, 0.05);
      this.exhaustBodyLowpass.frequency.setTargetAtTime(lerp(240, 440, rpmNorm), now, 0.05);

      const driveLevel = lerp(0.24, 0.52, loadFactor);
      this.v6MixGain.gain.setTargetAtTime(driveLevel, now, 0.035);

      const outGain = lerp(0.26, 0.54, rpmNorm * 0.55 + loadFactor * 0.45);
      this.exhaustOutGain.gain.setTargetAtTime(outGain, now, 0.04);
    }

    // 2. High-Pitched Turbo Spool Whistle (spools up fast under full throttle, decays with inertia)
    const targetSpool = clamp(throttle * (0.35 + 0.65 * rpmNorm) + (ersBoosting ? 0.15 : 0), 0, 1);
    const spoolRate = targetSpool > this.turboSpoolState ? 0.16 : 0.06;
    this.turboSpoolState = lerp(this.turboSpoolState, targetSpool, spoolRate);

    if (this.turboOsc && this.turboGain && this.turboNoiseFilter && this.turboNoiseGain) {
      const whistleHz = lerp(2400, 6800, this.turboSpoolState);
      this.turboOsc.frequency.setTargetAtTime(whistleHz, now, 0.045);
      const whistleGain = Math.pow(this.turboSpoolState, 1.5) * 0.055;
      this.turboGain.gain.setTargetAtTime(whistleGain, now, 0.05);

      this.turboNoiseFilter.frequency.setTargetAtTime(lerp(2800, 5600, this.turboSpoolState), now, 0.06);
      this.turboNoiseGain.gain.setTargetAtTime(this.turboSpoolState * 0.032, now, 0.06);
    }

    // 3. Futuristic MGU-K Electric Whine (ERS Overtake Boost OR Braking Energy Harvest!)
    const speedNorm = clamp(speedKph / 350, 0, 1);
    const brakingHarvest = brake > 0.18 && speedKph > 55 ? clamp(brake * speedNorm * 1.15, 0, 1) : 0;
    const ersActiveLevel = ersBoosting ? 1.0 : 0.0;
    const mgukIntensity = Math.max(ersActiveLevel, brakingHarvest * 0.72);

    if (this.mgukOscPrimary && this.mgukOscHarmonic && this.mgukFilter && this.mgukGain) {
      // Slightly higher sci-fi pitch on ERS deployment, deeper regenerative pitch under braking
      const baseElectricHz = ersBoosting
        ? lerp(1150, 2950, speedNorm)
        : lerp(720, 1950, speedNorm);
      this.mgukOscPrimary.frequency.setTargetAtTime(baseElectricHz, now, 0.04);
      this.mgukOscHarmonic.frequency.setTargetAtTime(baseElectricHz * 2.0, now, 0.04);
      this.mgukFilter.frequency.setTargetAtTime(baseElectricHz * 1.18, now, 0.05);

      // Subtle always-present hybrid undertone at high speed + bright surge on ERS / harvest
      const idleHybrid = speedNorm > 0.3 ? (speedNorm - 0.3) * 0.014 : 0;
      const targetMgukGain = idleHybrid + mgukIntensity * (ersBoosting ? 0.115 : 0.075);
      this.mgukGain.gain.setTargetAtTime(targetMgukGain, now, 0.045);
    }
  }

  private triggerUpshiftTorqueCut(now: number): void {
    if (!this.ctx || !this.shiftGateGain || !this.engineBusGain) return;

    // Crisp 48ms F1 seamless-shift ignition torque cut
    const g = this.shiftGateGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0.22, now + 0.01);
    g.linearRampToValueAtTime(1.0, now + 0.052);

    // Subtle damped exhaust pop burst on upshift
    if (this.noiseBuffer) {
      const burst = this.ctx.createBufferSource();
      burst.buffer = this.noiseBuffer;

      const popFilter = this.ctx.createBiquadFilter();
      popFilter.type = "bandpass";
      popFilter.frequency.setValueAtTime(195, now);
      popFilter.Q.setValueAtTime(2.4, now);

      const popEnv = this.ctx.createGain();
      popEnv.gain.setValueAtTime(0.0001, now);
      popEnv.gain.linearRampToValueAtTime(0.16, now + 0.006);
      popEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      burst.connect(popFilter);
      popFilter.connect(popEnv);
      popEnv.connect(this.engineBusGain);

      burst.start(now, Math.random() * 0.8, 0.055);
      burst.onended = () => {
        try {
          burst.disconnect();
          popFilter.disconnect();
          popEnv.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };
    }
  }
}
