/**
 * The slot panel: pick a slot, pick a die, resolve.
 *
 * Keyboard-only and two-stage on purpose. The whole tactical decision in this
 * game is which die goes on which risk tier, so the panel makes the player look
 * at the remaining dice *after* choosing the slot, and never spends one on
 * their behalf.
 */

import type { Simulation } from '../sim/Simulation'
import type { LocationDefinition, SlotDefinition, SlotView } from '../sim/Slots'
import { installUiStyle, mustElement } from './theme'

export type AssignHandler = (slotId: string, dieIndex: number) => void

const RISK_ORDER = { safe: 'Safe', standard: 'Standard', dangerous: 'Dangerous' } as const

export class SlotPanel {
  private readonly root: HTMLElement
  private readonly where: HTMLElement
  private readonly body: HTMLElement
  private readonly foot: HTMLElement
  private location: LocationDefinition | null = null
  private stage: 'slots' | 'dice' = 'slots'
  private chosen: SlotDefinition | null = null

  constructor(
    private readonly sim: Simulation,
    private readonly onAssign: AssignHandler,
  ) {
    installUiStyle()

    this.root = document.createElement('div')
    this.root.id = 'ns-panel'
    this.root.hidden = true
    this.root.innerHTML = `
      <div class="head"><span class="where" data-where></span><span data-stage></span></div>
      <div data-body></div>
      <div class="foot" data-foot></div>
    `
    document.body.append(this.root)

    this.where = mustElement(this.root, '[data-where]')
    this.body = mustElement(this.root, '[data-body]')
    this.foot = mustElement(this.root, '[data-foot]')
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  open(location: LocationDefinition): void {
    this.location = location
    this.stage = 'slots'
    this.chosen = null
    this.root.hidden = false
    this.render()
  }

  close(): void {
    this.root.hidden = true
    this.location = null
    this.chosen = null
  }

  /** Returns true when the key was consumed by the panel. */
  handleKey(code: string): boolean {
    if (!this.isOpen) return false

    if (code === 'Escape') {
      this.close()
      return true
    }

    if (this.stage === 'dice' && code === 'Backspace') {
      this.stage = 'slots'
      this.chosen = null
      this.render()
      return true
    }

    const index = digitIndex(code)
    if (index === null) return false

    if (this.stage === 'slots') {
      const slots = this.slots()
      const view = slots[index]
      if (view === undefined || !view.unlocked) return true
      this.chosen = this.sim.slots.get(view.id)
      this.stage = 'dice'
      this.render()
      return true
    }

    if (this.chosen === null) return true
    if (index >= this.sim.pool.remaining) return true
    const slotId = this.chosen.id
    this.close()
    this.onAssign(slotId, index)
    return true
  }

  private slots(): SlotView[] {
    return this.location === null ? [] : this.sim.slots.listAt(this.location.id)
  }

  private render(): void {
    if (this.location === null) return
    this.where.textContent = this.location.name
    this.body.textContent = ''
    this.foot.textContent = ''

    if (this.stage === 'slots') {
      const slots = this.slots()
      if (slots.length === 0) {
        const empty = document.createElement('div')
        empty.className = 'empty'
        empty.textContent = 'Nothing to do here.'
        this.body.append(empty)
      }
      slots.forEach((view, index) => {
        const row = document.createElement('div')
        row.className = view.unlocked ? 'row' : 'row locked'

        const key = document.createElement('span')
        key.className = 'key'
        key.textContent = view.unlocked ? `${index + 1}` : '\u00b7'

        const label = document.createElement('span')
        label.textContent = view.unlocked ? view.label : `${view.label} \u2014 ${view.reason}`

        const risk = document.createElement('span')
        risk.className = `risk ${view.risk}`
        risk.textContent = RISK_ORDER[view.risk]

        row.append(key, label, risk)
        this.body.append(row)
      })
      this.foot.textContent = slots.length === 0 ? '[Esc] Close' : '[1-9] Choose a slot \u00b7 [Esc] Close'
      return
    }

    const slot = this.chosen
    if (slot === null) return
    const outcome = slot.outcomes
    const head = document.createElement('div')
    head.className = 'row'
    head.textContent = `${slot.label} \u00b7 ${RISK_ORDER[slot.risk]}`
    this.body.append(head)

    const dice = this.sim.pool.dice
    if (dice.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'empty'
      empty.textContent = 'No dice left this cycle.'
      this.body.append(empty)
      this.foot.textContent = '[Backspace] Back \u00b7 [Esc] Close'
      return
    }

    for (const [index, value] of dice.entries()) {
      const row = document.createElement('div')
      row.className = 'row'

      const key = document.createElement('span')
      key.className = 'key'
      key.textContent = `${index + 1}`

      const label = document.createElement('span')
      label.textContent = `Die ${value}`

      const band = document.createElement('span')
      band.className = `risk ${slot.risk}`
      band.textContent = this.bandFor(value, slot)

      row.append(key, label, band)
      this.body.append(row)
    }

    const preview = document.createElement('div')
    preview.className = 'empty'
    preview.textContent = `Positive: ${outcome.positive.text}`
    this.body.append(preview)
    this.foot.textContent = '[1-9] Spend this die \u00b7 [Backspace] Back'
  }

  private bandFor(value: number, slot: SlotDefinition): string {
    const band = this.sim.pool.bandFor(value, slot.risk)
    return band.charAt(0).toUpperCase() + band.slice(1)
  }
}

function digitIndex(code: string): number | null {
  if (!/^Digit[1-9]$/.test(code)) return null
  return Number.parseInt(code.slice(5), 10) - 1
}
