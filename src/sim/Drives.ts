/**
 * Player goals, each a set of clocks that must all be full.
 *
 * Drives never mutate anything; they read clocks and announce completion once.
 * That keeps them safe to evaluate on every clock change, which is exactly how
 * the HUD will get live progress without polling.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import type { ClockView, Clocks } from './Clocks'
import { fail } from './Validation'

export interface DriveDefinition {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly clocks: readonly string[]
}

export interface DriveView {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly clocks: readonly ClockView[]
  readonly filled: number
  readonly segments: number
  readonly complete: boolean
}

export class Drives {
  private readonly definitions = new Map<string, DriveDefinition>()
  private readonly completed = new Set<string>()

  constructor(
    private readonly bus: EventBus<GameEvents>,
    private readonly clocks: Clocks,
    definitions: readonly DriveDefinition[],
  ) {
    for (const definition of definitions) {
      if (this.definitions.has(definition.id)) fail(`drive "${definition.id}" is defined twice`)
      if (definition.clocks.length === 0) fail(`drive "${definition.id}" has no clocks`)
      for (const clockId of definition.clocks) {
        if (!this.clocks.has(clockId)) fail(`drive "${definition.id}" references unknown clock "${clockId}"`)
      }
      this.definitions.set(definition.id, definition)
    }
  }

  list(): DriveView[] {
    return [...this.definitions.values()].map((definition) => this.view(definition))
  }

  isComplete(id: string): boolean {
    return this.completed.has(id)
  }

  /** Clears completion marks so a restored run can re-derive them from clocks. */
  reset(): void {
    this.completed.clear()
  }

  /** Emits `drive:completed` for drives that finished since the last call. */
  evaluate(): readonly string[] {
    const newlyCompleted: string[] = []
    for (const definition of this.definitions.values()) {
      if (this.completed.has(definition.id)) continue
      if (!definition.clocks.every((clockId) => this.clocks.isFilled(clockId))) continue
      this.completed.add(definition.id)
      newlyCompleted.push(definition.id)
      this.bus.emit('drive:completed', { id: definition.id })
    }
    return newlyCompleted
  }

  private view(definition: DriveDefinition): DriveView {
    const clocks = definition.clocks.map((clockId) => this.clocks.view(clockId))
    const filled = clocks.filter((clock) => clock.filled).length
    return {
      id: definition.id,
      title: definition.title,
      summary: definition.summary,
      clocks,
      filled,
      segments: clocks.length,
      complete: this.completed.has(definition.id) || filled === clocks.length,
    }
  }
}
