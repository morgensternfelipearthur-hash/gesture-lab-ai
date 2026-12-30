import { clamp } from '../../utils/math';

export const NODES = 41;
const STEP = 1 / 240;

/**
 * Equação de onda 1D amortecida, discretizada por diferenças finitas (leapfrog).
 *   u_tt = c² u_xx − 2·b0·u_t + 2·b1·u_txx
 * É estável porque lambda² + 4·mu < 1 em todas as configurações usadas. As extremidades são fixas.
 */
export class StringWave {
  u = new Float32Array(NODES);
  private prev = new Float32Array(NODES);
  private next = new Float32Array(NODES);
  private acc = 0;
  energy = 0;

  /** speed: comprimentos de corda por segundo (metade disso é a frequência visual fundamental). */
  constructor(public speed = 13, public loss = 1.5, public smooth = 0.0016) {}

  /** Deforma a corda em triângulo na posição `at` (0..1). `amp` com sinal, em alturas de imagem. */
  pluck(at: number, amp: number): void {
    const p = clamp(at, 0.04, 0.96);
    for (let i = 1; i < NODES - 1; i++) {
      const x = i / (NODES - 1), shape = x < p ? x / p : (1 - x) / (1 - p);
      const add = amp * shape * shape;
      this.u[i] = clamp(this.u[i] + add, -0.12, 0.12); this.prev[i] = clamp(this.prev[i] + add, -0.12, 0.12);
    }
    this.energy = 1;
  }
  step(dt: number): void {
    if (this.energy < 1e-4) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    const dx = 1 / (NODES - 1), l2 = Math.min(0.9, ((this.speed * STEP) / dx) ** 2), mu = Math.min(0.02, (this.smooth * STEP) / (dx * dx)), k = this.loss * STEP;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      const { u, prev, next } = this;
      for (let i = 1; i < NODES - 1; i++) {
        const lap = u[i + 1] - 2 * u[i] + u[i - 1], lapPrev = prev[i + 1] - 2 * prev[i] + prev[i - 1];
        next[i] = (2 * u[i] - (1 - k) * prev[i] + l2 * lap + 2 * mu * (lap - lapPrev)) / (1 + k);
      }
      this.prev = u; this.u = next; this.next = prev;
    }
    let e = 0; for (let i = 0; i < NODES; i++) e = Math.max(e, Math.abs(this.u[i]), Math.abs(this.prev[i]));
    this.energy = e;
    if (e < 1e-4) { this.u.fill(0); this.prev.fill(0); this.energy = 0; }
  }
}
