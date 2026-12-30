import * as THREE from 'three';
import type { DualEvent, HandEvent } from '../../core/events/labEvents';
import { SparkPool } from '../../graphics/particles/SparkPool';
import { stepBodies, type PhysicsSettings } from '../../graphics/physics/bodies';
import { HoloRenderer } from '../../graphics/rendering/HoloRenderer';
import type { TrackedHand } from '../../types';
import { clamp } from '../../utils/math';
import type { Experience, FrameInput, LabContext } from '../Experience';
import { drawTrash, inTrash, visibleBounds } from '../trash';
import { HoloObject, type Part } from './HoloObject';
import { disposeShapes, SHAPES, type ShapeKind } from './shapes';

type Source = 'pinch' | 'grab';
interface Hold { id: number; source: Source; x: number; y: number; hot: boolean; offset: THREE.Vector3; handQ: THREE.Quaternion; objQ: THREE.Quaternion; handScale: number; z: number }
interface Dual { id: number; dist: number; scale: number; dir: THREE.Vector3; q: THREE.Quaternion; offset: THREE.Vector3 }

export const MIN_SCALE = 0.08, MAX_SCALE = 1.3;
const MAX_OBJECTS = 12, MAX_PARTS = 6;
const HUES = [190, 215, 268, 318, 22, 172];

export class HolographicObjects implements Experience {
  readonly id = 'holographic-objects' as const;
  readonly wantsFace = false;
  readonly objects = new Map<number, HoloObject>();
  kind: ShapeKind = 'cube';
  hue: number | null = null;
  selected: number | null = null;
  physics: PhysicsSettings = { enabled: true, gravity: 0, force: 0, collisions: true };
  private holds: [Hold | null, Hold | null] = [null, null];
  private dual: Dual | null = null;
  private hands: readonly TrackedHand[] = [];
  private nextId = 1; private overlapSince = 0;
  private gl: HoloRenderer;
  private sparks = new SparkPool(300);
  private offs: (() => void)[];
  private tmp = new THREE.Vector3();

  constructor(private ctx: LabContext) {
    this.gl = new HoloRenderer(ctx.stage);
    this.gl.fit(ctx.view, ctx.quality());
    const { bus } = ctx;
    this.offs = [
      bus.on('pinch:start', (e) => this.begin(e, 'pinch')), bus.on('pinch:move', (e) => this.move(e, 'pinch')), bus.on('pinch:end', (e) => this.end(e, 'pinch', e.cancelled)),
      bus.on('grab:start', (e) => this.begin(e, 'grab')), bus.on('grab:end', (e) => this.end(e, 'grab', e.cancelled)),
      bus.on('dual:start', (e) => this.dualStart(e)),
      bus.on('swipe', (e) => { if (!this.holds[0] && !this.holds[1]) this.cycle(e.direction === 'right' ? 1 : -1); }),
    ];
  }

  // Edição ------------------------------------------------------------------
  cycle(step: number): void { const i = SHAPES.findIndex((s) => s.id === this.kind); this.kind = SHAPES[(i + step + SHAPES.length) % SHAPES.length].id; this.ctx.changed(); }
  setKind(k: ShapeKind): void { this.kind = k; this.ctx.changed(); }
  select(id: number | null): void { this.selected = id; this.ctx.changed(); }
  setHue(h: number): void { this.hue = h; if (this.selected !== null) this.objects.get(this.selected)?.setHue(h); this.ctx.changed(); }

