import { describe, expect, it } from 'vitest';
import { HandTracker } from '../core/tracking/HandTracker';
import { OneEuroPoints } from '../core/tracking/OneEuroFilter';
import { syntheticHand } from '../demo/syntheticHand';
import type { RawHand, VisionFrame } from '../types';
import { ASPECT, rng } from './helpers';

const frame = (t: number, hands: RawHand[]): VisionFrame => ({ t, aspect: ASPECT, hands, face: null, faceRan: false, handMs: 0, faceMs: 0 });

describe('One Euro Filter', () => {
  it('reduz o tremor de uma mão parada em mais da metade', () => {
    const f = new OneEuroPoints(1), out = new Float32Array(3), r = rng(); let raw = 0, fil = 0;
    for (let i = 0; i < 300; i++) { const x = 0.5 + (r() - 0.5) * 0.01; f.filter([x, 0, 0], out, i * 33); if (i > 30) { raw += (x - 0.5) ** 2; fil += (out[0] - 0.5) ** 2; } }
    expect(Math.sqrt(fil / raw)).toBeLessThan(0.5);
  });
  it('acompanha movimento rápido com atraso menor que 25 ms', () => {
    const f = new OneEuroPoints(1), out = new Float32Array(3); let x = 0;
    for (let i = 0; i < 40; i++) { x = i * 0.0333 * 3; f.filter([x, 0, 0], out, i * 33.3); }
    expect((x - out[0]) / 3).toBeLessThan(0.025);
  });
});

describe('HandTracker', () => {
  const L = (x: number) => syntheticHand({ side: 'left', x, y: 0.5 }, ASPECT), R = (x: number) => syntheticHand({ side: 'right', x, y: 0.5 }, ASPECT);
  it('espelha as coordenadas da câmera', () => {
    const h = new HandTracker().update(frame(0, [R(1.4)])); expect(h[0].palm.x).toBeCloseTo(1.4, 2); expect(h[0].side).toBe('right');
  });
  it('mantém a identidade quando o modelo inverte a ordem e troca os rótulos por um quadro', () => {
    const t = new HandTracker(); for (let i = 0; i < 10; i++) t.update(frame(i * 33, [L(0.4), R(1.4)]));
    const a = L(0.4), b = R(1.4); a.side = 'right'; b.side = 'left';
    const h = t.update(frame(330, [b, a])); expect(h.find((x) => x.slot === 0)!.palm.x).toBeCloseTo(0.4, 1); expect(h.find((x) => x.slot === 0)!.side).toBe('left');
  });
  it('congela a mão em perda curta, e a volta não gera velocidade', () => {
    const t = new HandTracker(); for (let i = 0; i < 5; i++) t.update(frame(i * 33, [L(0.4)]));
    expect(t.update(frame(165, []))[0].state).toBe('held');
    const h = t.update(frame(264, [L(0.7)]))[0]; expect(h.fresh).toBe(true); expect(Math.max(...h.tipVel.map(Math.abs))).toBe(0);
  });
  it('remove a mão depois do tempo de tolerância', () => { const t = new HandTracker(); t.update(frame(0, [L(0.4)])); expect(t.update(frame(400, []))).toHaveLength(0); });
  it('descarta detecção duplicada da mesma mão', () => { const d = L(0.41); d.side = 'right'; expect(new HandTracker().update(frame(0, [L(0.4), d]))).toHaveLength(1); });
});
