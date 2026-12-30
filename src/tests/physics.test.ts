import { describe, expect, it } from 'vitest';
import { CrossingGate, speedToVelocity, sweepCrossing } from '../experiences/air-strings/crossing';
import { integrateQuat, stepBodies, type Body } from '../graphics/physics/bodies';
import { StringWave } from '../graphics/physics/StringWave';
import type { Quat } from '../utils/math';

describe('Cruzamento contínuo', () => {
  const H = [0.2, 0.5, 1.2, 0.5] as const;
  it('pega um dedo que salta de um lado ao outro em um só quadro', () => { const c = sweepCrossing(0.7, 0.05, 0.7, 0.95, ...H, 0.033)!; expect(c.u).toBeCloseTo(0.5); expect(c.t).toBeCloseTo(0.5); expect(c.normalSpeed).toBeCloseTo(27.27, 1); expect(c.angle).toBeCloseTo(90); });
  it('ignora trajetórias fora das extremidades ou que não cruzam', () => { expect(sweepCrossing(0.1, 0.4, 0.1, 0.6, ...H, 0.03)).toBeNull(); expect(sweepCrossing(0.7, 0.3, 0.7, 0.45, ...H, 0.03)).toBeNull(); });
  it('distingue os sentidos e mede o ângulo', () => { const a = sweepCrossing(0.6, 0.4, 0.8, 0.6, ...H, 0.03)!, b = sweepCrossing(0.8, 0.6, 0.6, 0.4, ...H, 0.03)!; expect(a.side).toBe(-b.side); expect(a.angle).toBeCloseTo(45); });
  it('dedo mais rápido gera intensidade maior', () => { expect(speedToVelocity(4)).toBeGreaterThan(speedToVelocity(1.5)); expect(speedToVelocity(99)).toBe(1); });
  it('só rearma depois de o dedo se afastar', () => { const g = new CrossingGate(); g.fired(1, 0); g.observe(1, 0.005, 200); expect(g.canFire(1)).toBe(false); g.observe(1, 0.05, 210); expect(g.canFire(1)).toBe(true); });
});
describe('Equação de onda', () => {
  it('é estável, vibra e volta ao repouso', () => { const w = new StringWave(); w.pluck(0.3, 0.05); let max = 0, flips = 0, last = 1; for (let i = 0; i < 60 * 6; i++) { w.step(1 / 60); const m = w.u[20]; max = Math.max(max, Math.abs(m)); if (m && Math.sign(m) !== last) { flips++; last = Math.sign(m); } } expect(max).toBeLessThan(0.06); expect(flips).toBeGreaterThan(8); expect(w.energy).toBeLessThan(0.002); expect(w.u[0]).toBe(0); });
  it('a energia se propaga a partir do ponto de toque', () => { const w = new StringWave(); w.pluck(0.1, 0.05); const a = Math.abs(w.u[36]); let peak = 0; for (let i = 0; i < 12; i++) { w.step(1 / 120); peak = Math.max(peak, Math.abs(w.u[36])); } expect(peak).toBeGreaterThan(a * 1.5); });
  it('sobrevive a toques repetidos e quadros longos', () => { const w = new StringWave(); for (let i = 0; i < 200; i++) { w.pluck(Math.random(), 0.06 * (i % 2 ? 1 : -1)); w.step(0.1); } expect(w.u.every((x) => Math.abs(x) < 0.5)).toBe(true); });
});
describe('Corpos', () => {
  const B = (x: number, o: Partial<Body> = {}): Body => ({ id: x, pos: [x, 0, 0], vel: [0, 0, 0], quat: [0, 0, 0, 1], ang: [0, 0, 0], radius: 0.15, held: false, ...o }), box = { x: 1, y: 0.5, z: 0.8 }, set = { enabled: true, gravity: 0, force: 0, collisions: true };
  const sim = (b: Body[], s: object, sec = 1) => { for (let i = 0; i < sec * 90; i++) stepBodies(b, { ...set, ...s }, box, 1 / 90); };
  it('objetos que colidem se separam', () => { const a = B(-0.2, { vel: [1, 0, 0] }), b = B(0.2, { vel: [-1, 0, 0] }); sim([a, b], {}, 0.5); expect(b.pos[0] - a.pos[0]).toBeGreaterThan(0.27); });
  it('atração aproxima e repulsão afasta', () => { const a = [B(-0.4), B(0.4)], r = [B(-0.3), B(0.3)]; sim(a, { force: 1, collisions: false }, 0.8); sim(r, { force: -1 }, 0.8); expect(a[1].pos[0] - a[0].pos[0]).toBeLessThan(0.8); expect(r[1].pos[0] - r[0].pos[0]).toBeGreaterThan(0.6); });
  it('gravidade derruba e os limites seguram', () => { const a = B(0); sim([a], { gravity: 1 }, 5); expect(a.pos[1]).toBeCloseTo(-0.365, 2); });
  it('objeto preso não é movido e física desligada para tudo', () => { const a = B(0, { held: true }), b = B(0.5, { vel: [1, 0, 0] }); sim([a], { gravity: 1 }); expect(a.pos[1]).toBe(0); stepBodies([b], { ...set, enabled: false }, box, 0.1); expect(b.vel[0]).toBe(0); });
  it('quaternion integra 90° e continua unitário', () => { const q: Quat = [0, 0, 0, 1]; for (let i = 0; i < 100; i++) integrateQuat(q, [0, 0, Math.PI / 2], 0.01); expect(q[2]).toBeCloseTo(Math.SQRT1_2, 3); expect(Math.hypot(...q)).toBeCloseTo(1, 6); });
});
