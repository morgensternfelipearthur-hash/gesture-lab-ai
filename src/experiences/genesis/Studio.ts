import * as THREE from 'three';
import { readJson, writeJson } from '../../utils/storage';
import type { BrushId } from './geometry/sculpt';
import { FORMATIONS } from './forge/formations';
import { fromFile, toFile, type ProjectFile } from './io/codec';
import { exportAs, importMesh, type ExportFormat } from './io/exchange';
import { deleteProject, listProjects, loadProject, saveProject, type ProjectInfo } from './io/projects';
import { newBehavior } from './living/behaviors';
import { Doc, uid } from './model/Doc';
import { boxOf, isRotor, LIBRARY, shapeDef } from './model/library';
import { alignTo, arrayOf, boolean, duplicate, makeField, makePart, mirror, quat, v3, vec, worldBox, type ArrayMode, type BooleanOp } from './model/ops';
import { findSnap, meshPhase, spinAxis, suggestLink } from './model/snap';
import type { Axis, Behavior, BehaviorId, FieldSpec, FormationId, GNode, Link, LinkId, MaterialId, ShapeId, ToolId, V3 } from './model/types';

export type Mode = 'move' | 'free' | 'rotate' | 'scale';
export interface Prefs {
  tool: ToolId; shape: ShapeId; formation: FormationId; material: MaterialId | null; color: string | null; mode: Mode; lock: Axis | null; depth: boolean; uniform: boolean; snap: boolean; symmetric: boolean;
  brush: BrushId; radius: number; strength: number; sculptSym: boolean; detail: number; living: boolean; simSpeed: number; dominant: 'right' | 'left'; autoLink: boolean;
}
const PREFS: Prefs = { tool: 'builder', shape: 'cube', formation: 'galaxy', material: null, color: null, mode: 'move', lock: null, depth: true, uniform: true, snap: true, symmetric: false, brush: 'pull', radius: 0.09, strength: 0.5, sculptSym: false, detail: 0.5, living: true, simSpeed: 1, dominant: 'right', autoLink: true };
export const TOOLS: readonly { id: ToolId; name: string; short: string }[] = [{ id: 'builder', name: 'Spatial Builder', short: 'Construir' }, { id: 'sculpt', name: 'Digital Sculpt', short: 'Esculpir' }, { id: 'forge', name: 'Particle Forge', short: 'Partículas' }, { id: 'kinetic', name: 'Kinetic Engineering', short: 'Mecanismos' }];
export const COLORS = ['#38b6ff', '#5b7cff', '#a45bff', '#ff4fb0', '#ff5a5a', '#ffb13b', '#35e6b0', '#e8eefc'] as const;
export const EXAMPLES = [{ id: 'train', name: 'Trem de engrenagens' }, { id: 'piston', name: 'Pistão e manivela' }, { id: 'arm', name: 'Braço e pêndulo' }] as const;
export type ExampleId = (typeof EXAMPLES)[number]['id'];
const KEY = 'gesture-lab:genesis', LAST = 'gesture-lab:genesis-project';

export interface StudioHooks { changed(): void; notify(text: string): void; event(kind: 'created' | 'edited' | 'solidified' | 'run', data: string): void; stopRun(): void }

/** Estado e comandos do GENESIS. Mãos, mouse, teclado e interface passam todos por aqui. */
export class Studio {
  readonly doc = new Doc(); prefs: Prefs; selection = new Set<string>(); multi = false;
  project = { id: uid('p'), name: 'Projeto sem nome' }; saved: 'saved' | 'pending' | 'error' | 'empty' = 'empty'; projects: ProjectInfo[] = []; busy = '';
  /** Elementos recém-criados surgem com a animação de formação. */
  readonly fresh = new Set<string>(); private timer = 0;

