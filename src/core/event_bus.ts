/**
 * Strongly-typed synchronous pub/sub bus. Handlers run immediately, in
 * subscription order, inside emit(); this keeps the simulation deterministic.
 */
export type EventHandler<P> = (payload: P) => void;

export class EventBus<E extends { [K in keyof E]: unknown }> {
  private handlers = new Map<keyof E, EventHandler<never>[]>();

  on<K extends keyof E>(type: K, handler: EventHandler<E[K]>): () => void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler as EventHandler<never>);
    this.handlers.set(type, list);
    return () => this.off(type, handler);
  }

  off<K extends keyof E>(type: K, handler: EventHandler<E[K]>): void {
    const list = this.handlers.get(type);
    if (!list) return;
    const i = list.indexOf(handler as EventHandler<never>);
    if (i >= 0) list.splice(i, 1);
  }

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const list = this.handlers.get(type);
    if (!list) return;
    // Copy so handlers may unsubscribe while being dispatched.
    for (const h of list.slice()) (h as EventHandler<E[K]>)(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}
