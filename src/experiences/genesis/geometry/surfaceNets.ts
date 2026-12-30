import type { MeshData } from '../model/types';

/**
 * Transforma uma nuvem de pontos em sólido fechado: densidade em grade → suavização → isosuperfície
 * (Naive Surface Nets, da família do Marching Cubes, com um vértice por célula e malha mais regular).
 */
export function solidify(points: Float32Array, stride: number, res = 44, detail = 0.5): MeshData | null {
  const n = points.length / stride; if (n < 30) return null;
  // Limites por percentil: poucas partículas distantes não devem encolher a forma.
  const lo = [0, 0, 0], hi = [0, 0, 0];
  for (let k = 0; k < 3; k++) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = points[i * stride + k]; a.sort(); lo[k] = a[Math.floor(n * 0.01)]; hi[k] = a[Math.floor(n * 0.99)]; }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); if (!(size > 1e-4)) return null;
  const pad = 4, h = size / (res - 2 * pad - 1), dim = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / h) + 2 * pad + 2), [X, Y, Z] = dim, org = lo.map((v) => v - pad * h);
  let g = new Float32Array(X * Y * Z); const at = (x: number, y: number, z: number) => x + X * (y + Y * z);
  for (let i = 0; i < n; i++) {
    const f = [0, 1, 2].map((k) => (points[i * stride + k] - org[k]) / h), c = f.map(Math.floor); if (c.some((v, k) => v < 2 || v > dim[k] - 4)) continue;
    for (let q = 0; q < 8; q++) { const o = [q & 1, (q >> 1) & 1, q >> 2]; let w = 1; for (let k = 0; k < 3; k++) w *= o[k] ? f[k] - c[k] : 1 - f[k] + c[k]; g[at(c[0] + o[0], c[1] + o[1], c[2] + o[2])] += w; }
  }
  for (let pass = 0; pass < 2; pass++) for (const d of [1, X, X * Y]) { const t = new Float32Array(g.length); for (let i = d; i < g.length - d; i++) t[i] = g[i] * 0.5 + (g[i - d] + g[i + d]) * 0.25; g = t; }
  // Bordas zeradas garantem superfície fechada.
  for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) if (x < 2 || y < 2 || z < 2 || x > X - 3 || y > Y - 3 || z > Z - 3) g[at(x, y, z)] = 0;
  const filled = g.filter((v) => v > 1e-3).sort(); if (filled.length < 8) return null;
  const iso = Math.max(1e-3, filled[Math.floor(filled.length * (0.2 + 0.5 * detail))]);

  const pos: number[] = [], idx: number[] = [], cell = new Int32Array(g.length).fill(-1);
  for (let z = 0; z < Z - 1; z++) for (let y = 0; y < Y - 1; y++) for (let x = 0; x < X - 1; x++) {
    let mask = 0; const v: number[] = [];
    for (let q = 0; q < 8; q++) { const a = g[at(x + (q & 1), y + ((q >> 1) & 1), z + (q >> 2))]; v.push(a); if (a > iso) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let a = 0; a < 8; a++) for (const b of [a ^ 1, a ^ 2, a ^ 4]) if (b > a && ((mask >> a) & 1) !== ((mask >> b) & 1)) { const t = (iso - v[a]) / (v[b] - v[a]), l = (s: number) => ((a >> s) & 1) + (((b >> s) & 1) - ((a >> s) & 1)) * t; sx += l(0); sy += l(1); sz += l(2); c++; }
    cell[at(x, y, z)] = pos.length / 3; pos.push(org[0] + (x + sx / c) * h, org[1] + (y + sy / c) * h, org[2] + (z + sz / c) * h);
  }
  const d = [1, X, X * Y];
  for (let z = 1; z < Z - 1; z++) for (let y = 1; y < Y - 1; y++) for (let x = 1; x < X - 1; x++) {
    const i = at(x, y, z), a = g[i] > iso;
    for (let k = 0; k < 3; k++) {
      if (a === g[i + d[k]] > iso) continue; const u = d[(k + 1) % 3], w = d[(k + 2) % 3], q = [cell[i], cell[i - u], cell[i - u - w], cell[i - w]]; if (q.some((e) => e < 0)) continue;
      if (a) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return idx.length ? { pos: new Float32Array(pos), idx: new Uint32Array(idx) } : null;
}
