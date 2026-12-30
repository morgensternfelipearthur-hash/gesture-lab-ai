export type CameraErrorKind = 'denied' | 'not-found' | 'in-use' | 'insecure' | 'unavailable' | 'disconnected';
export class CameraError extends Error { constructor(public kind: CameraErrorKind, detail = '') { super(detail || kind); } }

export const CAMERA_MESSAGES: Record<CameraErrorKind, { title: string; fix: string }> = {
  denied: { title: 'A câmera está bloqueada para esta página', fix: 'Clique no ícone de câmera ou cadeado na barra de endereço, permita o uso e tente de novo.' },
  'not-found': { title: 'Nenhuma câmera foi encontrada', fix: 'Conecte uma webcam e tente de novo.' },
  'in-use': { title: 'Outro programa está usando a câmera', fix: 'Feche chamadas de vídeo ou outros apps que usem a câmera e tente de novo.' },
  insecure: { title: 'O navegador só libera a câmera em páginas seguras', fix: 'Abra por https:// ou por http://localhost.' },
  unavailable: { title: 'A câmera não está disponível aqui', fix: 'Abra esta página no Chrome ou Edge do computador.' },
  disconnected: { title: 'A câmera foi desconectada', fix: 'Conecte de novo e retome. Sua cena continua salva.' },
};

/** Captura da webcam. Só conhece o elemento de vídeo; não faz inferência. */
export class CameraSource {
  private stream: MediaStream | null = null;
  onLost: (() => void) | null = null;
  constructor(readonly video: HTMLVideoElement) { video.muted = true; video.playsInline = true; }

  get running(): boolean { return !!this.stream; }

  async start(deviceId?: string): Promise<void> {
    if (!window.isSecureContext) throw new CameraError('insecure');
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unavailable');
    this.stop();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, min: 15 }, facingMode: 'user', ...(deviceId ? { deviceId: { exact: deviceId } } : {}) },
      });
    } catch (e) {
      const n = (e as DOMException).name;
      throw new CameraError(n === 'NotAllowedError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'not-found' : n === 'NotReadableError' || n === 'AbortError' ? 'in-use' : 'unavailable', String(e));
    }
    this.stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (this.stream) { this.stop(); this.onLost?.(); } });
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  async devices(): Promise<{ id: string; label: string }[]> {
    const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
    return all.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Câmera ${i + 1}` }));
  }

  stop(): void {
    const s = this.stream; this.stream = null;
    s?.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
  }
}
