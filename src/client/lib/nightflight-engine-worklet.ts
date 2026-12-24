import { EngineSynth, type EngineControls, type EngineKind } from "./nightflight-engine-synth";
import { VegasMotor, type VegasMotorControls } from "./nightflight-vegas-motor";

// The worklet scope is missing from TypeScript's DOM library
declare const sampleRate: number;
interface ProcessorOptions { kind: EngineKind; motorBank?: ArrayBuffer }
declare const registerProcessor: (name: string, ctor: new (options: { processorOptions: ProcessorOptions }) => AudioWorkletProcessor) => void;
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

registerProcessor("vegas-motor", class extends AudioWorkletProcessor {
  private readonly motor: VegasMotor;

  constructor({ processorOptions }: { processorOptions: ProcessorOptions }) {
    super();
    if (!processorOptions.motorBank) throw new Error("Vegas motor bank was not provided");
    this.motor = new VegasMotor(processorOptions.motorBank, sampleRate);
    this.port.onmessage = (event: MessageEvent<VegasMotorControls>) => this.motor.set(event.data);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    this.motor.render(outputs[0][0]);
    return true;
  }
});
