import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { DualEvent, HandEvent } from '../../core/events/labEvents';
import { SparkPool } from '../../graphics/particles/SparkPool';
import { useSession } from '../../stores/session';
import type { TrackedHand } from '../../types';
import { clamp, damp } from '../../utils/math';
import type { Experience, FrameInput, LabContext } from '../Experience';
import { drawTrash, inTrash, visibleBounds } from '../trash';
import { ParticleField, type FieldInput } from './forge/ParticleField';
import { FORMATIONS } from './forge/formations';
import { adjacency, normals, subdivide } from './geometry/meshes';
import { BRUSHES, sculpt, type Stroke } from './geometry/sculpt';
import { RadialMenu, type MenuItem } from './input/RadialMenu';
import { Simulation } from './kinetic/Simulation';
import { BEHAVIORS, evaluate, newMemory, newOffset, type BehaviorMemory, type HandsInput } from './living/behaviors';
import { uid } from './model/Doc';
import { boxOf, LIBRARY, meshOf } from './model/library';
import { makePart, q4, quat, v3, vec } from './model/ops';
import { alignGuides, findSnap, radiusOf, spinAxis, type Snap } from './model/snap';
import type { GNode, MeshData, SceneState, V3 } from './model/types';
import { COLORS, Studio, TOOLS, type Mode } from './Studio';
import { GLOW_BLEND } from './view/blend';
import { GenesisRenderer } from './view/GenesisRenderer';
import { MATERIALS } from './view/materials';
import { NodeView } from './view/NodeView';

type Slot = 0 | 1;
/** Transformação em curso de um conjunto: metas vindas das mãos e valores suavizados. */
interface Xf { ids: string[]; start: GNode[]; pivot: THREE.Vector3; t: THREE.Vector3; q: THREE.Quaternion; s: number; gt: THREE.Vector3; gq: THREE.Quaternion; gs: number; axis: number; snap: Snap | null; lines: { axis: 0 | 1; at: number }[] }
interface Hold { xf: Xf; source: 'pinch' | 'grab'; x: number; y: number; z: number; w0: THREE.Vector3; q0: THREE.Quaternion; k0: number; hot: boolean; mode: Mode }
interface Clay { id: string; base: MeshData; mesh: MeshData; nor: Float32Array; adj: ReturnType<typeof adjacency>; changed: boolean }
interface Brushing { slot: Slot | 'mouse'; x: number; y: number; roll: number; center: THREE.Vector3; plane: number; last: THREE.Vector3 }
const X = new THREE.Vector3(1, 0, 0), HOLD_MENU = 650, MAX_FIELDS = 4;
const f2 = (v: number) => v.toFixed(2).replace('.', ',');

export class Genesis implements Experience {
  readonly id = 'genesis' as const;
  readonly studio: Studio; readonly menu = new RadialMenu(); readonly gl: GenesisRenderer;
  sim: Simulation | null = null; paused = false; hover: string | null = null;
  private views = new Map<string, NodeView>(); private fields = new Map<string, ParticleField>(); private seen: SceneState | null = null; private memory = new Map<string, BehaviorMemory>(); private live = new Map<string, number>(); private off = newOffset();
  private hands: readonly TrackedHand[] = []; private holds: [Hold | null, Hold | null] = [null, null]; private dual: { dist: number; dir: THREE.Vector3; mid: THREE.Vector3; q: THREE.Quaternion; s: number; t: THREE.Vector3 } | null = null;
  private ghost: { node: GNode; view: NodeView; since: number } | null = null; private preview: NodeView | null = null; private previewKey = '';
  private clay: Clay | null = null; private brushing: Brushing | null = null; private cursor: THREE.Mesh; private pulls: { id: string; slot: Slot }[] = [];
  private pointAt: { x: number; y: number; since: number } | null = null; private menuSlot: Slot | null = null; private menuLost = 0; private muteUntil = 0;
  private spread = 1; private swirl = 0; private rolls: [number | null, number | null] = [null, null]; private shock = { p: new THREE.Vector3(9, 9, 9), t: -9 }; private solidifying = new Map<string, number>();
  private ray = new THREE.Raycaster(); private gizmo: TransformControls; private proxy = new THREE.Object3D(); private gizmoStart: Xf | null = null; private mouse: { x: number; y: number; at: number; drag: Xf | null; from: THREE.Vector3; z: number; moved: boolean; down: boolean; hit: string | null; shift: boolean } = { x: 0, y: 0, at: -1e9, drag: null, from: new THREE.Vector3(), z: 0, moved: false, down: false, hit: null, shift: false };
  private boxes: THREE.LineSegments[] = []; private boxGeo: THREE.BufferGeometry; private rods: THREE.InstancedMesh; private sparks = new SparkPool(360); private time = 0; private now = 0; private offs: (() => void)[]; private starting = false; private abort = new AbortController();

