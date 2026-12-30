import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { QualityLevel } from '../../core/performance/PerfMonitor';
import type { Body } from '../../graphics/physics/bodies';
import { orbitFragment, orbitVertex, shellFragment, shellVertex } from '../../graphics/shaders/hologram';
import { damp } from '../../utils/math';
import { shape, type ShapeKind } from './shapes';

export interface Part { kind: ShapeKind; seed: number; pos: THREE.Vector3; quat: THREE.Quaternion; scale: number }
const MAX_GHOSTS = 10;
const ADD = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false } as const;

/** Um objeto da cena: corpo físico + representação holográfica. Combinar objetos só soma `parts`. */
export class HoloObject {
  readonly root = new THREE.Group();
  readonly body: Body;
  /** Estado desejado pelas mãos; o estado visível o persegue suavemente. */
  readonly targetPos = new THREE.Vector3();
  readonly targetQuat = new THREE.Quaternion();
  targetScale: number;
  scale: number;
  pulse = 0;
  private model = new THREE.Group();
  private ghosts: THREE.LineSegments[] = [];
  private history: THREE.Matrix4[] = Array.from({ length: MAX_GHOSTS * 2 }, () => new THREE.Matrix4());
  private histAt = 0; private histTime = 0; private motion = 0;
  private uniforms = {
    uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uPulse: { value: 0 }, uGlow: { value: 1 }, uHit: { value: new THREE.Vector3() }, uHitAge: { value: 9 },
  };
  private line: LineMaterial;
  private disposables: { dispose(): void }[] = [];

  constructor(readonly id: number, readonly parts: Part[], public hue: number, pos: THREE.Vector3, quat: THREE.Quaternion, scale: number, private scene: THREE.Scene, q: QualityLevel) {
    this.scale = this.targetScale = scale;
    this.targetPos.copy(pos); this.targetQuat.copy(quat);
    this.body = { id, pos: [pos.x, pos.y, pos.z], vel: [0, 0, 0], quat: [quat.x, quat.y, quat.z, quat.w], ang: [0, 0, 0], radius: scale / 2, held: false };
    this.line = new LineMaterial({ linewidth: 2.4, ...ADD });
    this.disposables.push(this.line);
    this.build(q); this.setHue(hue);
    this.root.add(this.model); this.root.matrixAutoUpdate = true; scene.add(this.root);
    this.syncRoot(); this.history.forEach((m) => m.copy(this.root.matrix));
  }
  get name(): string { return this.parts.length > 1 ? `Combinado (${this.parts.length})` : ''; }

  private build(q: QualityLevel): void {
    const pts: number[] = [], v = new THREE.Vector3(), m = new THREE.Matrix4();
    const shell = new THREE.ShaderMaterial({ vertexShader: shellVertex, fragmentShader: shellFragment, uniforms: this.uniforms, side: THREE.DoubleSide, ...ADD });
    this.disposables.push(shell);
    for (const p of this.parts) {
      const s = shape(p.kind, p.seed); m.compose(p.pos, p.quat, v.setScalar(p.scale));
      const t = new THREE.Vector3();
      for (let i = 0; i < s.edges.length; i += 3) { t.fromArray(s.edges, i).applyMatrix4(m); pts.push(t.x, t.y, t.z); }
      if (s.shell) { const mesh = new THREE.Mesh(s.shell, shell); mesh.applyMatrix4(m); this.model.add(mesh); }
      const cloud = p.kind === 'particles', n = Math.round((cloud ? 1500 : 110) * q.particles), seed = new Float32Array(n * 4).map(() => Math.random());
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      const mat = new THREE.ShaderMaterial({ vertexShader: orbitVertex, fragmentShader: orbitFragment, uniforms: { ...this.uniforms, uSize: { value: cloud ? 16 : 13 }, uCloud: { value: cloud ? 1 : 0 } }, ...ADD });
      const dots = new THREE.Points(g, mat); dots.frustumCulled = false; dots.applyMatrix4(m); this.model.add(dots); this.disposables.push(g, mat);
    }
    const lg = new LineSegmentsGeometry().setPositions(pts), lines = new LineSegments2(lg, this.line); lines.frustumCulled = false; this.model.add(lines);
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.disposables.push(lg, gg);
    for (let i = 0; i < MAX_GHOSTS; i++) {
      const gm = new THREE.LineBasicMaterial({ opacity: 0, ...ADD }), gl = new THREE.LineSegments(gg, gm);
      gl.matrixAutoUpdate = false; gl.frustumCulled = false; gl.visible = false; this.scene.add(gl); this.ghosts.push(gl); this.disposables.push(gm);
    }
  }
  setHue(h: number): void {
    this.hue = h; const c = this.uniforms.uColor.value.setHSL(h / 360, 1, 0.56);
    this.line.color.copy(c).lerp(new THREE.Color(1, 1, 1), 0.18); this.ghosts.forEach((g) => (g.material as THREE.LineBasicMaterial).color.copy(c));
  }
  /** Onda de luz a partir de um ponto do mundo. */
  hit(world: THREE.Vector3, strength = 1): void { this.uniforms.uHit.value.copy(this.root.worldToLocal(world.clone())); this.uniforms.uHitAge.value = 0; this.pulse = Math.max(this.pulse, strength); }

