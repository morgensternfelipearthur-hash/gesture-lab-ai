import type { GNode, Link, SceneState } from './types';
import { EMPTY_SCENE } from './types';

const LIMIT = 80;
let counter = 0;
export const uid = (p = 'n') => `${p}${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/**
 * Documento imutável com histórico. Cada estado compartilha com o anterior tudo que não mudou
 * (inclusive malhas), então guardar 80 passos custa pouco e desfazer é só voltar a referência.
 */
export class Doc {
  state: SceneState = EMPTY_SCENE;
  private base: SceneState = EMPTY_SCENE;
  private past: { state: SceneState; label: string }[] = [];
  private future: { state: SceneState; label: string }[] = [];
  private index = new Map<string, GNode>(); private indexed: SceneState | null = null;
  onCommit: ((label: string) => void) | null = null;
  onChange: (() => void) | null = null;

  get(id: string | null | undefined): GNode | undefined {
    if (this.indexed !== this.state) { this.index = new Map(this.state.nodes.map((n) => [n.id, n])); this.indexed = this.state; }
    return id ? this.index.get(id) : undefined;
  }
  /** Edição ao vivo, ainda fora do histórico. */
  set(next: Partial<SceneState>): void { this.state = { ...this.state, ...next }; this.onChange?.(); }
  patch(ids: Iterable<string>, f: (n: GNode) => Partial<GNode>): void {
    const s = new Set(ids); this.set({ nodes: this.state.nodes.map((n) => (s.has(n.id) ? { ...n, ...f(n) } : n)) });
  }
  add(...n: GNode[]): void { this.set({ nodes: [...this.state.nodes, ...n] }); }
  addLink(l: Link): void { this.set({ links: [...this.state.links, l] }); }
  /** Remove elementos, os membros de grupos removidos e as conexões que ficariam soltas. */
  remove(ids: Iterable<string>): void {
    const s = new Set(this.closure(ids)); let nodes = this.state.nodes.filter((n) => !s.has(n.id));
    nodes = nodes.filter((n) => n.kind !== 'group' || nodes.some((m) => m.group === n.id));
    this.set({ nodes, links: this.state.links.filter((l) => !s.has(l.a) && !s.has(l.b)) });
  }
  /** Elementos e tudo que está dentro deles. */
  closure(ids: Iterable<string>): string[] {
    const out = new Set(ids); let grew = true;
    while (grew) { grew = false; for (const n of this.state.nodes) if (n.group && out.has(n.group) && !out.has(n.id)) { out.add(n.id); grew = true; } }
    return [...out];
  }
  leaves(ids: Iterable<string>): GNode[] { return this.closure(ids).map((i) => this.get(i)!).filter((n) => n && n.kind !== 'group'); }
  /** Grupo mais externo que contém o elemento. */
  top(id: string): string { let n = this.get(id); while (n?.group && this.get(n.group)) n = this.get(n.group); return n?.id ?? id; }

  commit(label: string): boolean {
    if (this.state === this.base) return false;
    this.past.push({ state: this.base, label }); if (this.past.length > LIMIT) this.past.shift();
    this.future = []; this.base = this.state; this.onCommit?.(label); return true;
  }
  /** Abandona edições ao vivo que não foram confirmadas. */
  revert(): void { this.state = this.base; this.onChange?.(); }
  undo(): string | null { this.revert(); const p = this.past.pop(); if (!p) return null; this.future.push({ state: this.state, label: p.label }); this.jump(p.state); return p.label; }
  redo(): string | null { this.revert(); const f = this.future.pop(); if (!f) return null; this.past.push({ state: this.state, label: f.label }); this.jump(f.state); return f.label; }
  private jump(s: SceneState): void { this.state = this.base = s; this.onChange?.(); this.onCommit?.(''); }
  get canUndo(): string | null { return this.past[this.past.length - 1]?.label ?? null; }
  get canRedo(): string | null { return this.future[this.future.length - 1]?.label ?? null; }
  load(s: SceneState): void { this.past = []; this.future = []; this.state = this.base = s; this.onChange?.(); }
}
