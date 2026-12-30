import type { TrackedHand } from '../../types';
import type { Viewport } from '../Experience';

export interface Ink { rim: string; mid: string; fill: string; tint: string }
export const INK: Ink = { rim: 'rgba(250,240,255,.95)', mid: 'rgba(206,176,255,.42)', fill: 'rgba(176,132,255,.2)', tint: 'rgba(24,8,52,.62)' };
type C = CanvasRenderingContext2D;
type Pt = readonly [number, number];

/** Traço triplo: halo, corpo e linha fina. Mais barato que shadowBlur e com aparência de emulsão. */
export function glow(c: C, w: number, ink: Ink): void {
  c.strokeStyle = 'rgba(178,120,255,.11)'; c.lineWidth = w * 7; c.stroke();
  c.strokeStyle = ink.mid; c.lineWidth = w * 2.8; c.stroke();
  c.strokeStyle = ink.rim; c.lineWidth = w; c.stroke();
}

/** Osso longo ilustrativo: epífises largas, diáfise estreita e canal medular. */
export function longBone(c: C, a: Pt, b: Pt, ra: number, rb: number, w: number, ink: Ink, waist = 0.5): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 2) return;
  const ux = dx / l, uy = dy / l, m = Math.min(ra, rb) * waist;
  const p = (t: number, n: number): Pt => [a[0] + ux * l * t - uy * n, a[1] + uy * l * t + ux * n];
  const q = (t1: number, n1: number, t2: number, n2: number, t3: number, n3: number) => { const [x1, y1] = p(t1, n1), [x2, y2] = p(t2, n2), [x3, y3] = p(t3, n3); c.bezierCurveTo(x1, y1, x2, y2, x3, y3); };
  c.beginPath(); c.moveTo(...p(0.02, 0));
  q(-0.02, ra * 0.9, 0.04, ra * 1.12, 0.12, ra * 0.9); q(0.22, ra * 0.62, 0.3, m, 0.5, m); q(0.7, m, 0.78, rb * 0.62, 0.88, rb * 0.92);
  q(0.96, rb * 1.12, 1.02, rb * 0.85, 0.985, 0); q(1.02, -rb * 0.85, 0.96, -rb * 1.12, 0.88, -rb * 0.92);
  q(0.78, -rb * 0.62, 0.7, -m, 0.5, -m); q(0.3, -m, 0.22, -ra * 0.62, 0.12, -ra * 0.9); q(0.04, -ra * 1.12, -0.02, -ra * 0.9, 0.02, 0);
  c.fillStyle = ink.fill; c.fill(); glow(c, w, ink);
  c.beginPath(); c.moveTo(...p(0.24, m * 0.42)); c.lineTo(...p(0.76, m * 0.42)); c.moveTo(...p(0.24, -m * 0.42)); c.lineTo(...p(0.76, -m * 0.42)); c.strokeStyle = ink.mid; c.lineWidth = w * 0.8; c.stroke();
}
function pebble(c: C, x: number, y: number, r: number, rot: number, w: number, ink: Ink, seed: number): void {
  c.beginPath();
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2, k = r * (1 + 0.13 * Math.sin(a * 3 + seed) + 0.08 * Math.cos(a * 2 + seed * 2)), px = x + Math.cos(a + rot) * k, py = y + Math.sin(a + rot) * k * 0.86; if (i) c.lineTo(px, py); else c.moveTo(px, py); }
  c.closePath(); c.fillStyle = ink.fill; c.fill(); glow(c, w, ink);
}

const PAL = [[5, 1, 0.3], [9, 2, 0.08], [13, 3, -0.15], [17, 4, -0.36]] as const;
/** Esqueleto da mão: 19 ossos longos sobre os segmentos medidos; carpo e antebraço são extrapolados. */
export function drawHandBones(c: C, h: TrackedHand, v: Viewport, ink: Ink): void {
  const p = h.pts, u = v.unit, s = h.scale * u, P = (i: number): Pt => [v.ox + p[i * 3] * u, v.oy + p[i * 3 + 1] * u];
  const mix = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], w = Math.max(0.8, s * 0.0075);
  c.save(); c.lineJoin = c.lineCap = 'round';
  // Escurece a pele sob o desenho, como em uma chapa.
  c.strokeStyle = ink.tint; c.beginPath();
  for (const f of [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) { c.moveTo(...P(f[0])); for (const i of f.slice(1)) c.lineTo(...P(i)); }
  c.lineWidth = s * 0.23; c.stroke();
  c.beginPath(); [0, 1, 5, 9, 13, 17].forEach((i, k) => (k ? c.lineTo(...P(i)) : c.moveTo(...P(i)))); c.closePath(); c.fillStyle = ink.tint; c.lineWidth = s * 0.2; c.fill(); c.stroke();
  c.globalCompositeOperation = 'lighter';

  const O = P(0), M = P(9), ax = (M[0] - O[0]) / s, ay = (M[1] - O[1]) / s, K = P(5), L = P(17), kl = Math.hypot(K[0] - L[0], K[1] - L[1]) || 1;
  const sx = (K[0] - L[0]) / kl, sy = (K[1] - L[1]) / kl, span = kl;
  const loc = (al: number, la: number): Pt => [O[0] + ax * s * al + sx * span * la, O[1] + ay * s * al + sy * span * la];
  // Rádio e ulna, em direção ao cotovelo.
  longBone(c, loc(-1.25, 0.14), loc(-0.04, 0.2), s * 0.075, s * 0.12, w, ink, 0.7); longBone(c, loc(-1.25, -0.2), loc(-0.05, -0.22), s * 0.07, s * 0.075, w, ink, 0.75);
  // Oito ossos do carpo em duas fileiras.
  ([[0.07, 0.3], [0.05, 0.1], [0.06, -0.1], [0.09, -0.26], [0.2, 0.36], [0.21, 0.19], [0.22, 0], [0.2, -0.22]] as const).forEach(([al, la], i) => { const [x, y] = loc(al, la); pebble(c, x, y, s * (i === 6 ? 0.085 : 0.068), i, w, ink, i * 1.7); });
  // Metacarpos.
  for (const [k, , la] of PAL) longBone(c, loc(0.32, la * 0.92), mix(loc(0.32, la * 0.92), P(k), 0.95), s * 0.055, s * 0.066, w, ink);
  longBone(c, mix(P(1), P(2), 0.02), mix(P(1), P(2), 0.93), s * 0.066, s * 0.066, w, ink);
  // Falanges.
  const ph = (a: number, b: number, ra: number, rb: number, end = 0.95) => longBone(c, mix(P(a), P(b), 0.07), mix(P(a), P(b), end), s * ra, s * rb, w, ink);
  ph(2, 3, 0.062, 0.056); ph(3, 4, 0.056, 0.036, 0.88);
  for (const b of [5, 9, 13, 17]) { const k = b === 17 ? 0.84 : 1; ph(b, b + 1, 0.06 * k, 0.049 * k); ph(b + 1, b + 2, 0.05 * k, 0.041 * k); ph(b + 2, b + 3, 0.042 * k, 0.027 * k, 0.88); }
  c.restore();
}
