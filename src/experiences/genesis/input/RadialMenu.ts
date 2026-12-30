export interface MenuItem { label: string; color?: string; active?: boolean; children?: MenuItem[]; run?: () => void }
const TAU = Math.PI * 2;
/** Raios em alturas de imagem. Dentro da zona neutra nada é escolhido; muito longe, o menu se fecha. */
export const NEUTRAL = 0.055, OUTER = 0.2, CANCEL = 0.36;
const DWELL = 1000;

/** Lógica do menu radial, separada do desenho: apontar navega, pinçar (ou permanecer) confirma. */
export class RadialMenu {
  open = false; x = 0; y = 0; hover = -1; progress = 0; stack: { title: string; items: MenuItem[] }[] = [];
  private since = 0; private armed = false;
  get items(): MenuItem[] { return this.stack[this.stack.length - 1]?.items ?? []; } get title(): string { return this.stack[this.stack.length - 1]?.title ?? ''; }
  show(x: number, y: number, title: string, items: MenuItem[]): void { this.open = true; this.x = x; this.y = y; this.stack = [{ title, items }]; this.reset(); }
  private reset(): void { this.hover = -1; this.progress = 0; this.since = 0; this.armed = false; }
  close(): void { this.open = false; this.stack = []; this.reset(); }
  /** Move o cursor. `frozen` segura a escolha enquanto os dedos se fecham para confirmar. */
  point(x: number, y: number, t: number, frozen = false): void {
    if (!this.open) return; const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy); if (d > CANCEL) { this.close(); return; }
    if (d < NEUTRAL) { this.armed = true; if (!frozen) { this.hover = -1; this.progress = 0; this.since = t; } return; }
    if (frozen) return;
    // Só navega depois de passar pela zona neutra: o menu nunca abre já com um item escolhido.
    if (!this.armed) return; const n = this.items.length, a = (Math.atan2(dy, dx) + Math.PI / 2 + TAU + TAU / n / 2) % TAU, i = Math.floor((a / TAU) * n) % n;
    if (i !== this.hover) { this.hover = i; this.since = t; } this.progress = Math.min(1, (t - this.since) / DWELL); if (this.progress >= 1) this.confirm();
  }
  confirm(): boolean {
    if (!this.open) return false; const it = this.items[this.hover]; if (!it) { if (this.stack.length > 1) { this.stack.pop(); this.reset(); this.armed = true; } else this.close(); return false; }
    if (it.children) { this.stack.push({ title: it.label, items: it.children }); this.reset(); return false; } this.close(); it.run?.(); return true;
  }
  draw(c: CanvasRenderingContext2D, u: number, ox: number, oy: number): void {
    if (!this.open) return; const X = ox + this.x * u, Y = oy + this.y * u, n = this.items.length, R = OUTER * u, r = NEUTRAL * u, f = Math.max(13, u * 0.0185); c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    this.items.forEach((it, i) => {
      const a0 = (i / n) * TAU - Math.PI / 2 - TAU / n / 2 + 0.018, a1 = a0 + TAU / n - 0.036, on = i === this.hover, m = (a0 + a1) / 2, k = on ? 1.05 : 1;
      c.beginPath(); c.arc(X, Y, R * k, a0, a1); c.arc(X, Y, r * 1.12, a1, a0, true); c.closePath(); c.fillStyle = on ? 'rgba(238,243,255,.95)' : it.active ? 'rgba(43,92,255,.82)' : 'rgba(9,12,46,.82)'; c.fill(); c.strokeStyle = 'rgba(140,175,255,.4)'; c.lineWidth = 1; c.stroke();
      if (on && this.progress > 0.15) { c.beginPath(); c.arc(X, Y, R * 1.1, a0, a0 + (a1 - a0) * this.progress); c.strokeStyle = '#7be0ff'; c.lineWidth = 4; c.stroke(); }
      const tx = X + Math.cos(m) * R * 0.68, ty = Y + Math.sin(m) * R * 0.68; if (it.color) { c.beginPath(); c.arc(tx, ty - f * 0.75, f * 0.6, 0, 7); c.fillStyle = it.color; c.fill(); }
      c.fillStyle = on ? '#0a1040' : '#eef3ff'; c.font = `${on || it.active ? 600 : 450} ${f}px "Saira Variable",sans-serif`; const w = it.label.split(' '), rows = w.length > 1 && it.label.length > 9 ? [w.slice(0, Math.ceil(w.length / 2)).join(' '), w.slice(Math.ceil(w.length / 2)).join(' ')] : [it.label]; rows.forEach((s, j) => c.fillText(s, tx, ty + (it.color ? f * 0.65 : 0) + (j - (rows.length - 1) / 2) * f * 1.05));
    });
    c.beginPath(); c.arc(X, Y, r, 0, 7); c.fillStyle = 'rgba(4,5,20,.85)'; c.fill(); c.fillStyle = '#a9b7e6'; c.font = `500 ${f * 0.82}px "Saira Variable",sans-serif`; c.fillText(this.stack.length > 1 ? 'Voltar' : 'Cancelar', X, Y); c.fillStyle = '#eef3ff'; c.shadowColor = '#000'; c.shadowBlur = 6; c.font = `600 ${f * 1.1}px "Saira Variable",sans-serif`; c.fillText(this.title, X, Y - R * 1.18); c.restore();
  }
}
