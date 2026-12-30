import * as THREE from 'three';

export type ShapeKind = 'cube' | 'sphere' | 'pyramid' | 'torus' | 'icosahedron' | 'particles' | 'rings' | 'procedural';
export const SHAPES: readonly { id: ShapeKind; name: string }[] = [
  { id: 'cube', name: 'Cubo' }, { id: 'sphere', name: 'Esfera' }, { id: 'pyramid', name: 'Pirâmide' }, { id: 'torus', name: 'Toroide' },
  { id: 'icosahedron', name: 'Icosaedro' }, { id: 'particles', name: 'Partículas' }, { id: 'rings', name: 'Anéis' }, { id: 'procedural', name: 'Procedural' },
];
export interface Shape { shell: THREE.BufferGeometry | null; edges: Float32Array }

const loop = (n: number, f: (t: number) => [number, number, number]) => {
  const o: number[] = []; for (let i = 0; i < n; i++) o.push(...f(i / n), ...f((i + 1) / n)); return o;
};
const TAU = Math.PI * 2;
const edgesOf = (g: THREE.BufferGeometry) => { const e = new THREE.EdgesGeometry(g, 1), a = new Float32Array(e.attributes.position.array); e.dispose(); return a; };

function procedural(seed: number): Shape {
  // Nó tórico com p, q e ondulação derivados da semente: cada criação é diferente e reproduzível.
  const r = (k: number) => { const x = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const p = 2 + Math.floor(r(1) * 3), q0 = 3 + Math.floor(r(2) * 4), q = q0 % p === 0 ? q0 + 1 : q0, wob = 0.05 + r(3) * 0.08, k = 3 + Math.floor(r(4) * 6);
  const f = (t: number): [number, number, number] => {
    const a = t * TAU, R = 0.32 + 0.14 * Math.cos(q * a) + wob * Math.sin(k * p * a);
    return [R * Math.cos(p * a), R * Math.sin(p * a), 0.2 * Math.sin(q * a)];
  };
  class Knot extends THREE.Curve<THREE.Vector3> { getPoint(t: number, out = new THREE.Vector3()) { return out.set(...f(t % 1)); } }
  return { shell: new THREE.TubeGeometry(new Knot(), 220, 0.035, 8, true), edges: new Float32Array(loop(260, f)) };
}

const cache = new Map<string, Shape>();
/** Geometrias com raio próximo de 0,5. São compartilhadas entre objetos iguais. */
export function shape(kind: ShapeKind, seed: number): Shape {
  const key = kind === 'procedural' ? `${kind}${seed}` : kind, hit = cache.get(key);
  if (hit) return hit;
  let s: Shape;
  switch (kind) {
    case 'cube': { const g = new THREE.BoxGeometry(0.66, 0.66, 0.66); s = { shell: g, edges: edgesOf(g) }; break; }
    case 'pyramid': { const g = new THREE.ConeGeometry(0.52, 0.74, 4, 1); s = { shell: g, edges: edgesOf(g) }; break; }
    case 'icosahedron': { const g = new THREE.IcosahedronGeometry(0.5); s = { shell: g, edges: edgesOf(g) }; break; }
    case 'sphere': {
      const e: number[] = [];
      for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI, y = 0.5 * Math.cos(a), r = 0.5 * Math.sin(a); e.push(...loop(48, (t) => [r * Math.cos(t * TAU), y, r * Math.sin(t * TAU)])); }
      for (let i = 0; i < 6; i++) { const b = (i / 6) * Math.PI; e.push(...loop(48, (t) => [0.5 * Math.sin(t * TAU) * Math.cos(b), 0.5 * Math.cos(t * TAU), 0.5 * Math.sin(t * TAU) * Math.sin(b)])); }
      s = { shell: new THREE.SphereGeometry(0.5, 40, 28), edges: new Float32Array(e) }; break;
    }
    case 'torus': {
      const e: number[] = [], R = 0.36, r = 0.14;
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; e.push(...loop(18, (t) => { const c = R + r * Math.cos(t * TAU); return [c * Math.cos(a), c * Math.sin(a), r * Math.sin(t * TAU)]; })); }
      for (const v of [0, 0.25, 0.5, 0.75]) { const c = R + r * Math.cos(v * TAU); e.push(...loop(56, (t) => [c * Math.cos(t * TAU), c * Math.sin(t * TAU), r * Math.sin(v * TAU)])); }
      s = { shell: new THREE.TorusGeometry(R, r, 20, 56), edges: new Float32Array(e) }; break;
    }
    case 'rings': {
      const e: number[] = [];
      [[0.5, 0.2, 0], [0.42, 1.2, 0.6], [0.34, 2.1, 1.5], [0.26, 0.9, 2.4], [0.12, 0, 0]].forEach(([r, ax, ay]) => {
        const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(ax, ay, 0)), v = new THREE.Vector3();
        for (const d of [0, 0.018]) e.push(...loop(64, (t) => { v.set((r - d) * Math.cos(t * TAU), (r - d) * Math.sin(t * TAU), 0).applyMatrix4(m); return [v.x, v.y, v.z]; }));
      });
      s = { shell: new THREE.SphereGeometry(0.1, 20, 14), edges: new Float32Array(e) }; break;
    }
    case 'particles': { const g = new THREE.OctahedronGeometry(0.12); s = { shell: g, edges: edgesOf(g) }; break; }
    case 'procedural': s = procedural(seed); break;
  }
  cache.set(key, s);
  return s;
}
export function disposeShapes(): void { cache.forEach((s) => s.shell?.dispose()); cache.clear(); }
