export type ScaleId = 'reference' | 'minor-pentatonic' | 'major-pentatonic' | 'major' | 'minor' | 'chromatic' | 'custom';
export interface Scale { id: ScaleId; name: string; steps: readonly number[] }
export const NOTE_COUNT = 24;
export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export const SCALES: readonly Scale[] = [
  // C, D, E♭, G, A♭: a escala pedida na referência. Em teoria musical ela é conhecida como hirajoshi.
  { id: 'reference', name: 'Da referência (C D E♭ G A♭)', steps: [0, 2, 3, 7, 8] },
  { id: 'minor-pentatonic', name: 'Pentatônica menor', steps: [0, 3, 5, 7, 10] },
  { id: 'major-pentatonic', name: 'Pentatônica maior', steps: [0, 2, 4, 7, 9] },
  { id: 'major', name: 'Maior', steps: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', name: 'Menor natural', steps: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'chromatic', name: 'Cromática', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  { id: 'custom', name: 'Personalizada', steps: [0, 2, 3, 7, 8] },
];

/** Temperamento igual, A4 = 440 Hz (nota MIDI 69). */
export const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const midiName = (m: number) => `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;

/** 24 notas consecutivas da escala, da mais grave para a mais aguda. */
export function buildNotes(steps: readonly number[], root: number, octave: number): number[] {
  const s = steps.length ? steps : [0];
  return Array.from({ length: NOTE_COUNT }, (_, i) => Math.min(120, 12 * (octave + 1) + root + 12 * Math.floor(i / s.length) + s[i % s.length]));
}

/** Oitava inicial que mantém as 24 notas em região audível e agradável. */
export const defaultOctave = (steps: number) => (steps <= 5 ? 2 : steps <= 7 ? 3 : 4);

export const MIN_LENGTH = 0.1;
export const MAX_LENGTH = 1.25;
/** Comprimento (em alturas de imagem) para índice de nota. Escala logarítmica, como em uma corda real. */
export function lengthToIndex(length: number): number {
  const u = Math.log(Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, length)) / MIN_LENGTH) / Math.log(MAX_LENGTH / MIN_LENGTH);
  return Math.round((1 - u) * (NOTE_COUNT - 1));
}
