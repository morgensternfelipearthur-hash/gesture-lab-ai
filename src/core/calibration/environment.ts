import type { TrackedHand } from '../../types';

export type Level = 'ok' | 'warn' | 'unknown';
export interface EnvironmentReading { luma: number | null; light: Level; distance: Level; distanceHint: string; framing: Level }

/** Luminância média (0..255) de um quadro reduzido. */
export function meanLuma(rgba: Uint8ClampedArray): number {
  let s = 0;
  for (let i = 0; i < rgba.length; i += 4) s += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
  return s / (rgba.length / 4);
}

/** Avalia luz, distância e enquadramento a partir das medições reais. */
export function readEnvironment(luma: number | null, hands: readonly TrackedHand[], aspect: number): EnvironmentReading {
  const light: Level = luma === null ? 'unknown' : luma < 48 || luma > 235 ? 'warn' : 'ok';
  let distance: Level = 'unknown', distanceHint = 'Mostre as mãos', framing: Level = 'unknown';
  if (hands.length) {
    const s = Math.max(...hands.map((h) => h.scale));
    distance = s > 0.42 || s < 0.09 ? 'warn' : 'ok';
    distanceHint = s > 0.42 ? 'Afaste-se um pouco' : s < 0.09 ? 'Aproxime-se da câmera' : 'Distância boa';
    framing = hands.some((h) => {
      for (let i = 0; i < 63; i += 3) if (h.pts[i] < 0.01 || h.pts[i] > aspect - 0.01 || h.pts[i + 1] < 0.01 || h.pts[i + 1] > 0.99) return true;
      return false;
    }) ? 'warn' : 'ok';
  }
  return { luma, light, distance, distanceHint, framing };
}

/** Calcula limiares pessoais de pinça a partir de amostras com os dedos abertos e fechados. */
export function thresholdsFromSamples(open: number[], closed: number[]): { pinchOn: number; pinchOff: number } | null {
  if (open.length < 5 || closed.length < 5) return null;
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const o = med(open), c = med(closed);
  if (o - c < 0.25) return null;
  const on = Math.min(0.5, Math.max(0.18, c + (o - c) * 0.22));
  return { pinchOn: on, pinchOff: Math.min(0.75, Math.max(on + 0.1, c + (o - c) * 0.42)) };
}
