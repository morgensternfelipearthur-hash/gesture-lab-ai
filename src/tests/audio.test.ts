import { describe, expect, it } from 'vitest';
import { INSTRUMENTS } from '../audio/instruments/presets';
import { buildNotes, lengthToIndex, midiName, midiToFreq, NOTE_COUNT, SCALES } from '../audio/instruments/scales';
import { KarplusSynth, KarplusVoice, type PluckParams } from '../audio/synthesis/KarplusStrong';
import { rng } from './helpers';

const SR = 48000, base: PluckParams = { freq: 440, velocity: 0.8, position: 0.3, t60: 4, brightness: 0.5, tone: 0, attack: 0, gain: 0.5, pan: 0 };
const render = (p: Partial<PluckParams>, sec = 1.2) => { const v = new KarplusVoice(SR), n = Math.floor(SR * sec), l = new Float32Array(n), r = new Float32Array(n); v.pluck({ ...base, ...p }, 1, rng(7)); for (let i = 0; i < n; i += 128) v.process(l.subarray(i, i + 128), r.subarray(i, i + 128), Math.min(128, n - i)); return { l, r, v }; };
/** Frequência fundamental pelo pico de energia em torno do valor esperado (DTFT com janela de Hann). */
function pitch(x: Float32Array, f0: number): number {
  const s = x.subarray(4800, 4800 + 40000), mag = (f: number) => { let a = 0, b = 0; for (let i = 0; i < s.length; i++) { const w = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / s.length)) * s[i], p = (2 * Math.PI * f * i) / SR; a += w * Math.cos(p); b += w * Math.sin(p); } return a * a + b * b; };
  let best = f0, bm = 0, span = f0 * 0.03; for (let k = 0; k < 4; k++) { const c = best; for (let i = -8; i <= 8; i++) { const f = c + (i / 8) * span, m = mag(f); if (m > bm) { bm = m; best = f; } } span /= 5; } return best;
}
const rms = (x: Float32Array, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
const centroid = (x: Float32Array) => { let d = 0, e = 0; for (let i = 1; i < 9600; i++) { d += (x[i] - x[i - 1]) ** 2; e += x[i] ** 2; } return Math.sqrt(d / e); };

describe('Escalas', () => {
  it('A4 = 440 Hz em temperamento igual', () => { expect(midiToFreq(69)).toBe(440); expect(midiToFreq(60)).toBeCloseTo(261.626, 2); });
  it('a escala da referência tem 24 notas C, D, E♭, G, A♭ crescentes', () => { const n = buildNotes(SCALES[0].steps, 0, 2); expect(n).toHaveLength(NOTE_COUNT); expect(n.slice(0, 6).map(midiName)).toEqual(['C2', 'D2', 'E♭2', 'G2', 'A♭2', 'C3']); expect(n.every((v, i) => !i || v > n[i - 1])).toBe(true); });
  it('corda mais longa é mais grave, usando toda a faixa', () => { expect(lengthToIndex(1.3)).toBe(0); expect(lengthToIndex(0.1)).toBe(23); let p = 24; for (let l = 0.1; l < 1.25; l += 0.01) { const i = lengthToIndex(l); expect(i).toBeLessThanOrEqual(p); p = i; } });
});
describe('Karplus-Strong', () => {
  it('afina com erro menor que 3 cents em toda a faixa', () => { for (const m of [36, 48, 55, 60, 69, 75, 84, 91]) for (const brightness of [0.16, 0.95]) { const f = midiToFreq(m), c = 1200 * Math.log2(pitch(render({ freq: f, brightness }).l, f) / f); expect(Math.abs(c), `${midiName(m)} brilho ${brightness}: ${c.toFixed(2)} cents`).toBeLessThan(3); } });
  it('velocidade maior soa mais forte e mais brilhante', () => { const a = render({ velocity: 0.2 }).l, b = render({ velocity: 1 }).l; expect(rms(b, 0, 9600)).toBeGreaterThan(rms(a, 0, 9600) * 2); expect(centroid(b)).toBeGreaterThan(centroid(a)); });
  it('a posição do toque muda o timbre', () => expect(Math.abs(centroid(render({ position: 0.08 }).l) - centroid(render({ position: 0.5 }).l))).toBeGreaterThan(0.005));
  it('decai e libera a voz', () => { const { l } = render({}, 3); expect(rms(l, 120000, 140000)).toBeLessThan(rms(l, 0, 20000) * 0.3); const v = new KarplusVoice(SR), a = new Float32Array(4800); v.pluck(base, 1); v.release(0.03); for (let i = 0; i < 4; i++) v.process(a, a, 4800); expect(v.active).toBe(false); });
  it('todos os instrumentos ficam estáveis e sem NaN', () => { for (const i of INSTRUMENTS) for (const f of [65, 440, 2093]) { const { l } = render({ ...i, freq: f, velocity: 1 }, 2); expect(l.every((x) => Number.isFinite(x) && Math.abs(x) < 1.5), i.name).toBe(true); expect(rms(l, 0, 9600)).toBeGreaterThan(0.003); } });
  it('panorama distribui o sinal', () => { const { l, r } = render({ pan: 0.8 }); expect(rms(r)).toBeGreaterThan(rms(l) * 2); });
  it('24 vozes em bem menos que o tempo real', () => { const s = new KarplusSynth(SR), l = new Float32Array(128), r = new Float32Array(128); for (let i = 0; i < 24; i++) s.pluck({ ...base, t60: 9, freq: 100 + i * 60 }, i); const t = performance.now(); for (let i = 0; i < 375; i++) s.process(l, r, 128); expect(performance.now() - t).toBeLessThan(500); });
});
