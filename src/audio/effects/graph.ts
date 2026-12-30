import type { Instrument } from '../instruments/presets';

/** Resposta ao impulso gerada por código: ruído com decaimento exponencial e abafamento progressivo. */
export function makeImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / n; lp += (0.75 - 0.65 * t) * (Math.random() * 2 - 1 - lp); d[i] = lp * Math.pow(1 - t, 2.6); }
  }
  return b;
}
function shaperCurve(drive: number): Float32Array<ArrayBuffer> {
  const c = new Float32Array(1025), k = 1 + drive * 8;
  for (let i = 0; i < c.length; i++) { const x = (i / 512) - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); }
  return c;
}

/** Cadeia: corpo → saturação → filtro → (seco + reverberação + eco) → volume → limitador. */
export class EffectsGraph {
  readonly input: GainNode;
  readonly analyser: AnalyserNode;
  private bodies: BiquadFilterNode[];
  private shaper: WaveShaperNode; private lp: BiquadFilterNode; private wet: GainNode; private echo: GainNode; private master: GainNode;

  constructor(private ctx: AudioContext) {
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    this.input = g();
    this.bodies = [0, 1, 2].map(() => { const f = ctx.createBiquadFilter(); f.type = 'peaking'; f.gain.value = 0; return f; });
    this.shaper = ctx.createWaveShaper();
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.5;
    const conv = ctx.createConvolver(); conv.buffer = makeImpulse(ctx, 2.8);
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.34;
    const fb = g(0.42);
    this.wet = g(0); this.echo = g(0); this.master = g(0.8);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8; limiter.knee.value = 4; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12;
    const clip = ctx.createWaveShaper(); clip.curve = shaperCurve(0); // teto suave depois do compressor
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048;

    const chain: AudioNode[] = [this.input, ...this.bodies, this.shaper, this.lp];
    chain.slice(1).forEach((n, i) => chain[i].connect(n));
    this.lp.connect(this.master);
    this.lp.connect(this.wet).connect(conv).connect(this.master);
    this.lp.connect(this.echo).connect(delay); delay.connect(fb).connect(delay); delay.connect(this.master); delay.connect(this.wet);
    this.master.connect(limiter).connect(clip).connect(this.analyser).connect(ctx.destination);
  }
  apply(p: Instrument): void {
    const t = this.ctx.currentTime;
    this.bodies.forEach((f, i) => { const b = p.body[i]; if (b) { f.frequency.setTargetAtTime(b[0], t, 0.02); f.Q.setTargetAtTime(b[1], t, 0.02); } f.gain.setTargetAtTime(b ? b[2] : 0, t, 0.02); });
    this.shaper.curve = p.drive > 0 ? shaperCurve(p.drive) : null;
    this.lp.frequency.setTargetAtTime(p.lowpass, t, 0.02);
    this.wet.gain.setTargetAtTime(p.reverb, t, 0.05); this.echo.gain.setTargetAtTime(p.echo, t, 0.05);
  }
  setVolume(v: number): void { this.master.gain.setTargetAtTime(v * v * 1.4, this.ctx.currentTime, 0.02); }
}
