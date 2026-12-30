import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { loadModel } from './modelAssets';
import type { RawHand } from '../../types';

export type Delegate = 'GPU' | 'CPU';
export interface DetectResult { hands: RawHand[]; handMs: number }
type Source = ImageBitmap | HTMLVideoElement;

const pack = (l: { x: number; y: number; z: number }[]) => {
  const o = new Float32Array(l.length * 3);
  for (let i = 0; i < l.length; i++) { o[i * 3] = l[i].x; o[i * 3 + 1] = l[i].y; o[i * 3 + 2] = l[i].z; }
  return o;
};

type Files = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
let loads = 0;
/**
 * Cada tarefa executa o carregador do runtime de novo. Em um worker de módulo, importar a mesma URL
 * duas vezes não reexecuta o código, e a segunda tarefa falharia: um sufixo único evita isso.
 */
const fresh = (f: Files): Files => ({ ...f, wasmLoaderPath: `${f.wasmLoaderPath}?n=${++loads}` });

/** Modelos do MediaPipe. Roda igual no worker e, como reserva, na thread principal. */
export class Landmarkers {
  private last = 0;
  private constructor(
    private hand: HandLandmarker, readonly delegate: Delegate,
  ) {}

  static async create(base: string, prefer: Delegate, moduleWasm: boolean): Promise<Landmarkers> {
    const files = await FilesetResolver.forVisionTasks(`${base}wasm`, moduleWasm);
    const model = await loadModel(base, 'hand_landmarker');
    const make = (delegate: Delegate) => HandLandmarker.createFromOptions(fresh(files), {
      baseOptions: { modelAssetBuffer: model.slice(), delegate },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    let used = prefer, hand: HandLandmarker;
    try {
      hand = await make(prefer);
      if (prefer === 'GPU') await Landmarkers.warmup(hand);
    } catch (e) {
      if (prefer === 'CPU') throw e;
      console.warn('GPU indisponível para inferência; usando CPU.', e);
      used = 'CPU'; hand = await make('CPU');
    }
    return new Landmarkers(hand, used);
  }

  /** Falha de compilação de shader só aparece no primeiro quadro: melhor descobrir aqui. */
  private static async warmup(h: HandLandmarker): Promise<void> {
    if (typeof OffscreenCanvas === 'undefined') return;
    const c = new OffscreenCanvas(64, 64); c.getContext('2d')!.fillRect(0, 0, 64, 64);
    const b = await createImageBitmap(c); h.detectForVideo(b, 1); b.close();
  }

  detect(src: Source, t: number): DetectResult {
    const ts = (this.last = Math.max(this.last + 1, Math.round(t), 2));
    const t0 = performance.now();
    const r = this.hand.detectForVideo(src, ts);
    const hands: RawHand[] = r.landmarks.map((l, i) => ({
        // Com a imagem original (não espelhada) o rótulo do modelo já corresponde à mão real do usuário.
        side: r.handedness[i][0].categoryName === 'Right' ? 'right' : 'left', score: r.handedness[i][0].score, lm: pack(l),
      }));
    return { hands, handMs: performance.now() - t0 };
  }
  close(): void { this.hand.close(); }
}
