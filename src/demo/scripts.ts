import type { ExperienceId, RawHand, VisionFrame } from '../types';
import { syntheticFace } from './syntheticFace';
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
function anatomy(t: number): HandPose[] {
  const drag = track(t, [6.2, 0], [6.5, 1], [8.4, 1], [8.6, 0]);
  return [
    { side: 'left', x: 0.36, y: 0.5 + 0.03 * Math.sin(t * 1.3), size: 0.24, roll: 0.12 + 0.2 * Math.sin(t * 0.9), curl: 0.32 + 0.32 * Math.sin(t * 1.1 - 1) },
    t < 5.8 ? { side: 'right', x: 1.42, y: 0.5, size: 0.24, roll: -0.12 - 0.16 * Math.sin(t * 0.8) } : { side: 'right', anchor: 'pinch', x: track(t, [6.5, 0.74], [8.3, 1.46]), y: track(t, [6.5, 0.16], [8.3, 0.52]), size: 0.22, pinch: drag, roll: -0.3 },
  ];
}
const LENGTH: Record<ExperienceId, number> = { 'air-strings': 17, 'holographic-objects': 11, 'biometric-vision': 13 };

/** Gera quadros no mesmo formato do motor de visão. `loop` muda a cada repetição. */
export function demoFrame(id: ExperienceId, seconds: number, now: number): VisionFrame & { loop: number } {
  const len = LENGTH[id], loop = Math.floor(seconds / len), t = seconds - loop * len;
  const poses = id === 'air-strings' ? strings(t) : id === 'holographic-objects' ? objects(t) : anatomy(t);
  const hands: RawHand[] = poses.map((p) => syntheticHand(p, DEMO_ASPECT));
  const bio = id === 'biometric-vision';
  const face = bio ? syntheticFace({ x: CX, y: 0.47, size: 0.33, yaw: 0.5 * Math.sin(t * 0.7), pitch: 0.12 * Math.sin(t * 0.5), mouth: Math.max(0, Math.sin(t * 1.5 - 1)) * 0.8 }, DEMO_ASPECT) : null;
  return { t: now, aspect: DEMO_ASPECT, hands, face, faceRan: bio, handMs: 0, faceMs: 0, loop };
}
