/** Partículas 2D em buffer fixo: nenhuma alocação depois da criação. */
export class SparkPool {
  private d: Float32Array; private head = 0;
  constructor(readonly capacity = 420) { this.d = new Float32Array(capacity * 7); } // x y vx vy vida duração matiz
  emit(x: number, y: number, count: number, speed: number, hue: number, dx = 0, dy = 0): void {
    for (let i = 0; i < count; i++) {
      const o = this.head * 7, a = Math.random() * Math.PI * 2, s = speed * (0.2 + Math.random() * 0.8); this.head = (this.head + 1) % this.capacity;
      const life = 0.35 + Math.random() * 0.7;
      this.d.set([x, y, Math.cos(a) * s + dx, Math.sin(a) * s + dy, life, life, hue], o);
    }
  }
  update(dt: number): void {
    const d = this.d;
    for (let o = 0; o < d.length; o += 7) {
      if (d[o + 4] <= 0) continue;
      d[o + 4] -= dt; d[o + 3] += 0.35 * dt; const f = 1 - 1.6 * dt; d[o + 2] *= f; d[o + 3] *= f; d[o] += d[o + 2] * dt; d[o + 1] += d[o + 3] * dt;
    }
  }
  draw(c: CanvasRenderingContext2D, unit: number, ox: number, oy: number): void {
    const d = this.d;
    for (let o = 0; o < d.length; o += 7) {
      if (d[o + 4] <= 0) continue;
      const k = d[o + 4] / d[o + 5], r = unit * 0.0022 * (0.5 + k);
      c.fillStyle = `hsla(${d[o + 6]},100%,82%,${k})`;
      c.fillRect(ox + d[o] * unit - r, oy + d[o + 1] * unit - r, r * 2, r * 2);
    }
  }
  clear(): void { this.d.fill(0); }
}
