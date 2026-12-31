import type { EngineControls, EngineKind } from "./nightflight-engine-synth";
import workletUrl from "./nightflight-engine-worklet.ts?worker&url";
import { VEGAS_BANK_BYTES, type VegasMotorControls } from "./nightflight-vegas-motor";
import type { NightFlightAudioMode, NightFlightCameraMode } from "./nightflight-types";

// ============================================================================
// Web Audio engine for Slipstream Night Flight 3D (lazy AudioContext)
// - "v6" | "v8" | "v10": engine synthesised in an AudioWorklet (nightflight-engine-synth.ts)
// - "surge":  Formula Nights dark minor-key bass pad + velocity-driven 16th arp
// ============================================================================

export interface NightFlightAudioTelemetry {
  speedKph: number;
  rpm: number;
  gear: number;
  throttle: number; // 0..100
  brake: number; // 0..100
  ersBoosting: boolean;
  camera: NightFlightCameraMode;
  tunnel: number;
  team: string;
  isPlaying?: boolean;
}

// The near cameras hear more intake and transmission. Distant cameras lose the top end.
const ENGINE_PERSPECTIVE: Record<NightFlightCameraMode, { cutoff: number; gain: number; reflection: number }> = {
  cockpit: { cutoff: 3600, gain: 0.92, reflection: 0.65 },
  tcam: { cutoff: 9000, gain: 0.94, reflection: 0.88 },
  chase: { cutoff: 7300, gain: 1.0, reflection: 1.0 },
  heli: { cutoff: 2800, gain: 0.70, reflection: 0.0 },
  orbit: { cutoff: 2300, gain: 0.59, reflection: 0.0 },
};
const VEGAS_ONBOARD: Record<NightFlightCameraMode, number> = {
  cockpit: 1, tcam: 0.86, chase: 0.32, heli: 0, orbit: 0,
};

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

