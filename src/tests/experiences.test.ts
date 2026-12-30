import { describe, expect, it } from 'vitest';
import { AirStrings } from '../experiences/air-strings/AirStrings';
import { expression, headFrame } from '../experiences/biometric-vision/headFrame';
import type { LabContext } from '../experiences/Experience';
import { QUALITY } from '../core/performance/PerfMonitor';
import { toScene } from '../core/tracking/HandTracker';
import { syntheticFace } from '../demo/syntheticFace';
import type { HandPose } from '../demo/syntheticHand';
import { ASPECT, bench } from './helpers';

function lab(hz = 30) {
  const b = bench(hz), notes: { freq: number; velocity: number }[] = [];
  const ctx = { bus: b.bus, gestures: b.gestures, audio: { pluck: (freq: number, velocity: number) => notes.push({ freq, velocity }), silence() {} }, view: { width: 1600, height: 900, dpr: 1, aspect: ASPECT, unit: 900, ox: 0, oy: 0 }, quality: () => QUALITY.low, changed() {} } as unknown as LabContext;
  const x = new AirStrings(ctx, { steps: [0, 2, 3, 7, 8], root: 0, octave: 2 }, false);
  const go = (sec: number, f: (u: number) => HandPose[]) => { const n = Math.max(1, Math.round(sec * hz)); for (let i = 0; i <= n; i++) { const h = b.step(f(i / n)); x.onTracking({ hands: h, isNew: true, face: null, now: b.now(), dt: 0 }); } };
  const make = (xa: number, xb: number, y: number) => {
    const p = (u: number, pinch: number): HandPose[] => [{ side: 'left', anchor: 'pinch', x: 0.8 + (xa - 0.8) * u, y, pinch, size: 0.22 }, { side: 'right', anchor: 'pinch', x: 0.98 + (xb - 0.98) * u, y, pinch, size: 0.22 }];
    go(0.3, () => p(0, 0)); go(0.3, () => p(0, 1)); go(0.7, (u) => p(u, 1)); go(0.2, () => p(1, 1)); go(0.3, () => p(1, 0)); go(0.6, () => []); notes.length = 0;
  };
  return { ...b, x, go, make, notes };
}
const finger = (x: number, y: number): HandPose[] => [{ side: 'right', anchor: 'index', x, y, point: 1, size: 0.22 }];

describe('Air Strings, do gesto ao som', () => {
  it('cria uma corda com duas pinças e ela permanece depois que as mãos saem', () => { const l = lab(); l.make(0.4, 1.4, 0.4); expect(l.x.strings).toHaveLength(1); const s = l.x.strings[0]; expect(Math.abs(s.b.x - s.a.x)).toBeCloseTo(1, 1); expect(l.count('string:created')).toBe(1); });
  it('um cruzamento toca exatamente uma nota', () => { const l = lab(); l.make(0.4, 1.4, 0.4); l.go(0.4, () => finger(0.9, 0.2)); l.go(0.2, (u) => finger(0.9, 0.2 + 0.4 * u)); l.go(0.4, () => finger(0.9, 0.6)); expect(l.notes).toHaveLength(1); });
  it('movimento mais rápido toca mais forte', () => { const hit = (sec: number) => { const l = lab(60); l.make(0.4, 1.4, 0.4); l.go(0.4, () => finger(0.9, 0.2)); l.go(sec, (u) => finger(0.9, 0.2 + 0.4 * u)); l.go(0.2, () => finger(0.9, 0.6)); return l.notes[0].velocity; }; expect(hit(0.12)).toBeGreaterThan(hit(0.6) + 0.15); });
  it('cordas de comprimentos diferentes tocam frequências diferentes, longa = grave', () => { const l = lab(); l.make(0.35, 1.45, 0.3); l.make(0.75, 1.05, 0.6); expect(l.x.strings).toHaveLength(2); l.go(0.4, () => finger(0.9, 0.15)); l.go(0.25, (u) => finger(0.9, 0.15 + 0.6 * u)); l.go(0.2, () => finger(0.9, 0.75)); expect(l.notes).toHaveLength(2); expect(l.notes[1].freq).toBeGreaterThan(l.notes[0].freq * 1.5); });
  it('dedo parado sobre a corda, com tremor, não toca', () => { const l = lab(); l.make(0.4, 1.4, 0.4); l.go(1, () => finger(0.9, 0.3)); l.go(1, (u) => finger(0.9, 0.3 + 0.1 * u)); l.notes.length = 0; l.go(2, (u) => finger(0.9, 0.4 + 0.003 * Math.sin(u * 90))); expect(l.notes).toHaveLength(0); });
  it('perder a mão e reencontrá-la do outro lado da corda não toca', () => { const l = lab(); l.make(0.4, 1.4, 0.4); l.go(0.4, () => finger(0.9, 0.2)); l.go(0.15, () => []); l.go(0.3, () => finger(0.9, 0.6)); expect(l.notes).toHaveLength(0); });
  it('arrastar a ponta muda a nota; soltar na lixeira exclui; perder a mão não exclui', () => {
    const l = lab(); l.make(0.4, 1.4, 0.4); const s = l.x.strings[0], before = s.index, P = (x: number, y: number, pinch: number): HandPose[] => [{ side: 'right', anchor: 'pinch', x, y, pinch, size: 0.22 }], e = s.a.x > s.b.x ? s.a : s.b, ex = e.x, ey = e.y;
    l.go(0.3, () => P(ex, ey, 0)); l.go(0.4, () => P(ex, ey, 1)); l.go(0.6, (u) => P(ex - 0.6 * u, ey, 1)); l.go(0.3, () => P(ex - 0.6, ey, 0)); expect(s.index).toBeGreaterThan(before + 3);
    const mx = (s.a.x + s.b.x) / 2, grab = () => { l.go(0.3, () => P(mx, ey, 0)); l.go(0.4, () => P(mx, ey, 1)); l.go(0.7, (u) => P(mx + (ASPECT / 2 - mx) * u, ey + (0.95 - ey) * u, 1)); };
    grab(); l.go(0.6, () => []); expect(l.x.strings).toHaveLength(1); s.a.y = s.b.y = ey; const dx = mx - (s.a.x + s.b.x) / 2; s.a.x += dx; s.b.x += dx;
    grab(); l.go(0.3, () => P(ASPECT / 2, 0.95, 0)); expect(l.x.strings).toHaveLength(0);
  });
});
describe('Referencial da cabeça', () => {
  const at = (o: object) => { const f = syntheticFace({ x: 0.9, y: 0.5, size: 0.3, yaw: 0, pitch: 0, mouth: 0, ...o }, ASPECT), s = new Float32Array(f.length); toScene(f, ASPECT, s); const h = headFrame(s); return { h, e: expression(s, h) }; };
  it('de frente fica perto de zero e gira com a cabeça', () => { const a = at({}).h; expect(Math.abs(a.yaw)).toBeLessThan(2); expect(Math.abs(a.pitch)).toBeLessThan(4); expect(Math.abs(Math.abs(at({ yaw: 0.5 }).h.yaw) - 28.6)).toBeLessThan(3); });
  it('mede a abertura da boca', () => expect(at({ mouth: 1 }).e.mouthOpen).toBeGreaterThan(at({}).e.mouthOpen + 0.4));
});
