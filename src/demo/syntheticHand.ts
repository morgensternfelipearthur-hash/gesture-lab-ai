import type { RawHand, Side } from '../types';
import { lerp } from '../utils/math';

/**
 * Mãos sintéticas para o modo demonstração e para os testes automatizados.
 * Nunca são misturadas à webcam: quando estão ativas, a câmera está desligada e a interface avisa.
 */
export interface HandPose {
  side: Side;
  /** Posição da âncora em coordenadas de cena. */
  x: number; y: number;
  anchor?: 'palm' | 'pinch' | 'index';
  /** Distância punho–dedo médio. */
  size?: number;
  roll?: number;
  /** 0 aberta, 1 pinça fechada. */
  pinch?: number;
  /** 0 aberta, 1 punho fechado. */
  curl?: number;
  /** 1 = só o indicador esticado. */
  point?: number;
}
type P3 = [number, number, number];
const RAD = Math.PI / 180;
// Mão direita vista no espelho: polegar para a esquerda. Unidade: punho–base do dedo médio.
const FINGER = [
  { base: [-0.32, 0.98], dir: -9, len: [0.45, 0.28, 0.22] }, { base: [-0.08, 1], dir: -1, len: [0.5, 0.31, 0.23] },
  { base: [0.14, 0.94], dir: 7, len: [0.46, 0.3, 0.22] }, { base: [0.34, 0.82], dir: 16, len: [0.35, 0.22, 0.19] },
] as const;
const mix = (a: P3, b: P3, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function build(p: HandPose): P3[] {
  const { pinch = 0, curl = 0, point = 0 } = p;
  const pts: P3[] = Array.from({ length: 21 }, () => [0, 0, 0]);
  const open: P3[] = [[-0.3, 0.22, -0.05], [-0.56, 0.48, -0.08], [-0.75, 0.72, -0.1], [-0.9, 0.95, -0.1]];
  const pin: P3[] = [[-0.28, 0.24, -0.08], [-0.48, 0.52, -0.16], [-0.56, 0.86, -0.24], [-0.55, 1.17, -0.32]];
  const fist: P3[] = [[-0.28, 0.24, -0.08], [-0.44, 0.5, -0.24], [-0.3, 0.72, -0.4], [-0.04, 0.76, -0.46]];
  for (let i = 0; i < 4; i++) pts[i + 1] = mix(mix(open[i], pin[i], pinch), fist[i], Math.max(curl, point));
  FINGER.forEach((f, k) => {
    const c = Math.min(1, Math.max(k === 0 ? curl : Math.max(curl, point * 0.95), k === 0 ? 0 : pinch * 0.12 * k));
    let bend = 0; const o = 5 + k * 4; let q: P3 = [f.base[0], f.base[1], 0]; pts[o] = q;
    [82, 98, 62].forEach((max, j) => {
      bend += max * c * RAD; const l = f.len[j], up = Math.cos(bend) * l;
      q = [q[0] + Math.sin(f.dir * RAD) * up, q[1] + Math.cos(f.dir * RAD) * up, q[2] - Math.sin(bend) * l]; pts[o + j + 1] = q;
    });
  });
  const ip: P3[] = [[-0.45, 1.38, -0.16], [-0.57, 1.36, -0.34], [-0.56, 1.21, -0.36]];
  for (let j = 0; j < 3; j++) pts[6 + j] = mix(pts[6 + j], ip[j], pinch * (1 - curl));
  return pts;
}

export function syntheticHand(p: HandPose, aspect: number): RawHand {
  const pts = build(p), s = p.size ?? 0.24, r = p.roll ?? 0, m = p.side === 'right' ? 1 : -1, cos = Math.cos(r), sin = Math.sin(r);
  const v = pts.map(([x, y, z]) => { const X = x * m * s, Y = -y * s; return [X * cos - Y * sin, X * sin + Y * cos, z * s]; });
  const a = p.anchor === 'pinch' ? [(v[4][0] + v[8][0]) / 2, (v[4][1] + v[8][1]) / 2] : p.anchor === 'index' ? v[8] : [(v[0][0] + v[9][0]) / 2, (v[0][1] + v[9][1]) / 2];
  const lm = new Float32Array(63);
  v.forEach((q, i) => { lm[i * 3] = 1 - (q[0] - a[0] + p.x) / aspect; lm[i * 3 + 1] = q[1] - a[1] + p.y; lm[i * 3 + 2] = q[2] / aspect; });
  return { side: p.side, score: 1, lm };
}
