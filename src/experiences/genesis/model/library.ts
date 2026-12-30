import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bounds, weld } from '../geometry/meshes';
import type { GNode, MeshData, ShapeId, V3 } from './types';

export interface Param { key: string; name: string; min: number; max: number; step: number; def: number }
export interface ShapeDef { id: ShapeId; name: string; set: 'Básicos' | 'Estruturas' | 'Mecânica'; params: readonly Param[]; /** Gira em torno do eixo Z local. */ rotor?: boolean; build: (p: Record<string, number>) => THREE.BufferGeometry }
const P = (key: string, name: string, min: number, max: number, step: number, def: number): Param => ({ key, name, min, max, step, def });
/** Passo dos dentes: igual em todas as engrenagens, para que qualquer par de mesma escala engrene. */
export const MODULE = 0.04;
export const TAU = Math.PI * 2;
export const pitchRadius = (teeth: number) => (teeth * MODULE) / 2;

const onZ = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2);
const cyl = (r: number, h: number, s = 40, r2 = r) => onZ(new THREE.CylinderGeometry(r, r2, h, s));
const move = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);
const merge = (...g: THREE.BufferGeometry[]) => mergeGeometries(g.map((k) => { const n = k.index ? k.toNonIndexed() : k; n.deleteAttribute('uv'); return n; }))!;
const extrude = (s: THREE.Shape, depth: number, bevel = 0.008) => move(new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 20 }), 0, 0, -depth / 2 + bevel);
const hole = (x: number, y: number, r: number) => new THREE.Path().absarc(x, y, r, 0, TAU, true);

function gear(p: Record<string, number>): THREE.BufferGeometry {
  // Perfil trapezoidal com proporções de engrenagem reta: addendo = módulo, dedendo = 1,25 módulo.
  const T = Math.round(p.teeth), r = pitchRadius(T), ra = r + MODULE * 0.95, rd = r - MODULE * 1.2, s = new THREE.Shape(), a = TAU / T;
  for (let i = 0; i < T; i++) for (const [q, k] of [[-0.34, rd], [-0.24, r], [-0.13, ra], [0.13, ra], [0.24, r], [0.34, rd]] as const) { const t = (i + q) * a, x = Math.cos(t) * k, y = Math.sin(t) * k; if (i || q !== -0.34) s.lineTo(x, y); else s.moveTo(x, y); }
  s.closePath(); const bore = Math.min(rd * 0.35, 0.05); s.holes.push(hole(0, 0, bore));
  if (T >= 16) { const n = T >= 28 ? 6 : 5, m = (bore + rd) / 2, h = Math.min((rd - bore) * 0.3, (m * Math.PI) / n * 0.72); for (let i = 0; i < n; i++) s.holes.push(hole(Math.cos((i / n) * TAU) * m, Math.sin((i / n) * TAU) * m, h)); }
  return extrude(s, p.thickness, 0.005);
}
class Helix extends THREE.Curve<THREE.Vector3> { constructor(private turns: number, private r: number) { super(); } getPoint(t: number, o = new THREE.Vector3()) { const a = t * TAU * this.turns; return o.set(this.r * Math.cos(a), t - 0.5, this.r * Math.sin(a)); } }
function superShape(p: Record<string, number>): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 72, 48), v = g.attributes.position, f = (a: number, m: number, n: number, q: number) => Math.pow(Math.pow(Math.abs(Math.cos((m * a) / 4)), q) + Math.pow(Math.abs(Math.sin((m * a) / 4)), q), -1 / n);
  let max = 0; for (let i = 0; i < v.count; i++) { const th = Math.atan2(v.getZ(i), v.getX(i)), ph = Math.asin(Math.max(-1, Math.min(1, v.getY(i) * 2))), a = Math.min(3, f(th, Math.round(p.m), p.n1, p.n2)), b = Math.min(3, f(ph, Math.round(p.k), p.n1, p.n2)); v.setXYZ(i, a * Math.cos(th) * b * Math.cos(ph), b * Math.sin(ph), a * Math.sin(th) * b * Math.cos(ph)); max = Math.max(max, Math.hypot(v.getX(i), v.getY(i), v.getZ(i))); }
  return g.scale(0.55 / max, 0.55 / max, 0.55 / max);
}
function crystal(p: Record<string, number>): THREE.BufferGeometry {
  const r = (k: number) => { const x = Math.sin(p.seed * 91.7 + k * 47.3) * 43758.5453; return x - Math.floor(x); }, parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < Math.round(p.count); i++) { const h = i ? 0.35 + r(i) * 0.4 : 0.95, w = i ? 0.06 + r(i + 9) * 0.05 : 0.13, g = merge(move(new THREE.CylinderGeometry(w, w * 0.9, h * 0.72, 6), 0, h * 0.36, 0), move(new THREE.ConeGeometry(w, h * 0.28, 6), 0, h * 0.86, 0)); if (i) g.rotateZ(0.35 + r(i + 20) * 0.55).rotateY((i / (p.count - 1 || 1)) * TAU + r(i + 30)); parts.push(move(g, 0, -0.45, 0)); }
  return merge(...parts);
}
const armBar = (l: number, w: number, t: number) => { const s = new THREE.Shape(), r = w / 2, h = l / 2 - r; s.absarc(h, 0, r, -Math.PI / 2, Math.PI / 2, false); s.absarc(-h, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false); s.closePath(); s.holes.push(hole(h, 0, r * 0.42), hole(-h, 0, r * 0.42)); return extrude(s, t); };

