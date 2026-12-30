import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { QualityLevel } from '../../core/performance/PerfMonitor';
import type { Viewport } from '../../experiences/Experience';

const FOV = 38;
/**
 * Renderizador com fundo preto opaco composto sobre a câmera em modo "screen":
 * preto some e só a luz é somada, o que preserva o bloom sem precisar de canal alfa.
 */
export class HoloRenderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 30);
  readonly canvas = document.createElement('canvas');
  private r: THREE.WebGLRenderer; private composer: EffectComposer; private bloom: UnrealBloomPass;
  private q: QualityLevel | null = null; private w = 0; private h = 0; private dpr = 0;
  lost = false;

  constructor(stage: HTMLElement) {
    this.canvas.className = 'layer holo-layer';
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.r.setClearColor(0x000000, 1);
    this.canvas.addEventListener('webglcontextlost', this.onLost); this.canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.composer = new EffectComposer(this.r);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.55, 0.12);
    this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    stage.insertBefore(this.canvas, stage.querySelector('.overlay-layer'));
  }
  private onLost = (e: Event) => { e.preventDefault(); this.lost = true; };
  private onRestored = () => { this.lost = false; };

  /** Ajusta câmera para que o plano z=0 coincida com as coordenadas de cena. */
  fit(v: Viewport, q: QualityLevel): void {
    const dpr = Math.min(v.dpr, q.dpr);
    if (this.w !== v.width || this.h !== v.height || this.dpr !== dpr || this.q !== q) {
      this.w = v.width; this.h = v.height; this.dpr = dpr; this.q = q;
      this.r.setPixelRatio(dpr); this.r.setSize(v.width, v.height, false); this.composer.setPixelRatio(dpr); this.composer.setSize(v.width, v.height);
    }
    const visH = v.height / v.unit;
    this.camera.aspect = v.width / v.height; this.camera.position.set(0, 0, visH / 2 / Math.tan((FOV * Math.PI) / 360)); this.camera.updateProjectionMatrix();
  }
  render(): void { if (this.lost) return; if (this.q?.bloom) this.composer.render(); else this.r.render(this.scene, this.camera); }
  get info() { return this.r.info; }
  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.bloom.dispose(); this.composer.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.canvas.remove();
  }
}
export function hasWebGL2(): boolean {
  try { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; }
}
