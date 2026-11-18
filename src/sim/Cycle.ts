/**
 * One in-game day: size the pool from Condition, roll, spend, resolve upkeep.
 *
 * Upkeep is deliberately *not* automatic when the last die leaves the pool.
 * The slot that spent it still has to apply its consequences first (Cred, a
 * clock, a line of text), and upkeep must see the post-slot state. Spending the
 * last die therefore emits `cycle:exhausted`; the caller ends the cycle once the
 * outcome has landed.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import { DicePool, poolSizeFor, type Band, type PoolConfig, type RiskTier } from './DicePool'
import type { RandomSource } from './Random'
import type { Resources } from './Resources'
import { fail } from './Validation'

export interface UpkeepConfig {
  readonly energy: number
  readonly conditionIfStarved: number
  /** Condition charged for each die the cycle's pool still held when it closed. */
  readonly conditionPerIdleDie: number
  /** Extra Condition for a cycle in which not a single die was worked. */
  readonly conditionIfIdleCycle: number
}

export interface UpkeepSummary {
  readonly cycle: number
  readonly energy: number
  readonly condition: number
  readonly starved: boolean
  /** Dice actually spent on a slot. */
  readonly workedDice: number
  /** Dice that were rolled (or owed) and never worked. */
  readonly idleDice: number
  /** Condition charged by this upkeep, in total. */
  readonly conditionCost: number
  readonly dead: boolean
}

export type CyclePhase = 'idle' | 'ready' | 'active' | 'ended'

export class Cycle {
  private currentIndex = 0
  private currentPhase: CyclePhase = 'idle'
  private currentPoolSize = 0

  constructor(
    private readonly bus: EventBus<GameEvents>,
    private readonly resources: Resources,
    private readonly pool: DicePool,
    private readonly upkeep: UpkeepConfig,
    private readonly poolConfig: PoolConfig,
    private readonly maxCycles: number,
  ) {}

  get index(): number {
    return this.currentIndex
  }

  get phase(): CyclePhase {
    return this.currentPhase
  }

  get poolSize(): number {
    return this.currentPoolSize
  }

  begin(): { readonly cycle: number; readonly poolSize: number } {
    if (this.currentPhase === 'ready' || this.currentPhase === 'active') {
      fail(`cycle ${this.currentIndex} is still open; end it before starting another`)
    }
    if (this.currentIndex >= this.maxCycles) {
      fail(`the shift ends after ${this.maxCycles} cycles; there is no next one`)
    }
    if (this.resources.isDead) fail('the run is over; there are no further cycles')

    this.currentIndex += 1
    this.currentPoolSize = poolSizeFor(this.resources.condition, this.poolConfig)
    this.pool.clear()
    this.currentPhase = 'ready'
    const opened = { cycle: this.currentIndex, poolSize: this.currentPoolSize }
    this.bus.emit('cycle:begin', opened)
    return opened
  }

  roll(random: RandomSource): readonly number[] {
    if (this.currentPhase !== 'ready' && this.currentPhase !== 'active') {
      fail(`cannot roll dice in phase "${this.currentPhase}"`)
    }
    if (this.pool.remaining > 0) fail(`cycle ${this.currentIndex} still holds ${this.pool.remaining} unspent dice`)

    const values = this.pool.roll(random, this.currentPoolSize)
    this.currentPhase = 'active'
    this.bus.emit('dice:rolled', { cycle: this.currentIndex, values })
    return values
  }

  spend(index: number, risk: RiskTier): { readonly value: number; readonly band: Band } {
    if (this.currentPhase !== 'active') fail(`cannot spend dice in phase "${this.currentPhase}"`)
    const spent = this.pool.spend(index, risk)
    this.bus.emit('die:spent', {
      cycle: this.currentIndex,
      value: spent.value,
      band: spent.band,
      risk,
      remaining: this.pool.remaining,
    })
    if (this.pool.remaining === 0) this.bus.emit('cycle:exhausted', { cycle: this.currentIndex })
    return spent
  }

  /** Restores the calendar and pool size. Dice themselves live in the pool. */
  restore(index: number, phase: CyclePhase, poolSize: number): void {
    if (!Number.isInteger(index) || index < 0 || index > this.maxCycles) {
      fail(`cannot restore cycle ${index}; the shift runs 0..${this.maxCycles}`)
    }
    if (!['idle', 'ready', 'active', 'ended'].includes(phase)) {
      fail(`cannot restore unknown cycle phase "${String(phase)}"`)
    }
    if (!Number.isInteger(poolSize) || poolSize < 0 || poolSize > this.poolConfig.max) {
      fail(`cannot restore pool size ${poolSize}; it runs 0..${this.poolConfig.max}`)
    }
    this.currentIndex = index
    this.currentPhase = phase
    this.currentPoolSize = poolSize
  }

  end(): UpkeepSummary {
    if (this.currentPhase !== 'ready' && this.currentPhase !== 'active') {
      fail(`cannot end a cycle in phase "${this.currentPhase}"`)
    }

    const before = this.resources.state
    // Nothing worked is not free. A cycle keeps the pool it was given, so one
    // closed before its roll owes all of it; one that worked nothing also pays
    // the flat rate, because the pool shrinks with Condition and a per-die
    // charge alone would shrink the bill along with an idle run.
    const workedDice = this.currentPhase === 'ready' ? 0 : this.currentPoolSize - this.pool.remaining
    const idleDice = this.currentPoolSize - workedDice

    const energy = Math.max(0, before.energy - this.upkeep.energy)
    // Spec literal: "Energy -1. If Energy is 0, Condition -1." Starvation bites
    // on the cycle you run dry, not the one after it.
    const starved = energy === 0
    const conditionCost =
      idleDice * this.upkeep.conditionPerIdleDie +
      (workedDice === 0 ? this.upkeep.conditionIfIdleCycle : 0) +
      (starved ? this.upkeep.conditionIfStarved : 0)
    this.resources.apply({ energy: energy - before.energy, condition: -conditionCost }, 'upkeep')

    const after = this.resources.state
    const dead = after.condition <= 0
    this.currentPhase = 'ended'
    this.pool.clear()

    const summary: UpkeepSummary = {
      cycle: this.currentIndex,
      energy: after.energy,
      condition: after.condition,
      starved,
      workedDice,
      idleDice,
      // Charged, not landed: Condition clamps at zero only on the cycle the run
      // ends, and that cycle reports the run rather than the bill.
      conditionCost,
      dead,
    }
    this.bus.emit('cycle:end', { cycle: this.currentIndex, upkeep: summary })
    if (dead) this.bus.emit('run:ended', { cycle: this.currentIndex, reason: 'condition' })
    return summary
  }
}