  constructor(private hooks: StudioHooks, readonly persist: boolean) {
    this.prefs = { ...PREFS, ...(persist ? readJson<Partial<Prefs>>(KEY, {}) : {}) }; if (!LIBRARY.some((s) => s.id === this.prefs.shape)) this.prefs.shape = 'cube';
    this.doc.onCommit = (label) => { if (label) this.hooks.event('edited', label); this.prune(); this.queueSave(); this.hooks.changed(); };
    if (persist) void this.restore();
  }
  private async restore(): Promise<void> { try { this.projects = await listProjects(); const id = readJson<string | null>(LAST, null) ?? this.projects[0]?.id; const p = id ? await loadProject(id) : null; if (p && !this.doc.state.nodes.length) { this.project = { id: id!, name: p.name }; this.doc.load(p.scene); this.saved = 'saved'; } } catch (e) { console.warn('Projetos locais indisponíveis', e); this.saved = 'error'; } this.hooks.changed(); }
  set(p: Partial<Prefs>): void { this.prefs = { ...this.prefs, ...p }; if (this.persist) writeJson(KEY, this.prefs); this.hooks.changed(); }

  // Seleção -----------------------------------------------------------------
  select(id: string | null, add = this.multi): void { if (!add) this.selection.clear(); if (id) { const t = this.doc.top(id); if (add && this.selection.has(t)) this.selection.delete(t); else this.selection.add(t); } this.hooks.changed(); }
  selectOnly(ids: Iterable<string>): void { this.selection = new Set(ids); this.hooks.changed(); }
  private prune(): void { for (const id of [...this.selection]) if (!this.doc.get(id)) this.selection.delete(id); }
  get chosen(): GNode[] { return [...this.selection].map((i) => this.doc.get(i)!).filter(Boolean); }
  get parts(): GNode[] { return this.doc.leaves(this.selection); }
  get single(): GNode | null { const c = this.chosen; return c.length === 1 ? c[0] : null; }

  // Criação -----------------------------------------------------------------
  draft(pos: V3, scale: number, q: THREE.Quaternion, shape = this.prefs.shape): GNode {
    const o: Partial<GNode> = { pos, scale: [scale, scale, scale], quat: [q.x, q.y, q.z, q.w] }; if (this.prefs.material) o.material = this.prefs.material; if (this.prefs.color) o.color = this.prefs.color; return makePart(shape, o);
  }
  insert(nodes: GNode[], label: string): void { nodes.forEach((n) => this.fresh.add(n.id)); this.doc.add(...nodes); this.selection = new Set(nodes.filter((n) => !n.group || !nodes.some((g) => g.id === n.group)).map((n) => n.id)); this.doc.commit(label); this.hooks.event('created', nodes[0].id); }
  /** Finaliza uma peça materializada pelas mãos; com simetria, cria também o par espelhado. */
  materialize(n: GNode): void { const out = [n]; if (this.prefs.symmetric && Math.abs(n.pos[0]) > 0.04) out.push(...mirror([n])); this.insert(out, `Criar ${n.name}`); }
  private spot(): V3 { const k = this.doc.state.nodes.length; return [((k % 5) - 2) * 0.24, 0.1 - Math.floor((k % 15) / 5) * 0.2, 0]; }
  addShape(shape = this.prefs.shape): void { this.materialize(this.draft(this.spot(), shape === 'sphere' ? 0.34 : 0.3, new THREE.Quaternion(), shape)); }
  addField(type = this.prefs.formation, pos: V3 = [0, 0.05, 0], size = 0.7): GNode { const n = makeField(type, FORMATIONS.find((f) => f.id === type)!.name, { pos, scale: [size, size, size], quat: [0.29, 0, 0.09, 0.953], ...(this.prefs.color ? { color: this.prefs.color } : {}) }); this.insert([n], `Criar ${n.name}`); return n; }

