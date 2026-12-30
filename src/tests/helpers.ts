import { createLabBus, type LabEvents } from '../core/events/labEvents';
import { GestureEngine } from '../core/gestures/GestureEngine';
import { HandTracker } from '../core/tracking/HandTracker';
import { syntheticHand, type HandPose } from '../demo/syntheticHand';

export const ASPECT = 16 / 9;
/** Bancada: alimenta rastreador e motor de gestos com poses sintéticas a uma taxa fixa. */
export function bench(hz = 30) {
  const bus = createLabBus(), gestures = new GestureEngine(bus), tracker = new HandTracker(), events: { type: keyof LabEvents; p: never }[] = [];
  bus.onAny((type, p) => events.push({ type, p: p as never }));
  let t = 1000;
  const step = (poses: HandPose[]) => { t += 1000 / hz; const hands = tracker.update({ t, aspect: ASPECT, hands: poses.map((p) => syntheticHand(p, ASPECT)), face: null, faceRan: false, handMs: 0, faceMs: 0 }); gestures.update(hands, t); return hands; };
  const run = (seconds: number, f: (u: number) => HandPose[]) => { const n = Math.round(seconds * hz); let h = step(f(0)); for (let i = 1; i <= n; i++) h = step(f(i / n)); return h; };
  return { bus, gestures, tracker, events, step, run, count: (k: keyof LabEvents) => events.filter((e) => e.type === k).length, now: () => t };
}
export const rng = (s = 1) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
