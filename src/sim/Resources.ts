/**
 * Condition, Energy and Cred.
 *
 * Every change is clamped first and reported second: listeners always receive
 * the delta that actually landed, never the delta that was requested. Balance
 * tuning that overshoots a cap therefore cannot silently bank value.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import { fail } from './Validation'

export interface ResourceState {
  readonly condition: number
  readonly energy: number
  readonly cred: number
}

export type ResourceDelta = Partial<ResourceState>

export interface ResourceLimits {
  readonly condition: number
  readonly energy: number
  readonly cred: number
}

export interface ResourceChange {
  readonly before: ResourceState
  readonly after: ResourceState
  readonly applied: ResourceState
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value))
}

function add(base: number, delta: number | undefined): number {
  const amount = delta ?? 0
  if (!Number.isFinite(amount)) fail(`resource delta ${String(delta)} is not a finite number`)
  return base + amount
}

export class Resources {
  private current: ResourceState
  private readonly limits: ResourceLimits

  constructor(
    private readonly bus: EventBus<GameEvents>,
    start: ResourceState,
    limits: ResourceLimits,
  ) {
    if (limits.condition < 1) fail(`resource limit condition (${limits.condition}) must be at least 1`)
    if (limits.energy < 1) fail(`resource limit energy (${limits.energy}) must be at least 1`)
    if (limits.cred < 1) fail(`resource limit cred (${limits.cred}) must be at least 1`)
    this.limits = limits
    this.current = this.clamped(start)
  }

  get state(): ResourceState {
    return this.current
  }

  get condition(): number {
    return this.current.condition
  }

  get energy(): number {
    return this.current.energy
  }

  get cred(): number {
    return this.current.cred
  }

  get isDead(): boolean {
    return this.current.condition <= 0
  }

  /** Replaces all three values from a save. The change is reported like any other. */
  restore(state: ResourceState): ResourceChange {
    for (const [key, value] of Object.entries(state)) {
      if (!Number.isInteger(value)) fail(`cannot restore resources.${key}: ${String(value)} is not a whole number`)
    }
    const before = this.current
    const after = this.clamped(state)
    this.current = after
    const applied: ResourceState = {
      condition: after.condition - before.condition,
      energy: after.energy - before.energy,
      cred: after.cred - before.cred,
    }
    this.bus.emit('resources:changed', { reason: 'restore', before, after, applied })
    return { before, after, applied }
  }

  apply(delta: ResourceDelta, reason: string): ResourceChange {
    const before = this.current
    const after = this.clamped({
      condition: add(before.condition, delta.condition),
      energy: add(before.energy, delta.energy),
      cred: add(before.cred, delta.cred),
    })
    this.current = after
    const applied: ResourceState = {
      condition: after.condition - before.condition,
      energy: after.energy - before.energy,
      cred: after.cred - before.cred,
    }
    this.bus.emit('resources:changed', { reason, before, after, applied })
    return { before, after, applied }
  }

  private clamped(state: ResourceState): ResourceState {
    return {
      condition: clamp(state.condition, this.limits.condition),
      energy: clamp(state.energy, this.limits.energy),
      cred: clamp(state.cred, this.limits.cred),
    }
  }
}
