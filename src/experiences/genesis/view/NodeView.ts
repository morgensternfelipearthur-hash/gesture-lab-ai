import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { normals } from '../geometry/meshes';
import { boxOf, meshOf } from '../model/library';
import type { GNode, MeshData } from '../model/types';
import { makeMaterial, nodeUniforms, type MaterialSet } from './materials';

/** Geometrias por malha, com contagem de uso: cópias de uma peça compartilham os mesmos buffers na GPU. */
const pool = new Map<MeshData, { geo: THREE.BufferGeometry; wire: THREE.BufferGeometry | null; uses: number }>();
function acquire(m: MeshData) {
  let e = pool.get(m);
  if (!e) {
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1));
    if (m.smooth) g.setAttribute('normal', new THREE.BufferAttribute(normals(m.pos, m.idx), 3)); else { const c = toCreasedNormals(g, 0.62); g.dispose(); g = c; }
    g.computeBoundingSphere(); e = { geo: g, wire: null, uses: 0 }; pool.set(m, e);
  }
  e.uses++; return e;
}
function release(m: MeshData) { const e = pool.get(m); if (e && --e.uses <= 0) { e.geo.dispose(); e.wire?.dispose(); pool.delete(m); } }
export const poolSize = () => pool.size;

export class NodeView {
  readonly root = new THREE.Group(); readonly mesh = new THREE.Mesh(); readonly u = nodeUniforms(); node!: GNode;
  private data: MeshData | null = null; private mat: MaterialSet | null = null; private wire: THREE.LineSegments | null = null; private live: THREE.BufferGeometry | null = null; private born = 0;

  constructor(n: GNode, scene: THREE.Scene, animate: boolean) { this.root.add(this.mesh); this.root.userData.id = n.id; this.mesh.userData.id = n.id; scene.add(this.root); this.set(n); this.u.uAppear.value = animate ? 0 : 1; this.born = animate ? 1 : 0; }
  set(n: GNode): void {
    const old = this.node; this.node = n; const d = meshOf(n);
    if (d !== this.data) { this.endLive(); if (this.data) release(this.data); this.data = d; this.mesh.geometry = acquire(d).geo; const b = boxOf(n); this.u.uLow.value = b.min[1]; this.u.uHigh.value = b.max[1]; this.dropWire(); }
    if (!old || old.material !== n.material) { this.mat?.dispose(); this.mat = makeMaterial(n.material, this.u); this.mesh.material = this.mat.main; this.dropWire(); this.mat.setColor(n.color, n.glow); } else if (old.color !== n.color || old.glow !== n.glow) this.mat!.setColor(n.color, n.glow);
    if (this.mat!.wire && !this.wire) { const e = pool.get(d)!; if (d.idx.length < 90000) { e.wire ??= new THREE.EdgesGeometry(this.mesh.geometry, d.smooth ? 12 : 18); this.wire = new THREE.LineSegments(e.wire, this.mat!.wire); this.root.add(this.wire); } }
  }
  private dropWire(): void { if (this.wire) { this.root.remove(this.wire); this.wire = null; } }
  /** Geometria temporária para esculpir: os vértices são atualizados no lugar. */
  beginLive(m: MeshData, nor: Float32Array): void { this.endLive(); const g = (this.live = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeBoundingSphere(); this.mesh.geometry = g; if (this.wire) this.wire.visible = false; }
  touch(): void { const g = this.live; if (!g) return; g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; g.computeBoundingSphere(); }
  endLive(): void { if (!this.live) return; this.live.dispose(); this.live = null; if (this.data) this.mesh.geometry = pool.get(this.data)!.geo; if (this.wire) this.wire.visible = true; }
  frame(t: number, dt: number, pos: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3, hi: number, boost: number): void {
    if (this.born) { this.u.uAppear.value = Math.min(1, this.u.uAppear.value + dt / 0.9); if (this.u.uAppear.value >= 1) this.born = 0; }
    this.root.position.copy(pos); this.root.quaternion.copy(q); this.root.scale.copy(s); this.root.visible = this.node.visible; this.u.uTime.value = t; this.u.uHi.value += (hi - this.u.uHi.value) * Math.min(1, dt * 14); this.u.uBoost.value = boost;
    if (this.wire) this.wire.visible = !this.live && this.u.uAppear.value > 0.6;
  }
  dispose(): void { this.endLive(); if (this.data) release(this.data); this.mat?.dispose(); this.root.removeFromParent(); }
}
