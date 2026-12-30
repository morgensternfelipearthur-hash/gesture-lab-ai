import { AudioEngine } from '../audio/AudioEngine';
import { meanLuma, readEnvironment } from '../core/calibration/environment';
import { createLabBus, type LabBus, type LabEvents } from '../core/events/labEvents';
import { GestureEngine, gestureLabel } from '../core/gestures/GestureEngine';
import { PerfMonitor, QUALITY, QualityGovernor, type QualityLevel } from '../core/performance/PerfMonitor';
import { HandTracker, toScene } from '../core/tracking/HandTracker';
import { HAND_BONES } from '../core/tracking/handTopology';
import { OneEuroPoints } from '../core/tracking/OneEuroFilter';
import { CameraError, CameraSource } from '../core/vision/CameraSource';
import { VisionEngine } from '../core/vision/VisionEngine';
import { DEMO_ASPECT, demoFrame } from '../demo/scripts';
import { AirStrings } from '../experiences/air-strings/AirStrings';
import type { Experience, FrameInput, LabContext, Viewport } from '../experiences/Experience';
import { useSession } from '../stores/session';
import { stepsOf, useSettings, type Settings } from '../stores/settings';
import type { ExperienceId, TrackedHand, VisionFrame } from '../types';

const DEMO_INTERVAL = 1000 / 30, FACE_HOLD = 400;

/**
 * Liga captura → inferência → rastreamento → gestos → experiência → desenho.
 * Vive fora do React: a interface só recebe um resumo cinco vezes por segundo.
 */
export class LabRuntime {
  readonly bus: LabBus = createLabBus();
  readonly gestures = new GestureEngine(this.bus);
  readonly audio = new AudioEngine();
  readonly perf = new PerfMonitor();
  experience: Experience | null = null;
  private tracker = new HandTracker();
  private camera: CameraSource; private vision: VisionEngine;
  private video = document.createElement('video'); private canvas = document.createElement('canvas'); private c2d: CanvasRenderingContext2D;
  private view: Viewport = { width: 1, height: 1, dpr: 1, aspect: DEMO_ASPECT, unit: 1, ox: 0, oy: 0 };
  private governor = new QualityGovernor(); private quality: QualityLevel = QUALITY.medium; private ctx: LabContext;
  private hands: readonly TrackedHand[] = []; private isNew = false; private pendingT: number | null = null;
  private face = new Float32Array(478 * 3); private faceSeen = -1e9; private faceFilter = new OneEuroPoints(478, 3, 2.5, 14);
  private raf = 0; private last = 0; private lastUi = 0; private lastSlow = 0; private luma: number | null = null; private lumaCtx: CanvasRenderingContext2D | null;
  private demo: { start: number; last: number; loop: number; preview: boolean } | null = null;
  private ro: ResizeObserver; private unsub: () => void; private logId = 0; private switching = 0; private disposed = false;

  constructor(readonly stage: HTMLElement) {
    this.video.className = 'layer camera-layer'; this.canvas.className = 'layer overlay-layer'; stage.append(this.video, this.canvas);
    this.c2d = this.canvas.getContext('2d')!;
    const lc = document.createElement('canvas'); lc.width = 32; lc.height = 18; this.lumaCtx = lc.getContext('2d', { willReadFrequently: true });
    this.camera = new CameraSource(this.video);
    this.camera.onLost = () => { this.vision.stop(); this.tracker.reset(); this.hands = []; this.gestures.update([], performance.now()); useSession.getState().patch({ error: 'disconnected', status: 'idle' }); };
    this.vision = new VisionEngine(this.video, new URL(import.meta.env.BASE_URL, document.baseURI).href);
    this.vision.onFrame = (f) => this.ingest(f);
    this.vision.onError = (notice) => useSession.getState().patch({ notice });
    this.ctx = { bus: this.bus, gestures: this.gestures, audio: this.audio, c2d: this.c2d, stage, view: this.view, quality: () => this.quality, changed: () => useSession.setState((s) => ({ scene: s.scene + 1 })) };
    this.audio.onState = (audio) => useSession.getState().patch({ audio });
    this.bus.onAny((t, p) => this.record(t, p));
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(stage); this.resize();
    this.unsub = useSettings.subscribe((s, p) => this.applySettings(s, p)); this.applySettings(useSettings.getState());
    document.addEventListener('visibilitychange', this.onVisibility);
    this.raf = requestAnimationFrame(this.loop);
  }

