import type { RawHand, TrackedHand, VisionFrame } from '../../types';
import { OneEuroPoints } from './OneEuroFilter';
import { TIPS } from './handTopology';

const HOLD_MS = 280;
const MAX_JUMP = 0.75;

interface Slot {
  hand: TrackedHand;
  filter: OneEuroPoints;
  active: boolean;
  /** Votos acumulados de lateralidade (>0 = direita): evita troca por um quadro ruim. */
  vote: number;
}

const d2 = (p: Float32Array, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1]);

/** Converte um ponto da imagem para a cena, com espelhamento. */
export function toScene(lm: Float32Array, aspect: number, out: Float32Array): void {
  for (let i = 0; i < lm.length; i += 3) {
    out[i] = (1 - lm[i]) * aspect;
    out[i + 1] = lm[i + 1];
    out[i + 2] = lm[i + 2] * aspect;
  }
}

/** Tamanho da palma tolerante a perspectiva: usa a maior entre altura e largura corrigida. */
export const palmScale = (p: Float32Array) => Math.max(d2(p, 0, 9), d2(p, 5, 17) * 1.3, d2(p, 0, 5) * 0.95, 1e-3);

/**
 * Mantém identidade, estabilização e memória curta de até duas mãos.
 * Cada mão ocupa um slot fixo (0 = esquerda, 1 = direita ao entrar), casado por proximidade.
 */
export class HandTracker {
  private slots: [Slot, Slot] = [this.makeSlot(0), this.makeSlot(1)];
  private scratch = [new Float32Array(63), new Float32Array(63)];
  private out: TrackedHand[] = [];

  private makeSlot(slot: 0 | 1): Slot {
    return {
      active: false, vote: 0, filter: new OneEuroPoints(21),
      hand: {
        slot, side: slot ? 'right' : 'left', score: 0, state: 'held', pts: new Float32Array(63), prevTips: new Float32Array(10),
        tips: new Float32Array(10), tipVel: new Float32Array(10), palm: { x: 0, y: 0 }, palmVel: { x: 0, y: 0 }, scale: 0.2,
        fresh: true, dt: 0, seenAt: 0,
      },
    };
  }

  setSmoothing(amount: number): void {
    // 0 = resposta crua, 1 = muito suave
    for (const s of this.slots) { s.filter.minCutoff = 4.5 - 3.8 * amount; s.filter.beta = 16 - 12 * amount; }
  }

  reset(): void { for (const s of this.slots) { s.active = false; s.filter.reset(); } }

  update(frame: VisionFrame): readonly TrackedHand[] {
    const raws = this.dedupe(frame.hands, frame.aspect);
    const taken = [false, false];
    const target: (Slot | null)[] = raws.map(() => null);

    // Casa pares por menor custo: distância entre palmas + penalidade por lateralidade diferente.
    const pairs: [number, number, number][] = [];
    raws.forEach((r, i) => this.slots.forEach((s, j) => {
      if (!s.active) return;
      const p = this.scratch[i];
      const d = Math.hypot((p[0] + p[27]) / 2 - s.hand.palm.x, (p[1] + p[28]) / 2 - s.hand.palm.y);
      if (d < MAX_JUMP) pairs.push([d + (r.side === s.hand.side ? 0 : 0.18), i, j]);
    }));
    pairs.sort((a, b) => a[0] - b[0]);
    for (const [, i, j] of pairs) if (!target[i] && !taken[j]) { target[i] = this.slots[j]; taken[j] = true; }
    raws.forEach((r, i) => {
      if (target[i]) return;
      const pref = r.side === 'right' ? 1 : 0;
      const free = [pref, 1 - pref].find((j) => !taken[j] && !this.slots[j].active) ?? [pref, 1 - pref].find((j) => !taken[j]);
      if (free === undefined) return;
      const s = this.slots[free];
      s.active = false; s.filter.reset(); s.vote = r.side === 'right' ? 3 : -3;
      target[i] = s; taken[free] = true;
    });

    raws.forEach((r, i) => target[i] && this.apply(target[i]!, r, this.scratch[i], frame.t));

    this.out.length = 0;
    for (const [j, s] of this.slots.entries()) {
      if (!s.active) continue;
      if (!taken[j]) {
        if (frame.t - s.hand.seenAt > HOLD_MS) { s.active = false; s.filter.reset(); continue; }
        s.hand.state = 'held'; s.hand.tipVel.fill(0); s.hand.palmVel.x = s.hand.palmVel.y = 0;
      }
      this.out.push(s.hand);
    }
    return this.out;
  }

  private dedupe(hands: RawHand[], aspect: number): RawHand[] {
    const list = hands.slice(0, 2);
    list.forEach((h, i) => toScene(h.lm, aspect, this.scratch[i]));
    if (list.length === 2) {
      const [a, b] = this.scratch;
      const d = Math.hypot(a[27] - b[27], a[28] - b[28]) + Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d < 0.5 * palmScale(a)) {
        // O modelo encontrou a mesma mão duas vezes: fica a de maior confiança.
        if (list[1].score > list[0].score) { this.scratch[0].set(this.scratch[1]); return [list[1]]; }
        return [list[0]];
      }
    }
    return list;
  }

  private apply(s: Slot, raw: RawHand, scene: Float32Array, t: number): void {
    const h = s.hand;
    const dt = (t - h.seenAt) / 1000;
    // Depois de um intervalo sem medida não existe trajetória confiável entre os dois pontos.
    const fresh = !s.active || h.state === 'held' || dt > 0.22 || dt <= 0;
    if (!s.active) s.filter.reset();
    s.filter.filter(scene, h.pts, t);
    s.vote = Math.max(-6, Math.min(6, s.vote + (raw.side === 'right' ? 1 : -1)));
    if (Math.abs(s.vote) >= 3) h.side = s.vote > 0 ? 'right' : 'left';
    h.score = raw.score;
    h.dt = fresh ? 0 : dt;
    h.prevTips.set(h.tips);
    TIPS.forEach((k, i) => { h.tips[i * 2] = h.pts[k * 3]; h.tips[i * 2 + 1] = h.pts[k * 3 + 1]; });
    if (fresh) h.prevTips.set(h.tips);
    for (let i = 0; i < 10; i++) h.tipVel[i] = fresh ? 0 : (h.tips[i] - h.prevTips[i]) / dt;
    const px = (h.pts[0] + h.pts[27]) / 2, py = (h.pts[1] + h.pts[28]) / 2;
    h.palmVel.x = fresh ? 0 : (px - h.palm.x) / dt;
    h.palmVel.y = fresh ? 0 : (py - h.palm.y) / dt;
    h.palm.x = px; h.palm.y = py;
    const sc = palmScale(h.pts);
    h.scale = fresh ? sc : h.scale + 0.35 * (sc - h.scale);
    h.fresh = fresh; h.state = 'tracked'; h.seenAt = t; s.active = true;
  }
}
