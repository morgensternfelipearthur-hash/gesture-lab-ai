import * as THREE from 'three';
import { AXES } from '../model/ops';
import type { Behavior, BehaviorId } from '../model/types';

export const BEHAVIORS: readonly { id: BehaviorId; name: string; hint: string }[] = [
  { id: 'spin', name: 'Girar', hint: 'Rotação contínua no eixo escolhido' }, { id: 'float', name: 'Flutuar', hint: 'Sobe e desce devagar' }, { id: 'pulse', name: 'Pulsar', hint: 'Aumenta e diminui, com brilho' },
  { id: 'orbit', name: 'Orbitar', hint: 'Dá voltas em torno do próprio lugar' }, { id: 'swing', name: 'Oscilar', hint: 'Balança como um pêndulo' }, { id: 'follow', name: 'Seguir a mão', hint: 'Persegue a mão mais próxima' },
  { id: 'attract', name: 'Ser atraído', hint: 'Inclina-se para as mãos' }, { id: 'repel', name: 'Ser repelido', hint: 'Foge das mãos' }, { id: 'emit', name: 'Emitir partículas', hint: 'Solta faíscas' },
  { id: 'proximity', name: 'Reagir à proximidade', hint: 'Acende e cresce quando a mão chega perto' }, { id: 'gesture', name: 'Reagir ao punho', hint: 'Encolhe quando uma mão se fecha' },
];
export const newBehavior = (type: BehaviorId): Behavior => ({ type, speed: type === 'spin' ? 0.15 : 0.3, amount: 0.5, axis: type === 'swing' ? 'z' : 'y', direction: 1 });

export interface HandsInput { palms: readonly THREE.Vector3[]; fist: boolean }
export interface Offset { pos: THREE.Vector3; quat: THREE.Quaternion; scale: number; glow: number; emit: number }
export interface BehaviorMemory { follow: THREE.Vector3; near: number; fist: number }
export const newMemory = (): BehaviorMemory => ({ follow: new THREE.Vector3(), near: 0, fist: 0 });
export const newOffset = (): Offset => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1, glow: 0, emit: 0 });
const q = new THREE.Quaternion(), v = new THREE.Vector3();

/** Soma os comportamentos de um elemento em um deslocamento sobre a pose construída, que nunca é alterada. */
export function evaluate(list: readonly Behavior[], base: THREE.Vector3, t: number, dt: number, h: HandsInput, m: BehaviorMemory, o: Offset): Offset {
  o.pos.set(0, 0, 0); o.quat.identity(); o.scale = 1; o.glow = 0; o.emit = 0;
  let palm: THREE.Vector3 | null = null, d = Infinity; for (const p of h.palms) { const e = p.distanceTo(base); if (e < d) { d = e; palm = p; } }
  const k = 1 - Math.exp(-5 * dt), goal = v.set(0, 0, 0); let follows = false;
  for (const b of list) {
    const w = t * b.speed * Math.PI * 2 * b.direction, ax = AXES[b.axis];
    switch (b.type) {
      case 'spin': o.quat.premultiply(q.setFromAxisAngle(ax, w % (Math.PI * 2))); break;
      case 'swing': o.quat.premultiply(q.setFromAxisAngle(ax, Math.sin(w) * b.amount * 1.3)); break;
      case 'float': o.pos.addScaledVector(ax, Math.sin(w) * b.amount * 0.12); break;
      case 'orbit': { const r = b.amount * 0.3; if (b.axis === 'y') o.pos.add(q0.set(Math.cos(w) * r - r, 0, Math.sin(w) * r)); else if (b.axis === 'x') o.pos.add(q0.set(0, Math.cos(w) * r - r, Math.sin(w) * r)); else o.pos.add(q0.set(Math.cos(w) * r - r, Math.sin(w) * r, 0)); break; }
      case 'pulse': o.scale *= 1 + Math.sin(w) * b.amount * 0.3; o.glow += (0.5 + 0.5 * Math.sin(w)) * b.amount; break;
      case 'follow': follows = true; if (palm) goal.add(q0.copy(palm).sub(base).multiplyScalar(0.4 + 0.6 * b.amount)); break;
      case 'attract': case 'repel': follows = true; if (palm && d < 0.7) goal.add(q0.copy(palm).sub(base).setLength(Math.min(d, 0.22 * b.amount * (1 - d / 0.7) * 2) * (b.type === 'attract' ? 1 : -1))); break;
      case 'emit': o.emit += b.amount * (0.4 + b.speed); break;
      case 'proximity': m.near += ((palm && d < 0.35 ? 1 - d / 0.35 : 0) - m.near) * k; o.glow += m.near * 1.6 * b.amount; o.scale *= 1 + m.near * 0.35 * b.amount; break;
      case 'gesture': m.fist += ((h.fist ? 1 : 0) - m.fist) * k; o.scale *= 1 - 0.7 * m.fist * b.amount; o.glow += m.fist * b.amount; break;
    }
  }
  if (follows) { m.follow.lerp(goal, k); o.pos.add(m.follow); }
  return o;
}
const q0 = new THREE.Vector3();
