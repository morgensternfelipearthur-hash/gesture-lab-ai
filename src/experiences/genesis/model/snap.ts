import * as THREE from 'three';
import { boxOf, isRotor, pitchRadius, TAU } from './library';
import { matrixOf, quat, squareUp, vec } from './ops';
import type { GNode, LinkId, Q4, V3 } from './types';

export interface Snap { pos: V3; quat: Q4; scale: V3; other: string; link: LinkId; /** Ponto e eixo da conexão. */ anchor: V3; axis: V3; error: number; text: string }
const Z = new THREE.Vector3(0, 0, 1);
export const spinAxis = (n: Pick<GNode, 'quat'>) => Z.clone().applyQuaternion(quat(n.quat));
export const radiusOf = (n: GNode) => (n.shape === 'gear' ? pitchRadius(Math.round(n.params.teeth)) : n.shape === 'pulley' ? 0.4 : n.shape === 'wheel' ? 0.49 : n.shape === 'axle' ? n.params.radius : 0.3) * n.scale[0];
export const isGear = (n: GNode) => n.shape === 'gear' && !n.mesh;

/** Gira `b` o mínimo necessário para os dentes entrarem nos vãos de `a`. */
export function meshPhase(a: GNode, b: GNode): Q4 {
  const d = vec(b.pos).sub(vec(a.pos)), qa = quat(a.quat), qb = quat(b.quat), la = d.clone().applyQuaternion(qa.clone().invert()), lb = d.clone().negate().applyQuaternion(qb.clone().invert());
  const Ta = Math.round(a.params.teeth), Tb = Math.round(b.params.teeth), frac = (x: number) => ((x % 1) + 1) % 1, same = Math.sign(spinAxis(a).dot(spinAxis(b))) || 1;
  const fa = frac((Math.atan2(la.y, la.x) * Ta) / TAU) * same, fb = frac((Math.atan2(lb.y, lb.x) * Tb) / TAU); let e = frac(fb - (0.5 - fa)); if (e > 0.5) e -= 1;
  const q = qb.multiply(new THREE.Quaternion().setFromAxisAngle(Z, (e * TAU) / Tb)); return [q.x, q.y, q.z, q.w];
}
function anchors(n: GNode): { p: THREE.Vector3; d: THREE.Vector3 }[] {
  const { min, max } = boxOf(n), m = matrixOf(n), q = quat(n.quat), c = [0, 1, 2].map((k) => (min[k] + max[k]) / 2), out: { p: THREE.Vector3; d: THREE.Vector3 }[] = [];
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const p = [...c] as V3; p[k] = s > 0 ? max[k] : min[k]; const d = new THREE.Vector3(); d.setComponent(k, s); out.push({ p: new THREE.Vector3(...p).applyMatrix4(m), d: d.applyQuaternion(q) }); } return out;
}
/** Alinha o eixo de rotação de `n` com `axis`, sem inverter o sentido. */
function toAxis(n: GNode, axis: THREE.Vector3): THREE.Quaternion { const s = spinAxis(n), t = axis.clone(); if (s.dot(t) < 0) t.negate(); return new THREE.Quaternion().setFromUnitVectors(s, t).multiply(quat(n.quat)); }

/**
 * Melhor encaixe para `n` entre os outros elementos: dente com dente, peça no eixo, pistão na manivela
 * ou face com face. Devolve a pose de encaixe, para prévia e confirmação.
 */
