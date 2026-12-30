import type { MeshData } from '../model/types';

/** Une vértices coincidentes: a malha precisa ser contínua para esculpir, suavizar e cortar. */
export function weld(pos: ArrayLike<number>, idx: ArrayLike<number> | null, eps = 1e-4): MeshData {
  const map = new Map<string, number>(), out: number[] = [], n = idx ? idx.length : pos.length / 3, tri: number[] = [], k = 1 / eps;
  const v = (i: number) => {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], key = `${Math.round(x * k)},${Math.round(y * k)},${Math.round(z * k)}`;
    let j = map.get(key); if (j === undefined) { j = out.length / 3; out.push(x, y, z); map.set(key, j); } return j;
  };
  for (let i = 0; i < n; i += 3) { const a = v(idx ? idx[i] : i), b = v(idx ? idx[i + 1] : i + 1), c = v(idx ? idx[i + 2] : i + 2); if (a !== b && b !== c && a !== c) tri.push(a, b, c); }
  return { pos: new Float32Array(out), idx: new Uint32Array(tri) };
}
/** Fechada = toda aresta pertence a exatamente dois triângulos de sentidos opostos. */
export function isClosed(m: MeshData): boolean {
  const e = new Map<number, number>(), n = m.pos.length / 3;
  for (let i = 0; i < m.idx.length; i += 3) for (let k = 0; k < 3; k++) { const a = m.idx[i + k], b = m.idx[i + ((k + 1) % 3)], key = a * n + b; e.set(key, (e.get(key) ?? 0) + 1); }
  for (const [k, c] of e) { const a = Math.floor(k / n), b = k % n; if (e.get(b * n + a) !== c) return false; }
  return m.idx.length > 0;
}
export function volume(m: MeshData): number {
  const p = m.pos; let v = 0;
  for (let i = 0; i < m.idx.length; i += 3) { const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, c = m.idx[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); }
  return v / 6;
}
export function normals(pos: Float32Array, idx: Uint32Array, out: Float32Array = new Float32Array(pos.length)): Float32Array {
  out.fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const o of [a, b, c]) { out[o] += x; out[o + 1] += y; out[o + 2] += z; }
  }
  for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l; }
  return out;
}
/** Divide arestas maiores que `max`, sem abrir frestas: vizinhos dividem a mesma aresta no mesmo ponto. */
export function subdivide(m: MeshData, max: number, limit = 60000): MeshData {
  let pos = Array.from(m.pos), idx = Array.from(m.idx);
  for (let pass = 0; pass < 9; pass++) {
    const mid = new Map<number, number>(), n0 = pos.length / 3, next: number[] = []; let split = false;
    const cut = (a: number, b: number) => {
      const d = Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]); if (d <= max) return -1;
      const key = a < b ? a * n0 + b : b * n0 + a; let j = mid.get(key);
      if (j === undefined) { j = pos.length / 3; for (let k = 0; k < 3; k++) pos.push((pos[a * 3 + k] + pos[b * 3 + k]) / 2); mid.set(key, j); } return j;
    };
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]], x = cut(a, b), y = cut(b, c), z = cut(c, a), s = (x >= 0 ? 1 : 0) | (y >= 0 ? 2 : 0) | (z >= 0 ? 4 : 0); if (s) split = true;
      switch (s) {
        case 0: next.push(a, b, c); break;
        case 1: next.push(a, x, c, x, b, c); break; case 2: next.push(a, b, y, a, y, c); break; case 4: next.push(a, b, z, z, b, c); break;
        case 3: next.push(a, x, c, x, b, y, x, y, c); break; case 6: next.push(a, b, y, a, y, z, z, y, c); break; case 5: next.push(a, x, z, x, b, z, b, c, z); break;
        default: next.push(a, x, z, x, b, y, z, y, c, x, y, z);
      }
    }
    idx = next; if (!split || pos.length / 3 > limit) break;
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
/** Vizinhança em formato compacto: vizinhos de i estão em list[start[i]..start[i+1]]. */
export function adjacency(m: MeshData): { start: Uint32Array; list: Uint32Array } {
  const n = m.pos.length / 3, sets: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < m.idx.length; i += 3) for (let k = 0; k < 3; k++) { const a = m.idx[i + k], b = m.idx[i + ((k + 1) % 3)]; if (!sets[a].includes(b)) sets[a].push(b); if (!sets[b].includes(a)) sets[b].push(a); }
  const start = new Uint32Array(n + 1); sets.forEach((s, i) => (start[i + 1] = start[i] + s.length)); const list = new Uint32Array(start[n]); sets.forEach((s, i) => list.set(s, start[i])); return { start, list };
}
/** Espelha em x e corrige o sentido dos triângulos. */
export function mirrorMesh(m: MeshData): MeshData { const pos = m.pos.slice(), idx = m.idx.slice(); for (let i = 0; i < pos.length; i += 3) pos[i] = -pos[i]; for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } return { pos, idx }; }
export function bounds(pos: Float32Array): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < min[k]) min[k] = pos[i]; if (pos[i] > max[k]) max[k] = pos[i]; } return { min, max };
}
