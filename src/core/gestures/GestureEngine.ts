import type { HandGesture, TrackedHand } from '../../types';
import { clamp, invLerp, wrapAngle } from '../../utils/math';
import type { HandEvent, LabBus } from '../events/labEvents';
import { StateLatch } from './StateLatch';
import { fingerExtension, fingerSpread, palmQuat, palmRoll, pinchRatio } from './handPose';

export interface GestureThresholds { pinchOn: number; pinchOff: number }
export const DEFAULT_THRESHOLDS: GestureThresholds = { pinchOn: 0.32, pinchOff: 0.46 };

class HandState {
  present = false;
  pinch = new StateLatch(24, 45);
  fist = new StateLatch(70, 80);
  open = new StateLatch(120, 80);
  point = new StateLatch(120, 80);
  dragging = false;
  startX = 0; startY = 0;
  rollRef = 0;
  swipe: { x: number; t: number }[] = [];
  swipeLock = 0;
  gesture: HandGesture = {
    pinch: false, pinchRatio: 1, pinchStrength: 0, pinchPoint: { x: 0, y: 0 }, fist: false, open: false, point: false,
    extension: new Float32Array(5), spread: 0, quat: [0, 0, 0, 1], roll: 0,
  };
}

/** Interpreta mãos rastreadas e publica transições de gesto no barramento. Não conhece as experiências. */
export class GestureEngine {
  private states: [HandState, HandState] = [new HandState(), new HandState()];
  private dual = { active: false, ref: 0, a: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
  thresholds = { ...DEFAULT_THRESHOLDS };
  /** 0..1; 0,5 é neutro. Valores maiores aceitam pinças menos fechadas. */
  sensitivity = 0.5;

  constructor(private bus: LabBus) {}

  gesture(slot: number): HandGesture { return this.states[slot].gesture; }
  isPresent(slot: number): boolean { return this.states[slot].present; }

  update(hands: readonly TrackedHand[], t: number): void {
    for (const s of [0, 1] as const) {
      const h = hands.find((x) => x.slot === s);
      const st = this.states[s];
      if (!h) { if (st.present) this.lose(st, s, t); continue; }
      if (!st.present) { st.present = true; st.rollRef = palmRoll(h.pts); this.bus.emit('hand:found', this.ev(h, h.palm.x, h.palm.y)); }
      // Mão em memória curta: mantém o último estado, sem gerar transições.
      if (h.state === 'tracked') this.updateHand(st, h, t);
    }
    this.updateDual();
  }

  reset(): void { this.states = [new HandState(), new HandState()]; this.dual.active = false; }

  private ev(h: TrackedHand, x: number, y: number): HandEvent { return { slot: h.slot, side: h.side, x, y }; }

  private updateHand(st: HandState, h: TrackedHand, t: number): void {
    const g = st.gesture, p = h.pts;
    fingerExtension(p, g.extension);
    const e = g.extension;
    const k = 0.7 + 0.6 * this.sensitivity;
    const on = this.thresholds.pinchOn * k, off = this.thresholds.pinchOff * k;
    g.pinchRatio = pinchRatio(h);
    g.pinchStrength = 1 - invLerp(on * 0.8, off * 1.6, g.pinchRatio);
    g.quat = palmQuat(p); g.roll = palmRoll(p); g.spread = fingerSpread(p);
    const px = (p[12] + p[24]) / 2, py = (p[13] + p[25]) / 2;
    g.pinchPoint.x = px; g.pinchPoint.y = py;

    const curled = (e[1] < 0.28 ? 1 : 0) + (e[2] < 0.3 ? 1 : 0) + (e[3] < 0.3 ? 1 : 0) + (e[4] < 0.35 ? 1 : 0);
    const isFist = curled === 4;
    const isOpen = e[1] > 0.7 && e[2] > 0.7 && e[3] > 0.7 && e[4] > 0.6 && g.pinchRatio > off;
    const isPoint = e[1] > 0.7 && e[2] < 0.45 && e[3] < 0.45 && e[4] < 0.5;
    const conf = h.score > 0.5;

    // Punho fechado também aproxima polegar e indicador: não conta como pinça.
    // Se a mão continua fechando depois de uma pinça, o punho assume e a pinça é cancelada.
    const wasPinch = st.pinch.active;
    const pinch = st.pinch.update(conf && g.pinchRatio < on && curled < 4 && !st.fist.active, g.pinchRatio > off, t);
    const fist = st.fist.update(conf && isFist, curled <= 2, t);
    const overridden = fist === 1 && wasPinch;
    if (overridden) st.pinch.reset();
    const open = st.open.update(conf && isOpen, !isOpen, t);
    const point = st.point.update(conf && isPoint, !isPoint, t);
    g.pinch = st.pinch.active; g.fist = st.fist.active; g.open = st.open.active; g.point = st.point.active;

    if (pinch === 1) { st.startX = px; st.startY = py; st.dragging = false; this.bus.emit('pinch:start', this.ev(h, px, py)); }
    else if (overridden || pinch === -1) this.bus.emit('pinch:end', { ...this.ev(h, px, py), cancelled: overridden });
    else if (g.pinch) {
      this.bus.emit('pinch:move', this.ev(h, px, py));
      if (!st.dragging && Math.hypot(px - st.startX, py - st.startY) > 0.05) { st.dragging = true; this.bus.emit('drag:start', this.ev(h, px, py)); }
    }
    if (fist === 1) this.bus.emit('grab:start', this.ev(h, h.palm.x, h.palm.y));
    if (fist === -1) this.bus.emit('grab:end', { ...this.ev(h, h.palm.x, h.palm.y), cancelled: false });
    if (open === 1) this.bus.emit('open:start', this.ev(h, h.palm.x, h.palm.y));
    if (point) this.bus.emit(point === 1 ? 'point:start' : 'point:end', this.ev(h, px, py));

    const dr = wrapAngle(g.roll - st.rollRef);
    if (Math.abs(dr) > Math.PI / 6) { st.rollRef = g.roll; this.bus.emit('rotate', { ...this.ev(h, h.palm.x, h.palm.y), delta: dr }); }
    this.detectSwipe(st, h, t, isOpen);
  }

  /** Deslizamento: palma aberta percorre mais que 1,6 palma na horizontal em até 320 ms. */
  private detectSwipe(st: HandState, h: TrackedHand, t: number, isOpen: boolean): void {
    if (!isOpen || h.fresh) { st.swipe.length = 0; return; }
    st.swipe.push({ x: h.palm.x, t });
    while (st.swipe.length && t - st.swipe[0].t > 320) st.swipe.shift();
    if (t < st.swipeLock || st.swipe.length < 3) return;
    const dx = h.palm.x - st.swipe[0].x, dt = (t - st.swipe[0].t) / 1000;
    if (Math.abs(dx) > 1.6 * h.scale && Math.abs(h.palmVel.x) > Math.abs(h.palmVel.y) * 1.5 && dt > 0.05) {
      st.swipeLock = t + 700; st.swipe.length = 0;
      this.bus.emit('swipe', { ...this.ev(h, h.palm.x, h.palm.y), direction: dx > 0 ? 'right' : 'left', speed: Math.abs(dx) / dt });
    }
  }

  private lose(st: HandState, slot: 0 | 1, _t: number): void {
    const g = st.gesture, base: HandEvent = { slot, side: slot ? 'right' : 'left', x: g.pinchPoint.x, y: g.pinchPoint.y };
    if (st.pinch.active) this.bus.emit('pinch:end', { ...base, cancelled: true });
    if (st.fist.active) this.bus.emit('grab:end', { ...base, cancelled: true });
    for (const l of [st.pinch, st.fist, st.open, st.point]) l.reset();
    g.pinch = g.fist = g.open = g.point = false; g.pinchStrength = 0; g.pinchRatio = 1;
    st.present = false; st.swipe.length = 0;
    this.bus.emit('hand:lost', base);
  }

  private updateDual(): void {
    const [A, B] = this.states, d = this.dual;
    const both = A.present && B.present && A.gesture.pinch && B.gesture.pinch;
    if (!both) {
      if (d.active) { d.active = false; this.bus.emit('dual:end', { ...this.dualEvent(), cancelled: !A.present || !B.present }); }
      return;
    }
    d.a.x = A.gesture.pinchPoint.x; d.a.y = A.gesture.pinchPoint.y;
    d.b.x = B.gesture.pinchPoint.x; d.b.y = B.gesture.pinchPoint.y;
    const ev = this.dualEvent();
    if (!d.active) { d.active = true; d.ref = Math.max(ev.distance, 0.05); this.bus.emit('dual:start', ev); return; }
    this.bus.emit('dual:move', ev);
    const ratio = ev.distance / d.ref;
    if (ratio > 1.25) { d.ref = ev.distance; this.bus.emit('expand', { ...ev, ratio }); }
    else if (ratio < 0.8) { d.ref = Math.max(ev.distance, 0.05); this.bus.emit('contract', { ...ev, ratio }); }
  }
  private dualEvent() {
    const { a, b } = this.dual;
    return { a: { ...a }, b: { ...b }, distance: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }
}

/** Nome do gesto atual para a interface. */
export function gestureLabel(g: HandGesture): string {
  if (g.pinch) return 'Pinça';
  if (g.fist) return 'Mão fechada';
  if (g.point) return 'Apontando';
  if (g.open) return 'Mão aberta';
  return 'Livre';
}
export const pinchPercent = (g: HandGesture) => Math.round(clamp(g.pinchStrength) * 100);
