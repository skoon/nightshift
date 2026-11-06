/**
 * Progress tracks. A clock fills at `segments` and fires `clock:filled` exactly
 * once per fill; regressing below full re-arms it, because a drive can be lost
 * and won again and the narrative has to be able to fire twice.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import { fail } from './Validation'

export interface ClockDefinition {
  readonly id: string
  readonly label: string
  readonly segments: number
}

export interface ClockView {
  readonly id: string
  readonly label: string
  readonly value: number
  readonly segments: number
  readonly filled: boolean
}

export class Clocks {
  private readonly definitions = new Map<string, ClockDefinition>()
  private readonly values = new Map<string, number>()

  constructor(
    private readonly bus: EventBus<GameEvents>,
    definitions: readonly ClockDefinition[],
  ) {
    for (const definition of definitions) {
      if (this.definitions.has(definition.id)) fail(`clock "${definition.id}" is defined twice`)
      if (!Number.isInteger(definition.segments) || definition.segments < 1) {
        fail(`clock "${definition.id}" needs at least one segment, got ${definition.segments}`)
      }
      this.definitions.set(definition.id, definition)
      this.values.set(definition.id, 0)
    }
  }

  has(id: string): boolean {
    return this.definitions.has(id)
  }

  value(id: string): number {
    const value = this.values.get(id)
    if (value === undefined) fail(`unknown clock "${id}"`)
    return value
  }

  isFilled(id: string): boolean {
    const definition = this.definition(id)
    return this.value(id) >= definition.segments
  }

  view(id: string): ClockView {
    const definition = this.definition(id)
    const value = this.value(id)
    return {
      id: definition.id,
      label: definition.label,
      value,
      segments: definition.segments,
      filled: value >= definition.segments,
    }
  }

  list(): ClockView[] {
    return [...this.definitions.keys()].map((id) => this.view(id))
  }

  /**
   * Replaces every clock from a save. Only `clock:changed` fires: restoring a
   * full clock is not the same narrative event as filling it during play.
   */
  restore(values: Readonly<Record<string, number>>): void {
    for (const id of Object.keys(values)) {
      if (!this.definitions.has(id)) fail(`cannot restore unknown clock "${id}"`)
    }
    for (const definition of this.definitions.values()) {
      const next = values[definition.id]
      if (next === undefined) fail(`save is missing clock "${definition.id}"`)
      if (!Number.isInteger(next) || next < 0 || next > definition.segments) {
        fail(`cannot restore clock "${definition.id}" to ${next}; it holds 0..${definition.segments}`)
      }
      const current = this.value(definition.id)
      if (next === current) continue
      this.values.set(definition.id, next)
      this.bus.emit('clock:changed', {
        id: definition.id,
        value: next,
        segments: definition.segments,
        delta: next - current,
      })
    }
  }

  advance(id: string, amount = 1): number {
    return this.shift(id, amount)
  }

  regress(id: string, amount = 1): number {
    return this.shift(id, -amount)
  }

  private shift(id: string, amount: number): number {
    const definition = this.definition(id)
    const current = this.value(id)
    if (!Number.isInteger(amount) || amount === 0) {
      fail(`clock "${id}" shift must be a non-zero whole number, got ${amount}`)
    }
    const next = Math.min(definition.segments, Math.max(0, current + amount))
    const delta = next - current
    if (delta === 0) return current

    this.values.set(id, next)
    this.bus.emit('clock:changed', { id, value: next, segments: definition.segments, delta })
    if (delta > 0 && current < definition.segments && next === definition.segments) {
      this.bus.emit('clock:filled', { id })
    }
    return next
  }

  private definition(id: string): ClockDefinition {
    const definition = this.definitions.get(id)
    if (definition === undefined) fail(`unknown clock "${id}"`)
    return definition
  }
}