export function findSnap(n: GNode, others: readonly GNode[], reach = 0.07): Snap | null {
  let best: Snap | null = null; const pos = vec(n.pos), keep = (s: Omit<Snap, 'other'>, o: GNode) => { if (!best || s.error < best.error) best = { ...s, other: o.id }; }, q = (k: THREE.Quaternion): Q4 => [k.x, k.y, k.z, k.w], a3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
  if (n.kind !== 'part') return null;
  for (const o of others) {
    if (o.kind !== 'part' || o.id === n.id || !o.visible) continue;
    const op = vec(o.pos), axis = spinAxis(o), rotor = isRotor(o);
    if (isGear(n) && isGear(o)) {
      // Mesmo plano, distância = soma dos raios primitivos. A escala é igualada para os dentes coincidirem.
      const k = o.scale[0], rn = pitchRadius(Math.round(n.params.teeth)) * k, dist = rn + radiusOf(o), d = pos.clone().sub(op), flat = d.clone().sub(axis.clone().multiplyScalar(d.dot(axis))), l = flat.length() || 1e-6;
      const p = op.clone().add(flat.multiplyScalar(dist / l)), error = p.distanceTo(pos);
      if (error < reach * 1.2) { const g: GNode = { ...n, pos: a3(p), quat: q(toAxis(n, axis)), scale: [k, k, o.scale[2]] }; keep({ pos: g.pos, quat: meshPhase(o, g), scale: g.scale, link: 'gear', anchor: a3(op.clone().lerp(p, radiusOf(o) / dist)), axis: a3(axis), error: error * 0.6, text: `${Math.round(o.params.teeth)}:${Math.round(n.params.teeth)} dentes` }, o); }
    }
    if (rotor && isRotor(n) && (o.shape === 'axle' || o.shape === 'motor' || n.shape === 'axle' || n.shape === 'motor')) {
      const d = pos.clone().sub(op), t = d.dot(axis), half = ((o.shape === 'axle' ? 0.5 : 0.45) * o.scale[2]) + (n.shape === 'axle' ? 0.5 * n.scale[2] : 0), p = op.clone().add(axis.clone().multiplyScalar(Math.max(-half, Math.min(half, t)))), error = p.distanceTo(pos);
      if (error < reach) keep({ pos: a3(p), quat: q(toAxis(n, axis)), scale: n.scale, link: 'shaft', anchor: a3(p), axis: a3(axis), error: error * 0.7, text: 'Mesmo eixo' }, o);
    }
    if (n.shape === 'piston' && !n.mesh && rotor && o.shape !== 'axle' && o.shape !== 'motor') {
      const r = radiusOf(o), d = pos.clone().sub(op), flat = d.clone().sub(axis.clone().multiplyScalar(d.dot(axis))), l = flat.length(), want = r * 2.2 + 0.15 * n.scale[1];
      if (l > r && l < want + reach * 2) { const dir = flat.normalize(), p = op.clone().add(dir.clone().multiplyScalar(want)), up = new THREE.Vector3(0, 1, 0), error = p.distanceTo(pos); if (error < reach * 2) keep({ pos: a3(p), quat: q(new THREE.Quaternion().setFromUnitVectors(up, dir)), scale: n.scale, link: 'crank', anchor: a3(op), axis: a3(dir), error: error * 0.8, text: 'Biela e manivela' }, o); }
    }
    // Faces: centro com centro, encostadas, com a orientação endireitada em relação à outra peça.
    const rel = quat(o.quat).invert().multiply(quat(n.quat)), sq = quat(o.quat).multiply(squareUp(rel, 25)), m: GNode = { ...n, quat: q(sq) };
    for (const a of anchors(m)) for (const b of anchors(o)) if (a.d.dot(b.d) < -0.98) { const error = a.p.distanceTo(b.p); if (error < reach) keep({ pos: a3(pos.clone().add(b.p).sub(a.p)), quat: m.quat, scale: n.scale, link: 'rigid', anchor: a3(b.p), axis: a3(b.d), error, text: 'Face com face' }, o); }
  }
  return best;
}
/** Guias de alinhamento: iguala x ou y ao de outra peça quando a diferença é pequena. */
export function alignGuides(pos: V3, others: readonly GNode[], reach = 0.014): { pos: V3; lines: { axis: 0 | 1; at: number }[] } {
  const out: V3 = [...pos], lines: { axis: 0 | 1; at: number }[] = [];
  for (const k of [0, 1] as const) { let best = reach; for (const o of others) { const d = Math.abs(o.pos[k] - pos[k]); if (o.kind !== 'group' && d < best) { best = d; out[k] = o.pos[k]; } } if (out[k] !== pos[k]) lines.push({ axis: k, at: out[k] }); } return { pos: out, lines };
}
/** Conexão mais provável entre duas peças, usada pelo botão "Conectar". */
export function suggestLink(a: GNode, b: GNode): LinkId {
  if (isGear(a) && isGear(b)) return 'gear'; if (a.shape === 'pulley' && b.shape === 'pulley') return 'belt';
  if (a.shape === 'piston' || b.shape === 'piston') return isRotor(a) || isRotor(b) ? 'crank' : 'prismatic';
  if (isRotor(a) && isRotor(b)) return 'shaft'; if (a.shape === 'spring' || b.shape === 'spring') return 'spring'; if ([a, b].some((n) => n.shape === 'arm' || n.shape === 'lever' || n.shape === 'wheel')) return 'revolute'; return 'rigid';
}
