import { FACE_LEFT_BROW, FACE_LEFT_EYE, FACE_LIPS, FACE_OVAL, FACE_RIGHT_BROW, FACE_RIGHT_EYE, FACE_TESSELATION } from '../../core/vision/faceTopology';
import type { HandEvent } from '../../core/events/labEvents';
import { jointAngle } from '../../core/gestures/handPose';
import { FINGER_NAMES, FINGERS, HAND_BONES } from '../../core/tracking/handTopology';
import type { TrackedHand } from '../../types';
import type { Experience, FrameInput, LabContext, Viewport } from '../Experience';
import { drawTrash, inTrash } from '../trash';
import { drawHandBones, INK } from './boneArt';
import { expression, headFrame, type Expression, type HeadFrame } from './headFrame';
import { drawSkull } from './skullArt';

export interface BioLayers { bones: boolean; mesh: boolean; points: boolean; angles: boolean; boxes: boolean; scan: boolean }
export const DEFAULT_LAYERS: BioLayers = { bones: true, mesh: true, points: true, angles: false, boxes: true, scan: true };
interface Win { id: number; x0: number; y0: number; x1: number; y1: number }
type Drag = { kind: 'size'; win: Win; fx: number; fy: number; fresh: boolean; hot: boolean } | { kind: 'move'; win: Win; x: number; y: number; hot: boolean };

const MAX_WINDOWS = 6, MIN_SIDE = 0.1;
const FACE_MARKS = [10, 152, 234, 454, 33, 263, 133, 362, 1, 61, 291, 105, 334];
const CYAN = 'rgba(120,230,255,';

export class BiometricVision implements Experience {
  readonly id = 'biometric-vision' as const;
  readonly wantsFace = true;
  layers = { ...DEFAULT_LAYERS };
  windows: Win[] = [];
  /** Últimos valores medidos, para a interface. */
  readout: { head: HeadFrame; expr: Expression } | null = null;
  private drags: [Drag | null, Drag | null] = [null, null];
  private nextId = 1;
  private offs: (() => void)[];

  constructor(private ctx: LabContext) {
    const { bus } = ctx;
    this.offs = [
      bus.on('pinch:start', (e) => this.pinchStart(e)), bus.on('pinch:move', (e) => this.pinchMove(e)), bus.on('pinch:end', (e) => this.pinchEnd(e, e.cancelled)),
      bus.on('grab:start', (e) => { const w = this.inside(e.x, e.y); if (w && !this.drags[e.slot]) this.drags[e.slot] = { kind: 'move', win: w, x: e.x, y: e.y, hot: false }; }),
      bus.on('grab:end', (e) => { const d = this.drags[e.slot]; if (d?.kind !== 'move') return; this.drags[e.slot] = null; if (!e.cancelled && inTrash(e.x, e.y, ctx.view)) this.remove(d.win.id); }),
    ];
  }
  private inside(x: number, y: number): Win | undefined { return [...this.windows].reverse().find((w) => x > Math.min(w.x0, w.x1) && x < Math.max(w.x0, w.x1) && y > Math.min(w.y0, w.y1) && y < Math.max(w.y0, w.y1)); }