  // Ciclo de vida -----------------------------------------------------------
  async startCamera(): Promise<void> {
    const ui = useSession.getState();
    ui.patch({ status: 'loading', statusText: 'Aguardando permissão da câmera', error: null });
    this.stopDemo();
    try {
      // O clique que chama este método também autoriza o áudio.
      const audio = this.audio.start().catch((e) => console.warn('Áudio indisponível', e));
      await this.camera.start(useSettings.getState().cameraId || undefined).catch((e: CameraError) => {
        if (e.kind === 'not-found' && useSettings.getState().cameraId) { useSettings.getState().set({ cameraId: '' }); return this.camera.start(); } throw e;
      });
      ui.patch({ statusText: 'Carregando os modelos de visão (cerca de 25 MB na primeira vez)' });
      await Promise.all([audio, this.vision.init(useSettings.getState().delegate)]);
      if (this.disposed) return;
      this.resetTracking(); this.perf.reset(); this.stage.dataset.source = 'camera'; this.resize(); this.vision.start();
      ui.patch({ status: 'running', view: 'live' });
      await this.setExperience(ui.experience, true);
    } catch (e) {
      this.camera.stop(); this.stage.dataset.source = 'none';
      const kind = e instanceof CameraError ? e.kind : null;
      ui.patch({ status: 'idle', error: kind, notice: kind ? null : 'Os modelos de visão não carregaram. Recarregue a página. Se continuar, use o Chrome ou o Edge atualizado.' });
      if (!kind) console.error(e);
      void this.startDemo(true);
    }
  }
  /** preview: fundo silencioso da tela inicial. */
  async startDemo(preview: boolean): Promise<void> {
    this.vision.stop(); this.camera.stop(); this.resetTracking(); this.perf.reset(); this.stage.dataset.source = 'demo';
    if (!preview) { await this.audio.start().catch(() => {}); useSession.getState().patch({ view: 'demo', status: 'running', error: null }); }
    this.demo = { start: performance.now(), last: 0, loop: 0, preview }; this.resize();
    await this.setExperience(useSession.getState().experience, true);
  }
  private stopDemo(): void { this.demo = null; }
  /** Encerra câmera e som e volta à tela inicial. */
  async goHome(): Promise<void> {
    this.vision.stop(); this.camera.stop(); this.audio.silence(); this.resetTracking();
    useSession.getState().patch({ view: 'home', status: 'idle', cinema: false, settingsOpen: false, calibrating: false, tutorial: false, telemetry: null, log: [], error: null });
    await this.audio.dispose(); await this.startDemo(true);
  }
  private resetTracking(): void { this.tracker.reset(); this.gestures.reset(); this.hands = []; this.faceSeen = -1e9; this.faceFilter.reset(); this.pendingT = null; }

