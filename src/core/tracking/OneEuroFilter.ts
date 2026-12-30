import { clamp } from '../../utils/math';

const alpha = (cutoff: number, dt: number) => { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };

/**
 * One Euro Filter (Casiez et al., 2012) para um conjunto de pontos.
 * A frequência de corte usa a velocidade do ponto inteiro, não de cada eixo,
 * para não distorcer a trajetória em movimentos diagonais.
 */
export class OneEuroPoints {
  private x: Float32Array;
  private dx: Float32Array;
  private ready = false;
  private last = 0;

  constructor(readonly count: number, readonly dims = 3, public minCutoff = 1.8, public beta = 9, public dCutoff = 6) {
    this.x = new Float32Array(count * dims);
    this.dx = new Float32Array(count * dims);
  }
  reset(): void { this.ready = false; }

  /** Filtra `src` em `out` (podem ser o mesmo buffer). `t` em ms. */
  filter(src: ArrayLike<number>, out: Float32Array, t: number): void {
    const { x, dx, dims } = this;
    if (!this.ready) {
      for (let i = 0; i < x.length; i++) { x[i] = src[i]; dx[i] = 0; out[i] = src[i]; }
      this.ready = true; this.last = t; return;
    }
    const dt = clamp((t - this.last) / 1000, 1 / 240, 0.25);
    this.last = t;
    const ad = alpha(this.dCutoff, dt);
    for (let p = 0; p < this.count; p++) {
      const o = p * dims;
      let s = 0;
      for (let k = 0; k < dims; k++) {
        const d = (src[o + k] - x[o + k]) / dt;
        dx[o + k] += ad * (d - dx[o + k]);
        // Profundidade é bem mais ruidosa e não deve abrir o filtro do plano da imagem.
        if (k < 2) s += dx[o + k] * dx[o + k];
      }
      const a = alpha(this.minCutoff + this.beta * Math.sqrt(s), dt);
      for (let k = 0; k < dims; k++) {
        const ak = k === 2 ? a * 0.55 : a;
        out[o + k] = x[o + k] += ak * (src[o + k] - x[o + k]);
      }
    }
  }
}
