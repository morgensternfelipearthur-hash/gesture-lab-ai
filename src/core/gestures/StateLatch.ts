/**
 * Máquina de estados binária com histerese e tolerância temporal.
 * Só muda de estado quando a condição de entrada (ou saída) se mantém por um tempo mínimo.
 */
export class StateLatch {
  active = false;
  private since = -1;
  constructor(public enterMs: number, public exitMs: number) {}

  /** `enter` e `exit` vêm de limiares diferentes (histerese). Retorna 1 ao ligar, -1 ao desligar, 0 sem transição. */
  update(enter: boolean, exit: boolean, t: number): -1 | 0 | 1 {
    const wants = this.active ? exit : enter;
    if (!wants) { this.since = -1; return 0; }
    if (this.since < 0) this.since = t;
    if (t - this.since < (this.active ? this.exitMs : this.enterMs)) return 0;
    this.active = !this.active; this.since = -1;
    return this.active ? 1 : -1;
  }
  reset(): void { this.active = false; this.since = -1; }
}
