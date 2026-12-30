import type { Side, Vec2 } from '../../types';
import { EventBus } from './EventBus';

export interface HandEvent { slot: 0 | 1; side: Side; x: number; y: number }
export interface DualEvent { a: Vec2; b: Vec2; distance: number; angle: number }

export interface LabEvents {
  'hand:found': HandEvent;
  'hand:lost': HandEvent;
  'pinch:start': HandEvent;
  'pinch:move': HandEvent;
  /** cancelled: terminou por perda de rastreamento, não por soltura. */
  'pinch:end': HandEvent & { cancelled: boolean };
  'grab:start': HandEvent;
  'grab:end': HandEvent & { cancelled: boolean };
  'drag:start': HandEvent;
  'point:start': HandEvent;
  'point:end': HandEvent;
  'open:start': HandEvent;
  swipe: HandEvent & { direction: 'left' | 'right'; speed: number };
  rotate: HandEvent & { delta: number };
  'dual:start': DualEvent;
  'dual:move': DualEvent;
  'dual:end': DualEvent & { cancelled: boolean };
  expand: DualEvent & { ratio: number };
  contract: DualEvent & { ratio: number };
  'string:created': { id: number; note: string };
  'string:plucked': { id: number; note: string; velocity: number; speed: number };
  'string:grabbed': { id: number };
  'string:deleted': { id: number };
  'object:created': { id: number; kind: string };
  'object:grabbed': { id: number };
  'object:scaled': { id: number };
  'object:combined': { id: number };
  'object:deleted': { id: number };
  'genesis:created': { id: string };
  'genesis:edited': { label: string };
  'genesis:menu': { open: boolean };
  'genesis:solidified': { id: string };
  'genesis:run': { running: boolean };
}
export type LabBus = EventBus<LabEvents>;
export const createLabBus = (): LabBus => new EventBus<LabEvents>();