function getAudioContextConstructor(): (new (options?: AudioContextOptions) => AudioContext) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: new (options?: AudioContextOptions) => AudioContext;
    webkitAudioContext?: new (options?: AudioContextOptions) => AudioContext;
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
  private readonly onVisibilityChange = () => {
    if (document.hidden) this.updatePlaybackGate(false);
  };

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

  // --- Engine nodes ---
  private engineBusGain: GainNode | null = null;
  private enginePerspective: { tone: BiquadFilterNode; level: GainNode; wet: GainNode; taps: DelayNode[] } | null = null;
  private previousCamera: NightFlightCameraMode | null = null;
  private previousTunnel = -1;
  private engines = new Map<EngineKind, { node: AudioWorkletNode; gain: GainNode; usesVegasBank: boolean }>();
  private pendingEngines = new Set<EngineKind>();
  private workletReady: Promise<void> | null = null;

  // Live telemetry state for scheduler & shift detection
  private liveSpeedKph = 0;
  private liveErsBoosting = false;
  private liveIsPlaying = true;

  public getMode(): NightFlightAudioMode {
    return this.mode;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clamp(finiteOr(volume, 0.72), 0, 1);
    if (this.ctx && this.masterGain && this.mode !== "off") {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  /** Synchronously unlocks/resumes AudioContext inside a user tap/click handler (required on iOS Safari). */
  public unlock(): void {
    if (this.disposed) return;
    if (this.ensureGraph() && this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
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

    // Lazily create & resume AudioContext ONLY when user enables sound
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
      this.stopArpScheduler();
      this.surgeBusGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.engineBusGain.gain.setTargetAtTime(1.0, now, 0.1);
      void this.startEngine(nextMode);
      this.previousCamera = null;
      for (const [kind, engine] of this.engines) engine.gain.gain.setTargetAtTime(kind === nextMode ? 1 : 0, now, 0.08);
    }
  }

  public update(telemetry: NightFlightAudioTelemetry): void {
    if (this.disposed || this.mode === "off" || !this.ctx) return;
    if (this.ctx.state === "suspended" && telemetry.isPlaying) {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const speedKph = clamp(finiteOr(telemetry.speedKph, 0), 0, 390);
    const rpm = clamp(finiteOr(telemetry.rpm, 6200), 3500, 15500);
    const gear = clamp(Math.round(finiteOr(telemetry.gear, 1)), 0, 8);
    const throttle = clamp(finiteOr(telemetry.throttle, 0) / 100, 0, 1);
    const brake = clamp(finiteOr(telemetry.brake, 0) / 100, 0, 1);
    const ersBoosting = Boolean(telemetry.ersBoosting);
    const isPlaying = telemetry.isPlaying !== false;

    this.liveSpeedKph = speedKph;
    this.liveErsBoosting = ersBoosting;
    this.liveIsPlaying = isPlaying;

    this.updatePlaybackGate(isPlaying && !document.hidden);

    if (this.mode === "surge") {
      this.updateSurgeParams(now, speedKph, throttle, brake, ersBoosting);
    } else {
      const tunnel = Math.round(clamp(finiteOr(telemetry.tunnel, 0), 0, 1) * 100) / 100;
      const engine = this.engines.get(this.mode);
      if (this.enginePerspective && (this.previousCamera !== telemetry.camera || tunnel !== this.previousTunnel)) {
        const view = ENGINE_PERSPECTIVE[telemetry.camera];
        const { tone, level, wet } = this.enginePerspective;
        tone.frequency.setTargetAtTime(lerp(view.cutoff, 5200, tunnel * 0.35), now, 0.055);
        level.gain.setTargetAtTime(view.gain, now, 0.055);
        wet.gain.setTargetAtTime(tunnel * view.reflection * (engine?.usesVegasBank ? 0.12 : 0.24), now, 0.055);
        this.previousCamera = telemetry.camera;
        this.previousTunnel = tunnel;
      }
      const controls: EngineControls = { rpm, gear, throttle, brake, speedKph, playing: isPlaying };
      if (engine?.usesVegasBank) {
        const motorControls: VegasMotorControls = { ...controls, team: telemetry.team, onboard: VEGAS_ONBOARD[telemetry.camera] };
        engine.node.port.postMessage(motorControls);
      } else engine?.node.port.postMessage(controls);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mode = "off";
    this.stopArpScheduler();
    if (this.ctx) document.removeEventListener("visibilitychange", this.onVisibilityChange);

    const oscs = [
      this.padSubOsc,
      this.padTriOscA,
      this.padTriOscB,
      this.padFifthOsc,
      this.padLfoOsc,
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

    for (const { node, gain } of this.engines.values()) {
      node.disconnect();
      node.port.close();
      gain.disconnect();
    }
    this.engines.clear();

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
      this.enginePerspective?.tone ?? null,
      this.enginePerspective?.level ?? null,
      this.enginePerspective?.wet ?? null,
      ...(this.enginePerspective?.taps ?? []),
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
      const ctx = new AudioCtxCtor({ latencyHint: "balanced" }); // A slightly longer buffer rides out busy frames
      this.ctx = ctx;

      // Compressor (surge only: its automatic make-up gain pushes an engine into clipping) -> playback gate -> master volume -> speakers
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

      const engineBus = ctx.createGain();
      engineBus.gain.value = 0;
      const tone = ctx.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = ENGINE_PERSPECTIVE.heli.cutoff;
      tone.Q.value = 0;
      const level = ctx.createGain();
      level.gain.value = ENGINE_PERSPECTIVE.heli.gain;
      const wet = ctx.createGain();
      wet.gain.value = 0;
      engineBus.connect(tone).connect(level).connect(playbackGateGain);
      wet.connect(level);
      // Short reflections on the tunnel walls. Feed-forward taps keep the tail bounded after a cut.
      const taps = [0.033, 0.068].map((seconds) => {
        const delay = ctx.createDelay(0.1);
        delay.delayTime.value = seconds;
        tone.connect(delay).connect(wet);
        return delay;
      });
      this.enginePerspective = { tone, level, wet, taps };
      this.engineBusGain = engineBus;
      document.addEventListener("visibilitychange", this.onVisibilityChange);

      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  private updatePlaybackGate(playing: boolean): void {
    if (!this.ctx || !this.playbackGateGain) return;
    const now = this.ctx.currentTime, gate = this.playbackGateGain.gain;
    gate.cancelScheduledValues(now);
    gate.setTargetAtTime(playing ? 1 : 0, now, 0.07);
    // A camera cut can stall rendering briefly while new shaders compile.
    if (playing) gate.setTargetAtTime(0, now + 1.0, 0.12);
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

  private async startEngine(kind: EngineKind): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.engines.has(kind) || this.pendingEngines.has(kind)) return;
    this.pendingEngines.add(kind);
    try {
      this.workletReady ??= ctx.audioWorklet.addModule(workletUrl);
      const isCoarsePointer = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
      const [, motorBank] = await Promise.all([
        this.workletReady,
        kind === "v6" && !isCoarsePointer ? this.loadVegasBank() : undefined,
      ]);
      if (this.disposed || !this.engineBusGain) return;
      const usesVegasBank = Boolean(motorBank);
      const node = new AudioWorkletNode(ctx, usesVegasBank ? "vegas-motor" : "f1-engine", {
        numberOfInputs: 0, outputChannelCount: [usesVegasBank ? 1 : 2], processorOptions: { kind, motorBank },
      });
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(this.mode === kind ? 1 : 0, ctx.currentTime, 0.08);
      node.connect(gain);
      gain.connect(this.engineBusGain);
      this.engines.set(kind, { node, gain, usesVegasBank });
      if (this.mode === kind) this.previousCamera = null;
    } catch (err) {
      // Stays silent; picking the engine again retries.
      this.workletReady = null;
      if (!this.disposed) console.warn(`Engine sound "${kind}" could not be started`, err);
    } finally {
      this.pendingEngines.delete(kind);
    }
  }

  private async loadVegasBank(): Promise<ArrayBuffer | undefined> {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}audio/vegas-replay/motors.bin`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bank = await response.arrayBuffer();
      if (bank.byteLength !== VEGAS_BANK_BYTES) throw new Error("Invalid motor bank length");
      return bank;
    } catch (error) {
      if (!this.disposed) console.warn("Vegas Replay motor bank unavailable. Using the local V6 voice.", error);
      return undefined;
    }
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
}
