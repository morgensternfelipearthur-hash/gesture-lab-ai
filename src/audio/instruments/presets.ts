export type InstrumentId = 'harp' | 'guitar' | 'steel' | 'soft' | 'electronic' | 'space';
export interface Instrument {
  id: InstrumentId; name: string;
  t60: number; brightness: number; tone: number; attack: number; gain: number;
  /** Ressonâncias do corpo: frequência, Q, ganho em dB. */
  body: readonly (readonly [number, number, number])[];
  drive: number; lowpass: number; reverb: number; echo: number;
}
export const INSTRUMENTS: readonly Instrument[] = [
  { id: 'harp', name: 'Harpa', t60: 4.2, brightness: 0.55, tone: 0, attack: 0, gain: 0.5, body: [[260, 1.2, 3]], drive: 0, lowpass: 9000, reverb: 0.24, echo: 0 },
  { id: 'guitar', name: 'Violão', t60: 2.8, brightness: 0.42, tone: 0, attack: 0, gain: 0.55, body: [[105, 3, 6], [210, 2.4, 5], [430, 2, 2]], drive: 0, lowpass: 6500, reverb: 0.12, echo: 0 },
  { id: 'steel', name: 'Cordas metálicas', t60: 6, brightness: 0.95, tone: 0, attack: 0, gain: 0.42, body: [[2600, 1, 4]], drive: 0.1, lowpass: 16000, reverb: 0.16, echo: 0 },
  { id: 'soft', name: 'Cordas suaves', t60: 3.4, brightness: 0.16, tone: 0, attack: 0.012, gain: 0.7, body: [[190, 1.4, 4]], drive: 0, lowpass: 3200, reverb: 0.3, echo: 0 },
  { id: 'electronic', name: 'Eletrônico', t60: 2.2, brightness: 0.8, tone: 0.9, attack: 0, gain: 0.34, body: [], drive: 0.6, lowpass: 5200, reverb: 0.1, echo: 0.28 },
  { id: 'space', name: 'Ambiente espacial', t60: 9, brightness: 0.5, tone: 0.15, attack: 0.05, gain: 0.45, body: [], drive: 0, lowpass: 7000, reverb: 0.65, echo: 0.35 },
];
export const instrument = (id: InstrumentId) => INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
