/// <reference lib="webworker" />
import '../../utils/networkGuard';
import { Landmarkers, type Delegate, type DetectResult } from './landmarkers';

export type WorkerRequest =
  | { type: 'init'; base: string; delegate: Delegate }
  | { type: 'face' }
  | { type: 'frame'; id: number; bitmap: ImageBitmap; t: number; hands: boolean; face: boolean };
export type WorkerReply =
  | { type: 'ready'; delegate: Delegate }
  | { type: 'face-ready' }
  | { type: 'error'; stage: 'init' | 'face' | 'frame'; message: string; id?: number }
  | ({ type: 'result'; id: number } & DetectResult);

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let lm: Landmarkers | null = null;
const send = (m: WorkerReply, tr: Transferable[] = []) => ctx.postMessage(m, tr);

ctx.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'init') {
    try { lm = await Landmarkers.create(data.base, data.delegate, true); send({ type: 'ready', delegate: lm.delegate }); }
    catch (e) { send({ type: 'error', stage: 'init', message: String(e) }); }
  } else if (data.type === 'face') {
    try { await lm?.ensureFace(); send({ type: 'face-ready' }); } catch (e) { send({ type: 'error', stage: 'face', message: String(e) }); }
  } else if (lm) {
    try {
      const r = lm.detect(data.bitmap, data.t, data.hands, data.face);
      send({ type: 'result', id: data.id, ...r }, [...r.hands.map((h) => h.lm.buffer as ArrayBuffer), ...(r.face ? [r.face.buffer as ArrayBuffer] : [])]);
    } catch (e) { send({ type: 'error', stage: 'frame', message: String(e), id: data.id }); }
    finally { data.bitmap.close(); }
  }
};
