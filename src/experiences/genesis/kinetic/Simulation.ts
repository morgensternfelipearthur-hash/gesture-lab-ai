import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { meshOf } from '../model/library';
import { q4, quat, v3, vec } from '../model/ops';
import { radiusOf } from '../model/snap';
import type { GNode, Link, Q4, SceneState, V3 } from '../model/types';
import { crankStroke, solveTrain, type Train } from './train';

type R = typeof RAPIER;
export interface Pose { pos: V3; quat: Q4 }
const STEP = 1 / 120, Z = new THREE.Vector3(0, 0, 1), xyz = (v: THREE.Vector3) => ({ x: v.x, y: v.y, z: v.z });
/** 1 altura de tela equivale a 1 m; a gravidade é reduzida para o movimento ser legível nessa escala. */
export const G = 6;
let ready: Promise<R> | null = null;
const loadRapier = () => (ready ??= import('@dimforge/rapier3d-compat').then(async (m) => { const r = (m.default ?? m) as R; await r.init(); return r; }));

/**
 * Modo de funcionamento. Transmissões (engrenagem, correia, eixo, manivela) são resolvidas por cinemática exata;
 * juntas, molas, colisões e gravidade ficam com o Rapier. As duas partes se encontram em corpos cinemáticos.
 */
export class Simulation {
  readonly poses = new Map<string, Pose>(); readonly train: Train; time = 0;
  private angle = new Map<string, number>(); private bodies = new Map<string, RAPIER.RigidBody>(); private start = new Map<string, GNode>(); private acc = 0; private cranks: { l: Link; rotor: GNode; piston: GNode; r: number; rod: number; phase: number; dir: THREE.Vector3 }[] = [];
  private springs: { l: Link; a: RAPIER.RigidBody; b: RAPIER.RigidBody; pa: THREE.Vector3; pb: THREE.Vector3; rest: number }[] = [];

