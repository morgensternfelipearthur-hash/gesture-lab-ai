import type { ExperienceId, RawHand, VisionFrame } from '../types';
import { syntheticHand, type HandPose } from './syntheticHand';

type Key = readonly [number, number];
/** Interpola quadros-chave [tempo, valor] com aceleração suave. */
function track(t: number, ...k: Key[]): number {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) { const u = (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]); return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * u * u * (3 - 2 * u); }
  return k[k.length - 1][1];
}
export const DEMO_ASPECT = 16 / 9;
const CX = DEMO_ASPECT / 2;

function strings(t: number): HandPose[] {
  // Três cordas: [início, xEsq, yEsq, xDir, yDir]
  const S = [[0.6, 0.4, 0.33, 1.36, 0.27], [3.2, 0.52, 0.47, 1.24, 0.42], [5.8, 0.66, 0.6, 1.1, 0.56]] as const;
  const pull = S.find(([s]) => t >= s - 0.6 && t < s + 2);
  if (t < 8.2 && pull) {
    const [s, xa, ya, xb, yb] = pull, p = track(t, [s - 0.25, 0], [s, 1], [s + 1.55, 1], [s + 1.75, 0]), out = track(t, [s + 0.1, 0], [s + 1.3, 1]), my = (ya + yb) / 2;
    const h = (side: 'left' | 'right', x: number, y: number): HandPose => ({ side, anchor: 'pinch', x: CX + (side === 'left' ? -0.05 : 0.05) * (1 - out) + (x - CX) * out, y: my + (y - my) * out, pinch: p, size: 0.23, roll: side === 'left' ? 0.35 : -0.35 });
    return [h('left', xa, ya), h('right', xb, yb)];
  }
  // Dedilhado: o indicador cruza as cordas em arcos, cada vez em outra posição e velocidade.
  const k = t - 8, phase = k * (k < 4 ? 3.2 : 5), y = 0.44 - 0.24 * Math.cos(phase);
  return [{ side: 'right', anchor: 'index', x: CX + 0.13 * Math.sin(k * 0.9), y, size: 0.22, roll: -0.25, point: 0.9 }, { side: 'left', x: 0.32, y: 0.78, size: 0.22, roll: 0.2, curl: 0.15 }];
}
function objects(t: number): HandPose[] {
  const tilt = track(t, [2.4, 0], [3.6, 0.7], [5, -0.5], [6, 0]), gap = track(t, [0.8, 0.07], [2.4, 0.4], [4.2, 0.24], [6, 0.34]);
  const pinch = track(t, [0.45, 0], [0.75, 1], [6.2, 1], [6.4, 0]), cx = CX + track(t, [2, 0], [3.5, -0.14], [6, 0.1]);
  if (t < 6.7) return [{ side: 'left', anchor: 'pinch', x: cx - gap * Math.cos(tilt), y: 0.44 - gap * Math.sin(tilt), pinch, size: 0.23, roll: 0.35 }, { side: 'right', anchor: 'pinch', x: cx + gap * Math.cos(tilt), y: 0.44 + gap * Math.sin(tilt), pinch, size: 0.23, roll: -0.35 }];
  const g = track(t, [7.2, 0], [7.5, 1], [9.2, 1], [9.35, 0]);
  return [{ side: 'right', anchor: 'pinch', x: track(t, [7.5, CX + 0.12], [8.4, CX - 0.28], [9.4, CX + 0.36]), y: track(t, [7.5, 0.46], [8.4, 0.36], [9.4, 0.5]), pinch: g, roll: track(t, [7.6, -0.5], [8.6, 0.5], [9.4, -0.6]), size: 0.24 }];
}
/** Quatro atos, um por ferramenta: construir, esculpir, partículas e mecanismos. */
function genesis(t: number, act: number): HandPose[] {
  const L = (o: Partial<HandPose>): HandPose => ({ side: 'left', x: 0.34, y: 0.7, size: 0.22, roll: 0.25, ...o }), R = (o: Partial<HandPose>): HandPose => ({ side: 'right', x: DEMO_ASPECT - 0.34, y: 0.7, size: 0.22, roll: -0.25, ...o });
  if (act === 0) {
    const p = track(t, [0.6, 0], [0.9, 1], [4.2, 1], [4.4, 0]), g = track(t, [0.9, 0.06], [2.4, 0.3], [3.4, 0.2], [4.2, 0.24]), a = track(t, [2.2, 0], [3.4, 0.5], [4.2, 0]);
    if (t < 5) return [L({ anchor: 'pinch', x: CX - g * Math.cos(a), y: 0.36 - g * Math.sin(a), pinch: p }), R({ anchor: 'pinch', x: CX + g * Math.cos(a), y: 0.36 + g * Math.sin(a), pinch: p })];
    return [R({ anchor: 'pinch', x: track(t, [5.8, CX], [8, CX + 0.12], [10, CX + 0.02]), y: track(t, [5.8, 0.36], [8, 0.3], [10, 0.46]), pinch: track(t, [5.6, 0], [5.9, 1], [10.3, 1], [10.6, 0]) })];
  }
  if (act === 1) {
    const k = (t % 3) / 3, side = Math.floor(t / 3) % 2 ? 1 : -1;
    return [R({ anchor: 'pinch', x: CX + side * track(k, [0.25, 0.13], [0.75, 0.3]), y: 0.42 - 0.1 * side, pinch: track(k, [0.12, 0], [0.22, 1], [0.8, 1], [0.9, 0]) })];
  }
  if (act === 2) {
    const s = 0.5 + 0.5 * Math.sin(t * 0.8 - 1.4), fist = track(t, [7, 0], [7.6, 1], [9, 1], [9.4, 0]);
    return [L({ x: CX - 0.26 - 0.2 * s, y: 0.5, curl: fist, roll: 0.3 * Math.sin(t) }), R({ x: CX + 0.26 + 0.2 * s, y: 0.5, curl: fist, roll: -0.3 * Math.sin(t) })];
  }
  return [L({ y: 0.8, curl: 0.2 + 0.1 * Math.sin(t) }), R({ y: 0.8, curl: 0.2 + 0.1 * Math.cos(t) })];
}
const LENGTH: Record<ExperienceId, number> = { 'air-strings': 17, 'holographic-objects': 11, genesis: 12 };

/** Gera quadros no mesmo formato do motor de visão. `loop` muda a cada repetição. */
export function demoFrame(id: ExperienceId, seconds: number, now: number): VisionFrame & { loop: number } {
  const len = LENGTH[id], loop = Math.floor(seconds / len), t = seconds - loop * len;
  const poses = id === 'air-strings' ? strings(t) : id === 'holographic-objects' ? objects(t) : genesis(t, loop % 4);
  const hands: RawHand[] = poses.map((p) => syntheticHand(p, DEMO_ASPECT));
  return { t: now, aspect: DEMO_ASPECT, hands, handMs: 0, loop };
}
