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

import type { UpkeepSummary } from '../sim/Cycle'
import type { Band, RiskTier } from '../sim/DicePool'
import type { ResourceDelta, ResourceState } from '../sim/Resources'

export interface GameEvents {
  'budget:violation': BudgetViolationEvent
  'budget:recovered': { metric: string }
  'cycle:begin': { cycle: number; poolSize: number }
  'dice:rolled': { cycle: number; values: readonly number[] }
  'die:spent': { cycle: number; value: number; band: Band; risk: RiskTier; remaining: number }
  'cycle:exhausted': { cycle: number }
  'cycle:end': { cycle: number; upkeep: UpkeepSummary }
  'resources:changed': {
    reason: string
    before: ResourceState
    after: ResourceState
    applied: ResourceDelta
  }
  'clock:changed': { id: string; value: number; segments: number; delta: number }
  'clock:filled': { id: string }
  'drive:completed': { id: string }
  'slot:resolved': { slotId: string; location: string; band: Band; text: string; applied: ResourceDelta }
  'dialogue:start': { graphId: string; title: string }
  'dialogue:node': { graphId: string; nodeId: string; speaker: string; portrait: string; text: string }
  'dialogue:end': { graphId: string }
  'run:ended': { cycle: number; reason: 'condition' }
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