  async setExperience(id: ExperienceId, force = false): Promise<void> {
    const ui = useSession.getState(); if (!force && this.experience?.id === id) return;
    const ticket = ++this.switching; ui.patch({ experience: id });
    this.experience?.dispose(); this.experience = null; this.gestures.reset(); this.vision.wantFace = id === 'biometric-vision';
    if (this.demo) { this.demo.start = performance.now(); this.demo.loop = 0; }
    let next: Experience;
    if (id === 'air-strings') { const s = useSettings.getState(); const a = new AirStrings(this.ctx, { steps: stepsOf(s), root: s.root, octave: s.octave }, !this.demo); a.allFingers = s.allFingers; next = a; }
    else if (id === 'holographic-objects') {
      const { HolographicObjects } = await import('../experiences/holographic-objects/HolographicObjects'); if (ticket !== this.switching || this.disposed) return;
      try { next = new HolographicObjects(this.ctx); ui.patch({ webgl: true }); }
      catch (e) { console.error(e); ui.patch({ webgl: false, notice: 'Este navegador está sem aceleração gráfica (WebGL 2), necessária para os objetos 3D. Ative a aceleração de hardware nas configurações do navegador.' }); return; }
    } else { const { BiometricVision } = await import('../experiences/biometric-vision/BiometricVision'); if (ticket !== this.switching || this.disposed) return; next = new BiometricVision(this.ctx); }
    this.experience = next; this.ctx.changed();
  }

  private applySettings(s: Settings, p?: Settings): void {
    this.gestures.sensitivity = s.sensitivity; this.gestures.thresholds = { pinchOn: s.pinchOn, pinchOff: s.pinchOff }; this.tracker.setSmoothing(s.smoothing);
    this.audio.setVolume(s.volume); if (!p || p.instrument !== s.instrument) this.audio.setInstrument(s.instrument);
    this.quality = QUALITY[s.quality === 'auto' ? this.governor.level : s.quality]; this.stage.style.setProperty('--dim', String(s.dim));
    if (this.experience instanceof AirStrings) { this.experience.allFingers = s.allFingers; if (!p || p.scale !== s.scale || p.root !== s.root || p.octave !== s.octave || p.customSteps !== s.customSteps) this.experience.setTuning({ steps: stepsOf(s), root: s.root, octave: s.octave }); }
    if (p && useSession.getState().view === 'live') {
      if (p.cameraId !== s.cameraId) void this.startCamera();
      if (p.delegate !== s.delegate) { this.vision.dispose(); void this.startCamera(); }
    }
  }
  listCameras() { return this.camera.devices(); }
  get trackedHands(): readonly TrackedHand[] { return this.hands; }

  // Dados -------------------------------------------------------------------
  private ingest(f: VisionFrame): void {
    if (Math.abs(f.aspect - this.view.aspect) > 1e-3) { this.view.aspect = f.aspect; this.resize(); }
    this.hands = this.tracker.update(f);
    if (f.face) { const raw = this.faceScratch; toScene(f.face, f.aspect, raw); if (f.t - this.faceSeen > FACE_HOLD) this.faceFilter.reset(); this.faceFilter.filter(raw, this.face, f.t); this.faceSeen = f.t; }
    // Gestos usam o instante de captura; a cena usa o mesmo relógio.
    this.gestures.update(this.hands, f.t);
    const now = performance.now();
    this.experience?.onTracking({ hands: this.hands, isNew: true, face: null, now, dt: 0 });
    if (!this.demo) { this.perf.inference(now, f.handMs, f.faceMs, f.faceRan); this.pendingT = f.t; }
    this.isNew = true;
  }
  private faceScratch = new Float32Array(478 * 3);

  private stepDemo(now: number): void {
    const d = this.demo!; if (now - d.last < DEMO_INTERVAL) return; d.last = now;
    const s = useSession.getState(), f = demoFrame(s.experience, (now - d.start) / 1000, now);
    if (f.loop !== d.loop) { d.loop = f.loop; this.experience?.clear(); if (this.experience && 'cycle' in this.experience) (this.experience as unknown as { cycle(n: number): void }).cycle(1); }
    this.ingest(f);
  }