  create(x: number, y: number, scale: number, kind = this.kind, seed = Math.floor(Math.random() * 1e6)): HoloObject {
    if (this.objects.size >= MAX_OBJECTS) this.remove(this.objects.keys().next().value!, false);
    const part: Part = { kind, seed, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, 0.6, 0));
    const o = this.spawn([part], this.hue ?? HUES[this.nextId % HUES.length], this.world(x, y), q, clamp(scale, MIN_SCALE, MAX_SCALE));
    o.pulse = 1; this.selected = o.id;
    this.ctx.bus.emit('object:created', { id: o.id, kind }); this.ctx.changed();
    return o;
  }
  createCentered(): void { const v = this.ctx.view, n = this.objects.size; const o = this.create(v.aspect / 2 + ((n % 3) - 1) * 0.34, 0.42, 0.32); o.body.ang = [0.25, 0.6, 0]; }
  private spawn(parts: Part[], hue: number, pos: THREE.Vector3, q: THREE.Quaternion, scale: number): HoloObject {
    const o = new HoloObject(this.nextId++, parts, hue, pos, q, scale, this.gl.scene, this.ctx.quality()); this.objects.set(o.id, o); return o;
  }
  resizeObject(id: number, f: number): void { const o = this.objects.get(id); if (o) { o.targetScale = clamp(o.targetScale * f, MIN_SCALE, MAX_SCALE); this.ctx.changed(); } }
  remove(id: number, announce = true): void {
    const o = this.objects.get(id); if (!o) return;
    const p = this.toScene(o); this.sparks.emit(p.x, p.y, 40, 0.7, 345);
    o.dispose(); this.objects.delete(id); this.holds = this.holds.map((h) => (h?.id === id ? null : h)) as typeof this.holds; if (this.dual?.id === id) this.dual = null;
    if (this.selected === id) this.selected = null;
    if (announce) this.ctx.bus.emit('object:deleted', { id }); this.ctx.changed();
  }
  /** Une dois objetos em um só, preservando a pose relativa das partes. */
  combine(a: number, b: number): HoloObject | null {
    const A = this.objects.get(a), B = this.objects.get(b);
    if (!A || !B || a === b || A.parts.length + B.parts.length > MAX_PARTS) return null;
    const pos = A.root.position.clone().add(B.root.position).multiplyScalar(0.5), scale = clamp(Math.max(A.scale, B.scale) * 1.15, MIN_SCALE, MAX_SCALE);
    const inv = new THREE.Matrix4().compose(pos, A.root.quaternion, this.tmp.setScalar(scale)).invert(), m = new THREE.Matrix4(), s = new THREE.Vector3();
    const parts = [A, B].flatMap((o) => o.parts.map((p) => {
      m.compose(p.pos, p.quat, s.setScalar(p.scale)).premultiply(o.root.matrix).premultiply(inv);
      const q: Part = { kind: p.kind, seed: p.seed, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 }; m.decompose(q.pos, q.quat, s); q.scale = s.x; return q;
    }));
    const quat = A.root.quaternion.clone(), hue = A.hue;
    this.remove(a, false); this.remove(b, false);
    const o = this.spawn(parts, hue, pos, quat, scale); o.pulse = 1.4; this.selected = o.id;
    this.ctx.bus.emit('object:combined', { id: o.id }); this.ctx.changed(); return o;
  }
  /** Combina o selecionado com o mais próximo (botão da interface). */
  combineNearest(): void {
    const A = this.objects.get(this.selected ?? -1); if (!A) return;
    const near = [...this.objects.values()].filter((o) => o !== A).sort((p, q) => p.root.position.distanceTo(A.root.position) - q.root.position.distanceTo(A.root.position))[0];
    if (near) this.combine(A.id, near.id);
  }
  clear(): void { for (const id of [...this.objects.keys()]) this.remove(id, false); this.dual = null; this.holds = [null, null]; }
  pick(x: number, y: number): number | null { this.select(this.at(x, y)?.id ?? null); return this.selected; }

  // Coordenadas -------------------------------------------------------------
  private world(x: number, y: number, z = 0): THREE.Vector3 { return new THREE.Vector3(x - this.ctx.view.aspect / 2, 0.5 - y, z); }
  private toScene(o: HoloObject): { x: number; y: number; r: number } {
    const k = this.gl.camera.position.z / Math.max(0.2, this.gl.camera.position.z - o.root.position.z);
    return { x: o.root.position.x * k + this.ctx.view.aspect / 2, y: 0.5 - o.root.position.y * k, r: (o.scale / 2) * k };
  }
  private at(x: number, y: number, reach = 1.15): HoloObject | null {
    let best: HoloObject | null = null, bd = Infinity;
    for (const o of this.objects.values()) { const p = this.toScene(o), d = Math.hypot(x - p.x, y - p.y) - Math.max(p.r * reach, 0.07); if (d < 0 && d < bd) { bd = d; best = o; } }
    return best;
  }
  /** Profundidade relativa pela variação do tamanho aparente da mão. É uma estimativa, não uma medida. */
  private depth(scale: number, ref: number): number { return clamp(0.9 * Math.log(scale / ref), -0.6, 0.6); }

  // Gestos ------------------------------------------------------------------
  private begin(e: HandEvent, source: Source): void {
    if (this.holds[e.slot]) return;
    const other = this.holds[1 - e.slot], held = other && this.objects.get(other.id);
    let o = this.at(e.x, e.y);
    // Segunda mão perto de um objeto já preso: entra para escalar e girar.
    if (!o && held) { const p = this.toScene(held); if (Math.hypot(e.x - p.x, e.y - p.y) < Math.max(0.45, p.r * 2.4)) o = held; }
    if (!o) return;
    this.hold(o, e, source);
    if (other?.id === o.id) this.startDual(o);
    o.hit(this.world(e.x, e.y, o.root.position.z), 0.7); this.selected = o.id;
    this.ctx.bus.emit('object:grabbed', { id: o.id }); this.ctx.changed();
  }
  private hold(o: HoloObject, e: { slot: 0 | 1; x: number; y: number }, source: Source): void {
    const g = this.ctx.gestures.gesture(e.slot), h = this.hands.find((x) => x.slot === e.slot);
    const at = this.world(e.x, e.y);
    this.holds[e.slot] = {
      id: o.id, source, x: e.x, y: e.y, hot: false, offset: o.root.position.clone().sub(at).setZ(0), handQ: new THREE.Quaternion(...g.quat).invert(), objQ: o.root.quaternion.clone(),
      handScale: h?.scale ?? 0.2, z: o.root.position.z,
    };
    o.body.held = true; o.targetPos.copy(o.root.position); o.targetQuat.copy(o.root.quaternion);
  }
  private startDual(o: HoloObject): void {
    const { a, b } = this.pair(); if (!a) return;
    const d = b.clone().sub(a);
    this.dual = { id: o.id, dist: Math.max(0.05, Math.hypot(d.x, d.y)), scale: o.targetScale, dir: d.clone().normalize(), q: o.targetQuat.clone(), offset: o.targetPos.clone().sub(a.clone().add(b).multiplyScalar(0.5)).setZ(0) };
  }
  /** Pontos de apoio das duas mãos, com profundidade relativa entre elas. */
  private pair(): { a: THREE.Vector3; b: THREE.Vector3 } {
    const [p, q] = this.holds; if (!p || !q) return { a: null as unknown as THREE.Vector3, b: this.tmp };
    const s = [0, 1].map((k) => this.hands.find((h) => h.slot === k)?.scale ?? 0.2), dz = clamp(0.35 * Math.log(s[1] / s[0]), -0.25, 0.25);
    return { a: this.world(p.x, p.y, -dz), b: this.world(q.x, q.y, dz) };
  }
  private dualStart(e: DualEvent): void {
    if (this.holds[0] || this.holds[1]) return;
    // Duas pinças no vazio: nasce um objeto entre as mãos, do tamanho da distância entre elas.
    const o = this.create((e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2, e.distance * 0.85);
    this.hold(o, { slot: 0, ...e.a }, 'pinch'); this.hold(o, { slot: 1, ...e.b }, 'pinch'); this.startDual(o);
  }
  private move(e: HandEvent, source: Source): void { const h = this.holds[e.slot]; if (h?.source === source) { h.x = e.x; h.y = e.y; h.hot = inTrash(e.x, e.y, this.ctx.view); } }
  private end(e: HandEvent, source: Source, cancelled: boolean): void {
    const h = this.holds[e.slot]; if (!h || h.source !== source) return;
    const o = this.objects.get(h.id), other = this.holds[(1 - e.slot) as 0 | 1]; this.holds[e.slot] = null;
    if (!o) return;
    if (other?.id === o.id) {
      // Restou uma mão: refaz as referências para o objeto não saltar.
      this.dual = null; this.hold(o, { slot: (1 - e.slot) as 0 | 1, x: other.x, y: other.y }, other.source); this.ctx.bus.emit('object:scaled', { id: o.id }); return;
    }
    o.body.held = false;
    if (cancelled) { o.body.vel = [0, 0, 0]; o.body.ang = [0, 0, 0]; }
    if (!cancelled && inTrash(e.x, e.y, this.ctx.view)) this.remove(o.id); else this.ctx.changed();
  }

  onTracking({ hands, now }: FrameInput): void {
    this.hands = hands;
    for (const s of [0, 1] as const) {
      const h = this.holds[s], hand = hands.find((x) => x.slot === s); if (!h || !hand || hand.state !== 'tracked') continue;
      if (h.source === 'grab') { h.x = hand.palm.x; h.y = hand.palm.y; h.hot = inTrash(h.x, h.y, this.ctx.view); }
      const o = this.objects.get(h.id); if (!o || this.dual?.id === h.id) continue;
      o.targetPos.copy(this.world(h.x, h.y)).add(h.offset).setZ(clamp(h.z + this.depth(hand.scale, h.handScale), -0.8, 0.8));
      o.targetQuat.fromArray(this.ctx.gestures.gesture(s).quat).multiply(h.handQ).multiply(h.objQ);
    }
    const d = this.dual, o = d && this.objects.get(d.id);
    if (d && o) {
      const { a, b } = this.pair(); if (!a) return;
      const v = b.clone().sub(a);
      o.targetScale = clamp((d.scale * Math.hypot(v.x, v.y)) / d.dist, MIN_SCALE, MAX_SCALE);
      o.targetQuat.setFromUnitVectors(d.dir, v.clone().normalize()).multiply(d.q);
      const z = o.targetPos.z; o.targetPos.copy(a).add(b).multiplyScalar(0.5).add(d.offset).setZ(z);
    }
    this.checkCombine(now);
  }
  /** Um objeto em cada mão, sobrepostos por 450 ms: funde. */
  private checkCombine(now: number): void {
    const [p, q] = this.holds, A = p && this.objects.get(p.id), B = q && this.objects.get(q.id);
    if (!A || !B || A === B || A.root.position.distanceTo(B.root.position) > (A.scale + B.scale) * 0.3) { this.overlapSince = 0; return; }
    if (!this.overlapSince) { this.overlapSince = now; return; }
    if (now - this.overlapSince > 450) {
      const hp = { ...p! }, hq = { ...q! }, o = this.combine(A.id, B.id); this.overlapSince = 0;
      if (o) { this.hold(o, { slot: 0, x: hp.x, y: hp.y }, hp.source); this.hold(o, { slot: 1, x: hq.x, y: hq.y }, hq.source); this.startDual(o); }
    }
  }

  frame({ dt, now }: FrameInput): void {
    const v = this.ctx.view, q = this.ctx.quality(), b = visibleBounds(v);
    this.gl.fit(v, q);
    const steps = Math.max(1, Math.ceil(dt / (1 / 90))), list = [...this.objects.values()], bodies = list.map((o) => o.body);
    // Dois objetos presos um em cada mão não colidem: é assim que se combinam.
    const phys = this.holds[0] && this.holds[1] ? { ...this.physics, collisions: false } : this.physics;
    for (let i = 0; i < steps; i++) stepBodies(bodies, phys, { x: (b.right - b.left) / 2, y: (b.bottom - b.top) / 2, z: 0.8 }, dt / steps);
    for (const o of list) o.update(now, dt, o.id === this.selected, q, Math.max(1, v.unit / 720));
    this.gl.render();
    const c = this.ctx.c2d; c.save(); c.globalCompositeOperation = 'lighter';
    this.sparks.update(dt); this.sparks.draw(c, v.unit, v.ox, v.oy);
    if (this.dual) this.drawBeam(c);
    c.restore();
    if (this.holds.some(Boolean)) drawTrash(c, v, this.holds.some((h) => h?.hot));
  }
  private drawBeam(c: CanvasRenderingContext2D): void {
    const [p, q] = this.holds, { unit, ox, oy } = this.ctx.view; if (!p || !q) return;
    c.strokeStyle = 'rgba(120,215,255,.55)'; c.lineWidth = 1.5; c.setLineDash([4, 7]); c.beginPath(); c.moveTo(ox + p.x * unit, oy + p.y * unit); c.lineTo(ox + q.x * unit, oy + q.y * unit); c.stroke(); c.setLineDash([]);
  }
  dispose(): void { this.offs.forEach((f) => f()); this.clear(); disposeShapes(); this.gl.dispose(); }
}
