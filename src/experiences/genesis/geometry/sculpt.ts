import type { MeshData, V3 } from '../model/types';
import { normals } from './meshes';

export type BrushId = 'push' | 'pull' | 'inflate' | 'deflate' | 'smooth' | 'grab' | 'twist' | 'stretch' | 'flatten';
export const BRUSHES: readonly { id: BrushId; name: string }[] = [
  { id: 'pull', name: 'Puxar' }, { id: 'push', name: 'Pressionar' }, { id: 'grab', name: 'Agarrar' }, { id: 'smooth', name: 'Suavizar' }, { id: 'inflate', name: 'Inflar' },
  { id: 'deflate', name: 'Murchar' }, { id: 'twist', name: 'Torcer' }, { id: 'stretch', name: 'Alongar' }, { id: 'flatten', name: 'Aplainar' },
];
export interface Stroke {
  brush: BrushId; /** Centro e raio no espaço do objeto. */ center: V3; radius: number;
  /** 0..1 por aplicação. */ strength: number;
  /** Deslocamento da mão desde a última aplicação (agarrar, alongar). */ delta: V3;
  /** Eixo (torcer) e ângulo em radianos. */ axis: V3; angle: number;
}
/** Influência radial suave: 1 no centro, 0 na borda, com derivada nula nas duas pontas. */
export const falloff = (d: number, r: number) => { if (d >= r) return 0; const t = 1 - (d / r) ** 2; return t * t; };

/** Deforma os vértices dentro do raio. Altera `m.pos` e devolve quantos vértices mudaram. */
export function applyStroke(m: MeshData, nor: Float32Array, adj: { start: Uint32Array; list: Uint32Array }, s: Stroke): number {
  const p = m.pos, [cx, cy, cz] = s.center, r = s.radius, n = p.length / 3, hit: number[] = [], w: number[] = [];
  for (let i = 0; i < n; i++) { const o = i * 3, dx = p[o] - cx, dy = p[o + 1] - cy, dz = p[o + 2] - cz, d2 = dx * dx + dy * dy + dz * dz; if (d2 < r * r) { hit.push(o); w.push(falloff(Math.sqrt(d2), r)); } }
  if (!hit.length) return 0;
  const step = s.strength * r * 0.16;
  // Normal e centro médios da região, ponderados pela influência.
  let ax = 0, ay = 0, az = 0, qx = 0, qy = 0, qz = 0, sw = 0;
  hit.forEach((o, k) => { const f = w[k]; ax += nor[o] * f; ay += nor[o + 1] * f; az += nor[o + 2] * f; qx += p[o] * f; qy += p[o + 1] * f; qz += p[o + 2] * f; sw += f; });
  const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al; qx /= sw; qy /= sw; qz /= sw;
  const [ux, uy, uz] = s.axis, dl = Math.hypot(...s.delta) || 1, ex = s.delta[0] / dl, ey = s.delta[1] / dl, ez = s.delta[2] / dl;
  const next = s.brush === 'smooth' ? new Float32Array(hit.length * 3) : null;
  for (let k = 0; k < hit.length; k++) {
    const o = hit[k], f = w[k];
    switch (s.brush) {
      case 'pull': p[o] += ax * step * f; p[o + 1] += ay * step * f; p[o + 2] += az * step * f; break;
      case 'push': p[o] -= ax * step * f; p[o + 1] -= ay * step * f; p[o + 2] -= az * step * f; break;
      case 'inflate': case 'deflate': { const q = (s.brush === 'inflate' ? 1 : -1) * step * f; p[o] += nor[o] * q; p[o + 1] += nor[o + 1] * q; p[o + 2] += nor[o + 2] * q; break; }
      case 'grab': p[o] += s.delta[0] * f; p[o + 1] += s.delta[1] * f; p[o + 2] += s.delta[2] * f; break;
      case 'stretch': { const h = ((p[o] - cx) * ex + (p[o + 1] - cy) * ey + (p[o + 2] - cz) * ez) / r, q = dl * f * (0.5 + Math.max(0, h) * 1.5); if (s.delta.some(Boolean)) { p[o] += ex * q; p[o + 1] += ey * q; p[o + 2] += ez * q; } break; }
      case 'flatten': { const d = ((p[o] - qx) * ax + (p[o + 1] - qy) * ay + (p[o + 2] - qz) * az) * f * s.strength; p[o] -= ax * d; p[o + 1] -= ay * d; p[o + 2] -= az * d; break; }
      case 'twist': {
        const t = s.angle * f, c = Math.cos(t), q = Math.sin(t), x = p[o] - cx, y = p[o + 1] - cy, z = p[o + 2] - cz, dt = (x * ux + y * uy + z * uz) * (1 - c);
        p[o] = cx + x * c + (uy * z - uz * y) * q + ux * dt; p[o + 1] = cy + y * c + (uz * x - ux * z) * q + uy * dt; p[o + 2] = cz + z * c + (ux * y - uy * x) * q + uz * dt; break;
      }
      case 'smooth': {
        const i = o / 3, a = adj.start[i], b = adj.start[i + 1]; let x = 0, y = 0, z = 0;
        for (let j = a; j < b; j++) { const g = adj.list[j] * 3; x += p[g]; y += p[g + 1]; z += p[g + 2]; }
        const c = b - a || 1, q = f * s.strength; next![k * 3] = p[o] + (x / c - p[o]) * q; next![k * 3 + 1] = p[o + 1] + (y / c - p[o + 1]) * q; next![k * 3 + 2] = p[o + 2] + (z / c - p[o + 2]) * q;
      }
    }
  }
  if (next) hit.forEach((o, k) => { p[o] = next[k * 3]; p[o + 1] = next[k * 3 + 1]; p[o + 2] = next[k * 3 + 2]; });
  return hit.length;
}
/** O mesmo gesto refletido no plano x = 0 do objeto. */
export const mirrorStroke = (s: Stroke): Stroke => ({ ...s, center: [-s.center[0], s.center[1], s.center[2]], delta: [-s.delta[0], s.delta[1], s.delta[2]], axis: [s.axis[0], -s.axis[1], -s.axis[2]] });
export function sculpt(m: MeshData, nor: Float32Array, adj: { start: Uint32Array; list: Uint32Array }, s: Stroke, symmetric: boolean): number {
  let n = applyStroke(m, nor, adj, s); if (symmetric) n += applyStroke(m, nor, adj, mirrorStroke(s)); if (n) normals(m.pos, m.idx, nor); return n;
}
