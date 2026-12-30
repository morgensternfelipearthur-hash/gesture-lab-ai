import type { Quat } from '../../utils/math';

export interface Body { id: number; pos: [number, number, number]; vel: [number, number, number]; quat: Quat; ang: [number, number, number]; radius: number; held: boolean }
export interface PhysicsSettings { enabled: boolean; /** 0..1 */ gravity: number; /** -1 repele, +1 atrai */ force: number; collisions: boolean }
export interface Bounds { x: number; y: number; z: number }

const MAX_SPEED = 4;

/** Integra uma rotação de velocidade angular w (rad/s) por dt, mantendo o quaternion unitário. */
export function integrateQuat(q: Quat, w: readonly number[], dt: number): void {
  const a = Math.hypot(w[0], w[1], w[2]) * dt;
  if (a < 1e-7) return;
  const s = Math.sin(a / 2) / (a / dt), x = w[0] * s, y = w[1] * s, z = w[2] * s, c = Math.cos(a / 2), [qx, qy, qz, qw] = q;
  q[0] = c * qx + x * qw + y * qz - z * qy; q[1] = c * qy - x * qz + y * qw + z * qx;
  q[2] = c * qz + x * qy - y * qx + z * qw; q[3] = c * qw - x * qx - y * qy - z * qz;
  const l = Math.hypot(...q) || 1; for (let i = 0; i < 4; i++) q[i] /= l;
}

/** Um passo de física: forças, colisões elásticas entre esferas, limites e amortecimento. */
export function stepBodies(bodies: readonly Body[], s: PhysicsSettings, b: Bounds, dt: number): void {
  if (!s.enabled) { for (const o of bodies) if (!o.held) { o.vel.fill(0); o.ang.fill(0); } return; }
  const drag = Math.exp(-0.9 * dt), spin = Math.exp(-0.45 * dt);
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const p = bodies[i], q = bodies[j], d = [q.pos[0] - p.pos[0], q.pos[1] - p.pos[1], q.pos[2] - p.pos[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1e-4, n = d.map((v) => v / l), mp = p.radius ** 3, mq = q.radius ** 3, wp = p.held ? 0 : 1 / mp, wq = q.held ? 0 : 1 / mq, w = wp + wq;
    if (!w) continue;
    if (s.force) {
      const f = (s.force * 0.12 * dt) / Math.max(l * l, 0.04);
      for (let k = 0; k < 3; k++) { if (!p.held) p.vel[k] += n[k] * f; if (!q.held) q.vel[k] -= n[k] * f; }
    }
    const pen = (p.radius + q.radius) * 0.92 - l;
    if (s.collisions && pen > 0) {
      const rel = n.reduce((a, v, k) => a + v * (q.vel[k] - p.vel[k]), 0), imp = rel < 0 ? (-1.7 * rel) / w : 0;
      for (let k = 0; k < 3; k++) {
        p.pos[k] -= n[k] * pen * (wp / w) * 0.6; q.pos[k] += n[k] * pen * (wq / w) * 0.6;
        p.vel[k] -= n[k] * imp * wp; q.vel[k] += n[k] * imp * wq;
      }
    }
  }
  const lim = [b.x, b.y, b.z];
  for (const o of bodies) {
    if (o.held) continue;
    o.vel[1] -= s.gravity * 2.2 * dt;
    const sp = Math.hypot(...o.vel), cap = sp > MAX_SPEED ? MAX_SPEED / sp : 1;
    for (let k = 0; k < 3; k++) {
      o.vel[k] *= drag * cap; o.ang[k] *= spin; o.pos[k] += o.vel[k] * dt;
      const m = Math.max(0.02, lim[k] - o.radius * (k === 2 ? 0 : 0.9));
      if (Math.abs(o.pos[k]) > m) {
        o.pos[k] = Math.sign(o.pos[k]) * m; if (o.vel[k] * o.pos[k] > 0) o.vel[k] *= Math.abs(o.vel[k]) < 0.08 ? 0 : -0.55;
      }
    }
    integrateQuat(o.quat, o.ang, dt);
  }
}
