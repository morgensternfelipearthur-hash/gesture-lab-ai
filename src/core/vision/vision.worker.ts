/// <reference lib="webworker" />
import '../../utils/networkGuard';
import { Landmarkers, type Delegate, type DetectResult } from './landmarkers';

export type WorkerRequest =
  | { type: 'init'; base: string; delegate: Delegate }
  | { type: 'frame'; id: number; bitmap: ImageBitmap; t: number };
export type WorkerReply =
  | { type: 'ready'; delegate: Delegate }
  | { type: 'error'; stage: 'init' | 'frame'; message: string; id?: number }
  | ({ type: 'result'; id: number } & DetectResult);

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let lm: Landmarkers | null = null;
const send = (m: WorkerReply, tr: Transferable[] = []) => ctx.postMessage(m, tr);

ctx.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'init') {
    try { lm = await Landmarkers.create(data.base, data.delegate, true); send({ type: 'ready', delegate: lm.delegate }); }
    catch (e) { send({ type: 'error', stage: 'init', message: String(e) }); }
  } else if (lm) {
    try {
      const r = lm.detect(data.bitmap, data.t);
      send({ type: 'result', id: data.id, ...r }, [...r.hands.map((h) => h.lm.buffer as ArrayBuffer)]);
    } catch (e) { send({ type: 'error', stage: 'frame', message: String(e), id: data.id }); }
    finally { data.bitmap.close(); }
  }
};
