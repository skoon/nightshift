/**
 * Typed pub/sub. All state mutation notifications flow through here so that
 * `ui/` subscribes instead of reaching into `sim/` objects.
 *
 * Event keys are declared centrally in `GameEvents`; adding a listener for an
 * undeclared key is a type error.
 */

export interface BudgetViolationEvent {
  metric: string
  value: number
  limit: number
}

export interface GameEvents {
  'budget:violation': BudgetViolationEvent
  'budget:recovered': { metric: string }
}

type Handler<T> = (payload: T) => void

export class EventBus<Events extends object> {
  private readonly handlers = new Map<keyof Events, Set<Handler<never>>>()

  /** Subscribe. Returns an unsubscribe function. */
  on<K extends keyof Events>(key: K, handler: Handler<Events[K]>): () => void {
    let set = this.handlers.get(key)
    if (set === undefined) {
      set = new Set()
      this.handlers.set(key, set)
    }
    set.add(handler as Handler<never>)
    return () => {
      set?.delete(handler as Handler<never>)
    }
  }

  emit<K extends keyof Events>(key: K, payload: Events[K]): void {
    const set = this.handlers.get(key)
    if (set === undefined) return
    for (const handler of set) {
      const typed = handler as unknown as Handler<Events[K]>
      typed(payload)
    }
  }

  clear(): void {
    this.handlers.clear()
  }
}
