import type { FormationId } from '../model/types';

export interface Formation { id: FormationId; name: string; /** Rotação base, quanto o centro gira mais rápido, onda vertical. */ spin: number; shear: number; wave: number }
export const FORMATIONS: readonly Formation[] = [
  { id: 'sphere', name: 'Esfera energética', spin: 0.35, shear: 0, wave: 0 }, { id: 'cloud', name: 'Nuvem', spin: 0.12, shear: 0, wave: 0.02 }, { id: 'galaxy', name: 'Galáxia espiral', spin: 0.5, shear: 0.25, wave: 0 },
  { id: 'vortex', name: 'Vórtice', spin: 1.6, shear: 0.6, wave: 0 }, { id: 'rings', name: 'Anéis orbitais', spin: 0.7, shear: 0, wave: 0 }, { id: 'nebula', name: 'Nebulosa', spin: 0.1, shear: 0.1, wave: 0.04 },
  { id: 'magnetic', name: 'Campo magnético', spin: 0.25, shear: 0, wave: 0 }, { id: 'lattice', name: 'Rede cristalina', spin: 0.15, shear: 0, wave: 0 }, { id: 'wave', name: 'Onda de energia', spin: 0, shear: 0, wave: 0.09 }, { id: 'procedural', name: 'Procedural', spin: 0.2, shear: 0, wave: 0 },
];
export const formation = (id: FormationId) => FORMATIONS.find((f) => f.id === id)!;
const TAU = Math.PI * 2;
export function random(seed: number): () => number { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/** Posição de repouso de cada partícula (x, y, z, semente), dentro de um raio de ~0,5. */
export function buildFormation(id: FormationId, n: number, seed: number, out: Float32Array<ArrayBuffer> = new Float32Array(n * 4)): Float32Array<ArrayBuffer> {
  const r = random(seed + 1), g = () => { const a = Math.sqrt(-2 * Math.log(r() + 1e-9)); return a * Math.cos(TAU * r()); };
  const a = 2 + Math.floor(r() * 5), b = 2 + Math.floor(r() * 5), c = 1 + Math.floor(r() * 4), side = Math.round(Math.cbrt(n / 24)) || 1, blobs = Array.from({ length: 6 }, () => [g() * 0.16, g() * 0.12, g() * 0.16, 0.05 + r() * 0.1]);
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, z = 0; const u = (i + 0.5) / n;
    switch (id) {
      case 'sphere': { const p = Math.acos(1 - 2 * u), t = Math.PI * (1 + Math.sqrt(5)) * i, k = r() < 0.75 ? 0.46 : 0.46 * Math.cbrt(r()); x = k * Math.sin(p) * Math.cos(t); y = k * Math.cos(p); z = k * Math.sin(p) * Math.sin(t); break; }
      case 'cloud': x = g() * 0.19; y = g() * 0.13; z = g() * 0.19; break;
      case 'galaxy': { const k = 0.5 * Math.pow(r(), 0.65), arm = Math.floor(r() * 3), t = (arm / 3) * TAU + k * 9 + g() * 0.22; x = k * Math.cos(t); z = k * Math.sin(t); y = g() * 0.05 * Math.exp(-k * 5) + g() * 0.008; break; }
      case 'vortex': { const h = r(), k = 0.06 + 0.4 * h * h, t = h * 22 + r() * 0.9 + (i % 4) * (TAU / 4); x = k * Math.cos(t); z = k * Math.sin(t); y = h - 0.5; break; }
      case 'rings': { const q = i % 4, k = [0.24, 0.33, 0.41, 0.49][q] + g() * 0.004, t = r() * TAU, s = [0.2, 1.1, 2, 2.7][q]; x = k * Math.cos(t); const e = k * Math.sin(t); y = e * Math.sin(s); z = e * Math.cos(s); break; }
      case 'nebula': { const q = blobs[i % 6], k = Math.pow(r(), 0.5); x = q[0] + g() * q[3] * (0.6 + k); y = q[1] + g() * q[3] * 0.8; z = q[2] + g() * q[3] * (0.6 + k); const s = Math.sin(x * 14 + seed) * 0.03; y += s; z += s; break; }
      // Linhas de um dipolo: r = L·sen²θ.
      case 'magnetic': { const L = 0.16 + 0.36 * ((i % 7) / 6), t = 0.12 + (Math.PI - 0.24) * r(), p = (Math.floor(r() * 14) / 14) * TAU, k = L * Math.sin(t) ** 2; x = k * Math.sin(t) * Math.cos(p); y = k * Math.cos(t); z = k * Math.sin(t) * Math.sin(p); break; }
      case 'lattice': { const e = Math.floor(r() * 3), q = [0, 1, 2].map(() => Math.floor(r() * (side < 5 ? side + 1 : 6)) / (side < 5 ? side || 1 : 5) - 0.5); q[e] = r() - 0.5; [x, y, z] = q.map((v) => v * 0.8); break; }
      case 'wave': { const s = Math.ceil(Math.sqrt(n)); x = (i % s) / s - 0.5; z = Math.floor(i / s) / s - 0.5; break; }
      case 'procedural': { const t = u * TAU * 40 + r() * 0.03, k = 0.3 + 0.14 * Math.cos(b * t * 0.5); x = k * Math.cos(a * t * 0.25) + g() * 0.008; y = 0.42 * Math.sin(c * t * 0.5) * 0.7 + g() * 0.008; z = k * Math.sin(a * t * 0.25) + g() * 0.008; break; }
    }
    out[i * 4] = x; out[i * 4 + 1] = y; out[i * 4 + 2] = z; out[i * 4 + 3] = r();
  }
  return out;
}