  // Edição ------------------------------------------------------------------
  edit(label: string, f: (n: GNode) => Partial<GNode>, ids: Iterable<string> = this.parts.map((n) => n.id), commit = true): void { this.doc.patch(ids, f); if (commit) this.doc.commit(label); else this.hooks.changed(); }
  commit(label: string): void { this.doc.commit(label); }
  setMaterial(material: MaterialId): void { this.set({ material }); if (this.selection.size) this.edit('Trocar material', () => ({ material })); }
  setColor(color: string): void { this.set({ color }); if (this.selection.size) this.edit('Trocar cor', () => ({ color })); }
  remove(ids: Iterable<string> = this.selection): void { const k = [...ids]; if (!k.length) return; this.doc.remove(k); this.doc.commit(k.length > 1 ? 'Excluir peças' : 'Excluir peça'); }
  duplicate(): void { const n = this.doc.closure(this.selection).map((i) => this.doc.get(i)!); if (n.length) this.insert(duplicate(n, (k) => ({ pos: [k.pos[0] + 0.08, k.pos[1] - 0.06, k.pos[2]] })), 'Duplicar'); }
  mirror(): void { const n = this.doc.closure(this.selection).map((i) => this.doc.get(i)!); if (!n.length) return; const c = worldBox(this.parts); this.insert(mirror(n, Math.abs(c.getCenter(new THREE.Vector3()).x) > 0.04 ? 0 : c.max.x + 0.02), 'Espelhar'); }
  group(): void { if (this.selection.size < 2) return; const id = uid('g'), c = worldBox(this.parts).getCenter(new THREE.Vector3()), g: GNode = { ...makePart('cube'), id, kind: 'group', name: 'Grupo', pos: v3(c), scale: [1, 1, 1] }; const ids = [...this.selection]; this.doc.patch(ids, () => ({ group: id })); this.doc.add(g); this.selection = new Set([id]); this.doc.commit('Agrupar'); }
  ungroup(): void { const g = this.chosen.filter((n) => n.kind === 'group'); if (!g.length) return; const ids = new Set(g.map((n) => n.id)), kids = this.doc.state.nodes.filter((n) => n.group && ids.has(n.group)); this.doc.set({ nodes: this.doc.state.nodes.filter((n) => !ids.has(n.id)).map((n) => (n.group && ids.has(n.group) ? { ...n, group: this.doc.get(n.group)?.group ?? null } : n)) }); this.selection = new Set(kids.map((k) => k.id)); this.doc.commit('Separar grupo'); }
  array(mode: ArrayMode, count: number, axis: Axis, spacing: number): void { const n = this.doc.closure(this.selection).map((i) => this.doc.get(i)!); if (!n.length) return; if (n.length * count > 160) { this.hooks.notify('Repetição grande demais. O limite é de 160 peças por vez.'); return; } const keep = [...this.selection], out = arrayOf(n, mode, count, axis, spacing); this.insert(out, 'Repetir'); keep.forEach((k) => this.selection.add(k)); this.hooks.changed(); }
  align(axis: Axis): void { const p = this.parts; if (p.length < 2) return; const m = alignTo(p, p[0], axis); this.edit(`Alinhar em ${axis.toUpperCase()}`, (n) => ({ pos: m.get(n.id) ?? n.pos })); }
  async boolean(op: BooleanOp): Promise<void> {
    const p = this.parts.filter((n) => n.kind === 'part'); if (p.length !== 2 || this.busy) { this.hooks.notify('Selecione exatamente duas peças sólidas.'); return; } this.busy = 'Calculando'; this.hooks.changed(); await new Promise((r) => setTimeout(r, 20));
    try { const r = await boolean(p[0], p[1], op); if ('error' in r) this.hooks.notify(r.error); else if (this.doc.get(p[0].id) === p[0] && this.doc.get(p[1].id) === p[1]) { const n = { ...p[0], id: uid(), name: { union: 'União', subtract: 'Diferença', intersect: 'Interseção' }[op], mesh: r.mesh, pos: r.pos, quat: [0, 0, 0, 1], scale: [1, 1, 1], group: null, motor: { on: false, rpm: 0 } } as GNode; this.doc.remove(p.map((k) => k.id)); this.insert([n], n.name); } }
    catch (e) { console.error(e); this.hooks.notify('Não foi possível combinar estas peças. Afaste-as um pouco e tente de novo.'); } finally { this.busy = ''; this.hooks.changed(); }
  }

