import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { QualityLevel } from '../../../core/performance/PerfMonitor';
import type { Viewport } from '../../Experience';
import { GLOW_BLEND } from './blend';

const FOV = 38;
/**
 * Diferente do módulo holográfico, aqui há matéria opaca. O canvas tem alfa pré-multiplicado:
 * sólidos cobrem a câmera e o brilho é somado a ela, na mesma imagem.
 */
export class GenesisRenderer {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 30); readonly canvas = document.createElement('canvas'); readonly r: THREE.WebGLRenderer;
  private composer: EffectComposer; private bloom: UnrealBloomPass; private q: QualityLevel | null = null; private w = 0; private h = 0; private dpr = 0; lost = false; private env: THREE.Texture;

  constructor(stage: HTMLElement) {
    this.canvas.className = 'layer genesis-layer';
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    this.r.setClearColor(0, 0); this.r.toneMapping = THREE.NeutralToneMapping; this.r.toneMappingExposure = 0.95;
    const pm = new THREE.PMREMGenerator(this.r), room = new RoomEnvironment(); this.env = pm.fromScene(room, 0.03).texture; this.scene.environment = this.env; this.scene.environmentIntensity = 0.5; room.dispose(); pm.dispose();
    const key = new THREE.DirectionalLight('#ffffff', 1.55), rim = new THREE.DirectionalLight('#4d7dff', 1.5), low = new THREE.DirectionalLight('#9a5cff', 0.7); key.position.set(-1, 2, 3); rim.position.set(2.5, 1, -1.5); low.position.set(-2, -2, 0.5); this.scene.add(key, rim, low);
    this.composer = new EffectComposer(this.r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.4, 1); Object.assign(this.bloom.blendMaterial, GLOW_BLEND);
    this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.canvas.addEventListener('webglcontextlost', this.onLost); this.canvas.addEventListener('webglcontextrestored', this.onRestored);
    stage.insertBefore(this.canvas, stage.querySelector('.overlay-layer'));
  }
  private onLost = (e: Event) => { e.preventDefault(); this.lost = true; }; private onRestored = () => { this.lost = false; };
  fit(v: Viewport, q: QualityLevel): void {
    const dpr = Math.min(v.dpr, q.dpr);
    if (this.w !== v.width || this.h !== v.height || this.dpr !== dpr || this.q !== q) { this.w = v.width; this.h = v.height; this.dpr = dpr; this.q = q; const samples = q.dpr > 1 ? 4 : 2; for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) if (t.samples !== samples) { t.samples = samples; t.dispose(); } this.r.setPixelRatio(dpr); this.r.setSize(v.width, v.height, false); this.composer.setPixelRatio(dpr); this.composer.setSize(v.width, v.height); }
    const a = v.width / v.height, z = v.height / v.unit / 2 / Math.tan((FOV * Math.PI) / 360); if (this.camera.aspect !== a || this.camera.position.z !== z) { this.camera.aspect = a; this.camera.position.set(0, 0, z); this.camera.updateProjectionMatrix(); } this.camera.updateMatrixWorld();
  }
  render(): void { if (this.lost) return; if (this.q?.bloom) this.composer.render(); else this.r.render(this.scene, this.camera); }
  /** Só a cena 3D, com fundo transparente. A câmera nunca entra na imagem. */
  async snapshot(): Promise<Blob | null> { this.render(); return new Promise((ok) => this.canvas.toBlob(ok, 'image/png')); }
  dispose(): void { this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored); this.env.dispose(); this.bloom.dispose(); this.composer.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.canvas.remove(); }
}