  private syncRoot(): void {
    const b = this.body; this.root.position.fromArray(b.pos); this.root.quaternion.fromArray(b.quat); this.root.scale.setScalar(this.scale); this.root.updateMatrix(); this.root.updateMatrixWorld(true);
  }

  update(now: number, dt: number, selected: boolean, q: QualityLevel, px: number): void {
    const b = this.body;
    if (b.held) {
      const p0 = this.root.position.clone(), q0 = this.root.quaternion.clone();
      const pos = p0.clone().lerp(this.targetPos, damp(26, dt)), rot = q0.clone().slerp(this.targetQuat, damp(18, dt));
      if (dt > 0) {
        const k = damp(12, dt), d = rot.clone().multiply(q0.invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
        const a = 2 * Math.acos(Math.min(1, d.w)), s = Math.sqrt(Math.max(1e-9, 1 - d.w * d.w)), ax = [d.x, d.y, d.z], dv = [pos.x - p0.x, pos.y - p0.y, pos.z - p0.z];
        for (let i = 0; i < 3; i++) { b.vel[i] += k * (dv[i] / dt - b.vel[i]); b.ang[i] += k * ((ax[i] / s) * (a / dt) - b.ang[i]); }
      }
      b.pos = [pos.x, pos.y, pos.z]; b.quat = [rot.x, rot.y, rot.z, rot.w];
    }
    this.scale += (this.targetScale - this.scale) * damp(20, dt); b.radius = this.scale / 2;
    this.pulse *= Math.exp(-2.8 * dt);
    this.syncRoot();
    const u = this.uniforms; u.uTime.value = now / 1000; u.uPulse.value = this.pulse; u.uHitAge.value += dt; u.uGlow.value = (selected ? 1.15 : 0.85) + 0.1 * Math.sin(now / 480 + this.id);
    this.line.linewidth = (selected || b.held ? 3 : 2.1) * px + this.pulse * 2; this.line.opacity = 0.9;
    this.trail(now, dt, q.ghosts);
  }
  /** Rastro: cópias do contorno em poses anteriores, como na referência. Some quando o objeto para. */
  private trail(now: number, dt: number, count: number): void {
    const b = this.body, speed = Math.hypot(...b.vel) + 0.22 * Math.hypot(...b.ang);
    this.motion += (Math.min(1, speed * 0.9) - this.motion) * damp(6, dt);
    if (now - this.histTime > 16) { this.histTime = now; this.histAt = (this.histAt + 1) % this.history.length; this.history[this.histAt].copy(this.root.matrix); }
    this.ghosts.forEach((g, i) => {
      g.visible = i < count && this.motion > 0.02; if (!g.visible) return;
      const at = (this.histAt - Math.round(((i + 1) * (this.history.length - 1)) / count) + this.history.length * 2) % this.history.length;
      g.matrix.copy(this.history[at]); g.matrixWorldNeedsUpdate = true; (g.material as THREE.LineBasicMaterial).opacity = 0.5 * this.motion * (1 - i / count);
    });
  }
  dispose(): void { this.scene.remove(this.root, ...this.ghosts); this.disposables.forEach((d) => d.dispose()); }
}
