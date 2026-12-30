import type { Viewport } from '../Experience';
import { glow, type Ink } from './boneArt';
import { toLocal, type HeadFrame } from './headFrame';

type C = CanvasRenderingContext2D;
type L3 = readonly [number, number, number];

/**
 * Crânio ilustrativo, descrito em larguras de rosto no referencial da cabeça.
 * A calota não é visível para a câmera e é extrapolada; órbitas, nariz, maxila e mandíbula seguem os pontos medidos.
 */
export function drawSkull(c: C, f: Float32Array, h: HeadFrame, v: Viewport, ink: Ink): void {
  const u = v.unit, S = h.w * u, w = Math.max(0.8, S * 0.0046);
  const pj = (x: number, y: number, z: number): [number, number] => [
    v.ox + (h.c[0] + (h.right[0] * x + h.up[0] * y + h.fwd[0] * z) * h.w) * u,
    v.oy - (h.c[1] + (h.right[1] * x + h.up[1] * y + h.fwd[1] * z) * h.w) * u,
  ];
  const loc = (i: number) => toLocal(h, f, i);
  // Escala vertical própria de cada pessoa: testa à base do nariz no rosto canônico = 0,675.
  const ky = (loc(10)[1] - loc(2)[1]) / 0.675, y0 = loc(2)[1] + 0.18 * ky, Y = (y: number) => y0 + y * ky;
  const chin = loc(152), drop = Math.max(-0.05, Math.min(0.45, Y(-0.657) - chin[1])), gap = Math.max(0, loc(13)[1] - loc(14)[1] - 0.03);

  /** Curva suave (Catmull-Rom) por pontos locais. */
  const curve = (pts: readonly L3[], closed: boolean) => {
    const q = pts.map((p) => pj(p[0], p[1], p[2])), n = q.length, g = (i: number) => (closed ? q[(i + n) % n] : q[Math.max(0, Math.min(n - 1, i))]);
    c.moveTo(...q[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) { const a = g(i - 1), b = g(i), d = g(i + 1), e = g(i + 2); c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); }
    if (closed) c.closePath();
  };
  const shape = (pts: readonly L3[], fill: string | null, lw = w, closed = true) => { c.beginPath(); curve(pts, closed); if (fill) { c.fillStyle = fill; c.fill(); } glow(c, lw, ink); };
  const dark = (pts: readonly L3[]) => { c.save(); c.globalCompositeOperation = 'source-over'; c.beginPath(); curve(pts, true); c.fillStyle = 'rgba(9,2,24,.72)'; c.fill(); c.restore(); c.beginPath(); curve(pts, true); glow(c, w * 1.15, ink); };
  const both = (fn: (s: 1 | -1) => void) => { fn(1); fn(-1); };

  c.save(); c.lineJoin = c.lineCap = 'round';

  // Calota: silhueta de um elipsoide sob a rotação atual.
  const E = { x: 0, y: Y(0.31), z: -0.12, rx: 0.545, ry: 0.465 * ky, rz: 0.66 }, ctr = pj(E.x, E.y, E.z);
  const m = [[h.right[0] * E.rx, h.up[0] * E.ry, h.fwd[0] * E.rz], [-h.right[1] * E.rx, -h.up[1] * E.ry, -h.fwd[1] * E.rz]];
  const a = m[0].reduce((s, q) => s + q * q, 0), d = m[1].reduce((s, q) => s + q * q, 0), b = m[0].reduce((s, q, i) => s + q * m[1][i], 0);
  const tr = (a + d) / 2, dt = Math.sqrt(((a - d) / 2) ** 2 + b * b), r1 = Math.sqrt(tr + dt) * S, r2 = Math.sqrt(Math.max(1e-6, tr - dt)) * S, rot = 0.5 * Math.atan2(2 * b, a - d);

  // Mandíbula (articulada): o ramo gira pouco, o corpo desce com o queixo.
  const jy = (y: number, k: number) => Y(y) - drop * k;
  const jaw: L3[] = [[-0.47, Y(0.0), -0.06], [-0.465, jy(-0.2, 0.35), -0.02], [-0.415, jy(-0.41, 0.72), 0.06], [-0.31, jy(-0.54, 0.9), 0.24], [-0.15, jy(-0.655, 1), 0.41], [0, jy(-0.675, 1), 0.46],
    [0.15, jy(-0.655, 1), 0.41], [0.31, jy(-0.54, 0.9), 0.24], [0.415, jy(-0.41, 0.72), 0.06], [0.465, jy(-0.2, 0.35), -0.02], [0.47, Y(0.0), -0.06]];
  const jawTop: L3[] = [[0.36, Y(0.02), 0.02], [0.35, jy(-0.2, 0.4), 0.06], [0.29, jy(-0.36, 0.8), 0.2], [0.17, jy(-0.405, 1), 0.39], [0, jy(-0.415, 1), 0.45], [-0.17, jy(-0.405, 1), 0.39], [-0.29, jy(-0.36, 0.8), 0.2], [-0.35, jy(-0.2, 0.4), 0.06], [-0.36, Y(0.02), 0.02]];

  // Fundo escuro de chapa.
  c.fillStyle = ink.tint; c.beginPath(); c.ellipse(ctr[0], ctr[1], r1, r2, rot, 0, 7); c.fill(); c.beginPath(); curve(jaw, true); c.fill();
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(ctr[0], ctr[1], r2 * 0.3, ctr[0], ctr[1], r1);
  g.addColorStop(0, 'rgba(160,120,255,.05)'); g.addColorStop(0.8, 'rgba(180,140,255,.16)'); g.addColorStop(1, 'rgba(226,205,255,.42)');
  c.beginPath(); c.ellipse(ctr[0], ctr[1], r1, r2, rot, 0, 7); c.fillStyle = g; c.fill(); glow(c, w * 1.3, ink);
  c.beginPath(); c.ellipse(ctr[0], ctr[1], r1 * 0.945, r2 * 0.94, rot, 0, 7); c.strokeStyle = ink.mid; c.lineWidth = w; c.stroke();

  // Suturas, só na face voltada para a câmera.
  const suture = (fn: (t: number) => L3, amp: number) => {
    c.beginPath(); let on = false;
    for (let i = 0; i <= 60; i++) {
      const t = i / 60, [x, y, z] = fn(t), n = Math.hypot(x, y, z), k = 1 + amp * Math.sin(i * 2.4);
      const front = (x / n) * h.right[2] * E.rx + (y / n) * h.up[2] * E.ry + (z / n) * h.fwd[2] * E.rz > 0.02;
      const q = pj(E.x + (x / n) * E.rx * k, E.y + (y / n) * E.ry * k, E.z + (z / n) * E.rz * k); if (front && on) c.lineTo(...q); else c.moveTo(...q); on = front;
    }
    c.strokeStyle = ink.mid; c.lineWidth = w * 0.9; c.stroke();
  };
  suture((t) => { const q = (t - 0.5) * Math.PI * 0.92; return [Math.sin(q), Math.cos(q) * 0.94, Math.cos(q) * 0.34]; }, 0.012);
  suture((t) => { const q = t * 2.2; return [0, Math.cos(q), -Math.sin(q) + 0.35]; }, 0.01);
  both((s) => suture((t) => [s * 0.86, 0.62 - t * 0.75, 0.52 - 1.1 * (t - 0.4) ** 2], 0));

  shape(jaw.concat(jawTop), ink.fill);
  c.beginPath(); curve([[-0.33, jy(-0.47, 0.9), 0.2], [-0.16, jy(-0.57, 1), 0.41], [0, jy(-0.585, 1), 0.46], [0.16, jy(-0.57, 1), 0.41], [0.33, jy(-0.47, 0.9), 0.2]], false); c.strokeStyle = ink.mid; c.lineWidth = w; c.stroke();
  // Forames mentuais.
  both((s) => { const q = pj(s * 0.15, jy(-0.53, 1), 0.41); c.beginPath(); c.arc(q[0], q[1], S * 0.009, 0, 7); c.fillStyle = 'rgba(9,2,24,.9)'; c.fill(); });

  // Maxila e zigomáticos.
  shape([[0, Y(0.13), 0.51], [0.07, Y(0.05), 0.5], [0.13, Y(-0.03), 0.46], [0.21, Y(-0.1), 0.41], [0.22, Y(-0.19), 0.38], [0.18, Y(-0.27), 0.4], [0, Y(-0.285), 0.47], [-0.18, Y(-0.27), 0.4], [-0.22, Y(-0.19), 0.38], [-0.21, Y(-0.1), 0.41], [-0.13, Y(-0.03), 0.46], [-0.07, Y(0.05), 0.5]], 'rgba(190,150,255,.13)');
  both((s) => {
    shape([[s * 0.17, Y(-0.02), 0.43], [s * 0.27, Y(-0.01), 0.36], [s * 0.35, Y(0.09), 0.27], [s * 0.375, Y(0.05), 0.2], [s * 0.5, Y(0.03), -0.02], [s * 0.5, Y(-0.02), -0.02], [s * 0.38, Y(-0.05), 0.2], [s * 0.29, Y(-0.13), 0.34], [s * 0.2, Y(-0.13), 0.4]], ink.fill);
    // Arco superciliar e linha temporal.
    c.beginPath(); curve([[s * 0.05, Y(0.235), 0.5], [s * 0.18, Y(0.29), 0.47], [s * 0.31, Y(0.255), 0.36], [s * 0.375, Y(0.15), 0.25]], false); glow(c, w, ink);
    c.beginPath(); curve([[s * 0.375, Y(0.17), 0.25], [s * 0.4, Y(0.33), 0.24], [s * 0.41, Y(0.52), 0.1]], false); c.strokeStyle = ink.mid; c.lineWidth = w; c.stroke();
    // Órbita: segue a altura real do olho desta pessoa.
    const e = s > 0 === (loc(263)[0] > 0) ? [263, 362, 386, 374] : [33, 133, 159, 145], q = e.map(loc), ex = q.reduce((t, k) => t + k[0], 0) / 4, ey = q.reduce((t, k) => t + k[1], 0) / 4 + 0.01, ez = q.reduce((t, k) => t + k[2], 0) / 4;
    dark(Array.from({ length: 16 }, (_, i): L3 => { const t = (i / 16) * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t), p = 0.72, X = Math.sign(ct) * Math.abs(ct) ** p, V = Math.sign(st) * Math.abs(st) ** p; return [ex + s * (0.118 * X + 0.012), ey + 0.103 * ky * V - 0.022 * X, ez - 0.05 * X]; }));
    c.beginPath(); curve([[ex - s * 0.05, ey + 0.045, ez - 0.05], [ex, ey + 0.01, ez - 0.05], [ex + s * 0.045, ey - 0.045, ez - 0.05]], false); c.strokeStyle = ink.mid; c.lineWidth = w; c.stroke();
  });
  // Abertura nasal em pera, com septo e conchas.
  const nw = 0.09;
  dark([[0, Y(0.045), 0.53], [0.035, Y(0.01), 0.51], [nw * 0.82, Y(-0.07), 0.47], [nw, Y(-0.125), 0.45], [nw * 0.6, Y(-0.165), 0.46], [0.012, Y(-0.15), 0.48], [0, Y(-0.142), 0.49], [-0.012, Y(-0.15), 0.48], [-nw * 0.6, Y(-0.165), 0.46], [-nw, Y(-0.125), 0.45], [-nw * 0.82, Y(-0.07), 0.47], [-0.035, Y(0.01), 0.51]]);
  c.beginPath(); curve([[0, Y(0.02), 0.5], [0.006, Y(-0.06), 0.47], [0, Y(-0.142), 0.48]], false); both((s) => curve([[s * 0.03, Y(-0.05), 0.46], [s * 0.05, Y(-0.075), 0.45], [s * 0.035, Y(-0.1), 0.45]], false)); c.strokeStyle = ink.mid; c.lineWidth = w; c.stroke();

  // Dentes: arcada superior fixa ao crânio, inferior presa à mandíbula.
  const W = [0.047, 0.038, 0.04, 0.036, 0.036, 0.044, 0.042];
  const row = (top: number, dir: 1 | -1, k: number, n: number) => both((s) => {
    let x = 0;
    for (let i = 0; i < n; i++) {
      const tw = W[i] * k, x0 = x + 0.0015, x1 = x + tw - 0.0015; x += tw;
      const X = (q: number) => 0.235 * Math.sin(q / 0.235), Z = (q: number) => 0.27 + 0.215 * Math.cos(q / 0.235), len = (i === 2 ? 0.078 : i < 2 ? 0.07 : 0.06) * (dir > 0 ? 0.92 : 1), root = 0.075;
      const p = [pj(s * X(x0), top, Z(x0)), pj(s * X(x1), top, Z(x1)), pj(s * X(x1 - 0.003), top - dir * -len, Z(x1)), pj(s * X(x0 + 0.003), top - dir * -len, Z(x0))];
      const r = pj(s * X((x0 + x1) / 2), top - dir * root, Z((x0 + x1) / 2) - 0.02), mid = (A: number[], B: number[]): [number, number] => [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      c.beginPath(); c.moveTo(...mid(p[0], p[3])); c.quadraticCurveTo(...p[3], ...mid(p[3], p[2])); c.quadraticCurveTo(...p[2], ...mid(p[2], p[1])); c.quadraticCurveTo(...p[1], ...mid(p[1], p[0])); c.quadraticCurveTo(...p[0], ...mid(p[0], p[3]));
      c.fillStyle = 'rgba(238,224,255,.42)'; c.fill(); c.strokeStyle = ink.rim; c.lineWidth = w * 0.8; c.stroke();
      c.beginPath(); c.moveTo(...p[0]); c.quadraticCurveTo(...mid(p[0], r), ...r); c.quadraticCurveTo(...mid(p[1], r), ...p[1]); c.strokeStyle = ink.mid; c.lineWidth = w * 0.7; c.stroke();
    }
  });
  row(Y(-0.262), -1, 1, 7);
  row(Math.min(Y(-0.408) - Math.max(drop, gap), Y(-0.405)), 1, 0.9, 7);
  c.restore();
}
