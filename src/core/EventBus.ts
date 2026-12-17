// Typed synchronous event bus. All state mutation flows through it (brief §3).
// Handler errors propagate to the emitter: a broken handler is a bug, not something to hide.

type Handler<P> = (payload: P) => void;

export class EventBus<M extends object> {
  private readonly handlers = new Map<keyof M, Handler<never>[]>();

  on<K extends keyof M>(type: K, fn: Handler<M[K]>): () => void {
    const list = (this.handlers.get(type) ?? []) as Handler<M[K]>[];
    list.push(fn);
    this.handlers.set(type, list as Handler<never>[]);
    return () => {
      const current = (this.handlers.get(type) ?? []) as Handler<M[K]>[];
      this.handlers.set(
        type,
        current.filter((h) => h !== fn) as Handler<never>[],
      );
    };
  }

  emit<K extends keyof M>(type: K, payload: M[K]): void {
    const list = this.handlers.get(type) as Handler<M[K]>[] | undefined;
    if (!list) return;
    for (const fn of [...list]) {
      if ((this.handlers.get(type) as Handler<M[K]>[] | undefined)?.includes(fn)) fn(payload);
    }
  }
}