  private pinchStart(e: HandEvent): void {
    // Perto de um canto existente: redimensiona, mantendo fixo o canto oposto.
    for (const w of this.windows) for (const [x, y, fx, fy] of [[w.x0, w.y0, w.x1, w.y1], [w.x1, w.y0, w.x0, w.y1], [w.x0, w.y1, w.x1, w.y0], [w.x1, w.y1, w.x0, w.y0]])
      if (Math.hypot(e.x - x, e.y - y) < 0.055) { this.drags[e.slot] = { kind: 'size', win: w, fx, fy, fresh: false, hot: false }; return; }
    if (this.windows.length >= MAX_WINDOWS) return;
    this.drags[e.slot] = { kind: 'size', win: { id: this.nextId++, x0: e.x, y0: e.y, x1: e.x, y1: e.y }, fx: e.x, fy: e.y, fresh: true, hot: false };
  }
  private pinchMove(e: HandEvent): void {
    const d = this.drags[e.slot]; if (d?.kind !== 'size') return;
    Object.assign(d.win, { x0: d.fx, y0: d.fy, x1: e.x, y1: e.y }); d.hot = !d.fresh && inTrash(e.x, e.y, this.ctx.view);
    if (d.fresh && !this.windows.includes(d.win) && this.bigEnough(d.win)) { this.windows.push(d.win); this.ctx.changed(); }
  }
  private pinchEnd(e: HandEvent, cancelled: boolean): void {
    const d = this.drags[e.slot]; if (d?.kind !== 'size') return; this.drags[e.slot] = null;
    if (!d.fresh && !cancelled && inTrash(e.x, e.y, this.ctx.view)) { this.remove(d.win.id); return; }
    if (!this.windows.includes(d.win)) return;
    if (!this.bigEnough(d.win)) { this.remove(d.win.id); return; }
    if (d.fresh) this.ctx.bus.emit('window:created', { id: d.win.id });
    this.ctx.changed();
  }
  private bigEnough(w: Win): boolean { return Math.abs(w.x1 - w.x0) > MIN_SIDE && Math.abs(w.y1 - w.y0) > MIN_SIDE; }
  remove(id: number): void { this.windows = this.windows.filter((w) => w.id !== id); this.ctx.bus.emit('window:deleted', { id }); this.ctx.changed(); }
  clear(): void { this.windows = []; this.drags = [null, null]; this.ctx.changed(); }
  setLayer(k: keyof BioLayers, on: boolean): void { this.layers = { ...this.layers, [k]: on }; this.ctx.changed(); }

  onTracking({ hands }: FrameInput): void {
    for (const s of [0, 1] as const) {
      const d = this.drags[s], h = hands.find((x) => x.slot === s); if (d?.kind !== 'move' || h?.state !== 'tracked') continue;
      const dx = h.palm.x - d.x, dy = h.palm.y - d.y; d.x = h.palm.x; d.y = h.palm.y; d.win.x0 += dx; d.win.x1 += dx; d.win.y0 += dy; d.win.y1 += dy; d.hot = inTrash(d.x, d.y, this.ctx.view);
    }
  }

  frame({ hands, face, now }: FrameInput): void {
    const { c2d: c, view: v } = this.ctx, L = this.layers;
    const head = face && headFrame(face);
    this.readout = face && head ? { head, expr: expression(face, head) } : null;
    const art = () => {
      if (face && head) { if (L.bones) drawSkull(c, face, head, v, INK); if (L.mesh) this.mesh(c, face, v, L.bones ? 0.13 : 0.34); }
      if (L.bones) for (const h of hands) drawHandBones(c, h, v, INK);
    };
    // Sem janelas, o efeito vale para tudo. Com janelas, só aparece dentro delas.
    if (!this.windows.length) art();
    else {
      c.save(); c.beginPath();
      for (const w of this.windows) c.rect(v.ox + Math.min(w.x0, w.x1) * v.unit, v.oy + Math.min(w.y0, w.y1) * v.unit, Math.abs(w.x1 - w.x0) * v.unit, Math.abs(w.y1 - w.y0) * v.unit);
      c.clip(); c.fillStyle = 'rgba(30,10,60,.3)'; c.fillRect(0, 0, v.width, v.height); art(); c.restore();
    }
    if (face && head) this.faceHud(c, face, head, v, now);
    for (const h of hands) this.handHud(c, h, v);
    if (L.scan) this.scan(c, hands, face, v, now);
    for (const w of this.windows) this.frameWin(c, w, v, hands, face);
    if (this.drags.some((d) => d && !(d.kind === 'size' && d.fresh))) drawTrash(c, v, this.drags.some((d) => d?.hot));
  }

