/**
 * Authored location slots: what a die can be spent on, and what it pays.
 *
 * A slot is data, not code. The band is decided by the caller (the die plus the
 * slot's risk tier), so this class never touches dice — it applies the outcome
 * for the band it is handed. Effects go through `Resources` and `Clocks`, which
 * means clamping, events and drive completion all work without this file
 * knowing about any of them.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import type { ClockView, Clocks } from './Clocks'
import { BANDS, type Band, type RiskTier } from './DicePool'
import type { ResourceChange, Resources } from './Resources'
import { fail } from './Validation'

export interface ClockOp {
  readonly id: string
  readonly amount: number
}

export interface SlotOutcome {
  readonly text: string
  readonly cred: number
  readonly energy: number
  readonly condition: number
  readonly clocks: readonly ClockOp[]
}

export interface SlotUnlock {
  readonly cred?: number
  readonly clock?: { readonly id: string; readonly min: number }
}

export interface SlotDefinition {
  readonly id: string
  readonly location: string
  readonly label: string
  readonly risk: RiskTier
  readonly unlockIf: SlotUnlock | null
  readonly outcomes: Readonly<Record<Band, SlotOutcome>>
}

export interface LocationDefinition {
  readonly id: string
  readonly plot: string
  readonly name: string
}

export interface SlotsContent {
  readonly locations: readonly LocationDefinition[]
  readonly slots: readonly SlotDefinition[]
}

export interface SlotView {
  readonly id: string
  readonly label: string
  readonly risk: RiskTier
  readonly unlocked: boolean
  readonly reason: string
}

export interface SlotResolution {
  readonly slot: SlotDefinition
  readonly band: Band
  readonly text: string
  readonly change: ResourceChange
  readonly clocks: readonly ClockView[]
}

interface UnlockState {
  readonly unlocked: boolean
  readonly reason: string
}

export class Slots {
  private readonly definitions = new Map<string, SlotDefinition>()
  private readonly locations = new Map<string, LocationDefinition>()
  /** Slots worked since the last roll: a door cannot be milked with a fistful of dice. */
  private readonly worked = new Set<string>()

  constructor(
    private readonly bus: EventBus<GameEvents>,
    private readonly resources: Resources,
    private readonly clocks: Clocks,
    content: SlotsContent,
  ) {
    for (const location of content.locations) {
      if (this.locations.has(location.id)) fail(`location "${location.id}" is defined twice`)
      this.locations.set(location.id, location)
    }
    for (const slot of content.slots) {
      if (this.definitions.has(slot.id)) fail(`slot "${slot.id}" is defined twice`)
      if (!this.locations.has(slot.location)) {
        fail(`slot "${slot.id}" names unknown location "${slot.location}"`)
      }
      for (const band of BANDS) {
        if (slot.outcomes[band] === undefined) fail(`slot "${slot.id}" has no ${band} outcome`)
      }
      const unlock = slot.unlockIf
      if (unlock?.clock !== undefined && !this.clocks.has(unlock.clock.id)) {
        fail(`slot "${slot.id}" unlocks on unknown clock "${unlock.clock.id}"`)
      }
      for (const band of BANDS) {
        for (const op of slot.outcomes[band].clocks) {
          if (!this.clocks.has(op.id)) fail(`slot "${slot.id}" pays into unknown clock "${op.id}"`)
        }
      }
      this.definitions.set(slot.id, slot)
    }

    // Worked is spent for the rest of the shift, and the next roll clears it.
    bus.on('cycle:begin', () => this.resetWorked())
  }

  /** Reopens every door. Also used on load, which emits no `cycle:begin`. */
  resetWorked(): void {
    this.worked.clear()
  }

  get locationList(): readonly LocationDefinition[] {
    return [...this.locations.values()]
  }

  get(id: string): SlotDefinition {
    const slot = this.definitions.get(id)
    if (slot === undefined) fail(`unknown slot "${id}"`)
    return slot
  }

  listAt(locationId: string): SlotView[] {
    if (!this.locations.has(locationId)) fail(`unknown location "${locationId}"`)
    return [...this.definitions.values()]
      .filter((slot) => slot.location === locationId)
      .map((slot) => {
        const unlock = this.unlockState(slot)
        return { id: slot.id, label: slot.label, risk: slot.risk, unlocked: unlock.unlocked, reason: unlock.reason }
      })
  }

  resolve(slotId: string, band: Band): SlotResolution {
    const slot = this.get(slotId)
    const unlock = this.unlockState(slot)
    if (!unlock.unlocked) fail(`slot "${slotId}" is locked (${unlock.reason})`)

    // Marked before the payout lands: the payout emits `resources:changed`, and
    // whatever repaints from that must already see this door as spent.
    this.worked.add(slot.id)

    const outcome = slot.outcomes[band]
    const change = this.resources.apply(
      { cred: outcome.cred, energy: outcome.energy, condition: outcome.condition },
      `slot:${slot.id}`,
    )
    const clocks = outcome.clocks.map((op) => {
      this.clocks.advance(op.id, op.amount)
      return this.clocks.view(op.id)
    })

    this.bus.emit('slot:resolved', {
      slotId: slot.id,
      location: slot.location,
      band,
      text: outcome.text,
      applied: change.applied,
    })
    return { slot, band, text: outcome.text, change, clocks }
  }

  private unlockState(slot: SlotDefinition): UnlockState {
    if (this.worked.has(slot.id)) return { unlocked: false, reason: 'already worked this shift' }
    const unlock = slot.unlockIf
    if (unlock === null) return { unlocked: true, reason: '' }
    if (unlock.cred !== undefined && this.resources.cred < unlock.cred) {
      return { unlocked: false, reason: `needs ${unlock.cred} Cred` }
    }
    if (unlock.clock !== undefined) {
      const value = this.clocks.value(unlock.clock.id)
      if (value < unlock.clock.min) {
        const clock = this.clocks.view(unlock.clock.id)
        return { unlocked: false, reason: `needs ${clock.label} ${unlock.clock.min}/${clock.segments}` }
      }
    }
    return { unlocked: true, reason: '' }
  }
}
