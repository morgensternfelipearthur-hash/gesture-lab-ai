import workletUrl from './worklets/karplus.worklet.ts?worker&url';
import { EffectsGraph } from './effects/graph';
import { instrument, type InstrumentId } from './instruments/presets';
import { KarplusVoice, type PluckParams } from './synthesis/KarplusStrong';
import type { SynthMessage } from './worklets/karplus.worklet';

export type AudioState = 'off' | 'running' | 'suspended';

/** Dono do AudioContext. Precisa ser iniciado a partir de um clique. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private graph: EffectsGraph | null = null;
  private node: AudioWorkletNode | null = null;
  private preset = instrument('harp');
  private volume = 0.7;
  onState: ((s: AudioState) => void) | null = null;
  /** 'worklet' em condições normais; 'buffer' quando o navegador recusa o worklet. */
  mode: 'worklet' | 'buffer' = 'worklet';

  get state(): AudioState { return !this.ctx || this.ctx.state === 'closed' ? 'off' : this.ctx.state === 'running' ? 'running' : 'suspended'; }
  /** Latência de saída informada pelo navegador, em ms. */
  get outputLatencyMs(): number | null { return this.ctx ? ((this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0)) * 1000 : null; }

  async start(): Promise<void> {
    if (this.ctx) { await this.resume(); return; }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    ctx.onstatechange = () => this.onState?.(this.state);
    this.graph = new EffectsGraph(ctx);
    this.graph.apply(this.preset); this.graph.setVolume(this.volume);
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      this.node = new AudioWorkletNode(ctx, 'karplus-strong', { numberOfInputs: 0, outputChannelCount: [2] });
      this.node.connect(this.graph.input);
    } catch (e) { console.warn('AudioWorklet indisponível; notas serão calculadas em buffers.', e); this.mode = 'buffer'; }
    await this.resume();
    this.onState?.(this.state);
  }
  async resume(): Promise<void> { if (this.ctx?.state === 'suspended') await this.ctx.resume().catch(() => {}); }

  setInstrument(id: InstrumentId): void { this.preset = instrument(id); this.graph?.apply(this.preset); }
  setVolume(v: number): void { this.volume = v; this.graph?.setVolume(v); }

  pluck(freq: number, velocity: number, position: number, pan: number, tag: number): void {
    if (this.state !== 'running') return;
    const { t60, brightness, tone, attack, gain } = this.preset;
    const params: PluckParams = { freq, velocity, position, pan, t60, brightness, tone, attack, gain };
    if (this.node) this.node.port.postMessage({ type: 'pluck', params, tag } satisfies SynthMessage);
    else this.pluckBuffer(params);
  }
  /** Mesmo algoritmo, calculado de uma vez na thread principal. */
  private pluckBuffer(p: PluckParams): void {
    const ctx = this.ctx!, n = Math.floor(ctx.sampleRate * Math.min(3, p.t60)), b = ctx.createBuffer(2, n, ctx.sampleRate);
    const v = new KarplusVoice(ctx.sampleRate); v.pluck(p, 0);
    const l = b.getChannelData(0), r = b.getChannelData(1); v.process(l, r, n);
    for (let i = 0; i < 2000; i++) { const g = i / 2000; l[n - 1 - i] *= g; r[n - 1 - i] *= g; }
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(this.graph!.input); s.start();
  }
  silence(): void { this.node?.port.postMessage({ type: 'silence' } satisfies SynthMessage); }

  /** Pico do sinal de saída agora (0..1), lido do áudio real. */
  peak(): number {
    if (!this.graph) return 0;
    const a = new Float32Array(this.graph.analyser.fftSize); this.graph.analyser.getFloatTimeDomainData(a);
    let m = 0; for (const x of a) m = Math.max(m, Math.abs(x)); return m;
  }
  async dispose(): Promise<void> { const c = this.ctx; this.ctx = null; this.node = null; this.graph = null; await c?.close().catch(() => {}); this.onState?.('off'); }
}