export const LIBRARY: readonly ShapeDef[] = [
  { id: 'cube', name: 'Cubo', set: 'Básicos', params: [], build: () => new THREE.BoxGeometry(0.8, 0.8, 0.8) },
  { id: 'sphere', name: 'Esfera', set: 'Básicos', params: [], build: () => new THREE.IcosahedronGeometry(0.5, 12) },
  { id: 'cylinder', name: 'Cilindro', set: 'Básicos', params: [P('taper', 'Afunilamento', 0.1, 1, 0.05, 1)], build: (p) => new THREE.CylinderGeometry(0.36 * p.taper, 0.36, 0.9, 48) },
  { id: 'pyramid', name: 'Pirâmide', set: 'Básicos', params: [P('sides', 'Lados', 3, 8, 1, 4)], build: (p) => new THREE.ConeGeometry(0.55, 0.85, Math.round(p.sides)) },
  { id: 'cone', name: 'Cone', set: 'Básicos', params: [], build: () => new THREE.ConeGeometry(0.45, 0.95, 48) },
  { id: 'polyhedron', name: 'Poliedro', set: 'Básicos', params: [P('faces', 'Tipo (4, 8, 12 ou 20 faces)', 0, 3, 1, 3)], build: (p) => [new THREE.TetrahedronGeometry(0.55), new THREE.OctahedronGeometry(0.52), new THREE.DodecahedronGeometry(0.5), new THREE.IcosahedronGeometry(0.5)][Math.round(p.faces)] },
  { id: 'ring', name: 'Anel', set: 'Básicos', params: [P('tube', 'Espessura', 0.01, 0.1, 0.005, 0.03)], build: (p) => new THREE.TorusGeometry(0.5 - p.tube, p.tube, 14, 96) },
  { id: 'torus', name: 'Toroide', set: 'Básicos', params: [P('tube', 'Espessura', 0.05, 0.22, 0.01, 0.14)], build: (p) => new THREE.TorusGeometry(0.5 - p.tube, p.tube, 24, 72) },
  { id: 'bar', name: 'Barra', set: 'Estruturas', params: [P('width', 'Largura', 0.04, 0.3, 0.01, 0.12)], build: (p) => new THREE.BoxGeometry(1, p.width, p.width) },
  { id: 'plate', name: 'Placa', set: 'Estruturas', params: [P('depth', 'Espessura', 0.02, 0.2, 0.01, 0.06), P('ratio', 'Proporção', 0.2, 1, 0.05, 0.7)], build: (p) => new THREE.BoxGeometry(1, p.ratio, p.depth) },
  { id: 'tube', name: 'Tubo', set: 'Estruturas', params: [P('inner', 'Diâmetro interno', 0.2, 0.95, 0.05, 0.7)], build: (p) => { const s = new THREE.Shape(); s.absarc(0, 0, 0.3, 0, TAU, false); s.holes.push(hole(0, 0, 0.3 * p.inner)); return extrude(s, 0.95, 0.006).rotateX(Math.PI / 2); } },
  { id: 'crystal', name: 'Cristal', set: 'Estruturas', params: [P('count', 'Pontas', 1, 9, 1, 6), P('seed', 'Variação', 0, 50, 1, 7)], build: crystal },
  { id: 'procedural', name: 'Procedural', set: 'Estruturas', params: [P('m', 'Simetria horizontal', 0, 16, 1, 6), P('k', 'Simetria vertical', 0, 12, 1, 4), P('n1', 'Tensão', 0.3, 4, 0.1, 1), P('n2', 'Curvatura', 0.5, 4, 0.1, 1.7)], build: superShape },
  { id: 'gear', name: 'Engrenagem', set: 'Mecânica', rotor: true, params: [P('teeth', 'Dentes', 8, 48, 1, 20), P('thickness', 'Espessura', 0.03, 0.25, 0.01, 0.09)], build: gear },
  { id: 'axle', name: 'Eixo', set: 'Mecânica', rotor: true, params: [P('radius', 'Raio', 0.02, 0.1, 0.005, 0.045)], build: (p) => merge(cyl(p.radius, 1, 28), move(cyl(p.radius * 1.5, 0.03, 28), 0, 0, 0.485), move(cyl(p.radius * 1.5, 0.03, 28), 0, 0, -0.485)) },
  { id: 'wheel', name: 'Roda', set: 'Mecânica', rotor: true, params: [P('spokes', 'Raios', 3, 12, 1, 6)], build: (p) => merge(new THREE.TorusGeometry(0.42, 0.07, 18, 56), cyl(0.1, 0.16, 28), ...Array.from({ length: Math.round(p.spokes) }, (_, i) => move(new THREE.BoxGeometry(0.32, 0.045, 0.045), 0.22, 0, 0).rotateZ((i / Math.round(p.spokes)) * TAU))) },
  { id: 'pulley', name: 'Polia', set: 'Mecânica', rotor: true, params: [], build: () => new THREE.LatheGeometry([[0.05, -0.09], [0.5, -0.09], [0.5, -0.055], [0.4, 0], [0.5, 0.055], [0.5, 0.09], [0.05, 0.09], [0.05, -0.09]].map(([x, y]) => new THREE.Vector2(x, y)), 56).rotateX(Math.PI / 2) },
  { id: 'motor', name: 'Motor', set: 'Mecânica', rotor: true, params: [], build: () => merge(cyl(0.3, 0.55, 40), ...Array.from({ length: 10 }, (_, i) => move(new THREE.BoxGeometry(0.05, 0.03, 0.46), 0.315, 0, 0).rotateZ((i / 10) * TAU)), move(cyl(0.2, 0.05, 32), 0, 0, 0.3), move(cyl(0.05, 0.22, 24), 0, 0, 0.4)) },
  { id: 'spring', name: 'Mola', set: 'Mecânica', params: [P('turns', 'Voltas', 3, 14, 1, 7)], build: (p) => new THREE.TubeGeometry(new Helix(Math.round(p.turns), 0.17), Math.round(p.turns) * 18, 0.03, 8) },
  { id: 'piston', name: 'Pistão', set: 'Mecânica', params: [], build: () => merge(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 40).translate(0, 0.28, 0), new THREE.CylinderGeometry(0.212, 0.212, 0.03, 40).translate(0, 0.37, 0), new THREE.CylinderGeometry(0.212, 0.212, 0.03, 40).translate(0, 0.31, 0), new THREE.CylinderGeometry(0.05, 0.05, 0.6, 24).translate(0, -0.15, 0)) },
  { id: 'lever', name: 'Alavanca', set: 'Mecânica', params: [P('width', 'Largura', 0.06, 0.2, 0.01, 0.1)], build: (p) => merge(new THREE.BoxGeometry(1, p.width, 0.06), cyl(p.width * 0.8, 0.1, 28)) },
  { id: 'arm', name: 'Braço articulado', set: 'Mecânica', params: [P('width', 'Largura', 0.08, 0.3, 0.01, 0.16)], build: (p) => armBar(1, p.width, 0.08) },
  { id: 'connector', name: 'Conector', set: 'Mecânica', params: [], build: () => merge(new THREE.SphereGeometry(0.22, 28, 18), new THREE.CylinderGeometry(0.1, 0.1, 0.9, 24), new THREE.CylinderGeometry(0.1, 0.1, 0.9, 24).rotateZ(Math.PI / 2), cyl(0.1, 0.9, 24)) },
];
export const shapeDef = (id: ShapeId) => LIBRARY.find((s) => s.id === id)!;
export const defaults = (id: ShapeId): Record<string, number> => Object.fromEntries(shapeDef(id).params.map((p) => [p.key, p.def]));

const cache = new Map<string, MeshData>();
/** Malha soldada de um elemento, no espaço local. Formas iguais compartilham o mesmo buffer. */
export function meshOf(n: Pick<GNode, 'shape' | 'params' | 'mesh'>): MeshData {
  if (n.mesh) return n.mesh;
  const key = `${n.shape}:${shapeDef(n.shape).params.map((p) => n.params[p.key] ?? p.def).join()}`; let m = cache.get(key);
  if (!m) { const g = shapeDef(n.shape).build({ ...defaults(n.shape), ...n.params }); m = weld(g.attributes.position.array, g.index?.array ?? null); g.dispose(); if (cache.size > 120) cache.delete(cache.keys().next().value!); cache.set(key, m); }
  return m;
}
const boxes = new WeakMap<MeshData, { min: V3; max: V3 }>();
export function boxOf(n: GNode): { min: V3; max: V3 } {
  if (n.kind === 'field') return { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] };
  const m = meshOf(n); let b = boxes.get(m); if (!b) boxes.set(m, (b = bounds(m.pos))); return b;
}
export const isRotor = (n: GNode) => !n.mesh && n.kind === 'part' && !!shapeDef(n.shape).rotor;
