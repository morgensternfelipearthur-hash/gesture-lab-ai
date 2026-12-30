import { describe, expect, it } from 'vitest';
import { meanLuma, thresholdsFromSamples } from '../core/calibration/environment';
import { StateLatch } from '../core/gestures/StateLatch';
import type { HandPose } from '../demo/syntheticHand';
import { bench } from './helpers';

const R = (o: Partial<HandPose> = {}): HandPose => ({ side: 'right', x: 1.3, y: 0.5, ...o }), L = (o: Partial<HandPose> = {}): HandPose => ({ side: 'left', x: 0.5, y: 0.5, ...o });

describe('StateLatch', () => {
  it('ignora picos mais curtos que o tempo mínimo', () => { const l = new StateLatch(30, 30); expect(l.update(true, false, 0)).toBe(0); expect(l.update(false, false, 10)).toBe(0); expect(l.update(true, false, 40)).toBe(0); expect(l.active).toBe(false); });
});
describe('GestureEngine', () => {
  it('dispara uma única pinça por gesto, sem repetir a cada quadro', () => {
    const b = bench(); b.run(0.4, () => [R()]); b.run(1, () => [R({ pinch: 1 })]); b.run(0.4, () => [R()]);
    expect(b.count('pinch:start')).toBe(1); expect(b.count('pinch:end')).toBe(1);
  });
  it('não oscila com ruído em torno do limiar (histerese)', () => {
    const b = bench(); b.run(0.3, () => [R({ pinch: 1 })]); for (let i = 0; i < 60; i++) b.step([R({ pinch: i % 2 ? 0.8 : 0.95 })]);
    expect(b.count('pinch:start')).toBe(1); expect(b.count('pinch:end')).toBe(0);
  });
  it('reconhece pinça em mãos de tamanhos muito diferentes', () => { for (const size of [0.1, 0.22, 0.4]) { const b = bench(); b.run(0.3, () => [R({ size })]); b.run(0.3, () => [R({ size, pinch: 1 })]); expect(b.count('pinch:start')).toBe(1); } });
  it('não confunde punho fechado com pinça', () => { const b = bench(); b.run(0.3, () => [R()]); b.run(0.8, (u) => [R({ curl: Math.min(1, u * 3) })]); expect(b.count('grab:start')).toBe(1); expect(b.gestures.gesture(1).pinch).toBe(false); expect(b.count('pinch:start')).toBe(b.count('pinch:end')); b.run(0.5, () => [R()]); expect(b.count('grab:end')).toBe(1); });
  it('publica pinça dupla, expansão e contração', () => {
    const b = bench(); b.run(0.3, () => [L(), R()]); b.run(0.4, () => [L({ pinch: 1 }), R({ pinch: 1 })]);
    b.run(0.6, (u) => [L({ pinch: 1, x: 0.5 - 0.2 * u }), R({ pinch: 1, x: 1.3 + 0.2 * u })]); expect(b.count('expand')).toBeGreaterThan(0);
    b.run(0.6, (u) => [L({ pinch: 1, x: 0.3 + 0.4 * u }), R({ pinch: 1, x: 1.5 - 0.4 * u })]); expect(b.count('contract')).toBeGreaterThan(0);
    expect(b.count('dual:start')).toBe(1); b.run(0.3, () => [L({ x: 0.7 }), R({ x: 1.1 })]); expect(b.count('dual:end')).toBe(1);
  });
  it('detecta apontar, rotação, arrastar e deslize', () => {
    const b = bench(); b.run(0.5, () => [R({ point: 1 })]); expect(b.count('point:start')).toBe(1);
    b.run(0.5, () => [R({ point: 0 })]); b.run(0.6, (u) => [R({ roll: u * 1.2 })]); expect(b.count('rotate')).toBeGreaterThanOrEqual(2);
    const c = bench(); c.run(0.4, () => [R({ x: 0.5 })]); c.run(0.3, (u) => [R({ x: 0.5 + u * 0.7 })]); c.run(0.4, () => [R({ x: 1.2 })]); expect(c.count('swipe')).toBe(1);
    const d = bench(); d.run(0.3, () => [R({ pinch: 1 })]); d.run(0.4, (u) => [R({ pinch: 1, x: 1.3 - 0.3 * u })]); expect(d.count('drag:start')).toBe(1);
  });
  it('perda curta não solta a pinça; perda longa termina como cancelada', () => {
    const b = bench(); b.run(0.4, () => [R({ pinch: 1 })]); b.run(0.15, () => []); expect(b.count('pinch:end')).toBe(0); b.run(0.2, () => [R({ pinch: 1 })]); expect(b.count('pinch:start')).toBe(1);
    b.run(0.6, () => []); const e = b.events.find((x) => x.type === 'pinch:end')!; expect((e.p as { cancelled: boolean }).cancelled).toBe(true);
  });
  it('funciona com inferência lenta (12 Hz)', () => { const b = bench(12); b.run(0.5, () => [R()]); b.run(0.5, () => [R({ pinch: 1 })]); b.run(0.5, () => [R()]); expect(b.count('pinch:start')).toBe(1); expect(b.count('pinch:end')).toBe(1); });
});
describe('Calibração', () => {
  it('gera limiares entre fechado e aberto, com histerese', () => { const t = thresholdsFromSamples(Array(9).fill(1.1), Array(9).fill(0.2))!; expect(t.pinchOn).toBeGreaterThan(0.2); expect(t.pinchOff).toBeGreaterThan(t.pinchOn + 0.09); expect(t.pinchOff).toBeLessThan(1.1); });
  it('recusa amostras que não se distinguem', () => expect(thresholdsFromSamples(Array(9).fill(0.3), Array(9).fill(0.25))).toBeNull());
  it('mede luminância', () => expect(meanLuma(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))).toBeCloseTo(127.5, 0));
});