  // Conexões ----------------------------------------------------------------
  private points(n: GNode): THREE.Vector3[] { const m = new THREE.Matrix4().compose(vec(n.pos), quat(n.quat), vec(n.scale)); if (n.shape === 'arm' && !n.mesh) { const x = 0.5 - n.params.width / 2; return [new THREE.Vector3(x, 0, 0).applyMatrix4(m), new THREE.Vector3(-x, 0, 0).applyMatrix4(m)]; } if (isRotor(n) || n.shape === 'lever') return [vec(n.pos)]; const { min, max } = boxOf(n), out = [vec(n.pos)]; for (let k = 0; k < 3; k++) for (const s of [min, max]) { const p = new THREE.Vector3(); p.setComponent(k, s[k]); out.push(p.applyMatrix4(m)); } return out; }
  link(a: GNode, b: GNode, type: LinkId, at?: { anchor: V3; axis: V3 }): Link {
    let anchor = at?.anchor, best = Infinity; if (!anchor) for (const p of this.points(a)) for (const q of this.points(b)) { const d = p.distanceTo(q); if (d < best) { best = d; anchor = v3(p.clone().add(q).multiplyScalar(0.5)); } }
    const hinge = [b, a].find((n) => n.shape === 'arm' || n.shape === 'lever' || isRotor(n)) ?? b, line = vec(b.pos).sub(vec(a.pos)); if (line.lengthSq() < 1e-8) line.set(0, 1, 0);
    return { id: uid('l'), type, a: a.id, b: b.id, anchor: anchor!, axis: at?.axis ?? v3(type === 'prismatic' ? line.normalize() : spinAxis(hinge)), limits: null, drive: 0, value: type === 'spring' ? 0.5 : 0.6 };
  }
  connect(type?: LinkId): void {
    const p = this.parts.filter((n) => n.kind === 'part'); if (p.length !== 2) { this.hooks.notify('Selecione duas peças para conectar.'); return; } let [a, b] = p; const t = type ?? suggestLink(a, b);
    if (this.doc.state.links.some((l) => (l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id))) { this.hooks.notify('Estas peças já estão conectadas.'); return; }
    if (t === 'gear' && (a.shape !== 'gear' || b.shape !== 'gear')) { this.hooks.notify('A transmissão por dentes precisa de duas engrenagens.'); return; } if (['belt', 'shaft'].includes(t) && !(isRotor(a) && isRotor(b))) { this.hooks.notify('Esta conexão precisa de duas peças que giram: engrenagem, roda, polia, eixo ou motor.'); return; }
    if (t === 'crank') { const k = p.find((n) => n.shape === 'piston'), r = p.find((n) => isRotor(n)); if (!k || !r) { this.hooks.notify('A biela liga um pistão a uma peça que gira.'); return; } [a, b] = [r, k]; }
    let at: { anchor: V3; axis: V3 } | undefined;
    if (t === 'gear' || t === 'shaft' || t === 'crank') { const s = findSnap(b, [a], 9); if (s && s.link === t) { this.doc.patch([b.id], () => ({ pos: s.pos, quat: s.quat, scale: s.scale })); at = s; } }
    this.doc.addLink(this.link(a, this.doc.get(b.id)!, t, at)); if (['revolute', 'prismatic', 'spring'].includes(t) && b.physics.fixed) this.doc.patch([b.id], (n) => ({ physics: { ...n.physics, fixed: false } })); this.doc.commit('Conectar');
  }
  editLink(id: string, p: Partial<Link>, commit = true): void { this.doc.set({ links: this.doc.state.links.map((l) => (l.id === id ? { ...l, ...p } : l)) }); if (commit) this.doc.commit('Ajustar conexão'); else this.hooks.changed(); }
  unlink(id: string): void { this.doc.set({ links: this.doc.state.links.filter((l) => l.id !== id) }); this.doc.commit('Desconectar'); }