  static async create(s: SceneState, floor: number): Promise<Simulation> { return new Simulation(await loadRapier(), s, floor); }
  private constructor(r: R, scene: SceneState, floor: number) {
    this.world = new r.World({ x: 0, y: -G * scene.gravity, z: 0 }); this.world.timestep = STEP;
    const parts = scene.nodes.filter((n) => n.kind === 'part' && n.visible); this.train = solveTrain(parts, scene.links); const by = new Map(parts.map((n) => [n.id, n]));
    for (const l of scene.links) if (l.type === 'crank') {
      const a = by.get(l.a), b = by.get(l.b); if (!a || !b) continue; const [piston, rotor] = a.shape === 'piston' ? [a, b] : [b, a], dir = vec(piston.pos).sub(vec(rotor.pos)), axis = Z.clone().applyQuaternion(quat(rotor.quat)); dir.sub(axis.clone().multiplyScalar(dir.dot(axis)));
      const len = dir.length(); if (len < 1e-4) continue; dir.normalize(); const local = dir.clone().applyQuaternion(quat(rotor.quat).invert()), rad = Math.min((l.value || 0.6) * radiusOf(rotor), len * 0.45);
      // Montagem começa com o pino da manivela no ponto mais próximo do pistão.
      this.cranks.push({ l, rotor, piston, r: rad, rod: len - rad, phase: Math.atan2(local.y, local.x), dir });
    }
    const driven = new Set([...this.train.speed.keys(), ...this.cranks.map((c) => c.piston.id)]);
    for (const n of parts) {
      this.start.set(n.id, n); this.angle.set(n.id, 0); this.poses.set(n.id, { pos: n.pos, quat: n.quat });
      const d = driven.has(n.id) ? r.RigidBodyDesc.kinematicPositionBased() : n.physics.fixed ? r.RigidBodyDesc.fixed() : r.RigidBodyDesc.dynamic().setLinearDamping(0.12).setAngularDamping(0.35).setCcdEnabled(true);
      const body = this.world.createRigidBody(d.setTranslation(...n.pos)); this.bodies.set(n.id, body);
      const c = this.collider(r, n); if (c) this.world.createCollider(c.setRotation({ x: n.quat[0], y: n.quat[1], z: n.quat[2], w: n.quat[3] }).setDensity(Math.max(0.05, n.physics.density)).setFriction(n.physics.friction).setRestitution(n.physics.bounce), body);
    }
    // Os corpos nascem com rotação nula (a da peça vai no colisor): assim o eixo global de cada junta vale para os dois lados.
    for (const l of scene.links) {
      const a = by.get(l.a), b = by.get(l.b), A = this.bodies.get(l.a), B = this.bodies.get(l.b); if (!a || !b || !A || !B || ['gear', 'belt', 'shaft', 'crank'].includes(l.type)) continue;
      const p = vec(l.anchor), pa = p.clone().sub(vec(a.pos)), pb = p.clone().sub(vec(b.pos)), ax = vec(l.axis).normalize(), id = { x: 0, y: 0, z: 0, w: 1 };
      if (l.type === 'spring') { pa.set(0, 0, 0); pb.set(0, 0, 0); this.springs.push({ l, a: A, b: B, pa, pb, rest: vec(a.pos).distanceTo(vec(b.pos)) }); continue; }
      const data = l.type === 'rigid' ? r.JointData.fixed(xyz(pa), id, xyz(pb), id) : l.type === 'revolute' ? r.JointData.revolute(xyz(pa), xyz(pb), xyz(ax)) : r.JointData.prismatic(xyz(pa), xyz(pb), xyz(ax));
      const j = this.world.createImpulseJoint(data, A, B, true); j.setContactsEnabled(false);
      if (l.type !== 'rigid') { const u = j as RAPIER.UnitImpulseJoint; if (l.limits) u.setLimits(l.limits[0], l.limits[1]); if (l.drive) u.configureMotorVelocity(l.drive, 40); }
    }
    this.world.createCollider(r.ColliderDesc.cuboid(6, 0.05, 6).setTranslation(0, floor - 0.05, 0).setFriction(0.8));
  }
  private world: RAPIER.World;
  private collider(r: R, n: GNode): RAPIER.ColliderDesc | null {
    const [x, y, z] = n.scale.map(Math.abs);
    if (!n.mesh) { if (n.shape === 'sphere' && x === y && y === z) return r.ColliderDesc.ball(0.5 * x); if (n.shape === 'cube') return r.ColliderDesc.cuboid(0.4 * x, 0.4 * y, 0.4 * z); }
    const p = meshOf(n).pos, step = Math.max(1, Math.floor(p.length / 3 / 220)), pts: number[] = []; for (let i = 0; i < p.length / 3; i += step) pts.push(p[i * 3] * x, p[i * 3 + 1] * y, p[i * 3 + 2] * z);
    return r.ColliderDesc.convexHull(new Float32Array(pts));
  }
  private once(): void {
    this.time += STEP; const q = new THREE.Quaternion();
    for (const [id, w] of this.train.speed) { const n = this.start.get(id), b = this.bodies.get(id); if (!n || !b) continue; const a = this.angle.get(id)! + w * STEP; this.angle.set(id, a); const s = quat(n.quat); q.copy(s).multiply(new THREE.Quaternion().setFromAxisAngle(Z, a)).multiply(s.invert()); b.setNextKinematicRotation(q); }
    for (const c of this.cranks) { const s = crankStroke(this.angle.get(c.rotor.id)!, c.r, c.rod); this.bodies.get(c.piston.id)!.setNextKinematicTranslation(xyz(vec(c.piston.pos).add(c.dir.clone().multiplyScalar(s)))); }
    for (const s of this.springs) {
      const p = new THREE.Vector3().copy(s.a.translation()), o = new THREE.Vector3().copy(s.b.translation()), d = o.sub(p), l = d.length() || 1e-6, n = d.multiplyScalar(1 / l), rel = new THREE.Vector3().copy(s.b.linvel()).sub(s.a.linvel() as THREE.Vector3).dot(n);
      const m = Math.min(s.a.isDynamic() ? s.a.mass() : Infinity, s.b.isDynamic() ? s.b.mass() : Infinity); if (!Number.isFinite(m)) continue;
      const w = 4 + 30 * (s.l.value || 0.5), f = m * (w * w * (l - s.rest) + 2 * 0.08 * w * rel) * STEP; if (s.a.isDynamic()) s.a.applyImpulse(xyz(n.clone().multiplyScalar(f)), true); if (s.b.isDynamic()) s.b.applyImpulse(xyz(n.clone().multiplyScalar(-f)), true);
    }
    this.world.step();
  }
  /** Avança em passos fixos. `dt` já multiplicado pela velocidade escolhida. */
  advance(dt: number): void {
    this.acc = Math.min(this.acc + dt, 0.1); let moved = false; while (this.acc >= STEP) { this.acc -= STEP; this.once(); moved = true; } if (!moved) return; this.read();
  }
  stepOnce(): void { for (let i = 0; i < 4; i++) this.once(); this.read(); }
  private read(): void { for (const [id, b] of this.bodies) { const n = this.start.get(id)!, t = b.translation(), r = b.rotation(); this.poses.set(id, { pos: [t.x, t.y, t.z], quat: q4(new THREE.Quaternion(r.x, r.y, r.z, r.w).multiply(quat(n.quat))) }); } }
  /** Puxa um corpo solto em direção à mão. */
  pull(id: string, to: THREE.Vector3): boolean { const b = this.bodies.get(id); if (!b?.isDynamic()) return false; b.wakeUp(); b.setLinvel(xyz(to.clone().sub(b.translation() as THREE.Vector3).multiplyScalar(12).clampLength(0, 6)), true); return true; }
  rpm(id: string): number | null { const w = this.train.speed.get(id); return w === undefined ? null : (w * 60) / (Math.PI * 2); }
  /** Pino da manivela e base do pistão, para desenhar a biela. */
  rods(): { a: V3; b: V3 }[] { return this.cranks.map((c) => { const t = this.angle.get(c.rotor.id)! + c.phase, p = new THREE.Vector3(Math.cos(t) * c.r, Math.sin(t) * c.r, 0).applyQuaternion(quat(c.rotor.quat)).add(vec(c.rotor.pos)); return { a: v3(p), b: this.poses.get(c.piston.id)!.pos }; }); }
  dispose(): void { this.world.free(); this.bodies.clear(); }
}