  private lines(c: CanvasRenderingContext2D, f: Float32Array, e: readonly number[], v: Viewport): void {
    c.beginPath(); for (let i = 0; i < e.length; i += 2) { const a = e[i] * 3, b = e[i + 1] * 3; c.moveTo(v.ox + f[a] * v.unit, v.oy + f[a + 1] * v.unit); c.lineTo(v.ox + f[b] * v.unit, v.oy + f[b + 1] * v.unit); } c.stroke();
  }
  private mesh(c: CanvasRenderingContext2D, f: Float32Array, v: Viewport, alpha: number): void {
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineWidth = 0.7; c.strokeStyle = `rgba(110,190,255,${alpha})`; this.lines(c, f, FACE_TESSELATION, v);
    if (!this.layers.bones) { c.lineWidth = 1.6; c.strokeStyle = `${CYAN}.85)`; for (const e of [FACE_OVAL, FACE_LIPS, FACE_LEFT_EYE, FACE_RIGHT_EYE, FACE_LEFT_BROW, FACE_RIGHT_BROW]) this.lines(c, f, e, v); }
    c.restore();
  }
  private bounds(p: Float32Array, pad: number) {
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9; for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }
  private corners(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, l: number): void {
    c.beginPath(); for (const [px, py, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { c.moveTo(px + sx * l, py); c.lineTo(px, py); c.lineTo(px, py + sy * l); } c.stroke();
  }
  private font(c: CanvasRenderingContext2D, v: Viewport): number { const s = Math.max(12, v.unit * 0.017); c.font = `500 ${s}px "Saira Variable",sans-serif`; c.textBaseline = 'top'; return s; }
  private text(c: CanvasRenderingContext2D, rows: string[], x: number, y: number, v: Viewport): void {
    const s = this.font(c, v), W = Math.max(...rows.map((r) => c.measureText(r).width)); x = Math.min(Math.max(8, x), v.width - W - 8); y = Math.min(Math.max(8, y), v.height - rows.length * s * 1.35 - 8);
    c.save(); c.textAlign = 'left'; c.shadowColor = 'rgba(0,0,0,.9)'; c.shadowBlur = 5; c.fillStyle = 'rgba(232,240,255,.92)'; rows.forEach((r, i) => c.fillText(r, x, y + i * s * 1.35)); c.restore();
  }

  private faceHud(c: CanvasRenderingContext2D, f: Float32Array, h: HeadFrame, v: Viewport, _now: number): void {
    const { unit: u, ox, oy } = v, X = (i: number) => ox + f[i * 3] * u, Y = (i: number) => oy + f[i * 3 + 1] * u;
    c.save(); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.2;
    if (this.layers.points) {
      const r = Math.max(2, u * 0.0036); c.beginPath(); for (const i of FACE_MARKS) c.rect(X(i) - r, Y(i) - r, r * 2, r * 2); c.stroke();
      for (const [ct, rim] of [[468, 469], [473, 474]]) { c.beginPath(); c.arc(X(ct), Y(ct), Math.max(2, Math.hypot(X(ct) - X(rim), Y(ct) - Y(rim))), 0, 7); c.strokeStyle = `${CYAN}.9)`; c.stroke(); }
    }
    if (this.layers.boxes) {
      const b = this.bounds(f, 0.03), e = this.readout!.expr, pc = (n: number) => `${Math.round(n * 100)}%`; c.strokeStyle = 'rgba(255,255,255,.55)';
      if (!this.windows.length) this.corners(c, ox + b.x0 * u, oy + b.y0 * u, (b.x1 - b.x0) * u, (b.y1 - b.y0) * u, u * 0.025);
      this.text(c, [`Giro ${h.yaw.toFixed(0)}°   Inclinação ${h.pitch.toFixed(0)}°   Rolagem ${h.roll.toFixed(0)}°`, `Boca aberta ${pc(e.mouthOpen)}`, `Olho direito ${pc(e.eyeRight)}   Olho esquerdo ${pc(e.eyeLeft)}`, `Sorriso ${pc(e.smile)}   Sobrancelhas ${pc(e.brow)}`], ox + b.x1 * u + 14, oy + (b.y0 + 0.02) * u, v);
      // Eixos da cabeça a partir da ponta do nariz.
      const L = 0.09 * u; for (const [d, col] of [[h.right, 'rgba(255,90,140,.95)'], [h.up, 'rgba(110,255,190,.95)'], [h.fwd, 'rgba(110,190,255,.95)']] as const) { c.beginPath(); c.moveTo(X(1), Y(1)); c.lineTo(X(1) + d[0] * L, Y(1) - d[1] * L); c.strokeStyle = col; c.lineWidth = 2; c.stroke(); }
    }
    c.restore();
  }
  private handHud(c: CanvasRenderingContext2D, h: TrackedHand, v: Viewport): void {
    const { unit: u, ox, oy } = v, p = h.pts, X = (i: number) => ox + p[i * 3] * u, Y = (i: number) => oy + p[i * 3 + 1] * u, held = h.state === 'held';
    c.save(); c.globalAlpha = held ? 0.4 : 1;
    if (this.layers.points) {
      if (!this.layers.bones || this.windows.length) { c.strokeStyle = `${CYAN}.5)`; c.lineWidth = 1.2; c.beginPath(); for (const [a, b] of HAND_BONES) { c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); } c.stroke(); }
      c.fillStyle = `${CYAN}.95)`; const r = Math.max(1.6, u * 0.003); for (let i = 0; i < 21; i++) { c.beginPath(); c.arc(X(i), Y(i), r, 0, 7); c.fill(); }
    }
    if (this.layers.boxes) {
      const b = this.bounds(p, 0.035), g = this.ctx.gestures.gesture(h.slot); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.2;
      if (!this.windows.length) this.corners(c, ox + b.x0 * u, oy + b.y0 * u, (b.x1 - b.x0) * u, (b.y1 - b.y0) * u, u * 0.022);
      this.text(c, [`Mão ${h.side === 'right' ? 'direita' : 'esquerda'}   ${held ? 'sem sinal' : `confiança ${Math.round(h.score * 100)}%`}`, `Rotação ${Math.round((g.roll * 180) / Math.PI)}°   Abertura ${Math.round(g.spread)}°`], ox + b.x0 * u, oy + b.y1 * u + 8, v);
    }
    if (this.layers.angles) {
      const s = this.font(c, v); c.fillStyle = '#fff'; c.shadowColor = '#000'; c.shadowBlur = 4;
      FINGERS.forEach(([, a, b, d], i) => { const q = i ? [FINGERS[i][0], a, b] : [a - 1, a, b]; void d; c.fillText(`${Math.round(jointAngle(p, q[0], q[1], q[2]))}°`, X(q[1]) + s * 0.6, Y(q[1]) - s * 0.5); });
    }
    c.restore();
  }
  /** Linha de varredura restrita ao que está sendo rastreado. */
  private scan(c: CanvasRenderingContext2D, hands: readonly TrackedHand[], f: Float32Array | null, v: Viewport, now: number): void {
    const boxes = [...hands.map((h) => this.bounds(h.pts, 0.03)), ...(f ? [this.bounds(f, 0.03)] : [])], t = (now % 2600) / 2600, k = t < 0.5 ? t * 2 : 2 - t * 2;
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const b of boxes) {
      const x = v.ox + b.x0 * v.unit, w = (b.x1 - b.x0) * v.unit, y = v.oy + (b.y0 + (b.y1 - b.y0) * k) * v.unit, h = v.unit * 0.05 * (t < 0.5 ? -1 : 1), g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, `${CYAN}.32)`); g.addColorStop(1, `${CYAN}0)`); c.fillStyle = g; c.fillRect(x, Math.min(y, y + h), w, Math.abs(h)); c.fillStyle = `${CYAN}.8)`; c.fillRect(x, y - 0.7, w, 1.4);
    }
    c.restore();
  }
  private frameWin(c: CanvasRenderingContext2D, w: Win, v: Viewport, hands: readonly TrackedHand[], f: Float32Array | null): void {
    const x = v.ox + Math.min(w.x0, w.x1) * v.unit, y = v.oy + Math.min(w.y0, w.y1) * v.unit, W = Math.abs(w.x1 - w.x0) * v.unit, H = Math.abs(w.y1 - w.y0) * v.unit;
    c.save(); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.setLineDash([2, 3]); c.strokeRect(x, y, W, H); c.setLineDash([]); c.strokeStyle = '#fff'; c.lineWidth = 2; this.corners(c, x, y, W, H, Math.min(16, W / 4, H / 4)); c.restore();
    const count = (p: Float32Array) => { let n = 0; for (let i = 0; i < p.length; i += 3) { const px = v.ox + p[i] * v.unit, py = v.oy + p[i + 1] * v.unit; if (px > x && px < x + W && py > y && py < y + H) n++; } return n; };
    const rows = hands.map((h) => [h, count(h.pts)] as const).filter(([, n]) => n).map(([h, n]) => `Mão ${h.side === 'right' ? 'direita' : 'esquerda'}: ${n} de 21 pontos`);
    if (f) { const n = count(f); if (n) rows.push(`Rosto: ${n} de ${f.length / 3} pontos`); }
    if (rows.length) this.text(c, rows, x + W + 10, y, v);
  }
  dispose(): void { this.offs.forEach((o) => o()); }
}
export { FINGER_NAMES };
