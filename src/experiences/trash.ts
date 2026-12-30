import type { Viewport } from './Experience';

const HALF_W = 0.17, HEIGHT = 0.13;
/** Zona de descarte: faixa central inferior, visível só enquanto algo está preso à mão. */
export function visibleBounds(v: Viewport) {
  return { left: -v.ox / v.unit, right: (v.width - v.ox) / v.unit, top: -v.oy / v.unit, bottom: (v.height - v.oy) / v.unit };
}
export function inTrash(x: number, y: number, v: Viewport): boolean {
  const b = visibleBounds(v);
  return Math.abs(x - v.aspect / 2) < HALF_W && y > b.bottom - HEIGHT;
}
export function drawTrash(c: CanvasRenderingContext2D, v: Viewport, hot: boolean): void {
  const cx = v.width / 2, w = HALF_W * v.unit, h = HEIGHT * v.unit, y = v.height - h;
  c.save();
  const g = c.createLinearGradient(0, y - h * 0.4, 0, v.height);
  g.addColorStop(0, 'rgba(255,70,110,0)'); g.addColorStop(1, hot ? 'rgba(255,70,110,.6)' : 'rgba(255,70,110,.24)');
  c.fillStyle = g; c.beginPath(); c.moveTo(cx - w * 1.15, v.height); c.lineTo(cx - w, y - h * 0.4); c.lineTo(cx + w, y - h * 0.4); c.lineTo(cx + w * 1.15, v.height); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `500 ${Math.max(14, v.unit * 0.022)}px "Saira Variable",sans-serif`;
  c.fillText(hot ? 'Solte para excluir' : 'Arraste até aqui para excluir', cx, v.height - h * 0.38);
  c.restore();
}
