/**
 * Dice and outcome bands.
 *
 * A die carries no band of its own: the *slot it is spent on* decides that, so
 * the same six can be a disaster on a dangerous job and a win at a safe one.
 * Band tables are authored JSON and validated to tile 1..sides exactly, which
 * makes "unreachable band" and "overlapping band" load-time errors instead of
 * balance mysteries.
 */

import type { RandomSource } from './Random'
import { fail } from './Validation'

export type RiskTier = 'safe' | 'standard' | 'dangerous'
export type Band = 'negative' | 'neutral' | 'positive'

export const RISK_TIERS: readonly RiskTier[] = ['safe', 'standard', 'dangerous']
export const BANDS: readonly Band[] = ['negative', 'neutral', 'positive']

export interface BandRange {
  readonly band: Band
  readonly from: number
  readonly to: number
}

export type BandTable = Readonly<Record<RiskTier, readonly BandRange[]>>

export interface PoolConfig {
  readonly base: number
  readonly conditionPerDie: number
  readonly min: number
  readonly max: number
}

export interface DiceConfig {
  readonly sides: number
  readonly pool: PoolConfig
  readonly bands: BandTable
}

/** `floor(Condition / 20) + 1`, clamped to 1..5 in the shipped balance. */
export function poolSizeFor(condition: number, config: PoolConfig): number {
  if (!Number.isFinite(condition)) fail(`condition ${String(condition)} is not a finite number`)
  const size = config.base + Math.floor(Math.max(0, condition) / config.conditionPerDie)
  return Math.min(config.max, Math.max(config.min, size))
}

export function validateBands(bands: BandTable, sides: number): void {
  if (!Number.isInteger(sides) || sides < 2) {
    fail(`dice sides must be a whole number of at least 2, got ${sides}`)
  }
  for (const tier of RISK_TIERS) {
    const ranges = bands[tier]
    if (ranges.length === 0) fail(`balance.dice.bands.${tier} has no ranges`)
    let expected = 1
    for (const [index, range] of ranges.entries()) {
      const path = `balance.dice.bands.${tier}[${index}]`
      if (!(BANDS as readonly string[]).includes(range.band)) {
        fail(`${path}.band "${String(range.band)}" is not negative, neutral or positive`)
      }
      if (!Number.isInteger(range.from) || !Number.isInteger(range.to)) {
        fail(`${path} must use whole die values`)
      }
      if (range.from !== expected) {
        fail(`${path} starts at ${range.from}; expected ${expected} (bands must tile 1..${sides})`)
      }
      if (range.to < range.from) fail(`${path} ends at ${range.to}, before it starts at ${range.from}`)
      if (range.to > sides) fail(`${path} ends at ${range.to}; a d${sides} cannot roll that`)
      expected = range.to + 1
    }
    if (expected !== sides + 1) fail(`balance.dice.bands.${tier} stops at ${expected - 1}; it must cover 1..${sides}`)
  }
}

export class DicePool {
  private values: number[] = []

  constructor(
    private readonly sides: number,
    private readonly bands: BandTable,
  ) {
    validateBands(bands, sides)
  }

  get dice(): readonly number[] {
    return this.values
  }

  get remaining(): number {
    return this.values.length
  }

  roll(random: RandomSource, count: number): readonly number[] {
    if (!Number.isInteger(count) || count < 0) fail(`cannot roll ${count} dice`)
    const rolled: number[] = []
    for (let index = 0; index < count; index += 1) {
      rolled.push(Math.min(this.sides, Math.max(1, this.randomValue(random))))
    }
    this.values = rolled
    return this.values
  }

  bandFor(value: number, risk: RiskTier): Band {
    if (!Number.isInteger(value)) fail(`die value ${value} is not a whole number`)
    for (const range of this.bands[risk]) {
      if (value >= range.from && value <= range.to) return range.band
    }
    return fail(`no ${risk} band covers a ${value} on a d${this.sides}`)
  }

  spend(index: number, risk: RiskTier): { readonly value: number; readonly band: Band } {
    const value = this.values[index]
    if (value === undefined) fail(`no die at index ${index} (${this.values.length} left)`)
    this.values.splice(index, 1)
    return { value, band: this.bandFor(value, risk) }
  }

  clear(): void {
    this.values = []
  }

  /** Restores the unspent dice from a save, in their original order. */
  restore(values: readonly number[]): void {
    const next: number[] = []
    for (const [index, value] of values.entries()) {
      if (!Number.isInteger(value) || value < 1 || value > this.sides) {
        fail(`cannot restore die ${index}: ${String(value)} is not a 1..${this.sides} value`)
      }
      next.push(value)
    }
    this.values = next
  }

  private randomValue(random: RandomSource): number {
    return 1 + Math.floor(random.next() * this.sides)
  }
}
