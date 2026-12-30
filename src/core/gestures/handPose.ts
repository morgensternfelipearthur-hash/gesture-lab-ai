import type { TrackedHand } from '../../types';
import { clamp, cross, invLerp, norm3, quatFromBasis, sub3, type Quat } from '../../utils/math';
import { FINGERS } from '../tracking/handTopology';

const at = (p: Float32Array, i: number) => [p[i * 3], -p[i * 3 + 1], -p[i * 3 + 2]];
const dist = (p: Float32Array, a: number, b: number, zw = 1) =>
  Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], (p[a * 3 + 2] - p[b * 3 + 2]) * zw);

/** Distância polegar–indicador normalizada. A profundidade entra com peso menor porque é estimada. */
export const pinchRatio = (h: TrackedHand) => dist(h.pts, 4, 8, 0.45) / h.scale;

/**
 * Extensão de cada dedo, 0 (dobrado) a 1 (esticado).
 * Para os quatro dedos usa distância ponta–punho sobre base–punho: em mãos reais ela separa bem
 * punho fechado (até ~1,1) de dedo esticado (a partir de ~1,5), o que a flexão interna do dedo não faz.
 */
export function fingerExtension(p: Float32Array, out: Float32Array): Float32Array {
  FINGERS.forEach(([a, b, c, d], i) => {
    if (i) out[i] = invLerp(0.95, 1.65, dist(p, d, 0) / (dist(p, a, 0) || 1));
    else out[i] = invLerp(0.7, 0.98, dist(p, a, d) / (dist(p, a, b) + dist(p, b, c) + dist(p, c, d) || 1));
  });
  return out;
}

/** Orientação da palma: x do mindinho ao indicador, y do punho aos dedos, z para fora da palma. */
export function palmQuat(p: Float32Array): Quat {
  const y = norm3(sub3(at(p, 9), at(p, 0)));
  const side = sub3(at(p, 5), at(p, 17));
  const z = norm3(cross(side, y));
  return quatFromBasis(cross(y, z), y, z);
}

export const palmRoll = (p: Float32Array) => Math.atan2(p[27] - p[0], -(p[28] - p[1]));

/** Ângulo entre indicador e mínimo, em graus. */
export function fingerSpread(p: Float32Array): number {
  const a = Math.atan2(p[25] - p[16], p[24] - p[15]), b = Math.atan2(p[61] - p[52], p[60] - p[51]);
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI;
}

/** Ângulo interno em uma articulação, em graus (180 = esticado). Estimativa a partir de pontos 2D + z relativo. */
export function jointAngle(p: Float32Array, a: number, b: number, c: number): number {
  const u = norm3(sub3(at(p, a), at(p, b))), v = norm3(sub3(at(p, c), at(p, b)));
  return Math.acos(clamp(u[0] * v[0] + u[1] * v[1] + u[2] * v[2], -1, 1)) * 180 / Math.PI;
}