  constructor(private ctx: LabContext, persist: boolean) {
    this.gl = new GenesisRenderer(ctx.stage); this.gl.fit(ctx.view, ctx.quality());
    this.studio = new Studio({ changed: ctx.changed, notify: (notice) => useSession.getState().patch({ notice }), event: (k, d) => { if (k === 'created') ctx.bus.emit('genesis:created', { id: d }); else if (k === 'edited') ctx.bus.emit('genesis:edited', { label: d }); else if (k === 'solidified') ctx.bus.emit('genesis:solidified', { id: d }); }, stopRun: () => this.stop() }, persist);
    const s = this.gl.scene; this.boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.cursor = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 56), new THREE.MeshBasicMaterial({ color: '#7be0ff', side: THREE.DoubleSide, depthTest: false, ...GLOW_BLEND })); this.cursor.renderOrder = 5; this.cursor.visible = false; s.add(this.cursor);
    this.rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), new THREE.MeshStandardMaterial({ metalness: 0.8, roughness: 0.3, color: '#cfe0ff' }), 64); this.rods.count = 0; this.rods.frustumCulled = false; s.add(this.rods);
    this.gizmo = new TransformControls(this.gl.camera, ctx.stage); this.gizmo.size = 0.7; s.add(this.proxy, this.gizmo.getHelper()); this.gizmo.enabled = false; this.gizmo.getHelper().visible = false;
    this.gizmo.addEventListener('mouseDown', () => { const g = this.targets(); if (g.length) { this.gizmoStart = this.newXf(g); this.proxy.userData.p = this.proxy.position.clone(); this.proxy.userData.q = this.proxy.quaternion.clone(); } });
    this.gizmo.addEventListener('objectChange', () => { const x = this.gizmoStart; if (!x) return; x.gt.copy(this.proxy.position).sub(this.proxy.userData.p); x.gq.copy(this.proxy.quaternion).multiply((this.proxy.userData.q as THREE.Quaternion).clone().invert()); const k = this.proxy.scale; if (k.x === k.y && k.y === k.z) { x.gs = clamp(k.x, 0.05, 20); x.axis = -1; } else { x.axis = [k.x, k.y, k.z].findIndex((v) => v !== 1); x.gs = clamp(k.getComponent(Math.max(0, x.axis)), 0.05, 20); } x.t.copy(x.gt); x.q.copy(x.gq); x.s = x.gs; this.apply(x); });
    this.gizmo.addEventListener('mouseUp', () => { if (this.gizmoStart) { this.gizmoStart = null; this.proxy.scale.set(1, 1, 1); this.studio.commit('Transformar'); } });
    const { bus } = ctx;
    this.offs = [bus.on('pinch:start', (e) => this.pinchStart(e)), bus.on('pinch:move', (e) => this.pinchMove(e)), bus.on('pinch:end', (e) => this.release(e, 'pinch', e.cancelled)), bus.on('grab:start', (e) => this.grabStart(e)), bus.on('grab:end', (e) => this.release(e, 'grab', e.cancelled)),
      bus.on('dual:start', (e) => this.dualStart(e)), bus.on('dual:move', (e) => this.dualMove(e)), bus.on('dual:end', (e) => this.dualEnd(e.cancelled))];
    const o = { signal: this.abort.signal }, st = ctx.stage; st.addEventListener('pointerdown', this.onDown, o); window.addEventListener('pointermove', this.onMove, o); window.addEventListener('pointerup', this.onUp, o); st.addEventListener('wheel', this.onWheel, { ...o, passive: false });
  }

  // Coordenadas -------------------------------------------------------------
  /** Ponto da cena (x, y da imagem) no plano de profundidade z, respeitando a perspectiva. */
  private world(x: number, y: number, z = 0): THREE.Vector3 { const c = this.gl.camera.position.z, k = (c - z) / c; return new THREE.Vector3((x - this.ctx.view.aspect / 2) * k, (0.5 - y) * k, z); }
  private toImage(p: THREE.Vector3): { x: number; y: number } { const c = this.gl.camera.position.z, k = c / Math.max(0.1, c - p.z); return { x: p.x * k + this.ctx.view.aspect / 2, y: 0.5 - p.y * k }; }
  private aim(x: number, y: number): THREE.Raycaster { const v = this.ctx.view; this.ray.setFromCamera(new THREE.Vector2(((v.ox + x * v.unit) / v.width) * 2 - 1, 1 - ((v.oy + y * v.unit) / v.height) * 2), this.gl.camera); return this.ray; }
  private hitMesh(x: number, y: number, only?: string): THREE.Intersection | null { const o = only ? [this.views.get(only)?.mesh].filter(Boolean) as THREE.Object3D[] : [...this.views.values()].filter((v) => v.node.visible && !v.node.locked).map((v) => v.mesh); return this.aim(x, y).intersectObjects(o, false)[0] ?? null; }
  /** Elemento sob o ponto. Se o raio passa ao lado, aceita o mais próximo dentro de uma pequena margem. */
  private at(x: number, y: number, margin = 0.05): string | null {
    const h = this.hitMesh(x, y); if (h) return h.object.userData.id as string; let best: string | null = null, bd = margin;
    for (const [id, f] of this.fields) { const n = this.studio.doc.get(id); if (!n || n.locked || !n.visible) continue; const p = this.toImage(f.points.position), d = Math.hypot(p.x - x, p.y - y) - 0.42 * n.scale[0]; if (d < 0 && this.studio.prefs.tool === 'forge') return id; if (d + 0.05 < bd) { bd = d + 0.05; best = id; } }
    for (const [id, v] of this.views) { if (v.node.locked || !v.node.visible) continue; const p = this.toImage(v.root.position), g = v.mesh.geometry.boundingSphere, d = Math.hypot(p.x - x, p.y - y) - (g?.radius ?? 0.3) * Math.max(...v.node.scale) * 0.7; if (d < bd) { bd = d; best = id; } } return best;
  }
  /** Se o elemento faz parte da seleção, move a seleção inteira. */
  private targets(id?: string): string[] { const s = this.studio; if (id) { const t = s.doc.top(id); if (!s.selection.has(t)) s.select(t); } return s.doc.closure([...s.selection].filter((k) => !s.doc.get(k)?.locked)); }

  // Transformação -----------------------------------------------------------
  private newXf(ids: string[]): Xf { const d = this.studio.doc, start = ids.map((i) => d.get(i)!), solid = start.filter((n) => n.kind !== 'group'), pivot = new THREE.Vector3(); solid.forEach((n) => pivot.add(vec(n.pos))); pivot.divideScalar(solid.length || 1); return { ids, start, pivot, t: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1, gt: new THREE.Vector3(), gq: new THREE.Quaternion(), gs: 1, axis: -1, snap: null, lines: [] }; }
  private apply(x: Xf): void {
    const m = new Map(x.start.map((n) => { const off = vec(n.pos).sub(x.pivot); if (x.axis < 0) off.multiplyScalar(x.s); const k = (v: number, i: number) => clamp(v * (x.axis < 0 || x.axis === i ? x.s : 1), 0.02, 3); return [n.id, { pos: v3(off.applyQuaternion(x.q).add(x.pivot).add(x.t)), quat: q4(x.q.clone().multiply(quat(n.quat))), scale: n.kind === 'group' ? n.scale : (n.scale.map(k) as V3) }] as const; })); this.studio.doc.patch(m.keys(), (n) => m.get(n.id)!);
  }
  private smooth(x: Xf, dt: number): void { x.t.lerp(x.gt, damp(24, dt)); x.q.slerp(x.gq, damp(16, dt)); x.s += (x.gs - x.s) * damp(18, dt); this.apply(x); }
  private constrain(t: THREE.Vector3): THREE.Vector3 { const p = this.studio.prefs; if (p.lock) for (const [i, a] of (['x', 'y', 'z'] as const).entries()) if (a !== p.lock) t.setComponent(i, 0); if (p.depth && p.lock !== 'z') t.z = 0; return t; }
  /** Prévia de encaixe e guias de alinhamento para uma peça única em movimento. */
  private assist(x: Xf): void {
    x.snap = null; x.lines = []; const p = this.studio.prefs, d = this.studio.doc; if (!p.snap || x.ids.length !== 1 || p.lock) return; const n = d.get(x.ids[0]); if (!n) return;
    const goal = { ...n, pos: v3(vec(x.start[0].pos).sub(x.pivot).applyQuaternion(x.gq).add(x.pivot).add(x.gt)) }, linked = new Set(d.state.links.filter((l) => l.a === n.id || l.b === n.id).flatMap((l) => [l.a, l.b])), others = d.state.nodes.filter((o) => o.id !== n.id && o.kind === 'part' && !linked.has(o.id)); x.snap = findSnap(goal, others);
    if (!x.snap) { const g = alignGuides(goal.pos, others); x.lines = g.lines; x.gt.add(vec(g.pos).sub(vec(goal.pos))); }
  }
  private settle(x: Xf, cancelled: boolean, label: string): void {
    const s = this.studio, d = s.doc; x.t.copy(x.gt); x.q.copy(x.gq); x.s = x.gs; this.apply(x);
    if (!cancelled && x.snap && d.get(x.snap.other)) { const k = x.snap, id = x.ids[0]; d.patch([id], () => ({ pos: k.pos, quat: k.quat, scale: k.scale })); if (k.link !== 'rigid' ? s.prefs.autoLink : s.prefs.tool === 'kinetic' && s.prefs.autoLink) { d.addLink(s.link(d.get(k.other)!, d.get(id)!, k.link, k)); label = 'Encaixar e conectar'; } else label = 'Encaixar'; const p = this.toImage(vec(k.anchor)); this.sparks.emit(p.x, p.y, 26, 0.5, 160); this.views.get(id)!.u.uHi.value = 2; }
    x.snap = null; s.commit(label);
  }

  // Gestos ------------------------------------------------------------------
  private get dominant(): Slot { return this.studio.prefs.dominant === 'right' ? 1 : 0; }
  private handScale(s: Slot): number { return this.hands.find((h) => h.slot === s)?.scale ?? 0.2; }
  private pinchStart(e: HandEvent): void {
    if (this.menu.open) { if (this.menuSlot === e.slot) { const had = this.menu.open; this.menu.confirm(); if (had && !this.menu.open) this.closeMenu(); this.muteUntil = this.now + 350; } return; } if (this.now < this.muteUntil || this.holds[e.slot]) return;
    const id = this.at(e.x, e.y);
    if (this.sim) { if (id) this.pulls.push({ id, slot: e.slot }); return; }
    if (this.studio.prefs.tool === 'sculpt' && e.slot === this.dominant && id && this.views.has(id)) { this.beginStroke(e.slot, e.x, e.y, id); return; }
    this.begin(e, 'pinch', id);
  }
  private grabStart(e: HandEvent): void { if (this.menu.open) { if (this.menuSlot === e.slot) this.closeMenu(); return; } if (this.sim || this.studio.prefs.tool === 'forge' || this.now < this.muteUntil) return; this.begin(e, 'grab', this.at(e.x, e.y, 0.08)); }
  private begin(e: HandEvent, source: Hold['source'], id: string | null): void {
    if (this.holds[e.slot] || this.ghost) return; const other = this.holds[(1 - e.slot) as Slot]; let xf: Xf;
    if (other) { const same = !id || other.xf.ids.includes(id), c = this.toImage(vec(this.studio.doc.get(other.xf.ids[0])!.pos)); if (!same) { this.studio.selection.clear(); xf = this.newXf(this.targets(id!)); } else if (id || Math.hypot(e.x - c.x, e.y - c.y) < 0.6) xf = other.xf; else return; } else { if (!id) return; xf = this.newXf(this.targets(id)); if (!xf.ids.length) return; }
    const z = xf.pivot.z + xf.gt.z; this.holds[e.slot] = { xf, source, x: e.x, y: e.y, z, w0: this.world(e.x, e.y, z).sub(xf.gt), q0: new THREE.Quaternion(...this.ctx.gestures.gesture(e.slot).quat).invert().multiply(xf.gq.clone()), k0: this.handScale(e.slot), hot: false, mode: source === 'grab' || this.studio.prefs.tool === 'sculpt' ? 'free' : this.studio.prefs.mode };
    if (other?.xf === xf) this.beginDual();
  }
  private pairPoints(): [THREE.Vector3, THREE.Vector3] | null { const [p, q] = this.holds; if (!p || !q) return null; const dz = this.studio.prefs.depth ? 0 : clamp(0.35 * Math.log(this.handScale(1) / this.handScale(0)), -0.25, 0.25); return [this.world(p.x, p.y, -dz), this.world(q.x, q.y, dz)]; }
  private beginDual(): void { const p = this.pairPoints(), x = this.holds[0]?.xf; if (!p || !x) return; const d = p[1].clone().sub(p[0]); this.dual = { dist: Math.max(0.05, Math.hypot(d.x, d.y)), dir: d.normalize(), mid: p[0].add(p[1]).multiplyScalar(0.5), q: x.gq.clone(), s: x.gs, t: x.gt.clone() }; x.snap = null;
    // Escala não uniforme: age no eixo da peça mais alinhado com a linha entre as mãos.
    x.axis = -1; if (!this.studio.prefs.uniform && x.ids.length === 1) { const l = this.dual.dir.clone().applyQuaternion(quat(x.start[0].quat).invert()), a = [Math.abs(l.x), Math.abs(l.y), Math.abs(l.z)]; x.axis = a.indexOf(Math.max(...a)); } }
  private dualStart(e: DualEvent): void {
    const s = this.studio; if (this.holds[0] || this.holds[1] || this.brushing || this.sim || this.menu.open || this.ghost || this.pulls.length || this.now < this.muteUntil) return;
    const c = this.world((e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2);
    if (s.prefs.tool === 'forge') { if (this.fieldCount() >= MAX_FIELDS) { useSession.getState().patch({ notice: `O limite é de ${MAX_FIELDS} formações de partículas por cena. Solidifique ou exclua uma.` }); return; } const n = s.addField(s.prefs.formation, v3(c), clamp(e.distance * 1.3, 0.2, 1.4)); for (const k of [0, 1] as const) { const p = k ? e.b : e.a; this.begin({ slot: k, side: k ? 'right' : 'left', x: p.x, y: p.y }, 'pinch', n.id); } return; }
    const node = s.draft(v3(c), this.ghostSize(e.distance), new THREE.Quaternion(), s.prefs.tool === 'sculpt' ? 'sphere' : s.prefs.shape); this.ghost = { node, view: new NodeView({ ...node, material: 'hologram', glow: 0.7 }, this.gl.scene, true), since: this.now };
  }
  private ghostSize(d: number): number { return clamp(d * 0.95, 0.07, 1.3); }
  private dualMove(e: DualEvent): void { const g = this.ghost; if (!g) return; const s = this.ghostSize(e.distance), dir = new THREE.Vector3(e.b.x - e.a.x, e.a.y - e.b.y, 0).normalize(); if (dir.x < 0) dir.negate(); g.node = { ...g.node, pos: v3(this.world((e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2)), scale: [s, s, s], quat: q4(new THREE.Quaternion().setFromUnitVectors(X, dir)) }; }
  private dualEnd(cancelled: boolean): void { const g = this.ghost; if (!g) return; this.ghost = null; g.view.dispose(); const ready = this.now - g.since > (cancelled ? 900 : 300); if (ready) { const p = this.toImage(vec(g.node.pos)); this.sparks.emit(p.x, p.y, Math.round(50 * this.ctx.quality().particles), 0.6, 200); this.studio.materialize(g.node); } this.muteUntil = this.now + 220; }
  private pinchMove(e: HandEvent): void { const h = this.holds[e.slot]; if (h?.source === 'pinch') { h.x = e.x; h.y = e.y; } if (this.brushing?.slot === e.slot) { this.brushing.x = e.x; this.brushing.y = e.y; } }
  private release(e: HandEvent, source: Hold['source'], cancelled: boolean): void {
    this.pulls = this.pulls.filter((p) => p.slot !== e.slot); if (this.brushing?.slot === e.slot && source === 'pinch') { this.endStroke(); return; }
    const h = this.holds[e.slot]; if (!h || h.source !== source) return; const other = this.holds[(1 - e.slot) as Slot]; this.holds[e.slot] = null;
    if (other?.xf === h.xf) { this.dual = null; const x = h.xf; x.t.copy(x.gt); x.q.copy(x.gq); x.s = x.gs; this.apply(x); this.holds[(1 - e.slot) as Slot] = null; this.begin({ ...e, slot: (1 - e.slot) as Slot, x: other.x, y: other.y }, other.source, x.ids[0]); this.muteUntil = this.now + 60; return; }
    // Perder a mão nunca exclui nem encaixa: a peça para onde estava.
    if (!cancelled && inTrash(h.x, h.y, this.ctx.view)) { this.studio.doc.revert(); this.studio.remove(h.xf.ids); return; } this.settle(h.xf, cancelled, h.mode === 'move' ? 'Mover' : h.mode === 'scale' ? 'Redimensionar' : 'Transformar');
  }

  onTracking({ hands, now }: FrameInput): void {
    this.hands = hands; this.now = now; const p = this.studio.prefs;
    for (const s of [0, 1] as const) {
      const h = this.holds[s], hand = hands.find((x) => x.slot === s); if (!h || hand?.state !== 'tracked') continue; if (h.source === 'grab') { h.x = hand.palm.x; h.y = hand.palm.y; } h.hot = inTrash(h.x, h.y, this.ctx.view); if (this.dual && this.holds[0]?.xf === this.holds[1]?.xf) continue;
      const x = h.xf, z = p.depth && p.lock !== 'z' ? h.z : clamp(h.z + 0.9 * Math.log(hand.scale / h.k0), -0.9, 0.9), w = this.world(h.x, h.y, z), g = this.ctx.gestures.gesture(s);
      if (h.mode === 'move' || h.mode === 'free') x.gt.copy(this.constrain(w.clone().sub(h.w0))); if (h.mode === 'free' || h.mode === 'rotate') x.gq.fromArray(g.quat).multiply(h.q0); if (h.mode === 'scale') x.gs = clamp(Math.exp((w.y - h.w0.y) * 3.2), 0.1, 8);
      if (h.mode === 'rotate' && p.lock) { const e = new THREE.Euler().setFromQuaternion(x.gq); x.gq.setFromAxisAngle(new THREE.Vector3(p.lock === 'x' ? 1 : 0, p.lock === 'y' ? 1 : 0, p.lock === 'z' ? 1 : 0), e[p.lock]); } this.assist(x);
    }
    const pr = this.dual && this.pairPoints(), x = this.holds[0]?.xf;
    if (pr && this.dual && x) { const d = this.dual, v = pr[1].clone().sub(pr[0]); x.gs = clamp((d.s * Math.hypot(v.x, v.y)) / d.dist, 0.08, 12); if (x.axis < 0) x.gq.setFromUnitVectors(d.dir, v.normalize()).multiply(d.q); x.gt.copy(this.constrain(pr[0].add(pr[1]).multiplyScalar(0.5).sub(d.mid))).add(d.t); }
    this.trackMenu(hands, now); if (p.tool === 'forge') this.trackForge(hands);
  }

  // Menu radial -------------------------------------------------------------
  private closeMenu(): void { this.menu.close(); this.menuSlot = null; this.pointAt = null; this.ctx.bus.emit('genesis:menu', { open: false }); }
  /** Apontar só com o indicador e ficar parado abre o menu; durante a navegação, a pinça confirma. */
  private trackMenu(hands: readonly TrackedHand[], now: number): void {
    if (this.menu.open) { const h = hands.find((k) => k.slot === this.menuSlot); if (h?.state !== 'tracked') { if (!this.menuLost) this.menuLost = now; if (now - this.menuLost > 900) this.closeMenu(); return; } this.menuLost = 0; const g = this.ctx.gestures.gesture(h.slot); this.menu.point(h.tips[2], h.tips[3], now, g.pinchStrength > 0.45); if (!this.menu.open) { this.closeMenu(); this.muteUntil = now + 350; } return; }
    this.hover = null; let pointing = false;
    for (const h of hands) { if (h.state !== 'tracked' || !this.ctx.gestures.gesture(h.slot).point || this.holds[h.slot] || this.brushing) continue; pointing = true; const x = h.tips[2], y = h.tips[3]; this.hover = this.at(x, y, 0.03); const p = this.pointAt; if (!p || Math.hypot(x - p.x, y - p.y) > 0.03) this.pointAt = { x, y, since: now }; else if (now - p.since > HOLD_MENU && now > this.muteUntil) { if (this.hover) this.studio.select(this.hover, false); this.openMenu(x, y); this.menuSlot = h.slot; } break; }
    if (!pointing) this.pointAt = null;
  }
  openMenu(x: number, y: number): void {
    const s = this.studio, p = s.prefs, has = s.selection.size > 0, one = s.single, steps = (cur: number, f: (v: number) => void): MenuItem[] => [0, 0.25, 0.5, 0.75, 1].map((v) => ({ label: `${v * 100}%`, active: Math.abs(cur - v) < 0.13, run: () => f(v) }));
    const items: MenuItem[] = [{ label: 'Ferramentas', children: TOOLS.map((t) => ({ label: t.short, active: p.tool === t.id, run: () => this.setTool(t.id) })) },
      p.tool === 'forge' ? { label: 'Formações', children: FORMATIONS.map((f) => ({ label: f.name, active: p.formation === f.id, run: () => { s.set({ formation: f.id }); if (one?.field) s.editField({ type: f.id }); } })) }
        : p.tool === 'sculpt' ? { label: 'Pincéis', children: BRUSHES.map((b) => ({ label: b.name, active: p.brush === b.id, run: () => s.set({ brush: b.id }) })) }
          : { label: 'Objetos', children: (['Básicos', 'Estruturas', 'Mecânica'] as const).map((g) => ({ label: g, children: LIBRARY.filter((l) => l.set === g).map((l) => ({ label: l.name, active: p.shape === l.id, run: () => s.set({ shape: l.id }) })) })) },
      { label: 'Materiais', children: MATERIALS.map((m) => ({ label: m.name, active: (one?.material ?? p.material) === m.id, run: () => s.setMaterial(m.id) })) }, { label: 'Cores', children: COLORS.map((c) => ({ label: ' ', color: c, active: (one?.color ?? p.color) === c, run: () => s.setColor(c) })) },
      { label: 'Transformar', children: [...([['move', 'Mover'], ['free', 'Livre'], ['rotate', 'Girar'], ['scale', 'Escala']] as const).map(([k, l]) => ({ label: l, active: p.mode === k, run: () => s.set({ mode: k }) })), { label: 'Eixo', children: ([null, 'x', 'y', 'z'] as const).map((k) => ({ label: k ? k.toUpperCase() : 'Livre', active: p.lock === k, run: () => s.set({ lock: k }) })) }, { label: 'Vários', active: s.multi, run: () => { s.multi = !s.multi; this.ctx.changed(); } }] },
      { label: 'Intensidade', children: p.tool === 'sculpt' ? steps(p.strength, (strength) => s.set({ strength })) : steps(one?.glow ?? 0.5, (glow) => s.edit('Ajustar brilho', () => ({ glow }))) }];
    if (has) items.push({ label: 'Física', children: [{ label: 'Presa', active: !!one?.physics.fixed, run: () => s.edit('Prender', (n) => ({ physics: { ...n.physics, fixed: true } })) }, { label: 'Solta', active: one ? !one.physics.fixed : false, run: () => s.edit('Soltar', (n) => ({ physics: { ...n.physics, fixed: false } })) }, { label: this.sim ? 'Parar' : 'Ligar', run: () => (this.sim ? this.stop() : void this.play()) }] },
      { label: 'Vida', children: BEHAVIORS.map((b) => ({ label: b.name, active: !!one?.behaviors.some((k) => k.type === b.id), run: () => (one?.behaviors.some((k) => k.type === b.id) ? s.editBehavior(b.id, null) : s.addBehavior(b.id)) })) }, { label: 'Editar', children: [{ label: 'Duplicar', run: () => s.duplicate() }, { label: 'Espelhar', run: () => s.mirror() }, { label: 'Agrupar', run: () => s.group() }, { label: 'Conectar', run: () => s.connect() }, { label: 'Excluir', run: () => s.remove() }, { label: 'Desfazer', run: () => this.undo() }] });
    else items.push({ label: 'Desfazer', run: () => this.undo() });
    this.menu.show(x, y, one ? s.nameOf(one) : 'GENESIS', items); this.menuLost = 0; this.ctx.bus.emit('genesis:menu', { open: true });
  }
  setTool(tool: Studio['prefs']['tool']): void { if (this.sim && tool !== 'kinetic') this.stop(); this.endStroke(); this.clay = null; this.studio.set({ tool }); }
  undo(): void { this.interrupt(); this.studio.doc.undo(); } redo(): void { this.interrupt(); this.studio.doc.redo(); }
  private interrupt(): void { this.stop(); this.brushing = null; if (this.clay) this.views.get(this.clay.id)?.endLive(); this.clay = null; this.holds = [null, null]; this.dual = null; this.gizmoStart = null; }

  // Escultura ---------------------------------------------------------------
  /** Malha contínua com vértices suficientes. A subdivisão só acontece quando a peça ainda é grosseira. */
  private prepare(id: string): Clay | null {
    const n = this.studio.doc.get(id); if (!n || n.kind !== 'part') return null; const src = meshOf(n); if (this.clay?.id === id && this.clay.base === src) return this.clay;
    const b = boxOf(n), size = Math.max(...b.max.map((v, i) => v - b.min[i])), m = src.smooth && src.pos.length / 3 > 2500 ? { pos: src.pos.slice(), idx: src.idx } : subdivide(src, size / 42, 26000), mesh: MeshData = { pos: m.pos === src.pos ? m.pos.slice() : m.pos, idx: m.idx, smooth: true }; return (this.clay = { id, base: src, mesh, nor: normals(mesh.pos, mesh.idx), adj: adjacency(mesh), changed: false });
  }
  private beginStroke(slot: Brushing['slot'], x: number, y: number, id: string): void {
    const h = this.hitMesh(x, y, id), n = this.studio.doc.get(id); if (!h || !n || n.locked) return; this.studio.select(id, false); const c = this.prepare(id), v = this.views.get(id); if (!c || !v) return; v.beginLive(c.mesh, c.nor); v.touch();
    this.brushing = { slot, x, y, roll: slot === 'mouse' ? x : this.ctx.gestures.gesture(slot).roll, center: v.root.worldToLocal(h.point.clone()), plane: h.point.z, last: this.world(x, y, h.point.z) };
  }
  private stroke(dt: number): void {
    const b = this.brushing, c = this.clay, v = c && this.views.get(c.id); if (!b || !c || !v) return; const p = this.studio.prefs, inv = v.root.matrixWorld.clone().invert(), k = (Math.abs(v.node.scale[0]) + Math.abs(v.node.scale[1]) + Math.abs(v.node.scale[2])) / 3, free = p.brush === 'grab' || p.brush === 'stretch' || p.brush === 'twist';
    const now = this.world(b.x, b.y, b.plane), move = now.clone().sub(b.last), delta = v3(now.clone().applyMatrix4(inv).sub(b.last.clone().applyMatrix4(inv))); b.last.copy(now);
    if (!free) { const h = this.hitMesh(b.x, b.y, c.id); if (h) { b.center.copy(v.root.worldToLocal(h.point.clone())); b.plane = h.point.z; } } const roll = b.slot === 'mouse' ? b.x : this.ctx.gestures.gesture(b.slot).roll, turn = b.slot === 'mouse' ? (roll - b.roll) * 5 : Math.atan2(Math.sin(roll - b.roll), Math.cos(roll - b.roll)); b.roll = roll;
    if (free && p.brush !== 'twist' && move.lengthSq() < 1e-10) return; if (p.brush === 'twist' && Math.abs(turn) < 1e-4) return;
    const s: Stroke = { brush: p.brush, center: v3(b.center), radius: p.radius / k, strength: free ? 1 : Math.min(1, p.strength * 2 * dt * 14), delta, axis: v3(new THREE.Vector3(0, 0, 1).transformDirection(inv)), angle: -turn * (0.5 + p.strength) };
    if (sculpt(c.mesh, c.nor, c.adj, s, p.sculptSym)) { c.changed = true; v.touch(); } if (free && p.brush !== 'twist') b.center.add(new THREE.Vector3(...delta));
  }
  private endStroke(): void { const c = this.clay; if (!this.brushing) return; this.brushing = null; if (!c?.changed) { if (c) this.views.get(c.id)?.endLive(); return; } c.changed = false; const mesh: MeshData = { pos: c.mesh.pos.slice(), idx: c.mesh.idx, smooth: true }; c.base = mesh; this.studio.edit(BRUSHES.find((b) => b.id === this.studio.prefs.brush)!.name, () => ({ mesh }), [c.id]); }

  // Partículas --------------------------------------------------------------
  private fieldCount(): number { return this.studio.doc.state.nodes.filter((n) => n.kind === 'field').length; }
  private trackForge(hands: readonly TrackedHand[]): void {
    const act = hands.filter((h) => h.state === 'tracked' && !this.holds[h.slot]); let goal = 1;
    if (act.length) { const ext = act.map((h) => { const g = this.ctx.gestures.gesture(h.slot); return g.fist ? -1 : (g.extension[1] + g.extension[2] + g.extension[3] + g.extension[4]) / 4; }), m = ext.reduce((a, b) => a + b, 0) / ext.length; goal = m < 0 ? 0.32 : 0.8 + 0.4 * m; if (act.length === 2 && m >= 0) goal *= clamp(Math.hypot(act[0].palm.x - act[1].palm.x, act[0].palm.y - act[1].palm.y) / 0.75, 0.45, 1.7); }
    this.spread += (goal - this.spread) * 0.16;
    for (const s of [0, 1] as const) { const h = act.find((k) => k.slot === s); if (!h) { this.rolls[s] = null; continue; } const r = this.ctx.gestures.gesture(s).roll, was = this.rolls[s]; if (was !== null && h.dt > 0) this.swirl = clamp(this.swirl + clamp(Math.atan2(Math.sin(r - was), Math.cos(r - was)), -0.5, 0.5) * 1.4, -4, 4); this.rolls[s] = r; if (Math.hypot(h.palmVel.x, h.palmVel.y) > 2.1 && this.time - this.shock.t > 0.5) this.shock = { p: this.world(h.palm.x, h.palm.y), t: this.time }; }
  }
  private fieldInput(n: GNode, root: THREE.Object3D): FieldInput {
    const inv = root.matrixWorld.clone().invert(), out: FieldInput = { touches: [], spread: 1, swirl: 0, shock: new THREE.Vector3(9, 9, 9), shockAge: 9 }; if (this.studio.prefs.tool !== 'forge') return out; const s = n.field!.touch, z = n.pos[2];
    for (const h of this.hands) if (h.state === 'tracked' && !this.holds[h.slot] && !this.ctx.gestures.gesture(h.slot).fist) for (let i = 0; i < 5; i++) { const p = this.world(h.tips[i * 2], h.tips[i * 2 + 1], z).applyMatrix4(inv); out.touches.push(new THREE.Vector4(p.x, p.y, p.z, s)); }
    if (this.mouse.down && !this.mouse.drag && this.now - this.mouse.at < 4000) { const p = this.world(this.mouse.x, this.mouse.y, z).applyMatrix4(inv); out.touches.push(new THREE.Vector4(p.x, p.y, p.z, s * 3)); }
    out.spread = this.spread; out.swirl = this.swirl; out.shock.copy(this.shock.p).applyMatrix4(inv); out.shockAge = this.time - this.shock.t; return out;
  }
  /** SOLIDIFY: condensa a formação selecionada e troca as partículas por um sólido editável. */
  solidify(): void { const n = this.studio.parts.find((k) => k.kind === 'field'); if (!n) { useSession.getState().patch({ notice: 'Selecione uma formação de partículas para solidificar.' }); return; } if (!this.solidifying.has(n.id)) { this.solidifying.set(n.id, this.time + 0.7); this.fields.get(n.id)?.fade(true); } }
  private finishSolid(): void {
    for (const [id, at] of this.solidifying) { if (this.time < at) continue; this.solidifying.delete(id); const f = this.fields.get(id), n = this.studio.doc.get(id); if (!f || !n) continue; const m = f.toMesh(1 - this.studio.prefs.detail); if (!m) { f.fade(false); useSession.getState().patch({ notice: 'As partículas estão espalhadas demais para formar um sólido. Concentre-as e tente de novo.' }); continue; }
      const mesh: MeshData = { ...m, smooth: true }, part = makePart('sphere', { id: uid(), name: `${n.name} sólida`, pos: n.pos, quat: n.quat, scale: n.scale, mesh, material: this.studio.prefs.material ?? 'liquid', color: n.color, behaviors: n.behaviors }); this.studio.doc.remove([id]); this.studio.insert([part], 'Solidificar'); this.ctx.bus.emit('genesis:solidified', { id: part.id }); }
  }

  // Simulação ---------------------------------------------------------------
  async play(): Promise<void> {
    if (this.sim) { this.paused = false; this.ctx.changed(); return; } if (this.starting) return; this.starting = true; this.endStroke(); this.studio.doc.commit('Transformar'); this.ctx.changed();
    try { const b = visibleBounds(this.ctx.view), s = await Simulation.create(this.studio.doc.state, 0.5 - Math.min(b.bottom, 1) + 0.02); if (this.abort.signal.aborted) { s.dispose(); return; } this.sim = s; this.paused = false; this.holds = [null, null]; this.dual = null; if (s.train.locked.size) useSession.getState().patch({ notice: 'O mecanismo está travado: as conexões exigem velocidades diferentes da mesma peça. As peças travadas aparecem em vermelho.' }); this.ctx.bus.emit('genesis:run', { running: true }); }
    catch (e) { console.error(e); useSession.getState().patch({ notice: 'O motor de física não carregou. Recarregue a página e tente de novo.' }); } finally { this.starting = false; this.ctx.changed(); }
  }
  get loading(): boolean { return this.starting; }
  pause(): void { this.paused = true; this.ctx.changed(); } step(): void { if (!this.sim) { void this.play().then(() => { this.pause(); this.sim?.stepOnce(); }); return; } this.paused = true; this.sim.stepOnce(); this.ctx.changed(); }
  stop(): void { if (!this.sim) return; this.sim.dispose(); this.sim = null; this.paused = false; this.pulls = []; this.ctx.bus.emit('genesis:run', { running: false }); this.ctx.changed(); }
  async restart(): Promise<void> { this.stop(); await this.play(); }

  // Mouse -------------------------------------------------------------------
  private pointer(e: { clientX: number; clientY: number }): [number, number] { const r = this.ctx.stage.getBoundingClientRect(), v = this.ctx.view; return [(e.clientX - r.left - v.ox) / v.unit, (e.clientY - r.top - v.oy) / v.unit]; }
  private onDown = (e: PointerEvent): void => {
    if (e.button !== 0) return; const [x, y] = this.pointer(e), m = this.mouse; Object.assign(m, { x, y, at: this.now, down: true, moved: false, shift: e.shiftKey, drag: null }); if (this.gizmo.axis && this.gizmo.enabled) return;
    if (this.menu.open) { this.menu.confirm(); if (!this.menu.open) this.closeMenu(); return; } const id = this.at(x, y, 0.015); m.hit = id; if (this.sim) return; if (this.studio.prefs.tool === 'sculpt' && id && this.views.has(id)) { this.beginStroke('mouse', x, y, id); return; }
    if (id) { const n = this.studio.doc.get(id)!; m.z = n.pos[2]; m.from.copy(this.world(x, y, m.z)); }
  };
  private onMove = (e: PointerEvent): void => {
    const [x, y] = this.pointer(e), m = this.mouse; if (m.down && Math.hypot(x - m.x, y - m.y) > 0.006) m.moved = true; if (!m.down) { m.x = x; m.y = y; m.at = this.now; if (this.menu.open && this.menuSlot === null) this.menu.point(x, y, this.now); return; } if (this.brushing?.slot === 'mouse') { this.brushing.x = m.x = x; this.brushing.y = m.y = y; return; }
    if (this.sim) { if (m.hit) this.sim.pull(m.hit, this.world(x, y, vec(this.sim.poses.get(m.hit)?.pos ?? [0, 0, 0]).z)); m.x = x; m.y = y; return; } if (this.gizmoStart) return;
    if (m.hit && m.moved && !m.drag && !m.shift) m.drag = this.newXf(this.targets(m.hit)); if (m.drag) { m.drag.gt.copy(this.constrain(this.world(x, y, m.z).sub(m.from))); this.assist(m.drag); } if (m.moved) { m.x = x; m.y = y; } m.at = this.now;
  };
  private onUp = (): void => { const m = this.mouse; if (!m.down) return; m.down = false; if (this.brushing?.slot === 'mouse') { this.endStroke(); return; } if (m.drag) { this.settle(m.drag, false, 'Mover'); m.drag = null; } else if (!m.moved && !this.gizmoStart && !(this.gizmo.axis && this.gizmo.enabled) && this.studio.prefs.tool !== 'sculpt') this.studio.select(m.hit, m.shift || this.studio.multi); m.hit = null; };
  private onWheel = (e: WheelEvent): void => { if (!this.studio.selection.size || this.sim) return; e.preventDefault(); const x = this.newXf(this.targets()); if (!x.ids.length) return; if (e.shiftKey) x.t.z = -e.deltaY * 0.0004; else x.s = Math.exp(-e.deltaY * 0.0009); this.apply(x); clearTimeout(this.wheel); this.wheel = window.setTimeout(() => this.studio.commit(e.shiftKey ? 'Mover' : 'Redimensionar'), 260); };
  private wheel = 0;

  // Quadro ------------------------------------------------------------------
  private sync(): void {
    const s = this.studio.doc.state; if (s === this.seen) return; this.seen = s; const ids = new Set(s.nodes.map((n) => n.id));
    for (const [id, v] of this.views) if (!ids.has(id)) { v.dispose(); this.views.delete(id); this.memory.delete(id); if (this.clay?.id === id) this.clay = null; } for (const [id, f] of this.fields) if (!ids.has(id)) { f.dispose(); this.fields.delete(id); }
    for (const n of s.nodes) {
      if (n.kind === 'part') { const v = this.views.get(n.id); if (!v) this.views.set(n.id, new NodeView(n, this.gl.scene, this.studio.fresh.has(n.id))); else if (v.node !== n) v.set(n); }
      else if (n.kind === 'field') { const f = this.fields.get(n.id); if (!f) { const q = this.ctx.quality().particles, side = q > 0.9 ? 224 : q > 0.5 ? 144 : 80, k = new ParticleField(this.gl.r, n.field!, side); this.fields.set(n.id, k); this.gl.scene.add(k.points); } else f.setSpec(n.field!); }
    } this.studio.fresh.clear(); if (this.clay && meshOf(this.studio.doc.get(this.clay.id) ?? makePart('cube')) !== this.clay.base && !this.brushing) this.clay = null;
  }

  frame({ dt, now, hands }: FrameInput): void {
    this.now = now; this.time += dt; this.hands = hands; const v = this.ctx.view, q = this.ctx.quality(), s = this.studio, d = s.doc, p = s.prefs; this.gl.fit(v, q);
    const moving = new Set<Xf>(); for (const h of this.holds) if (h) moving.add(h.xf); if (this.mouse.drag) moving.add(this.mouse.drag); for (const x of moving) this.smooth(x, dt); const held = new Set([...moving, ...(this.gizmoStart ? [this.gizmoStart] : [])].flatMap((x) => x.ids));
    this.sync(); this.finishSolid(); this.swirl *= Math.exp(-0.7 * dt); if (p.tool !== 'forge') this.spread = 1;
    if (this.sim) { for (const k of this.pulls) { const h = hands.find((x) => x.slot === k.slot), g = this.ctx.gestures.gesture(k.slot), at = this.sim.poses.get(k.id); if (h && at) this.sim.pull(k.id, this.world(g.pinchPoint.x, g.pinchPoint.y, at.pos[2])); } if (!this.paused) this.sim.advance(dt * p.simSpeed); }

    const input: HandsInput = { palms: hands.filter((h) => h.state === 'tracked').map((h) => this.world(h.palm.x, h.palm.y)), fist: hands.some((h) => this.ctx.gestures.gesture(h.slot).fist) }, pos = new THREE.Vector3(), rot = new THREE.Quaternion(), scl = new THREE.Vector3(), alive = p.living && !this.sim;
    const top = (id: string) => s.selection.has(d.top(id)) || s.selection.has(id);
    for (const n of d.state.nodes) {
      if (n.kind === 'group') continue; const pose = this.sim?.poses.get(n.id); pos.fromArray(pose?.pos ?? n.pos); rot.fromArray(pose?.quat ?? n.quat); scl.fromArray(n.scale); let boost = 0;
      // Comportamentos do elemento e de cada grupo que o contém, do mais interno para o mais externo.
      for (let k: GNode | undefined = n, depth = 0; k && depth < 6; k = d.get(k.group), depth++) { const f0 = this.live.get(k.id) ?? 1, goal = alive && !held.has(k.id) && this.clay?.id !== k.id ? 1 : 0, f = f0 + (goal - f0) * damp(6, dt); this.live.set(k.id, f); if (!k.behaviors.length || f < 0.002) continue;
        let m = this.memory.get(k.id); if (!m) this.memory.set(k.id, (m = newMemory())); const base = vec(k.pos), o = evaluate(k.behaviors, base, this.time, dt, input, m, this.off); o.pos.multiplyScalar(f); if (f < 1) o.quat.slerp(new THREE.Quaternion(), 1 - f); o.scale = 1 + (o.scale - 1) * f; boost += o.glow * f;
        if (k === n) { pos.add(o.pos); rot.multiply(o.quat); } else { pos.sub(base).multiplyScalar(o.scale).applyQuaternion(o.quat).add(base).add(o.pos); rot.premultiply(o.quat); } scl.multiplyScalar(o.scale); if (o.emit * f > 0 && Math.random() < o.emit * f * q.particles * dt * 40) { const i = this.toImage(pos), c = new THREE.Color(n.color).getHSL({ h: 0, s: 0, l: 0 }); this.sparks.emit(i.x, i.y, 2, 0.3, c.h * 360); } }
      const view = this.views.get(n.id), jam = this.sim?.train.locked.has(n.id); if (view) { view.u.uRim.value.set(jam ? '#ff3355' : '#7be0ff'); view.frame(this.time, dt, pos, rot, scl, jam ? 1.6 : this.hover === n.id ? 1.2 : held.has(n.id) ? 0.9 : top(n.id) ? 0.5 : 0, boost); }
      const field = this.fields.get(n.id); if (field) { const o = field.points; o.position.copy(pos); o.quaternion.copy(rot); o.scale.copy(scl); o.visible = n.visible; o.updateMatrixWorld(true); field.update(dt, this.fieldInput(n, o), n.color, n.glow + boost * 0.5 + (this.hover === n.id ? 0.3 : 0) + (top(n.id) ? 0.12 : 0), Math.max(1, v.unit / 720) * Math.min(v.dpr, q.dpr) * Math.max(0.6, scl.x)); }
    }
    if (this.ghost) { const g = this.ghost, u = g.view.u.uAppear; g.view.frame(this.time, dt, vec(g.node.pos), quat(g.node.quat), vec(g.node.scale), 0.8, 0.3 + (1 - u.value)); if (u.value < 1) { const c = this.toImage(vec(g.node.pos)), r = g.node.scale[0] * 0.5, a = Math.random() * 7; this.sparks.emit(c.x + Math.cos(a) * r * 1.6, c.y + Math.sin(a) * r * 1.6, 1, 0.05, 200, -Math.cos(a) * r * 2.4, -Math.sin(a) * r * 2.4); } }
    this.stroke(dt); this.showPreview(dt); this.showBrush(); this.showBoxes(); this.showRods(); this.showGizmo(held.size > 0); this.gl.render(); this.overlay(moving);
  }
  private showPreview(dt: number): void { const x = [this.holds[0]?.xf, this.holds[1]?.xf, this.mouse.drag].find((k) => k?.snap), n = x && this.studio.doc.get(x.ids[0]); if (!x?.snap || !n) { this.preview?.dispose(); this.preview = null; this.previewKey = ''; return; } if (this.previewKey !== n.id || !this.preview) { this.preview?.dispose(); this.preview = new NodeView({ ...n, material: 'hologram', color: '#35e6b0', glow: 0.8 }, this.gl.scene, false); this.preview.mesh.raycast = () => {}; this.previewKey = n.id; } this.preview.frame(this.time, dt, vec(x.snap.pos), quat(x.snap.quat), vec(x.snap.scale), 0.6, 0.3); }
  private showBrush(): void {
    const c = this.cursor, p = this.studio.prefs; c.visible = false; if (p.tool !== 'sculpt' || this.menu.open || this.sim) return; let x: number, y: number; const h = this.hands.find((k) => k.slot === this.dominant && k.state === 'tracked');
    if (this.brushing) ({ x, y } = this.brushing); else if (h && this.now - this.mouse.at > 1500) { const g = this.ctx.gestures.gesture(h.slot).pinchPoint; x = g.x; y = g.y; } else if (this.now - this.mouse.at < 4000) ({ x, y } = this.mouse); else return;
    const hit = this.hitMesh(x, y, this.brushing ? this.clay?.id : undefined); if (!hit?.face) return; const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld); c.visible = true; c.position.copy(hit.point).addScaledVector(n, 0.004); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); c.scale.setScalar(p.radius); (c.material as THREE.MeshBasicMaterial).color.set(this.brushing ? '#ffffff' : '#7be0ff');
  }
  private showBoxes(): void {
    const n = this.studio.prefs.tool === 'sculpt' ? [] : this.studio.parts.filter((k) => k.kind === 'part').slice(0, 32); while (this.boxes.length < n.length) { const b = new THREE.LineSegments(this.boxGeo, new THREE.LineBasicMaterial({ color: '#7be0ff', opacity: 0.55, depthTest: false, ...GLOW_BLEND })); b.matrixAutoUpdate = false; b.frustumCulled = false; b.raycast = () => {}; this.gl.scene.add(b); this.boxes.push(b); }
    this.boxes.forEach((b, i) => { const k = n[i]; b.visible = !!k && k.visible; if (!k) return; const o = this.views.get(k.id)?.root ?? this.fields.get(k.id)?.points; if (!o) return; o.updateMatrixWorld(); const { min, max } = boxOf(k); b.matrix.compose(new THREE.Vector3(...min).add(new THREE.Vector3(...max)).multiplyScalar(0.5), new THREE.Quaternion(), new THREE.Vector3(...max).sub(new THREE.Vector3(...min)).multiplyScalar(1.04)).premultiply(o.matrixWorld); (b.material as THREE.LineBasicMaterial).color.set('#7be0ff').multiplyScalar(0.55); b.matrixWorldNeedsUpdate = true; });
  }
  /** Bielas, correias e molas: peças finas em uma única chamada de desenho. */
  private showRods(): void {
    let i = 0; const m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), put = (a: THREE.Vector3, b: THREE.Vector3, r: number) => { if (i >= 64) return; const d = b.clone().sub(a), l = d.length(); if (l < 1e-5) return; this.rods.setMatrixAt(i++, m.compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d.divideScalar(l)), new THREE.Vector3(r, l, r))); }, at = (id: string) => vec(this.sim?.poses.get(id)?.pos ?? this.studio.doc.get(id)!.pos);
    if (this.sim) for (const r of this.sim.rods()) put(vec(r.a).add(new THREE.Vector3(0, 0, 0.045)), vec(r.b), 0.014);
    for (const l of this.studio.doc.state.links) { const a = this.studio.doc.get(l.a), b = this.studio.doc.get(l.b); if (!a || !b || !a.visible || !b.visible) continue; if (l.type === 'belt') { const A = at(a.id), B = at(b.id), ax = spinAxis(a), side = B.clone().sub(A).cross(ax).normalize(); for (const k of [1, -1]) put(A.clone().addScaledVector(side, radiusOf(a) * k), B.clone().addScaledVector(side, radiusOf(b) * k), 0.007); } else if (l.type === 'spring') put(at(a.id), at(b.id), 0.006); else if (l.type === 'crank' && !this.sim) { const A = at(a.id), B = at(b.id), dir = B.clone().sub(A).normalize(); put(A.addScaledVector(dir, (l.value || 0.6) * radiusOf(a)).add(new THREE.Vector3(0, 0, 0.045)), B, 0.014); } }
    this.rods.count = i; this.rods.instanceMatrix.needsUpdate = true;
  }
  private showGizmo(busy: boolean): void {
    const s = this.studio, p = s.prefs, ids = [...s.selection], on = !this.sim && (p.tool === 'builder' || p.tool === 'kinetic') && ids.length > 0 && (!busy || !!this.gizmoStart) && !this.menu.open && this.now - this.mouse.at < 5000 && !this.mouse.drag, h = this.gizmo.getHelper();
    if (!on) { if (this.gizmo.enabled) { this.gizmo.enabled = false; h.visible = false; this.gizmo.detach(); } return; } if (!this.gizmo.enabled) { this.gizmo.enabled = true; h.visible = true; this.gizmo.attach(this.proxy); } this.gizmo.setMode(p.mode === 'rotate' ? 'rotate' : p.mode === 'scale' ? 'scale' : 'translate'); if (this.gizmoStart) return;
    const l = s.parts, c = new THREE.Vector3(); l.forEach((n) => c.add(vec(n.pos))); this.proxy.position.copy(c.divideScalar(l.length || 1)); if (l.length === 1) this.proxy.quaternion.fromArray(l[0].quat); else this.proxy.quaternion.identity(); this.proxy.scale.set(1, 1, 1);
  }

  // Sobreposição 2D ---------------------------------------------------------
  private tag(c: CanvasRenderingContext2D, text: string, x: number, y: number, color = '#eef3ff'): void { const { unit: u, ox, oy } = this.ctx.view, f = Math.max(13, u * 0.0185); c.font = `550 ${f}px "Saira Variable",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(text).width + f * 1.1, X0 = ox + x * u, Y0 = oy + y * u; c.fillStyle = 'rgba(6,9,36,.82)'; c.beginPath(); c.roundRect(X0 - w / 2, Y0 - f * 0.85, w, f * 1.7, f * 0.45); c.fill(); c.fillStyle = color; c.fillText(text, X0, Y0 + f * 0.05); }
  private overlay(moving: Set<Xf>): void {
    const c = this.ctx.c2d, v = this.ctx.view, s = this.studio, d = s.doc, dt = 1 / 60; c.save(); c.globalCompositeOperation = 'lighter'; this.sparks.update(dt); this.sparks.draw(c, v.unit, v.ox, v.oy); c.restore(); c.save();
    for (const x of moving) for (const l of x.lines) { c.strokeStyle = 'rgba(53,230,176,.75)'; c.lineWidth = 1.2; c.setLineDash([5, 6]); c.beginPath(); const p = this.toImage(new THREE.Vector3(l.axis ? 0 : l.at, l.axis ? l.at : 0, 0)); if (l.axis) { c.moveTo(0, v.oy + p.y * v.unit); c.lineTo(v.width, v.oy + p.y * v.unit); } else { c.moveTo(v.ox + p.x * v.unit, 0); c.lineTo(v.ox + p.x * v.unit, v.height); } c.stroke(); c.setLineDash([]); }
    for (const x of moving) if (x.snap) { const p = this.toImage(vec(x.snap.anchor)); this.tag(c, `${x.snap.text}: solte para encaixar`, p.x, p.y - 0.06, '#8dffd9'); }
    const size = (n: GNode) => { const b = boxOf(n); return b.max.map((m, i) => f2((m - b.min[i]) * n.scale[i])).join(' × '); };
    if (this.ghost) { const n = this.ghost.node, p = this.toImage(vec(n.pos)); this.tag(c, `${n.name}  ${size(n)}`, p.x, p.y + n.scale[1] * 0.62 + 0.03); } else if (this.dual && this.holds[0]) { const n = d.get(this.holds[0].xf.ids[0]); if (n && n.kind !== 'group') { const p = this.toImage(vec(n.pos)); this.tag(c, size(n), p.x, p.y + n.scale[1] * 0.6 + 0.03); } }
    if (this.hover && !this.menu.open) { const n = d.get(this.hover); if (n) { const p = this.toImage(vec(n.pos)); this.tag(c, s.nameOf(n), p.x, p.y - Math.max(...n.scale) * 0.6 - 0.02); } }
    if (this.pointAt && !this.menu.open) { const k = clamp((this.now - this.pointAt.since - 150) / (HOLD_MENU - 150)); if (k > 0) { c.beginPath(); c.arc(v.ox + this.pointAt.x * v.unit, v.oy + this.pointAt.y * v.unit, v.unit * 0.028, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); c.strokeStyle = '#7be0ff'; c.lineWidth = 3; c.stroke(); } }
    if (this.sim) for (const id of this.sim.train.speed.keys()) { const n = d.get(id), r = this.sim.rpm(id); if (!n || r === null || (!n.motor.on && n.shape !== 'gear' && n.shape !== 'pulley') || Math.abs(r) < 0.01) continue; const p = this.toImage(vec(n.pos)); if (n.motor.on && d.state.links.some((l) => l.a === id || l.b === id)) continue; this.tag(c, `${f2(Math.abs(r)).replace(',00', '')} rpm ${r * spinAxis(n).z > 0 ? '↺' : '↻'}`, p.x, p.y); }
    const holds = this.holds.filter(Boolean); if (holds.length) drawTrash(c, v, holds.some((h) => h!.hot)); this.menu.draw(c, v.unit, v.ox, v.oy); c.restore();
  }

  // Ciclo de vida -----------------------------------------------------------
  /** Cada repetição da demonstração mostra uma das quatro ferramentas, com as mesmas funções usadas ao vivo. */
  demo(loop: number): void {
    this.interrupt(); const s = this.studio, act = loop % 4; s.doc.load({ nodes: [], links: [], gravity: 0.5 }); s.selection.clear(); this.spread = 1; s.set({ tool: (['builder', 'sculpt', 'forge', 'kinetic'] as const)[act], material: null, color: null, shape: 'torus', formation: 'galaxy' });
    if (act === 0) { const n = makePart('sphere', { pos: [0, -0.12, 0], scale: [0.24, 0.24, 0.24], material: 'liquid', color: '#9fc6ff' }); s.fresh.add(n.id); s.doc.load({ nodes: [n], links: [], gravity: 0.5 }); s.set({ material: 'brushed', color: '#a88bff' }); }
    else if (act === 1) { const n = makePart('sphere', { pos: [0, 0.08, 0], scale: [0.52, 0.52, 0.52], material: 'liquid', color: '#8fb8ff' }); s.fresh.add(n.id); s.doc.load({ nodes: [n], links: [], gravity: 0.5 }); s.set({ brush: 'grab', radius: 0.15, sculptSym: true }); }
    else if (act === 2) s.addField('galaxy', [0, 0.04, 0], 0.95); else { s.example('train'); void this.play(); }
  }
  clear(): void { this.interrupt(); this.studio.selection.clear(); const d = this.studio.doc; if (d.state.nodes.length) { d.set({ nodes: [], links: [] }); d.commit('Limpar cena'); } }
  /** Só para testes e diagnóstico. */
  get stats() { return { views: this.views.size, fields: this.fields.size, geometries: this.gl.r.info.memory.geometries, textures: this.gl.r.info.memory.textures }; }
  dispose(): void {
    this.abort.abort(); this.offs.forEach((f) => f()); clearTimeout(this.wheel); this.endStroke(); void this.studio.dispose(); this.sim?.dispose(); this.sim = null; this.ghost?.view.dispose(); this.preview?.dispose(); for (const v of this.views.values()) v.dispose(); for (const f of this.fields.values()) f.dispose(); this.views.clear(); this.fields.clear();
    this.gizmo.detach(); this.gizmo.dispose(); this.boxes.forEach((b) => (b.material as THREE.Material).dispose()); this.boxGeo.dispose(); this.rods.geometry.dispose(); (this.rods.material as THREE.Material).dispose(); this.rods.dispose(); this.cursor.geometry.dispose(); (this.cursor.material as THREE.Material).dispose(); this.gl.dispose();
  }
}
