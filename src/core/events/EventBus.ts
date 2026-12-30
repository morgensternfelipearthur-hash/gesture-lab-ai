type Handler<T> = (payload: T) => void;

/** Barramento tipado: liga o motor de gestos, as experiências e a interface sem acoplamento direto. */
export class EventBus<M extends object> {
  private handlers = new Map<keyof M, Set<Handler<never>>>();
  private any = new Set<(type: keyof M, payload: unknown) => void>();

  on<K extends keyof M>(type: K, fn: Handler<M[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }
  onAny(fn: (type: keyof M, payload: unknown) => void): () => void {
    this.any.add(fn);
    return () => this.any.delete(fn);
  }
  emit<K extends keyof M>(type: K, payload: M[K]): void {
    this.handlers.get(type)?.forEach((fn) => (fn as Handler<M[K]>)(payload));
    this.any.forEach((fn) => fn(type, payload));
  }
  clear(): void { this.handlers.clear(); this.any.clear(); }
}