  // Quadro ------------------------------------------------------------------
  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const t0 = performance.now(), dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 0); this.last = now; this.perf.tick(now);
    if (this.demo) this.stepDemo(t0);
    const c = this.c2d, v = this.view;
    c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0); c.clearRect(0, 0, v.width, v.height);
    const face = t0 - this.faceSeen < FACE_HOLD ? this.face : null, input: FrameInput = { hands: this.hands, isNew: this.isNew, face, now: t0, dt };
    this.experience?.frame(input); this.isNew = false;
    this.drawHands(c);
    if (this.pendingT !== null) { this.perf.latency(performance.now() - this.pendingT); this.pendingT = null; }
    this.perf.workTime(performance.now() - t0);
    if (now - this.lastUi > 200) { this.lastUi = now; this.publish(); }
    if (now - this.lastSlow > 1000) { this.lastSlow = now; this.slow(); }
  };

  /** Pontos rastreados e cursor de pinça. Na visão anatômica quem desenha as mãos é a própria experiência. */
  private drawHands(c: CanvasRenderingContext2D): void {
    if (this.experience?.id === 'biometric-vision') return;
    const { unit: u, ox, oy } = this.view, show = useSettings.getState().skeleton || !!this.demo, r = Math.max(1.8, u * 0.0034);
    for (const h of this.hands) {
      const g = this.gestures.gesture(h.slot), p = h.pts; c.save(); c.globalAlpha = h.state === 'held' ? 0.3 : 1; c.lineCap = 'round';
      if (this.demo) { c.beginPath(); for (const [a, b] of HAND_BONES) { c.moveTo(ox + p[a * 3] * u, oy + p[a * 3 + 1] * u); c.lineTo(ox + p[b * 3] * u, oy + p[b * 3 + 1] * u); } c.strokeStyle = 'rgba(70,110,255,.13)'; c.lineWidth = h.scale * u * 0.2; c.lineJoin = 'round'; c.stroke(); }
      if (show) {
        c.beginPath(); for (const [a, b] of HAND_BONES) { c.moveTo(ox + p[a * 3] * u, oy + p[a * 3 + 1] * u); c.lineTo(ox + p[b * 3] * u, oy + p[b * 3 + 1] * u); }
        c.strokeStyle = 'rgba(130,200,255,.5)'; c.lineWidth = 1.3; c.stroke(); c.fillStyle = '#e8f6ff'; c.beginPath(); for (let i = 0; i < 21; i++) { const x = ox + p[i * 3] * u, y = oy + p[i * 3 + 1] * u; c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); } c.fill();
      }
      const x = ox + g.pinchPoint.x * u, y = oy + g.pinchPoint.y * u, k = g.pinchStrength;
      if (k > 0.15 && !g.fist) { c.beginPath(); c.arc(x, y, u * (g.pinch ? 0.013 : 0.012 + 0.026 * (1 - k)), 0, 7); c.strokeStyle = g.pinch ? '#fff' : `rgba(170,215,255,${k})`; c.lineWidth = g.pinch ? 3 : 1.5; c.stroke(); }
      c.restore();
    }
  }

  private slow(): void {
    if (this.camera.running && this.lumaCtx && this.video.videoWidth) { this.lumaCtx.drawImage(this.video, 0, 0, 32, 18); this.luma = meanLuma(this.lumaCtx.getImageData(0, 0, 32, 18).data); } else this.luma = null;
    if (useSettings.getState().quality === 'auto' && this.governor.update(this.perf.snapshot().fps)) { this.quality = QUALITY[this.governor.level]; this.resize(); }
  }
  private publish(): void {
    const s = useSession.getState(); if (s.view === 'home') return;
    const st = this.vision.status, q = useSettings.getState().quality;
    s.patch({ telemetry: {
      ...this.perf.snapshot(), face: performance.now() - this.faceSeen < FACE_HOLD, env: readEnvironment(this.luma, this.hands, this.view.aspect),
      hands: this.hands.map((h) => { const g = this.gestures.gesture(h.slot); return { side: h.side, state: h.state, gesture: gestureLabel(g), score: h.score, pinch: g.pinchRatio }; }),
      quality: { low: 'baixa', medium: 'média', high: 'alta' }[q === 'auto' ? this.governor.level : q] + (q === 'auto' ? ' (automática)' : ''),
      engine: this.demo ? 'demonstração' : st ? `${st.delegate}, ${st.where === 'worker' ? 'em worker' : 'na thread principal'}` : '',
      audioLatency: this.audio.outputLatencyMs, video: this.demo ? '' : `${this.video.videoWidth}×${this.video.videoHeight}`,
    } });
  }
  private record(type: keyof LabEvents, p: unknown): void {
    if (useSession.getState().view === 'home') return;
    const e = p as LabEvents['string:plucked'] & LabEvents['swipe'] & LabEvents['object:created'], side = e.side === 'right' ? 'direita' : 'esquerda';
    const text: Partial<Record<keyof LabEvents, () => string>> = {
      'hand:found': () => `Mão ${side} encontrada`, 'hand:lost': () => `Mão ${side} saiu`, 'pinch:start': () => `Pinça, mão ${side}`, 'grab:start': () => `Agarrar, mão ${side}`, 'grab:end': () => `Soltar, mão ${side}`,
      'dual:start': () => 'Pinça com as duas mãos', expand: () => 'Expansão', contract: () => 'Contração', rotate: () => `Rotação, mão ${side}`, swipe: () => `Deslize para ${e.direction === 'right' ? 'a direita' : 'a esquerda'}`, 'point:start': () => `Apontando, mão ${side}`,
      'string:created': () => `Corda criada: ${e.note}`, 'string:plucked': () => `Toque a ${e.speed.toFixed(1)} alt/s: ${e.note}`, 'string:deleted': () => 'Corda excluída',
      'object:created': () => 'Objeto criado', 'object:grabbed': () => 'Objeto agarrado', 'object:combined': () => 'Objetos combinados', 'object:deleted': () => 'Objeto excluído', 'window:created': () => 'Janela criada', 'window:deleted': () => 'Janela excluída',
    };
    const f = text[type]; if (!f) return;
    const line = f(), prev = useSession.getState().log;
    // Transições repetidas (expansão contínua, por exemplo) ocupam uma linha só.
    if (prev[prev.length - 1]?.text !== line) useSession.setState({ log: [...prev.slice(-5), { id: ++this.logId, text: line }] });
  }

  private resize(): void {
    const v = this.view, w = Math.max(1, this.stage.clientWidth), h = Math.max(1, this.stage.clientHeight);
    if (this.demo) v.aspect = DEMO_ASPECT;
    v.width = w; v.height = h; v.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, this.quality.dpr));
    v.unit = Math.max(w / v.aspect, h); v.ox = (w - v.aspect * v.unit) / 2; v.oy = (h - v.unit) / 2;
    const W = Math.round(w * v.dpr), H = Math.round(h * v.dpr); if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    this.experience?.resize?.();
  }
  /** Clique ou toque na cena: seleciona o elemento mais próximo. */
  pick(clientX: number, clientY: number): void {
    const r = this.stage.getBoundingClientRect(), e = this.experience as (Experience & { pick?: (x: number, y: number) => void }) | null;
    e?.pick?.((clientX - r.left - this.view.ox) / this.view.unit, (clientY - r.top - this.view.oy) / this.view.unit);
  }
  private onVisibility = (): void => {
    if (document.hidden) { cancelAnimationFrame(this.raf); this.vision.stop(); this.audio.silence(); }
    else { this.last = 0; this.perf.reset(); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.loop); if (this.camera.running && this.vision.status) { this.tracker.reset(); this.vision.start(); } void this.audio.resume(); }
  };
  dispose(): void {
    this.disposed = true; cancelAnimationFrame(this.raf); document.removeEventListener('visibilitychange', this.onVisibility); this.ro.disconnect(); this.unsub();
    this.experience?.dispose(); this.vision.dispose(); this.camera.stop(); void this.audio.dispose(); this.bus.clear(); this.video.remove(); this.canvas.remove();
  }
}
