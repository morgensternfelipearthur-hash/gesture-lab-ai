import { clamp } from '../../utils/math';

export interface Crossing {
  /** Fração do intervalo entre quadros em que houve o cruzamento. */
  t: number;
  /** Posição na corda, 0..1. */
  u: number;
  /** Velocidade perpendicular à corda (alturas/s) e o sinal do sentido. */
  normalSpeed: number;
  side: 1 | -1;
  /** Ângulo entre a trajetória e a corda, em graus (90 = perpendicular). */
  angle: number;
}

/**
 * Detecção contínua: intersecta o segmento percorrido pela ponta do dedo entre dois quadros
 * com o segmento da corda. Não perde toques por mais rápido que o dedo passe.
 */
export function sweepCrossing(
  x0: number, y0: number, x1: number, y1: number,
  ax: number, ay: number, bx: number, by: number, dt: number,
): Crossing | null {
  const rx = x1 - x0, ry = y1 - y0, sx = bx - ax, sy = by - ay;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9 || dt <= 0) return null;
  const t = ((ax - x0) * sy - (ay - y0) * sx) / den, u = ((ax - x0) * ry - (ay - y0) * rx) / den;
  if (t <= 0 || t > 1 || u < 0 || u > 1) return null;
  const len = Math.hypot(sx, sy), n = (-rx * sy + ry * sx) / len, travel = Math.hypot(rx, ry);
  return { t, u, normalSpeed: Math.abs(n) / dt, side: n > 0 ? 1 : -1, angle: (Math.asin(clamp(Math.abs(n) / travel)) * 180) / Math.PI };
}

/** Velocidade do dedo para intensidade 0..1. A faixa útil vem de movimentos reais medidos (0,3 a ~5 alturas/s). */
export const speedToVelocity = (speed: number, min = 0.3) => clamp(0.12 + 0.88 * Math.pow(clamp((speed - min) / 4.6), 0.62), 0, 1);

/**
 * Evita notas repetidas em um único movimento: depois de tocar, o par (corda, dedo) só rearma
 * quando o dedo se afasta da corda e passa um tempo mínimo.
 */
export class CrossingGate {
  private locks = new Map<number, number>();
  constructor(private minMs = 70, private clearance = 0.014) {}
  canFire(key: number): boolean { return !this.locks.has(key); }
  fired(key: number, t: number): void { this.locks.set(key, t); }
  /** Chamar a cada medição com a distância atual do dedo à corda. */
  observe(key: number, distance: number, t: number): void {
    const at = this.locks.get(key);
    if (at !== undefined && t - at >= this.minMs && distance > this.clearance) this.locks.delete(key);
  }
  forget(pred: (key: number) => boolean): void { for (const k of [...this.locks.keys()]) if (pred(k)) this.locks.delete(k); }
}
