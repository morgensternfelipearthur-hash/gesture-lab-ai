export interface PluckParams {
  freq: number;
  /** 0..1: intensidade do toque. */
  velocity: number;
  /** 0..1: posição do impacto ao longo da corda. */
  position: number;
  /** Tempo de decaimento (T60) em segundos para A4. */
  t60: number;
  /** 0..1: brilho do filtro de realimentação. */
  brightness: number;
  /** 0 = ruído, 1 = onda quadrada (timbre eletrônico). */
  tone: number;
  /** Ataque em segundos. */
  attack: number;
  gain: number;
  /** -1..1 */
  pan: number;
}

/** Afinação: coeficiente do passa-tudo de primeira ordem que realiza um atraso fracionário d. */
export const allpassCoeff = (d: number) => (1 - d) / (1 + d);

/** Atraso de fase, em amostras, do filtro y = (1-s)x + s·x[n-1] na frequência angular w. */
export const averagerDelay = (s: number, w: number) => Math.atan2(s * Math.sin(w), 1 - s + s * Math.cos(w)) / w;

/**
 * Voz de Karplus-Strong (1983) com as extensões de Jaffe e Smith:
 * excitação filtrada pela intensidade, pente de posição, perda ajustada ao T60
 * e passa-tudo para afinação fracionária.
 */
export class KarplusVoice {
  private buf: Float32Array;
  private len = 0; private idx = 0;
  private s = 0.5; private rho = 0.99; private c = 0;
  private lpPrev = 0; private apX = 0; private apY = 0; private dcX = 0; private dcY = 0;
  private gl = 0; private gr = 0; private env = 1; private envStep = 0; private rel = 1; private relMul = 1;
  private level = 0;
  active = false; tag = -1; age = 0;

  constructor(private sr: number, minFreq = 25) { this.buf = new Float32Array(Math.ceil(sr / minFreq) + 4); }

  pluck(p: PluckParams, tag: number, random: () => number = Math.random): void {
    const { sr, buf } = this;
    const f = Math.min(Math.max(p.freq, 26), sr * 0.2), w = (2 * Math.PI * f) / sr, v = Math.min(1, Math.max(0.02, p.velocity));
    // Menos brilho = média mais pesada entre amostras vizinhas.
    this.s = 0.5 * (1 - 0.92 * p.brightness * (0.6 + 0.4 * v));
    const loopGainLP = Math.hypot(1 - this.s + this.s * Math.cos(w), this.s * Math.sin(w));
    const t60 = p.t60 * Math.pow(440 / f, 0.45);
    this.rho = Math.min(0.99999, Math.pow(10, -3 / (f * t60)) / loopGainLP);

    // Período total = linha de atraso + filtro + passa-tudo.
    const total = sr / f - averagerDelay(this.s, w);
    let L = Math.floor(total), frac = total - L;
    if (frac < 0.1) { L -= 1; frac += 1; }
    this.len = Math.max(2, Math.min(L, buf.length));
    this.c = allpassCoeff(fractionalForPhase(frac, w));

    // Excitação: ruído (ou pulso) com passa-baixas dependente da intensidade.
    const k = 0.12 + 0.85 * Math.pow(v, 0.8) * (0.35 + 0.65 * p.brightness);
    let lp = 0, mean = 0;
    for (let i = 0; i < this.len; i++) {
      const noise = random() * 2 - 1, square = i < this.len / 2 ? 0.8 : -0.8;
      lp += k * (noise * (1 - p.tone) + square * p.tone - lp);
      buf[i] = lp; mean += lp;
    }
    mean /= this.len;
    // Posição do toque: subtrai uma cópia atrasada, criando os vales harmônicos de uma corda real.
    const comb = Math.max(1, Math.round(this.len * Math.min(0.5, Math.max(0.06, Math.min(p.position, 1 - p.position)))));
    let peak = 1e-6;
    const tmp = buf.slice(0, this.len);
    for (let i = 0; i < this.len; i++) {
      buf[i] = tmp[i] - mean - 0.85 * (tmp[(i - comb + this.len) % this.len] - mean);
      peak = Math.max(peak, Math.abs(buf[i]));
    }
    const amp = (0.12 + 0.88 * v * v) * p.gain / peak;
    for (let i = 0; i < this.len; i++) buf[i] *= amp;

    const a = ((Math.min(1, Math.max(-1, p.pan)) + 1) * Math.PI) / 4;
    this.gl = Math.cos(a); this.gr = Math.sin(a);
    this.idx = 0; this.lpPrev = this.apX = this.apY = this.dcX = this.dcY = 0;
    this.env = p.attack > 0 ? 0 : 1; this.envStep = p.attack > 0 ? 1 / (p.attack * sr) : 0;
    this.rel = 1; this.relMul = 1; this.level = amp; this.active = true; this.tag = tag; this.age = 0;
  }

  /** Abafa a voz em `seconds` (usado para repetir a mesma corda ou roubar voz sem estalo). */
  release(seconds = 0.03): void { this.relMul = Math.exp(-6.9 / (seconds * this.sr)); }

  /** Soma n amostras em outL/outR. */
  process(outL: Float32Array, outR: Float32Array, n: number): void {
    if (!this.active) return;
    const { buf, len, s, rho, c } = this;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const x = buf[this.idx];
      const lp = rho * ((1 - s) * x + s * this.lpPrev); this.lpPrev = x;
      const ap = c * lp + this.apX - c * this.apY; this.apX = lp; this.apY = ap;
      buf[this.idx] = ap;
      if (++this.idx === len) this.idx = 0;
      const dc = x - this.dcX + 0.9985 * this.dcY; this.dcX = x; this.dcY = dc;
      if (this.env < 1) this.env = Math.min(1, this.env + this.envStep);
      this.rel *= this.relMul;
      const y = dc * this.env * this.rel;
      outL[i] += y * this.gl; outR[i] += y * this.gr;
      const a = y < 0 ? -y : y; if (a > peak) peak = a;
    }
    this.age += n;
    this.level = Math.max(peak, this.level * 0.9);
    if ((this.level < 2e-5 && this.env >= 1) || this.rel < 1e-4) this.active = false;
  }
}

/** Ajusta d para que o atraso de fase do passa-tudo em w seja exatamente o desejado. */
export function fractionalForPhase(d: number, w: number): number {
  const c = Math.sin(((1 - d) * w) / 2) / Math.sin(((1 + d) * w) / 2);
  return (1 - c) / (1 + c);
}

export class KarplusSynth {
  readonly voices: KarplusVoice[];
  constructor(sr: number, polyphony = 24) { this.voices = Array.from({ length: polyphony }, () => new KarplusVoice(sr)); }
  pluck(p: PluckParams, tag: number): void {
    for (const v of this.voices) if (v.active && v.tag === tag) v.release(0.025);
    let v = this.voices.find((x) => !x.active);
    if (!v) v = this.voices.reduce((a, b) => (b.age > a.age ? b : a));
    v.pluck(p, tag);
  }
  process(l: Float32Array, r: Float32Array, n: number): void { for (const v of this.voices) v.process(l, r, n); }
  silence(): void { for (const v of this.voices) if (v.active) v.release(0.08); }
}
