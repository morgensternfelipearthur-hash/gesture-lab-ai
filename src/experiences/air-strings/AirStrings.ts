import { buildNotes, lengthToIndex, midiName, midiToFreq, NOTE_COUNT } from '../../audio/instruments/scales';
import type { HandEvent } from '../../core/events/labEvents';
import { SparkPool } from '../../graphics/particles/SparkPool';
import { NODES, StringWave } from '../../graphics/physics/StringWave';
import type { Vec2 } from '../../types';
import { clamp, pointSegment } from '../../utils/math';
import { readJson, writeJson } from '../../utils/storage';
import type { Experience, FrameInput, LabContext } from '../Experience';
import { drawTrash, inTrash } from '../trash';
import { CrossingGate, speedToVelocity, sweepCrossing } from './crossing';

export interface AirString { id: number; a: Vec2; b: Vec2; index: number; /** Nota escolhida à mão; null segue o comprimento. */ pinned: number | null; hue: number | null; width: number }
interface Live extends AirString { wave: StringWave; flash: number }
interface Grab { id: number; part: 'a' | 'b' | 'body'; x: number; y: number; since: number; active: boolean; hot: boolean }

export interface TuningSettings { steps: readonly number[]; root: number; octave: number }
const KEY = 'gesture-lab:strings', MAX_STRINGS = 32, MIN_NEW = 0.08;
const REACH_END = 0.055, REACH_BODY = 0.04;

export class AirStrings implements Experience {
  readonly id = 'air-strings' as const;
  readonly wantsFace = false;
  strings: Live[] = [];
  selected: number | null = null;
  allFingers = true;
  private nextId = 1;
  private notes: number[] = [];
  private creating: { a: Vec2; b: Vec2 } | null = null;
  private grabs: (Grab | null)[] = [null, null];
  private mutedUntil = [0, 0];
  private gate = new CrossingGate();
  private sparks = new SparkPool();
  private offs: (() => void)[];
  private now = 0;
  private saveTimer = 0;

  constructor(private ctx: LabContext, tuning: TuningSettings, private persist = true) {
    this.setTuning(tuning);
    if (persist) for (const s of readJson<AirString[]>(KEY, [])) if (this.valid(s)) this.add(s.a, s.b, s);
    const { bus } = ctx;
    this.offs = [
      bus.on('pinch:start', (e) => this.pinchStart(e)),
      bus.on('pinch:move', (e) => this.pinchMove(e)),
      bus.on('pinch:end', (e) => this.pinchEnd(e, e.cancelled)),
      bus.on('dual:start', (e) => { if (!this.grabs.some((g) => g?.active)) { this.grabs = [null, null]; this.creating = { a: { ...e.a }, b: { ...e.b } }; } }),
      bus.on('dual:move', (e) => { if (this.creating) { this.creating.a = e.a; this.creating.b = e.b; } }),
      bus.on('dual:end', () => this.finishCreating()),
    ];
  }

  private valid(s: AirString): boolean { return [s?.a?.x, s?.a?.y, s?.b?.x, s?.b?.y].every((v) => Number.isFinite(v)); }

  // Notas -------------------------------------------------------------------
  setTuning(t: TuningSettings): void { this.notes = buildNotes(t.steps, t.root, t.octave); this.ctx.changed(); }
  noteOf(s: AirString): number { return this.notes[clamp(s.pinned ?? s.index, 0, NOTE_COUNT - 1)]; }
  nameOf(s: AirString): string { return midiName(this.noteOf(s)); }
  noteNames(): string[] { return this.notes.map(midiName); }

