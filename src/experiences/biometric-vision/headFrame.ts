import { cross, dot3, norm3, sub3 } from '../../utils/math';

/** Referencial rígido da cabeça, em coordenadas de cena com y para cima e z em direção à câmera. */
export interface HeadFrame {
  c: number[]; right: number[]; up: number[]; fwd: number[];
  /** Largura entre as laterais do rosto. */
  w: number;
  yaw: number; pitch: number; roll: number;
}
const P = (f: Float32Array, i: number) => [f[i * 3], -f[i * 3 + 1], -f[i * 3 + 2]];

/** f: pontos faciais em coordenadas de cena (x espelhado). */
export function headFrame(f: Float32Array): HeadFrame {
  const a = P(f, 234), b = P(f, 454);
  // Após o espelhamento, 454 pode estar à esquerda: ordena para manter um referencial destro.
  const d = sub3(b, a), w = Math.hypot(d[0], d[1], d[2]) || 1e-3;
  const flip = d[0] < 0 ? -1 : 1, right = norm3(d.map((v) => v * flip));
  // Testa e base do nariz são rígidas; o queixo se move ao abrir a boca e fica de fora.
  const u0 = sub3(P(f, 10), P(f, 2)), k = dot3(u0, right), uo = norm3([u0[0] - k * right[0], u0[1] - k * right[1], u0[2] - k * right[2]]);
  // No rosto canônico a reta 2–10 já é inclinada 8,7° para trás; desconta para obter a vertical da cabeça.
  const f0 = cross(right, uo), t = 0.152, cs = Math.cos(t), sn = Math.sin(t);
  const up = [0, 1, 2].map((i) => uo[i] * cs + f0[i] * sn), fwd = cross(right, up);
  const deg = 180 / Math.PI;
  return {
    c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], right, up, fwd, w,
    yaw: Math.atan2(fwd[0], fwd[2]) * deg, pitch: Math.asin(Math.max(-1, Math.min(1, fwd[1]))) * deg, roll: Math.atan2(right[1], right[0]) * deg,
  };
}
/** Coordenadas locais (em larguras de rosto) de um ponto facial. */
export function toLocal(h: HeadFrame, f: Float32Array, i: number): number[] {
  const d = sub3(P(f, i), h.c); return [dot3(d, h.right) / h.w, dot3(d, h.up) / h.w, dot3(d, h.fwd) / h.w];
}

export interface Expression { mouthOpen: number; smile: number; eyeRight: number; eyeLeft: number; brow: number }
const D = (f: Float32Array, a: number, b: number) => Math.hypot(f[a * 3] - f[b * 3], f[a * 3 + 1] - f[b * 3 + 1]);
/** Indicadores geométricos de 0 a 1, medidos nos pontos do rosto. Descrevem forma, não emoção. */
export function expression(f: Float32Array, h: HeadFrame): Expression {
  const c = (v: number) => Math.max(0, Math.min(1, v));
  const eye = (t: number, b: number, l: number, r: number) => c((D(f, t, b) / (D(f, l, r) || 1) - 0.1) / 0.22);
  const corners = (toLocal(h, f, 61)[1] + toLocal(h, f, 291)[1]) / 2, center = (toLocal(h, f, 0)[1] + toLocal(h, f, 17)[1]) / 2;
  return {
    mouthOpen: c((D(f, 13, 14) / h.w) / 0.32), smile: c((D(f, 61, 291) / h.w - 0.33) / 0.14) * 0.6 + 0.4 * c((corners - center - 0.005) / 0.05),
    eyeRight: eye(159, 145, 33, 133), eyeLeft: eye(386, 374, 263, 362),
    brow: c(((D(f, 105, 159) + D(f, 334, 386)) / 2 / h.w - 0.13) / 0.08),
  };
}
