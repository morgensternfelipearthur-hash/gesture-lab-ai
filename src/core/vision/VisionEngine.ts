import type { VisionFrame } from '../../types';
import type { Delegate, DetectResult, Landmarkers } from './landmarkers';
import type { WorkerReply, WorkerRequest } from './vision.worker';

export interface VisionStatus { where: 'worker' | 'main'; delegate: Delegate }
const INPUT_WIDTH = 640;
const INIT_TIMEOUT = 45000;

/**
 * Conduz a inferência no próprio ritmo, separado da renderização.
 * Só existe um quadro em voo: se a máquina é lenta, quadros são pulados em vez de enfileirados.
 */
export class VisionEngine {
  onFrame: ((f: VisionFrame) => void) | null = null;
  onError: ((message: string) => void) | null = null;
  status: VisionStatus | null = null;
  wantFace = false;
  wantHands = true;
  private worker: Worker | null = null;
  private local: Landmarkers | null = null;
  private busy = false; private id = 0; private running = false; private errors = 0;
  private pending: { t: number; aspect: number } | null = null;
  private rvfc = 0; private timer = 0; private lastSent = 0; private lastHands = 0; private faceState: 'none' | 'loading' | 'ready' | 'failed' = 'none';
  private lastMedia = -1;

  constructor(private video: HTMLVideoElement, private base: string) {}

  async init(delegate: Delegate): Promise<void> {
    if (this.status) return;
    if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
      try { await this.initWorker(delegate); return; }
      catch (e) { console.warn('Worker de visão indisponível; usando a thread principal.', e); this.worker?.terminate(); this.worker = null; }
    }
    const { Landmarkers } = await import('./landmarkers');
    this.local = await Landmarkers.create(this.base, delegate, false);
    this.status = { where: 'main', delegate: this.local.delegate };
  }

  private initWorker(delegate: Delegate): Promise<void> {
    return new Promise((resolve, reject) => {
      const w = (this.worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' }));
      const to = setTimeout(() => reject(new Error('tempo esgotado ao iniciar o worker')), INIT_TIMEOUT);
      w.onerror = (e) => { clearTimeout(to); reject(new Error(e.message || 'falha no worker')); };
      w.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === 'ready') { clearTimeout(to); this.status = { where: 'worker', delegate: data.delegate }; resolve(); }
        else if (data.type === 'error' && data.stage === 'init') { clearTimeout(to); reject(new Error(data.message)); }
        else this.onWorker(data);
      };
      this.post({ type: 'init', base: this.base, delegate });
    });
  }
  private post(m: WorkerRequest, tr: Transferable[] = []): void { this.worker?.postMessage(m, tr); }

  private onWorker(m: WorkerReply): void {
    if (m.type === 'result') this.deliver(m);
    else if (m.type === 'face-ready') this.faceState = 'ready';
    else if (m.type === 'error') {
      if (m.stage === 'face') { this.faceState = 'failed'; this.onError?.('O modelo de rosto não carregou. As mãos continuam funcionando.'); }
      else { this.busy = false; this.fail(m.message); }
    }
  }
  private fail(message: string): void {
    console.error(message);
    if (++this.errors === 20) this.onError?.('O rastreamento falhou repetidamente. Reinicie a câmera ou use o modo CPU nas configurações.');
  }

  start(): void { if (!this.running) { this.running = true; this.schedule(); } }
  stop(): void {
    this.running = false; clearTimeout(this.timer);
    if (this.rvfc && 'cancelVideoFrameCallback' in this.video) this.video.cancelVideoFrameCallback(this.rvfc);
  }

  private schedule(): void {
    if (!this.running) return;
    if ('requestVideoFrameCallback' in this.video) {
      this.rvfc = this.video.requestVideoFrameCallback((now, meta) => { this.grab(meta.captureTime ?? now); this.schedule(); });
    } else {
      // Sem rVFC: sonda o relógio do vídeo para não reanalisar o mesmo quadro.
      this.timer = window.setTimeout(() => {
        const v = this.video as HTMLVideoElement;
        if (v.currentTime !== this.lastMedia) { this.lastMedia = v.currentTime; this.grab(performance.now()); }
        this.schedule();
      }, 12);
    }
  }

  private async grab(t: number): Promise<void> {
    const now = performance.now(), v = this.video;
    if (this.busy || !v.videoWidth || v.paused) return;
    // Frequência adaptativa: sem mãos em cena há 2 s, analisa a ~15 Hz para poupar energia.
    if (now - this.lastHands > 2000 && now - this.lastSent < 62) return;
    this.busy = true; this.lastSent = now;
    if (this.wantFace && this.faceState === 'none') this.loadFace();
    const face = this.wantFace && this.faceState === 'ready';
    this.pending = { t, aspect: v.videoWidth / v.videoHeight };
    try {
      if (this.worker) {
        const w = Math.min(INPUT_WIDTH, v.videoWidth), h = Math.round((w * v.videoHeight) / v.videoWidth);
        const bitmap = await createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' });
        this.post({ type: 'frame', id: ++this.id, bitmap, t, hands: this.wantHands, face }, [bitmap]);
      } else if (this.local) this.deliver(this.local.detect(v, t, this.wantHands, face));
      else this.busy = false;
    } catch (e) { this.busy = false; this.fail(String(e)); }
  }

  private loadFace(): void {
    this.faceState = 'loading';
    if (this.worker) this.post({ type: 'face' });
    else this.local?.ensureFace().then(() => (this.faceState = 'ready'), () => { this.faceState = 'failed'; this.onError?.('O modelo de rosto não carregou.'); });
  }

  private deliver(r: DetectResult): void {
    this.busy = false; this.errors = 0;
    const p = this.pending;
    if (!this.running || !p) return;
    if (r.hands.length) this.lastHands = performance.now();
    this.onFrame?.({ t: p.t, aspect: p.aspect, hands: r.hands, face: r.face, faceRan: r.faceRan, handMs: r.handMs, faceMs: r.faceMs });
  }

  dispose(): void { this.stop(); this.worker?.terminate(); this.worker = null; this.local?.close(); this.local = null; this.status = null; this.faceState = 'none'; }
}
