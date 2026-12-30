import { KarplusSynth, type PluckParams } from '../synthesis/KarplusStrong';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

export type SynthMessage = { type: 'pluck'; params: PluckParams; tag: number } | { type: 'silence' };

class KarplusProcessor extends AudioWorkletProcessor {
  private synth = new KarplusSynth(sampleRate, 24);
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<SynthMessage>) => {
      if (data.type === 'pluck') this.synth.pluck(data.params, data.tag); else this.synth.silence();
    };
  }
  process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [l, r] = outputs[0];
    this.synth.process(l, r ?? l, l.length);
    return true;
  }
}
registerProcessor('karplus-strong', KarplusProcessor);
