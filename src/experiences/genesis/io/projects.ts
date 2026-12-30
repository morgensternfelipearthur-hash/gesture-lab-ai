import type { SceneState } from '../model/types';
import { fromFile, toFile, type ProjectFile } from './codec';

export interface ProjectInfo { id: string; name: string; updated: number; count: number }
interface Row extends ProjectInfo { file: ProjectFile }
let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('gesture-lab-genesis', 1); r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; }));
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('projects', mode), r = f(t.objectStore('projects')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error ?? r.error); }); };

export const saveProject = (id: string, name: string, s: SceneState) => run('readwrite', (o) => o.put({ id, name, updated: Date.now(), count: s.nodes.filter((n) => n.kind !== 'group').length, file: toFile(name, s) } satisfies Row));
export async function loadProject(id: string): Promise<{ name: string; scene: SceneState } | null> { const r = (await run('readonly', (o) => o.get(id))) as Row | undefined; return r ? { name: r.name, scene: fromFile(r.file) } : null; }
export async function listProjects(): Promise<ProjectInfo[]> { const r = (await run('readonly', (o) => o.getAll())) as Row[]; return r.map(({ id, name, updated, count }) => ({ id, name, updated, count })).sort((a, b) => b.updated - a.updated); }
export const deleteProject = (id: string) => run('readwrite', (o) => o.delete(id));
