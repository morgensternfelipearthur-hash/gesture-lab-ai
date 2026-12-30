import * as THREE from 'three';
import { bounds, weld } from '../geometry/meshes';
import { meshOf } from '../model/library';
import { makePart, matrixOf } from '../model/ops';
import type { GNode, MeshData } from '../model/types';
import { exportMaterial } from '../view/materials';

export type ExportFormat = 'glb' | 'gltf' | 'obj' | 'stl';
/** Cena só com malhas e materiais padrão, na pose construída. Partículas não têm superfície e ficam de fora. */
export function exportScene(nodes: readonly GNode[]): THREE.Scene {
  const s = new THREE.Scene(), groups = new Map<string, THREE.Group>(); for (const n of nodes) if (n.kind === 'group') { const g = new THREE.Group(); g.name = n.name; groups.set(n.id, g); }
  for (const n of nodes) { if (n.kind === 'group') { (groups.get(n.group ?? '') ?? s).add(groups.get(n.id)!); continue; } if (n.kind !== 'part' || !n.visible) continue;
    const m = meshOf(n); let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos.slice(), 3)); g.setIndex(new THREE.BufferAttribute(m.idx.slice(), 1)); if (!m.smooth) { const k = g.toNonIndexed(); g.dispose(); g = k; } g.computeVertexNormals();
    const o = new THREE.Mesh(g, exportMaterial(n.material, n.color, n.glow)); o.name = n.name; matrixOf(n).decompose(o.position, o.quaternion, o.scale); (groups.get(n.group ?? '') ?? s).add(o); }
  s.updateMatrixWorld(true); return s;
}
export async function exportAs(f: ExportFormat, nodes: readonly GNode[]): Promise<Blob> {
  const s = exportScene(nodes); if (!nodes.some((n) => n.kind === 'part' && n.visible)) throw new Error('Não há sólidos na cena para exportar. Solidifique as partículas ou crie uma peça.');
  if (f === 'obj') { const { OBJExporter } = await import('three/addons/exporters/OBJExporter.js'); return new Blob([new OBJExporter().parse(s)], { type: 'text/plain' }); }
  if (f === 'stl') { const { STLExporter } = await import('three/addons/exporters/STLExporter.js'); return new Blob([new STLExporter().parse(s, { binary: true }) as unknown as ArrayBuffer], { type: 'model/stl' }); }
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'), r = await new GLTFExporter().parseAsync(s, { binary: f === 'glb' }); return f === 'glb' ? new Blob([r as ArrayBuffer], { type: 'model/gltf-binary' }) : new Blob([JSON.stringify(r)], { type: 'model/gltf+json' });
}
/** Lê GLB, GLTF, OBJ ou STL como uma peça editável, centrada e em tamanho confortável. */
export async function importMesh(name: string, data: ArrayBuffer): Promise<GNode> {
  const ext = name.split('.').pop()!.toLowerCase(); let root: THREE.Object3D;
  if (ext === 'stl') { const { STLLoader } = await import('three/addons/loaders/STLLoader.js'); root = new THREE.Mesh(new STLLoader().parse(data)); }
  else if (ext === 'obj') { const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js'); root = new OBJLoader().parse(new TextDecoder().decode(data)); }
  else if (ext === 'glb' || ext === 'gltf') { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); root = (await new GLTFLoader().parseAsync(data, '')).scene; } else throw new Error('Formato não aceito. Use JSON, GLB, GLTF, OBJ ou STL.');
  root.updateMatrixWorld(true); const pos: number[] = [], v = new THREE.Vector3();
  root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count; for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld); pos.push(v.x, v.y, v.z); } });
  if (pos.length < 9) throw new Error('O arquivo não tem nenhuma superfície.'); if (pos.length > 1_800_000) throw new Error('O modelo é grande demais (limite de 200 mil triângulos).');
  const b = bounds(new Float32Array(pos)), k = 1 / (Math.max(...b.max.map((x, i) => x - b.min[i])) || 1); for (let i = 0; i < pos.length; i++) pos[i] = (pos[i] - (b.min[i % 3] + b.max[i % 3]) / 2) * k; const mesh: MeshData = weld(pos, null);
  return makePart('cube', { name: name.replace(/\.[^.]+$/, '').slice(0, 40), mesh, material: 'clay', color: '#c9d6ff', scale: [0.45, 0.45, 0.45] });
}
type Host = { use(n: 'downloads'): Promise<{ save(f: { filename: string; data: Blob }): Promise<unknown> } | null> };
/** Link comum no site; dentro de uma página do Claude, o navegador bloqueia o link e o salvamento passa pelo visualizador. */
export async function download(b: Blob, name: string): Promise<void> {
  const host = (globalThis as { claude?: Host }).claude;
  if (host?.use) { const d = await host.use('downloads'); if (d) { try { await d.save({ filename: name, data: b }); } catch (e) { console.warn('Download não concluído', e); } return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
