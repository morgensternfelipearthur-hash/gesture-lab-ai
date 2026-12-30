import type { AudioEngine } from '../audio/AudioEngine';
import type { LabBus } from '../core/events/labEvents';
import type { GestureEngine } from '../core/gestures/GestureEngine';
import type { QualityLevel } from '../core/performance/PerfMonitor';
import type { ExperienceId, TrackedHand } from '../types';

/** Transformação cena → pixels, equivalente a object-fit: cover. */
export interface Viewport { width: number; height: number; dpr: number; aspect: number; unit: number; ox: number; oy: number }

export interface LabContext {
  bus: LabBus; gestures: GestureEngine; audio: AudioEngine;
  /** Canvas 2D compartilhado, já limpo e em pixels CSS. */
  c2d: CanvasRenderingContext2D;
  stage: HTMLElement;
  view: Viewport;
  quality: () => QualityLevel;
  /** Avisa a interface que o estado da cena mudou. */
  changed: () => void;
}

export interface FrameInput {
  hands: readonly TrackedHand[];
  /** true só no quadro de renderização em que chegou uma medição nova. */
  isNew: boolean;
  now: number; dt: number;
}

export interface Experience {
  readonly id: ExperienceId;
  /** Processa uma medição nova. É chamado depois do motor de gestos. */
  onTracking(input: FrameInput): void;
  /** Avança animações e desenha. */
  frame(input: FrameInput): void;
  resize?(): void;
  /** Prepara a cena a cada repetição da demonstração. */
  demo?(loop: number): void;
  clear(): void;
  dispose(): void;
}
