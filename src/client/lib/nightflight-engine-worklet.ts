import { EngineSynth, type EngineControls, type EngineKind } from "./nightflight-engine-synth";

// The worklet scope is missing from TypeScript's DOM library
declare const sampleRate: number;
declare const registerProcessor: (name: string, ctor: new (options: { processorOptions: { kind: EngineKind } }) => AudioWorkletProcessor) => void;
declare class AudioWorkletProcessor { readonly port: MessagePort; }

registerProcessor("f1-engine", class extends AudioWorkletProcessor {
  private readonly synth: EngineSynth;
  constructor(options: { processorOptions: { kind: EngineKind } }) {
    super();
    this.synth = new EngineSynth(options.processorOptions.kind, sampleRate);
    this.port.onmessage = (e: MessageEvent<EngineControls>) => this.synth.set(e.data);
  }
  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [first, ...rest] = outputs[0];
    this.synth.render(first);
    for (const channel of rest) channel.set(first);
    return true;
  }
});
