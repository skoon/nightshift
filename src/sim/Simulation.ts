/**
 * Composition root for the simulation.
 *
 * Headless by construction: nothing here imports `three`, `render/`, `ui/` or
 * `world/`, so the whole slice runs in Node (the test runner enforces it). The
 * content parsers live here rather than in the individual classes because this
 * is the only place that sees both authored files at once and can report a
 * broken cross-reference (a drive naming a clock that does not exist).
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import { Clocks, type ClockDefinition, type ClockView } from './Clocks'
import { Cycle, type CyclePhase, type UpkeepConfig, type UpkeepSummary } from './Cycle'
import {
  BANDS,
  DicePool,
  RISK_TIERS,
  validateBands,
  type Band,
  type BandRange,
  type BandTable,
  type DiceConfig,
  type PoolConfig,
  type RiskTier,
} from './DicePool'
import { Drives, type DriveDefinition, type DriveView } from './Drives'
import {
  Slots,
  type ClockOp,
  type LocationDefinition,
  type SlotDefinition,
  type SlotOutcome,
  type SlotResolution,
  type SlotUnlock,
  type SlotsContent,
} from './Slots'
import { Random } from './Random'
import { Resources, type ResourceLimits, type ResourceState } from './Resources'
import { asArray, asId, asNumber, asRecord, asString, fail } from './Validation'

export interface BalanceConfig {
  readonly dice: DiceConfig
  readonly start: ResourceState
  readonly limits: ResourceLimits
  readonly upkeep: UpkeepConfig
  readonly run: { readonly maxCycles: number }
}

export interface DrivesContent {
  readonly clocks: readonly ClockDefinition[]
  readonly drives: readonly DriveDefinition[]
}

export interface SimulationState {
  readonly resources: ResourceState
  readonly clocks: Readonly<Record<string, number>>
  readonly cycle: {
    readonly index: number
    readonly phase: CyclePhase
    readonly poolSize: number
    readonly dice: readonly number[]
  }
}

export interface SimulationSnapshot {
  readonly cycle: number
  readonly phase: CyclePhase
  readonly poolSize: number
  readonly resources: ResourceState
  readonly dice: readonly number[]
  readonly clocks: readonly ClockView[]
  readonly drives: readonly DriveView[]
  readonly ended: boolean
}

function parseResourceState(raw: unknown, path: string): ResourceState {
  const record = asRecord(raw, path)
  return {
    condition: asNumber(record.condition, `${path}.condition`, { integer: true, min: 0, max: 999 }),
    energy: asNumber(record.energy, `${path}.energy`, { integer: true, min: 0, max: 99 }),
    cred: asNumber(record.cred, `${path}.cred`, { integer: true, min: 0, max: 99999 }),
  }
}

export function parseBalance(raw: unknown): BalanceConfig {
  const root = asRecord(raw, 'balance')
  const version = asNumber(root.version, 'balance.version', { integer: true, min: 1 })
  if (version !== 1) fail(`balance.version ${version} is not supported (expected 1)`)

  const runRaw = asRecord(root.run, 'balance.run')
  const run = {
    maxCycles: asNumber(runRaw.maxCycles, 'balance.run.maxCycles', { integer: true, min: 1, max: 99 }),
  }

  const dice = asRecord(root.dice, 'balance.dice')
  const sides = asNumber(dice.sides, 'balance.dice.sides', { integer: true, min: 2, max: 20 })

  const poolRaw = asRecord(dice.pool, 'balance.dice.pool')
  const pool: PoolConfig = {
    base: asNumber(poolRaw.base, 'balance.dice.pool.base', { integer: true, min: 0, max: 10 }),
    conditionPerDie: asNumber(poolRaw.conditionPerDie, 'balance.dice.pool.conditionPerDie', { min: 1, max: 100 }),
    min: asNumber(poolRaw.min, 'balance.dice.pool.min', { integer: true, min: 1, max: 12 }),
    max: asNumber(poolRaw.max, 'balance.dice.pool.max', { integer: true, min: 1, max: 12 }),
  }
  if (pool.min > pool.max) fail(`balance.dice.pool.min ${pool.min} is above max ${pool.max}`)
  if (pool.base > pool.max) fail(`balance.dice.pool.base ${pool.base} is above max ${pool.max}`)

  const bandsRaw = asRecord(dice.bands, 'balance.dice.bands')
  const bands = {} as Record<RiskTier, readonly BandRange[]>
  for (const tier of RISK_TIERS) {
    const rangesRaw = asArray(bandsRaw[tier], `balance.dice.bands.${tier}`)
    bands[tier] = rangesRaw.map((entry, index) => {
      const path = `balance.dice.bands.${tier}[${index}]`
      const range = asRecord(entry, path)
      const band = asString(range.band, `${path}.band`)
      if (!(BANDS as readonly string[]).includes(band)) {
        fail(`${path}.band "${band}" is not negative, neutral or positive`)
      }
      return {
        band: band as Band,
        from: asNumber(range.from, `${path}.from`, { integer: true, min: 1, max: sides }),
        to: asNumber(range.to, `${path}.to`, { integer: true, min: 1, max: sides }),
      }
    })
  }
  const diceConfig: DiceConfig = { sides, pool, bands }
  validateBands(bands as BandTable, sides)

  const resourcesRaw = asRecord(root.resources, 'balance.resources')
  const start = parseResourceState(resourcesRaw.start, 'balance.resources.start')
  const limits = parseResourceState(resourcesRaw.max, 'balance.resources.max')
  if (start.condition > limits.condition) {
    fail(`balance.resources.start.condition ${start.condition} is above max ${limits.condition}`)
  }
  if (start.energy > limits.energy) {
    fail(`balance.resources.start.energy ${start.energy} is above max ${limits.energy}`)
  }

  const upkeepRaw = asRecord(resourcesRaw.upkeep, 'balance.resources.upkeep')
  const upkeep: UpkeepConfig = {
    energy: asNumber(upkeepRaw.energy, 'balance.resources.upkeep.energy', { integer: true, min: 0, max: 5 }),
    conditionIfStarved: asNumber(upkeepRaw.conditionIfStarved, 'balance.resources.upkeep.conditionIfStarved', {
      integer: true,
      min: 0,
      max: 5,
    }),
    conditionPerIdleDie: asNumber(
      upkeepRaw.conditionPerIdleDie,
      'balance.resources.upkeep.conditionPerIdleDie',
      { integer: true, min: 0, max: 5 },
    ),
    conditionIfIdleCycle: asNumber(
      upkeepRaw.conditionIfIdleCycle,
      'balance.resources.upkeep.conditionIfIdleCycle',
      { integer: true, min: 0, max: 50 },
    ),
  }

  return { dice: diceConfig, start, limits, upkeep, run }
}

export function parseDrivesContent(raw: unknown): DrivesContent {
  const root = asRecord(raw, 'drives')
  const version = asNumber(root.version, 'drives.version', { integer: true, min: 1 })
  if (version !== 1) fail(`drives.version ${version} is not supported (expected 1)`)

  const clocks = asArray(root.clocks, 'drives.clocks').map((entry, index) => {
    const path = `drives.clocks[${index}]`
    const clock = asRecord(entry, path)
    return {
      id: asId(clock.id, `${path}.id`),
      label: asString(clock.label, `${path}.label`),
      segments: asNumber(clock.segments, `${path}.segments`, { integer: true, min: 1, max: 12 }),
    }
  })

  const drives = asArray(root.drives, 'drives.drives').map((entry, index) => {
    const path = `drives.drives[${index}]`
    const drive = asRecord(entry, path)
    const clockIds = asArray(drive.clocks, `${path}.clocks`).map((clockId, clockIndex) =>
      asId(clockId, `${path}.clocks[${clockIndex}]`),
    )
    return {
      id: asId(drive.id, `${path}.id`),
      title: asString(drive.title, `${path}.title`),
      summary: asString(drive.summary, `${path}.summary`),
      clocks: clockIds,
    }
  })

  return { clocks, drives }
}

function parseClockOp(raw: unknown, path: string): ClockOp {
  const text = asString(raw, path, /^[a-z0-9]+(?:-[a-z0-9]+)*:[+-][0-9]+$/)
  const [id, amount] = text.split(':')
  if (id === undefined || amount === undefined) fail(`${path} must look like "clock-id:+1"`)
  const value = Number.parseInt(amount, 10)
  if (!Number.isInteger(value) || value === 0) fail(`${path} must move a clock by a non-zero amount`)
  return { id, amount: value }
}

function parseOutcome(raw: unknown, path: string): SlotOutcome {
  const record = asRecord(raw, path)
  return {
    text: asString(record.text, `${path}.text`),
    cred: record.cred === undefined ? 0 : asNumber(record.cred, `${path}.cred`, { integer: true, min: -50, max: 50 }),
    energy:
      record.energy === undefined ? 0 : asNumber(record.energy, `${path}.energy`, { integer: true, min: -10, max: 10 }),
    condition:
      record.condition === undefined
        ? 0
        : asNumber(record.condition, `${path}.condition`, { integer: true, min: -20, max: 20 }),
    clocks: record.clock === undefined ? [] : [parseClockOp(record.clock, `${path}.clock`)],
  }
}

function parseUnlock(raw: unknown, path: string): SlotUnlock | null {
  if (raw === null || raw === undefined) return null
  const record = asRecord(raw, path)
  const cred =
    record.cred === undefined ? undefined : asNumber(record.cred, `${path}.cred`, { integer: true, min: 0, max: 999 })
  // Same shape the dialogue requirements use (§6): { "clock": "id", "min": 2 }.
  const clockId = record.clock === undefined ? undefined : asId(record.clock, `${path}.clock`)
  const clockMin =
    record.min === undefined
      ? undefined
      : asNumber(record.min, `${path}.min`, { integer: true, min: 1, max: 12 })
  if ((clockId === undefined) !== (clockMin === undefined)) {
    fail(`${path} needs both clock and min`)
  }
  const clock = clockId !== undefined && clockMin !== undefined ? { id: clockId, min: clockMin } : undefined
  if (cred === undefined && clock === undefined) fail(`${path} must require either cred or a clock`)
  return { cred, clock }
}

export function parseSlotsContent(raw: unknown): SlotsContent {
  const root = asRecord(raw, 'slots')
  const version = asNumber(root.version, 'slots.version', { integer: true, min: 1 })
  if (version !== 1) fail(`slots.version ${version} is not supported (expected 1)`)

  const locations = asArray(root.locations, 'slots.locations').map((entry, index): LocationDefinition => {
    const path = `slots.locations[${index}]`
    const location = asRecord(entry, path)
    return {
      id: asId(location.id, `${path}.id`),
      plot: asId(location.plot, `${path}.plot`),
      name: asString(location.name, `${path}.name`),
    }
  })

  const slots = asArray(root.slots, 'slots.slots').map((entry, index): SlotDefinition => {
    const path = `slots.slots[${index}]`
    const slot = asRecord(entry, path)
    const risk = asString(slot.risk, `${path}.risk`)
    if (!(RISK_TIERS as readonly string[]).includes(risk)) {
      fail(`${path}.risk "${risk}" is not safe, standard or dangerous`)
    }
    const outcomesRaw = asRecord(slot.outcomes, `${path}.outcomes`)
    const outcomes = {} as Record<Band, SlotOutcome>
    for (const band of BANDS) {
      outcomes[band] = parseOutcome(outcomesRaw[band], `${path}.outcomes.${band}`)
    }
    return {
      id: asId(slot.id, `${path}.id`),
      location: asId(slot.location, `${path}.location`),
      label: asString(slot.label, `${path}.label`),
      risk: risk as RiskTier,
      unlockIf: parseUnlock(slot.unlockIf, `${path}.unlockIf`),
      outcomes,
    }
  })

  return { locations, slots }
}

export class Simulation {
  readonly resources: Resources
  readonly clocks: Clocks
  readonly drives: Drives
  readonly slots: Slots
  readonly locations: readonly LocationDefinition[]
  readonly pool: DicePool
  readonly cycle: Cycle
  readonly maxCycles: number
  private readonly random: Random

  constructor(
    readonly bus: EventBus<GameEvents>,
    balance: BalanceConfig,
    content: DrivesContent,
    slotsContent: SlotsContent,
    seed: number,
  ) {
    this.resources = new Resources(bus, balance.start, balance.limits)
    this.clocks = new Clocks(bus, content.clocks)
    this.drives = new Drives(bus, this.clocks, content.drives)
    this.slots = new Slots(bus, this.resources, this.clocks, slotsContent)
    this.locations = slotsContent.locations
    this.pool = new DicePool(balance.dice.sides, balance.dice.bands)
    this.maxCycles = balance.run.maxCycles
    this.cycle = new Cycle(bus, this.resources, this.pool, balance.upkeep, balance.dice.pool, this.maxCycles)
    this.random = new Random(seed)

    // One subscription keeps drive progress live without the HUD polling.
    bus.on('clock:changed', () => {
      this.drives.evaluate()
    })
  }

  /** Builds a simulation from the authored JSON, validating every field. */
  static fromContent(
    bus: EventBus<GameEvents>,
    rawBalance: unknown,
    rawDrives: unknown,
    rawSlots: unknown,
    seed: number,
  ): Simulation {
    return new Simulation(
      bus,
      parseBalance(rawBalance),
      parseDrivesContent(rawDrives),
      parseSlotsContent(rawSlots),
      seed,
    )
  }

  /** Replaces resources, clocks, calendar and dice from a save. */
  restore(state: SimulationState): void {
    this.resources.restore(state.resources)
    this.drives.reset()
    this.clocks.restore(state.clocks)
    this.cycle.restore(state.cycle.index, state.cycle.phase, state.cycle.poolSize)
    this.slots.resetWorked()
    this.pool.restore(state.cycle.dice)
    this.drives.evaluate()
  }

  beginCycle(): { readonly cycle: number; readonly poolSize: number } {
    return this.cycle.begin()
  }

  roll(): readonly number[] {
    return this.cycle.roll(this.random)
  }

  spendDie(index: number, risk: RiskTier): { readonly value: number; readonly band: Band } {
    return this.cycle.spend(index, risk)
  }

  endCycle(): UpkeepSummary {
    return this.cycle.end()
  }

  /** Applies the outcome for the band a spent die landed in. */
  resolveSlot(slotId: string, band: Band): SlotResolution {
    return this.slots.resolve(slotId, band)
  }

  get ended(): boolean {
    return this.resources.isDead
  }

  get snapshot(): SimulationSnapshot {
    return {
      cycle: this.cycle.index,
      phase: this.cycle.phase,
      poolSize: this.cycle.poolSize,
      resources: this.resources.state,
      dice: this.pool.dice,
      clocks: this.clocks.list(),
      drives: this.drives.list(),
      ended: this.ended,
    }
  }
}
