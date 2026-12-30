import * as THREE from 'three';
import { isClosed, mirrorMesh, weld } from '../geometry/meshes';
import { uid } from './Doc';
import { boxOf, defaults, meshOf, shapeDef } from './library';
import type { Axis, FieldSpec, GNode, MaterialId, MeshData, Q4, ShapeId, V3 } from './types';

export const vec = (v: V3) => new THREE.Vector3(...v);
export const quat = (q: Q4) => new THREE.Quaternion(...q);
export const v3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
export const q4 = (q: THREE.Quaternion): Q4 => [q.x, q.y, q.z, q.w];
export const AXES: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
export const matrixOf = (n: Pick<GNode, 'pos' | 'quat' | 'scale'>, out = new THREE.Matrix4()) => out.compose(vec(n.pos), quat(n.quat), vec(n.scale));

const MECH_COLOR = '#9fb4d8';
export function makePart(shape: ShapeId, o: Partial<GNode> = {}): GNode {
  const mech = shapeDef(shape).set === 'Mecânica';
  return {
    id: uid(), name: shapeDef(shape).name, kind: 'part', group: null, pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: [0.3, 0.3, 0.3], visible: true, locked: false,
    shape, params: defaults(shape), mesh: null, material: mech ? 'brushed' : 'hologram', color: mech ? MECH_COLOR : '#38b6ff', glow: 0.5,
    physics: { fixed: true, density: 1, friction: 0.6, bounce: 0.2 }, motor: { on: shape === 'motor', rpm: 30 }, behaviors: [], field: null, ...o,
  };
}
export const DEFAULT_FIELD: Omit<FieldSpec, 'type' | 'seed'> = { cohesion: 0.5, turbulence: 0.25, gravity: 0, orbit: 0.5, damping: 0.45, touch: -0.6 };
export const makeField = (type: FieldSpec['type'], name: string, o: Partial<GNode> = {}): GNode =>
  ({ ...makePart('sphere'), id: uid('f'), name, kind: 'field', material: 'plasma', color: '#4aa8ff', scale: [0.6, 0.6, 0.6], field: { type, seed: Math.floor(Math.random() * 1000), ...DEFAULT_FIELD }, ...o });

