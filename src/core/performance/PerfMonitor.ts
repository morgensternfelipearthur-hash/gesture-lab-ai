/** Janela deslizante de tempos sem alocação por quadro. */
class Ring {
  private buf: Float32Array; private n = 0; private i = 0;
  constructor(size: number) { this.buf = new Float32Array(size); }
  push(v: number): void { this.buf[this.i] = v; this.i = (this.i + 1) % this.buf.length; this.n = Math.min(this.n + 1, this.buf.length); }
  get size(): number { return this.n; }
  mean(): number { let s = 0; for (let k = 0; k < this.n; k++) s += this.buf[k]; return this.n ? s / this.n : 0; }
  quantile(q: number): number { if (!this.n) return 0; const a = Array.from(this.buf.subarray(0, this.n)).sort((x, y) => x - y); return a[Math.min(this.n - 1, Math.floor(q * this.n))]; }
  clear(): void { this.n = this.i = 0; }
}

export interface PerfSnapshot {
  fps: number; frameP95: number; workMs: number;
  inferenceFps: number; handMs: number; faceMs: number;
  /** Captura do quadro até o desenho que usa seu resultado. null sem câmera. */
  latencyMs: number | null; latencyP95: number | null;
}

export class PerfMonitor {
  private frame = new Ring(90); private work = new Ring(90); private lat = new Ring(60);
  private hand = new Ring(30); private face = new Ring(30); private infer = new Ring(30);
  private lastFrame = 0; private lastInfer = 0;

  tick(now: number): void { if (this.lastFrame) { const d = now - this.lastFrame; if (d < 1000) this.frame.push(d); } this.lastFrame = now; }
  workTime(ms: number): void { this.work.push(ms); }
  inference(now: number, handMs: number, faceMs: number, faceRan: boolean): void {
    if (this.lastInfer && now - this.lastInfer < 1500) this.infer.push(now - this.lastInfer);
    this.lastInfer = now; this.hand.push(handMs); if (faceRan) this.face.push(faceMs);
  }
  latency(ms: number): void { this.lat.push(ms); }
  reset(): void { for (const r of [this.frame, this.work, this.lat, this.hand, this.face, this.infer]) r.clear(); this.lastFrame = this.lastInfer = 0; }

  snapshot(): PerfSnapshot {
    const f = this.frame.mean(), i = this.infer.mean();
    return {
      fps: f ? 1000 / f : 0, frameP95: this.frame.quantile(0.95), workMs: this.work.mean(),
      inferenceFps: i ? 1000 / i : 0, handMs: this.hand.mean(), faceMs: this.face.mean(),
      latencyMs: this.lat.size ? this.lat.quantile(0.5) : null, latencyP95: this.lat.size ? this.lat.quantile(0.95) : null,
    };
  }
}

export interface QualityLevel { dpr: number; bloom: boolean; particles: number; ghosts: number }
export const QUALITY: Record<'low' | 'medium' | 'high', QualityLevel> = {
  low: { dpr: 0.75, bloom: false, particles: 0.35, ghosts: 3 },
  medium: { dpr: 1, bloom: true, particles: 0.7, ghosts: 6 },
  high: { dpr: 1.5, bloom: true, particles: 1, ghosts: 10 },
};

/** Ajusta a qualidade pela taxa de quadros medida, com histerese para não oscilar. */
export class QualityGovernor {
  level: 'low' | 'medium' | 'high' = 'medium';
  private bad = 0; private good = 0;
  /** Chamar cerca de uma vez por segundo. Retorna true se mudou. */
  update(fps: number): boolean {
    if (fps <= 0) return false;
    if (fps < 42) { this.bad++; this.good = 0; } else if (fps > 56) { this.good++; this.bad = 0; } else { this.bad = 0; this.good = 0; }
    const order = ['low', 'medium', 'high'] as const, i = order.indexOf(this.level);
    if (this.bad >= 3 && i > 0) { this.level = order[i - 1]; this.bad = 0; return true; }
    if (this.good >= 12 && i < 2) { this.level = order[i + 1]; this.good = 0; return true; }
    return false;
  }
}