  // Edição ------------------------------------------------------------------
  add(a: Vec2, b: Vec2, from?: Partial<AirString>): Live {
    const s: Live = {
      id: this.nextId++, a: { ...a }, b: { ...b }, index: lengthToIndex(Math.hypot(a.x - b.x, a.y - b.y)),
      pinned: from?.pinned ?? null, hue: from?.hue ?? null, width: from?.width ?? 1, wave: new StringWave(), flash: 0,
    };
    this.strings.push(s);
    if (this.strings.length > MAX_STRINGS) this.strings.shift();
    return s;
  }
  edit(id: number, patch: Partial<Pick<AirString, 'pinned' | 'hue' | 'width'>>): void { const s = this.get(id); if (s) { Object.assign(s, patch); this.dirty(); } }
  /** Muda o comprimento em torno do centro. */
  resizeString(id: number, factor: number): void {
    const s = this.get(id); if (!s) return;
    const cx = (s.a.x + s.b.x) / 2, cy = (s.a.y + s.b.y) / 2, len = Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y);
    const k = clamp(len * factor, MIN_NEW, 1.6) / len;
    for (const p of [s.a, s.b]) { p.x = cx + (p.x - cx) * k; p.y = cy + (p.y - cy) * k; }
    this.retune(s); this.dirty();
  }
  remove(id: number): void {
    const s = this.get(id); if (!s) return;
    this.strings = this.strings.filter((x) => x !== s); if (this.selected === id) this.selected = null;
    this.gate.forget((k) => k >> 4 === id);
    this.sparks.emit((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2, 24, 0.5, 345);
    this.ctx.bus.emit('string:deleted', { id }); this.dirty();
  }
  clear(): void { this.strings = []; this.selected = null; this.creating = null; this.grabs = [null, null]; this.ctx.audio.silence(); this.dirty(); }
  select(id: number | null): void { this.selected = id; this.ctx.changed(); }
  get(id: number | null): Live | undefined { return this.strings.find((s) => s.id === id); }
  /** Seleção por clique ou toque, em coordenadas de cena. */
  pick(x: number, y: number): number | null { const h = this.nearest(x, y); this.select(h?.id ?? null); return this.selected; }

  private retune(s: Live): void { s.index = lengthToIndex(Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y)); }
  private dirty(): void {
    this.ctx.changed();
    if (!this.persist) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), 250);
  }
  private save(): void { writeJson(KEY, this.strings.map(({ id, a, b, index, pinned, hue, width }) => ({ id, a, b, index, pinned, hue, width }))); }

  // Gestos ------------------------------------------------------------------
  private nearest(x: number, y: number): Grab | null {
    let best: Grab | null = null, bd = Infinity;
    for (const s of this.strings) {
      const da = Math.hypot(x - s.a.x, y - s.a.y), db = Math.hypot(x - s.b.x, y - s.b.y), { d } = pointSegment(x, y, s.a.x, s.a.y, s.b.x, s.b.y);
      const c: [number, 'a' | 'b' | 'body', number][] = [[da, 'a', REACH_END], [db, 'b', REACH_END], [d + 0.012, 'body', REACH_BODY]];
      for (const [v, part, max] of c) if (v < max && v < bd) { bd = v; best = { id: s.id, part, x, y, since: this.now, active: false, hot: false }; }
    }
    return best;
  }
  private pinchStart(e: HandEvent): void { if (!this.creating) this.grabs[e.slot] = this.nearest(e.x, e.y); }
  private pinchMove(e: HandEvent): void {
    this.mutedUntil[e.slot] = this.now + 140;
    const g = this.grabs[e.slot], s = g && this.get(g.id);
    if (!g || !s || this.creating) return;
    const dx = e.x - g.x, dy = e.y - g.y;
    if (!g.active) {
      // Espera breve: se a outra mão também pinçar, a intenção é criar uma corda nova, não mover esta.
      if (this.now - g.since < 200 && Math.hypot(dx, dy) < 0.035) return;
      g.active = true; this.selected = s.id; this.ctx.bus.emit('string:grabbed', { id: s.id }); this.ctx.changed();
    }
    g.x = e.x; g.y = e.y;
    if (g.part !== 'b') { s.a.x += dx; s.a.y += dy; }
    if (g.part !== 'a') { s.b.x += dx; s.b.y += dy; }
    if (g.part !== 'body') this.retune(s);
    g.hot = inTrash(e.x, e.y, this.ctx.view);
  }
  private pinchEnd(e: HandEvent, cancelled: boolean): void {
    this.mutedUntil[e.slot] = this.now + 160;
    const g = this.grabs[e.slot]; this.grabs[e.slot] = null;
    if (!g?.active) return;
    // Perda de rastreamento nunca exclui: só uma soltura real sobre a lixeira.
    if (!cancelled && inTrash(e.x, e.y, this.ctx.view)) this.remove(g.id); else this.dirty();
  }
  private finishCreating(): void {
    const c = this.creating; this.creating = null;
    this.mutedUntil = [this.now + 220, this.now + 220];
    if (!c || Math.hypot(c.a.x - c.b.x, c.a.y - c.b.y) < MIN_NEW) return;
    const s = this.add(c.a, c.b);
    this.selected = s.id; s.flash = 1;
    this.play(s, 0.5, 0.35, 1);
    this.ctx.bus.emit('string:created', { id: s.id, note: this.nameOf(s) }); this.dirty();
  }

  // Toque -------------------------------------------------------------------
  private play(s: Live, u: number, velocity: number, side: number): void {
    const x = s.a.x + (s.b.x - s.a.x) * u, y = s.a.y + (s.b.y - s.a.y) * u, v = this.ctx.view;
    this.ctx.audio.pluck(midiToFreq(this.noteOf(s)), velocity, u, clamp((x / v.aspect) * 2 - 1, -1, 1) * 0.8, s.id);
    const len = Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y);
    s.wave.pluck(u, side * (0.008 + 0.05 * velocity) * Math.min(1, 0.35 + len));
    s.flash = Math.max(s.flash, 0.4 + 0.6 * velocity);
    this.sparks.emit(x, y, Math.round((5 + 26 * velocity) * this.ctx.quality().particles), 0.15 + 0.7 * velocity, this.hueOf(s));
  }
  private hueOf(s: AirString): number { return s.hue ?? 185 + ((s.pinned ?? s.index) / (NOTE_COUNT - 1)) * 105; }

  onTracking({ hands, now }: FrameInput): void {
    this.now = now;
    for (const h of hands) {
      if (h.state !== 'tracked') continue;
      const muted = now < this.mutedUntil[h.slot] || this.ctx.gestures.gesture(h.slot).pinch;
      // O polegar fica de fora: ele acompanha os outros dedos e geraria notas dobradas.
      const last = this.allFingers ? 4 : 1;
      const extension = this.ctx.gestures.gesture(h.slot).extension;
      for (let f = 1; f <= last; f++) {
        const x = h.tips[f * 2], y = h.tips[f * 2 + 1], x0 = h.prevTips[f * 2], y0 = h.prevTips[f * 2 + 1];
        const hits: { s: Live; c: NonNullable<ReturnType<typeof sweepCrossing>> }[] = [];
        for (const s of this.strings) {
          const key = (s.id << 4) | (h.slot << 3) | f;
          this.gate.observe(key, pointSegment(x, y, s.a.x, s.a.y, s.b.x, s.b.y).d, now);
          // Dedos recolhidos passam pela corda junto com a mão, mas não são um toque intencional.
          if (muted || h.fresh || extension[f] < 0.3 || this.isHeld(s.id)) continue;
          const c = sweepCrossing(x0, y0, x, y, s.a.x, s.a.y, s.b.x, s.b.y, h.dt);
          if (c && c.normalSpeed > 0.3 && this.gate.canFire(key)) { hits.push({ s, c }); this.gate.fired(key, now); }
        }
        // Várias cordas no mesmo movimento soam na ordem em que o dedo as cruzou.
        hits.sort((p, q) => p.c.t - q.c.t);
        for (const { s, c } of hits) {
          const velocity = speedToVelocity(c.normalSpeed);
          this.play(s, c.u, velocity, c.side);
          this.ctx.bus.emit('string:plucked', { id: s.id, note: this.nameOf(s), velocity, speed: c.normalSpeed });
        }
      }
    }
  }
  private isHeld(id: number): boolean { return this.grabs.some((g) => g?.active && g.id === id && g.part === 'body'); }

  // Desenho -----------------------------------------------------------------
  frame({ dt, now }: FrameInput): void {
    this.now = now;
    const { c2d: c, view: v } = this.ctx;
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const s of this.strings) { s.wave.step(dt); s.flash *= Math.exp(-3.2 * dt); this.drawString(c, s, now); }
    if (this.creating) this.drawNew(c, this.creating);
    this.sparks.update(dt); this.sparks.draw(c, v.unit, v.ox, v.oy);
    c.restore();
    const active = this.grabs.filter((g) => g?.active);
    if (active.length) drawTrash(c, v, active.some((g) => g!.hot));
  }

  private path(c: CanvasRenderingContext2D, s: Live, k: number): void {
    const { unit, ox, oy } = this.ctx.view, dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    c.beginPath();
    for (let i = 0; i < NODES; i++) {
      const t = i / (NODES - 1), w = s.wave.u[i] * k;
      const x = ox + (s.a.x + dx * t + nx * w) * unit, y = oy + (s.a.y + dy * t + ny * w) * unit;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
  }
  private drawString(c: CanvasRenderingContext2D, s: Live, now: number): void {
    const { unit, ox, oy } = this.ctx.view, hue = this.hueOf(s), sel = s.id === this.selected, w = Math.max(1.4, unit * 0.0026) * s.width;
    const breathe = 0.5 + 0.08 * Math.sin(now / 700 + s.id);
    // Envelope de vibração: cópias tênues entre os extremos da oscilação.
    if (s.wave.energy > 0.002) for (const k of [-1, -0.55, 0.45]) { this.path(c, s, k); c.strokeStyle = `hsla(${hue},100%,75%,.22)`; c.lineWidth = w * 0.6; c.stroke(); }
    this.path(c, s, 1);
    for (const [m, a] of [[9, 0.07], [4.5, 0.16], [2.2, 0.4]] as const) { c.strokeStyle = `hsla(${hue},100%,66%,${a * (breathe + 0.5 + s.flash * 1.4)})`; c.lineWidth = w * m * (1 + s.flash * 0.5); c.stroke(); }
    c.strokeStyle = `hsl(${hue},100%,${91 + 7 * s.flash}%)`; c.lineWidth = w; c.stroke();
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, l = Math.hypot(dx, dy) || 1, e = unit * (sel ? 0.016 : 0.01);
    c.lineWidth = w; c.beginPath();
    for (const p of [s.a, s.b]) { const x = ox + p.x * unit, y = oy + p.y * unit; c.moveTo(x - (dy / l) * e, y + (dx / l) * e); c.lineTo(x + (dy / l) * e, y - (dx / l) * e); }
    c.stroke();
    if (sel || s.flash > 0.12) this.label(c, this.nameOf(s), (s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2, dx, dy, sel ? 0.95 : Math.min(1, s.flash * 1.6));
  }
  private label(c: CanvasRenderingContext2D, text: string, x: number, y: number, dx: number, dy: number, alpha: number): void {
    const { unit, ox, oy } = this.ctx.view, l = Math.hypot(dx, dy) || 1, sgn = dx < 0 ? 1 : -1, o = 0.034;
    c.save(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = alpha;
    c.font = `600 ${Math.max(14, unit * 0.026)}px "Saira Variable",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 6; c.fillStyle = '#fff';
    c.fillText(text, ox + (x - (dy / l) * o * sgn) * unit, oy + (y + (dx / l) * o * sgn) * unit); c.restore();
  }
  private drawNew(c: CanvasRenderingContext2D, n: { a: Vec2; b: Vec2 }): void {
    const { unit, ox, oy } = this.ctx.view, len = Math.hypot(n.a.x - n.b.x, n.a.y - n.b.y), ok = len >= MIN_NEW, index = lengthToIndex(len);
    const hue = 185 + (index / (NOTE_COUNT - 1)) * 105, w = Math.max(1.4, unit * 0.0026);
    c.beginPath(); c.moveTo(ox + n.a.x * unit, oy + n.a.y * unit); c.lineTo(ox + n.b.x * unit, oy + n.b.y * unit);
    for (const [m, a] of [[10, 0.1], [4, 0.3], [1, 1]] as const) { c.strokeStyle = `hsla(${hue},100%,${m === 1 ? 95 : 68}%,${ok ? a : a * 0.35})`; c.lineWidth = w * m; c.stroke(); }
    if (ok) this.label(c, midiName(this.notes[index]), (n.a.x + n.b.x) / 2, (n.a.y + n.b.y) / 2, n.b.x - n.a.x, n.b.y - n.a.y, 1);
  }
  dispose(): void { clearTimeout(this.saveTimer); if (this.persist) this.save(); this.offs.forEach((f) => f()); }
}
