import type { GNode, Link, MeshData, SceneState } from '../model/types';

interface JMesh { pos: string; idx: string; smooth?: boolean }
export interface ProjectFile { format: 'genesis'; version: 1; name: string; scene: { nodes: (Omit<GNode, 'mesh'> & { mesh: string | null })[]; links: Link[]; gravity: number }; meshes: Record<string, JMesh> }
const enc = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const dec = (s: string) => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b.buffer; };

/** Projeto completo em JSON. Malhas repetidas são gravadas uma vez só. */
export function toFile(name: string, s: SceneState): ProjectFile {
  const ids = new Map<MeshData, string>(), meshes: Record<string, JMesh> = {};
  const nodes = s.nodes.map((n) => { let mesh: string | null = null; if (n.mesh) { mesh = ids.get(n.mesh) ?? `m${ids.size}`; if (!ids.has(n.mesh)) { ids.set(n.mesh, mesh); meshes[mesh] = { pos: enc(n.mesh.pos), idx: enc(n.mesh.idx), smooth: n.mesh.smooth }; } } return { ...n, mesh }; });
  return { format: 'genesis', version: 1, name, scene: { nodes, links: [...s.links], gravity: s.gravity }, meshes };
}
export function fromFile(f: ProjectFile): SceneState {
  if (f?.format !== 'genesis' || !Array.isArray(f.scene?.nodes)) throw new Error('Este arquivo não é um projeto do GENESIS.');
  const meshes = new Map(Object.entries(f.meshes ?? {}).map(([k, m]) => { const pos = new Float32Array(dec(m.pos)), idx = new Uint32Array(dec(m.idx)), n = pos.length / 3; if (idx.some((i) => i >= n) || pos.some((v) => !Number.isFinite(v))) throw new Error('O arquivo tem uma malha corrompida.'); return [k, { pos, idx, smooth: m.smooth }] as const; }));
  const ok = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every((v) => Number.isFinite(v));
  const nodes = f.scene.nodes.filter((n) => typeof n.id === 'string' && ok(n.pos, 3) && ok(n.quat, 4) && ok(n.scale, 3)).map((n) => ({ ...n, mesh: n.mesh ? meshes.get(n.mesh) ?? null : null })), has = new Set(nodes.map((n) => n.id));
  return { nodes, links: (f.scene.links ?? []).filter((l) => has.has(l.a) && has.has(l.b)), gravity: Number.isFinite(f.scene.gravity) ? f.scene.gravity : 0.5 };
}
