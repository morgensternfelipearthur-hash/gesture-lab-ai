import { create } from 'zustand';
import type { InstrumentId } from '../audio/instruments/presets';
import { defaultOctave, SCALES, type ScaleId } from '../audio/instruments/scales';
import { DEFAULT_THRESHOLDS } from '../core/gestures/GestureEngine';
import type { Quality } from '../types';
import { readJson, writeJson } from '../utils/storage';

export interface Settings {
  volume: number; instrument: InstrumentId; scale: ScaleId; customSteps: number[]; root: number; octave: number; allFingers: boolean;
  sensitivity: number; smoothing: number; pinchOn: number; pinchOff: number;
  quality: Quality; delegate: 'GPU' | 'CPU'; cameraId: string;
  skeleton: boolean; panel: boolean; dim: number; tutorialSeen: Record<string, boolean>;
}
export const DEFAULTS: Settings = {
  volume: 0.7, instrument: 'harp', scale: 'reference', customSteps: [0, 2, 3, 7, 8], root: 0, octave: 2, allFingers: true,
  sensitivity: 0.5, smoothing: 0.35, ...DEFAULT_THRESHOLDS,
  quality: 'auto', delegate: 'GPU', cameraId: '', skeleton: true, panel: true, dim: 0.35, tutorialSeen: {},
};
const KEY = 'gesture-lab:settings';
export const stepsOf = (s: Settings) => (s.scale === 'custom' ? s.customSteps : SCALES.find((x) => x.id === s.scale)!.steps);

interface Store extends Settings { set: (p: Partial<Settings>) => void; setScale: (id: ScaleId) => void; reset: () => void }
export const useSettings = create<Store>((set) => ({
  ...DEFAULTS, ...readJson<Partial<Settings>>(KEY, {}),
  set: (p) => set(p),
  setScale: (scale) => set((s) => ({ scale, octave: defaultOctave(stepsOf({ ...s, scale }).length) })),
  reset: () => set({ ...DEFAULTS }),
}));
useSettings.subscribe((s) => { const { set: _a, setScale: _b, reset: _c, ...data } = s; writeJson(KEY, data); });