/** Copia elementos com novos identificadores, mantendo grupos entre as cópias. */
export function duplicate(nodes: readonly GNode[], f: (n: GNode) => Partial<GNode> = () => ({})): GNode[] {
  const ids = new Map(nodes.map((n) => [n.id, uid(n.kind === 'field' ? 'f' : 'n')]));
  return nodes.map((n) => ({ ...n, id: ids.get(n.id)!, group: n.group && ids.has(n.group) ? ids.get(n.group)! : null, ...f(n) }));
}
/** Aplica uma rotação e translação em torno de um pivô. */
export function rigid(n: GNode, pivot: THREE.Vector3, r: THREE.Quaternion, t: THREE.Vector3): Pick<GNode, 'pos' | 'quat'> {
  return { pos: v3(vec(n.pos).sub(pivot).applyQuaternion(r).add(pivot).add(t)), quat: q4(r.clone().multiply(quat(n.quat))) };
}
export function mirror(nodes: readonly GNode[], x = 0): GNode[] {
  return duplicate(nodes, (n) => ({ name: `${n.name} espelhado`, pos: [2 * x - n.pos[0], n.pos[1], n.pos[2]], quat: [n.quat[0], -n.quat[1], -n.quat[2], n.quat[3]], mesh: n.kind === 'part' && (n.mesh || n.shape === 'crystal' || n.shape === 'spring') ? mirrorMesh(meshOf(n)) : n.mesh }));
}
/** Caixa delimitadora global de um conjunto. */
export function worldBox(nodes: readonly GNode[]): THREE.Box3 {
  const b = new THREE.Box3(), m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const n of nodes) { if (n.kind === 'group') continue; const { min, max } = boxOf(n); matrixOf(n, m); for (let i = 0; i < 8; i++) b.expandByPoint(p.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]).applyMatrix4(m)); }
  return b;
}
export type ArrayMode = 'linear' | 'circular' | 'radial';
/** Repetições. Circular mantém a orientação; radial gira cada cópia para fora do centro. O original conta como a primeira. */
export function arrayOf(nodes: readonly GNode[], mode: ArrayMode, count: number, axis: Axis, spacing: number): GNode[] {
  const box = worldBox(nodes), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), out: GNode[] = [], I = new THREE.Quaternion(), zero = new THREE.Vector3();
  if (mode === 'linear') { const step = AXES[axis].clone().multiplyScalar(size[axis] * (1 + spacing)); for (let i = 1; i < count; i++) out.push(...duplicate(nodes, (n) => rigid(n, c, I, step.clone().multiplyScalar(i)))); return out; }
  const r = Math.max(size.x, size.y, size.z) * (0.75 + spacing), hub = c.clone().add(axis === 'y' ? new THREE.Vector3(-r, 0, 0) : axis === 'x' ? new THREE.Vector3(0, -r, 0) : new THREE.Vector3(-r, 0, 0));
  for (let i = 1; i < count; i++) {
    const q = new THREE.Quaternion().setFromAxisAngle(AXES[axis], (i / count) * Math.PI * 2);
    if (mode === 'radial') out.push(...duplicate(nodes, (n) => rigid(n, hub, q, zero))); else { const t = c.clone().sub(hub).applyQuaternion(q).add(hub).sub(c); out.push(...duplicate(nodes, (n) => rigid(n, c, I, t))); }
  }
  return out;
}
export function alignTo(nodes: readonly GNode[], ref: GNode, axis: Axis): Map<string, V3> {
  const k = 'xyz'.indexOf(axis), c = worldBox([ref]).getCenter(new THREE.Vector3()).getComponent(k), out = new Map<string, V3>();
  for (const n of nodes) { if (n === ref) continue; const d = c - worldBox([n]).getCenter(new THREE.Vector3()).getComponent(k), p: V3 = [...n.pos]; p[k] += d; out.set(n.id, p); } return out;
}
const SQUARE: THREE.Quaternion[] = []; for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((x * Math.PI) / 2, (y * Math.PI) / 2, (z * Math.PI) / 2)); if (!SQUARE.some((s) => Math.abs(s.dot(q)) > 0.999)) SQUARE.push(q); }
/** Endireita uma orientação que ficou a poucos graus de um eixo. */
export function squareUp(q: THREE.Quaternion, degrees = 8): THREE.Quaternion { const best = SQUARE.reduce((a, b) => (Math.abs(b.dot(q)) > Math.abs(a.dot(q)) ? b : a)); return best.angleTo(q) < (degrees * Math.PI) / 180 ? best.clone() : q; }

export type BooleanOp = 'union' | 'subtract' | 'intersect';
/** União, diferença ou interseção entre sólidos fechados. Devolve o resultado centrado, em escala 1. */
export async function boolean(a: GNode, b: GNode, op: BooleanOp): Promise<{ mesh: MeshData; pos: V3 } | { error: string }> {
  const ma = meshOf(a), mb = meshOf(b);
  for (const [n, m] of [[a, ma], [b, mb]] as const) if (!isClosed(m)) return { error: `${n.name} não é um sólido fechado e não pode ser usado em operações booleanas.` };
  const { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } = await import('three-bvh-csg');
  const brush = (n: GNode, m: MeshData) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos.slice(), 3)); g.setIndex(new THREE.BufferAttribute(m.idx.slice(), 1)); g.computeVertexNormals(); g.applyMatrix4(matrixOf(n)); const k = new Brush(g); k.updateMatrixWorld(); return k; };
  const ev = new Evaluator(); ev.attributes = ['position', 'normal']; ev.useGroups = false;
  const A = brush(a, ma), B = brush(b, mb), r = ev.evaluate(A, B, op === 'union' ? ADDITION : op === 'subtract' ? SUBTRACTION : INTERSECTION), g = r.geometry, end = Math.min(g.drawRange.count, (g.index ?? g.attributes.position).count);
  const mesh = weld(g.attributes.position.array, g.index ? g.index.array.slice(0, end) : Array.from({ length: end }, (_, i) => i), 2e-5); [A, B, r].forEach((k) => k.geometry.dispose());
  if (mesh.idx.length < 12) return { error: 'O resultado ficou vazio: as peças precisam se sobrepor.' };
  const box = new THREE.Box3().setFromArray(mesh.pos), c = box.getCenter(new THREE.Vector3()); for (let i = 0; i < mesh.pos.length; i += 3) { mesh.pos[i] -= c.x; mesh.pos[i + 1] -= c.y; mesh.pos[i + 2] -= c.z; }
  return { mesh, pos: v3(c) };
}
export const withMaterial = (material: MaterialId, color: string) => ({ material, color });