  // Comportamentos ----------------------------------------------------------
  addBehavior(type: BehaviorId): void { this.edit('Adicionar comportamento', (n) => (n.behaviors.some((b) => b.type === type) ? {} : { behaviors: [...n.behaviors, newBehavior(type)] }), this.selection); }
  editBehavior(type: BehaviorId, p: Partial<Behavior> | null, commit = true): void { this.edit(p ? 'Ajustar comportamento' : 'Remover comportamento', (n) => ({ behaviors: p ? n.behaviors.map((b) => (b.type === type ? { ...b, ...p } : b)) : n.behaviors.filter((b) => b.type !== type) }), this.selection, commit); }
  editField(p: Partial<FieldSpec>, commit = true): void { this.edit('Ajustar partículas', (n) => (n.field ? { field: { ...n.field, ...p }, ...(p.type ? { name: FORMATIONS.find((f) => f.id === p.type)!.name } : {}) } : {}), undefined, commit); }

  // Projetos ----------------------------------------------------------------
  private queueSave(): void { if (!this.persist) return; this.saved = 'pending'; clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.save(), 1200); }
  async save(): Promise<void> { if (!this.persist) return; clearTimeout(this.timer); const { id, name } = this.project; try { await saveProject(id, name, this.doc.state); writeJson(LAST, id); this.projects = await listProjects(); this.saved = 'saved'; } catch (e) { console.warn(e); this.saved = 'error'; } this.hooks.changed(); }
  private swap(id: string, name: string, s: Parameters<Doc['load']>[0]): void { this.hooks.stopRun(); this.selection.clear(); this.project = { id, name }; this.doc.load(s); if (this.persist) writeJson(LAST, id); this.hooks.changed(); }
  async create(): Promise<void> { if (this.saved === 'pending') await this.save(); this.swap(uid('p'), 'Projeto sem nome', { nodes: [], links: [], gravity: 0.5 }); this.saved = 'empty'; this.hooks.changed(); }
  async open(id: string): Promise<void> { if (this.saved === 'pending') await this.save(); try { const p = await loadProject(id); if (p) { this.swap(id, p.name, p.scene); this.saved = 'saved'; } } catch (e) { this.hooks.notify((e as Error).message); } this.hooks.changed(); }
  rename(name: string): void { this.project = { ...this.project, name: name.slice(0, 60) || 'Projeto sem nome' }; this.queueSave(); this.hooks.changed(); }
  async copyProject(): Promise<void> { await this.save(); this.project = { id: uid('p'), name: `${this.project.name} (cópia)`.slice(0, 60) }; await this.save(); }
  async deleteProject(id: string): Promise<void> { await deleteProject(id); this.projects = await listProjects(); if (id === this.project.id) await this.create(); this.hooks.changed(); }
  async exportFile(f: ExportFormat | 'json'): Promise<{ blob: Blob; name: string } | null> { const base = this.project.name.normalize('NFD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'genesis'; try { return { blob: f === 'json' ? new Blob([JSON.stringify(toFile(this.project.name, this.doc.state))], { type: 'application/json' }) : await exportAs(f, this.doc.state.nodes), name: `${base}.${f}` }; } catch (e) { this.hooks.notify((e as Error).message); return null; } }
  async importFile(file: File): Promise<void> { try { if (/\.json$/i.test(file.name)) { const f = JSON.parse(await file.text()) as ProjectFile, s = fromFile(f); if (this.saved === 'pending') await this.save(); this.swap(uid('p'), f.name || 'Projeto importado', s); await this.save(); } else this.insert([await importMesh(file.name, await file.arrayBuffer())], 'Importar'); } catch (e) { console.warn(e); this.hooks.notify(e instanceof SyntaxError ? 'O arquivo JSON está corrompido.' : (e as Error).message || 'Não foi possível ler o arquivo.'); } }

  /** Montagens prontas para estudar e modificar. */
  example(id: ExampleId): void {
    const out: GNode[] = [], links: Link[] = [], part = (s: ShapeId, pos: V3, scale: number | V3, o: Partial<GNode> = {}) => { const n = makePart(s, { pos, scale: typeof scale === 'number' ? [scale, scale, scale] : scale, ...o }); out.push(n); return n; }, tie = (a: GNode, b: GNode, t: LinkId, o: Partial<Link> = {}) => links.push({ ...this.link(a, b, t), ...o });
    const gear = (teeth: number, from: GNode, angle: number, color: string) => { const k = from.scale[0], d = ((teeth + Math.round(from.params.teeth)) * 0.04 * k) / 2, n = makePart('gear', { pos: [from.pos[0] + Math.cos(angle) * d, from.pos[1] + Math.sin(angle) * d, from.pos[2]], scale: [k, k, from.scale[2]], params: { teeth, thickness: 0.12 }, color }); n.quat = meshPhase(from, n); n.name = `Engrenagem ${teeth}`; out.push(n); tie(from, n, 'gear'); return n; };
    if (id === 'train') { const m = part('motor', [-0.5, 0.0, -0.13], 0.2, { color: '#8fa3c7' }), a = part('gear', [-0.5, 0.0, 0], [0.32, 0.32, 0.46], { params: { teeth: 16, thickness: 0.12 }, color: '#7fd4ff', name: 'Engrenagem 16' }); tie(m, a, 'shaft'); const b = gear(32, a, 0.35, '#b9c8e8'), c = gear(12, b, -0.5, '#a88bff'); gear(24, c, 0.55, '#7fd4ff'); }
    else if (id === 'piston') { const m = part('motor', [-0.32, -0.08, -0.19], 0.26, { color: '#8fa3c7', motor: { on: true, rpm: 45 } }), w = part('wheel', [-0.32, -0.08, 0], 0.4, { color: '#7fd4ff' }), p = part('piston', [0.22, -0.08, 0], 0.5, { color: '#b9c8e8', quat: [0, 0, -Math.SQRT1_2, Math.SQRT1_2] }); part('tube', [0.38, -0.08, 0], [0.5, 0.42, 0.5], { material: 'glass', color: '#9fdcff', quat: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }); tie(m, w, 'shaft'); tie(w, p, 'crank', { value: 0.7 }); }
    else { const base = part('cylinder', [0, 0.27, 0], [0.16, 0.1, 0.16], { color: '#8fa3c7' }), loose = { fixed: false, density: 1, friction: 0.4, bounce: 0.2 }, a = part('arm', [0.142, 0.27, 0.09], 0.34, { color: '#7fd4ff', physics: loose }), b = part('arm', [0.426, 0.27, 0.13], 0.34, { color: '#a88bff', physics: loose }), s = part('sphere', [0.568, 0.27, 0.13], 0.12, { material: 'emissive', color: '#ff4fb0', physics: { ...loose, density: 2 } }); links.push({ ...this.link(base, a, 'revolute', { anchor: [0, 0.27, 0.05], axis: [0, 0, 1] }) }, { ...this.link(a, b, 'revolute', { anchor: [0.284, 0.27, 0.11], axis: [0, 0, 1] }) }, this.link(b, s, 'rigid', { anchor: s.pos, axis: [0, 1, 0] })); }
    out.forEach((n) => this.fresh.add(n.id)); this.doc.set({ nodes: [...this.doc.state.nodes, ...out], links: [...this.doc.state.links, ...links] }); this.selection.clear(); this.doc.commit(`Montar ${EXAMPLES.find((e) => e.id === id)!.name.toLowerCase()}`); this.hooks.event('created', out[0].id);
  }
  nameOf(n: GNode): string { return n.kind === 'part' && !n.mesh ? n.name || shapeDef(n.shape).name : n.name; }
  async dispose(): Promise<void> { clearTimeout(this.timer); if (this.persist && this.saved === 'pending') await saveProject(this.project.id, this.project.name, this.doc.state).catch(() => {}); }
}
