import { CANONICAL_FACE } from '../core/vision/canonicalFace';

const LOWER_LIP = new Set([14, 87, 178, 88, 95, 317, 402, 318, 324, 15, 86, 179, 89, 96, 316, 403, 319, 325, 16, 85, 180, 90, 77, 315, 404, 320, 307, 17, 84, 181, 91, 146, 314, 405, 321, 375]);
/** Rosto canônico do MediaPipe (não é de uma pessoa real), projetado em coordenadas de imagem. */
export function syntheticFace(o: { x: number; y: number; size: number; yaw: number; pitch: number; mouth: number }, aspect: number): Float32Array {
  const out = new Float32Array(478 * 3), k = o.size / 1532, cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
  const put = (i: number, X: number, Y: number, Z: number) => {
    const x1 = X * cy + Z * sy, z1 = -X * sy + Z * cy, y1 = Y * cp - z1 * sp, z2 = Y * sp + z1 * cp;
    out[i * 3] = 1 - (o.x + x1 * k) / aspect; out[i * 3 + 1] = o.y - y1 * k; out[i * 3 + 2] = (-z2 * k) / aspect;
  };
  const C = CANONICAL_FACE;
  for (let i = 0; i < 468; i++) {
    const X = C[i * 3], Z = C[i * 3 + 2]; let Y = C[i * 3 + 1];
    // Queixo e lábio inferior descem quando a boca abre.
    const jaw = LOWER_LIP.has(i) ? 1 : Y < -440 ? Math.min(1, (-440 - Y) / 220) : 0;
    Y -= jaw * o.mouth * 300; put(i, X, Y, Z - 200);
  }
  const iris = (base: number, a: number, b: number, t: number, bt: number) => {
    const c = [0, 1, 2].map((q) => (C[a * 3 + q] + C[b * 3 + q] + C[t * 3 + q] + C[bt * 3 + q]) / 4);
    [[0, 0], [58, 0], [0, 58], [-58, 0], [0, -58]].forEach(([dx, dy], j) => put(base + j, c[0] + dx, c[1] + dy, c[2] + 40 - 200));
  };
  iris(468, 33, 133, 159, 145); iris(473, 263, 362, 386, 374);
  return out;
}
