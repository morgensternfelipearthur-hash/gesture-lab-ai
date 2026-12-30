import { create } from 'zustand';
import type { AudioState } from '../audio/AudioEngine';
import type { EnvironmentReading } from '../core/calibration/environment';
import type { PerfSnapshot } from '../core/performance/PerfMonitor';
import type { CameraErrorKind } from '../core/vision/CameraSource';
import type { ExperienceId, Side } from '../types';

export interface HandReadout { side: Side; state: 'tracked' | 'held'; gesture: string; score: number; pinch: number }
export interface Telemetry extends PerfSnapshot {
  hands: HandReadout[]; face: boolean; env: EnvironmentReading; quality: string; engine: string; audioLatency: number | null; video: string;
}
export type View = 'home' | 'live' | 'demo';
export interface LogEntry { id: number; text: string }

interface Session {
  view: View; experience: ExperienceId;
  status: 'idle' | 'loading' | 'running'; statusText: string;
  error: CameraErrorKind | null; notice: string | null;
  telemetry: Telemetry | null; audio: AudioState; log: LogEntry[];
  /** Incrementado quando a cena muda, para a interface reler o estado. */
  scene: number;
  cinema: boolean; settingsOpen: boolean; calibrating: boolean; tutorial: boolean; webgl: boolean;
  patch: (p: Partial<Omit<Session, 'patch'>>) => void;
}
export const useSession = create<Session>((set) => ({
  view: 'home', experience: 'air-strings', status: 'idle', statusText: '', error: null, notice: null, telemetry: null, audio: 'off', log: [],
  scene: 0, cinema: false, settingsOpen: false, calibrating: false, tutorial: false, webgl: true,
  patch: (p) => set(p),
}));
