/**
 * The bottom strip: what the player can press right now, and what just happened.
 *
 * Kept separate from the HUD because it changes on proximity and on every
 * interaction, while vitals only change when the simulation says so.
 */

import type { Simulation } from '../sim/Simulation'
import type { SlotResolution } from '../sim/Slots'
import type { UpkeepSummary } from '../sim/Cycle'
import { installUiStyle } from './theme'

const MESSAGE_MS = 5200
const HINT_EVENTS = ['cycle:begin', 'cycle:end', 'dice:rolled', 'die:spent', 'slot:resolved'] as const

export class CycleView {
  private readonly hint: HTMLElement
  private readonly message: HTMLElement
  private nearbyName: string | null = null
  private talkName: string | null = null
  private hideTimer = 0

  constructor(private readonly sim: Simulation) {
    installUiStyle()

    this.hint = document.createElement('div')
    this.hint.id = 'ns-hint'
    this.hint.textContent = ''

    this.message = document.createElement('div')
    this.message.id = 'ns-message'

    document.body.append(this.hint, this.message)

    for (const key of HINT_EVENTS) this.sim.bus.on(key, () => this.refresh())
    this.refresh()
  }

  /** Called when the player walks close enough to a location, or away from it. */
  setNearby(name: string | null): void {
    if (name === this.nearbyName) return
    this.nearbyName = name
    this.refresh()
  }

  /** Name of the speaker whose thread is available here, or null. */
  setTalk(name: string | null): void {
    if (name === this.talkName) return
    this.talkName = name
    this.refresh()
  }

  showRoll(cycle: number, poolSize: number): void {
    this.show(`Cycle ${cycle}/${this.sim.maxCycles} opens \u00b7 ${poolSize} dice`, 'neutral')
  }

  showOutcome(resolution: SlotResolution): void {
    const parts: string[] = [resolution.text]
    const { cred, energy, condition } = resolution.change.applied
    if (cred !== 0) parts.push(`${cred > 0 ? '+' : ''}${cred} Cred`)
    if (energy !== 0) parts.push(`${energy > 0 ? '+' : ''}${energy} Energy`)
    if (condition !== 0) parts.push(`${condition > 0 ? '+' : ''}${condition} Condition`)
    for (const clock of resolution.clocks) parts.push(`${clock.label} ${clock.value}/${clock.segments}`)
    this.show(parts.join(' \u00b7 '), resolution.band)
  }

  /** A one-line system note, e.g. the sound toggle. */
  showNote(text: string): void {
    this.show(text, 'neutral')
  }

  showUpkeep(summary: UpkeepSummary): void {
    if (summary.dead) {
      this.show(`Cycle ${summary.cycle} ends \u00b7 Condition spent \u00b7 the run is over`, 'negative')
      this.refresh()
      return
    }
    const parts = [`Cycle ${summary.cycle} ends`, `Energy ${summary.energy}`]
    if (summary.starved) parts.push('starved \u00b7 Condition \u22121')
    this.show(parts.join(' \u00b7 '), summary.starved ? 'negative' : 'neutral')
  }

  private show(text: string, tone: 'positive' | 'neutral' | 'negative'): void {
    this.message.textContent = text
    this.message.className = `visible ${tone}`
    window.clearTimeout(this.hideTimer)
    this.hideTimer = window.setTimeout(() => {
      this.message.className = ''
    }, MESSAGE_MS)
  }

  refresh(): void {
    const snapshot = this.sim.snapshot
    const phase = snapshot.phase

    if (snapshot.ended) {
      this.hint.textContent = 'Run over \u00b7 reload to start again'
      return
    }
    if (phase === 'idle' || phase === 'ended') {
      this.hint.textContent =
        snapshot.cycle >= this.sim.maxCycles
          ? 'The shift is over \u00b7 reload to start again'
          : `[R] Roll for cycle ${snapshot.cycle + 1}/${this.sim.maxCycles}`
      return
    }
    if (phase === 'ready') {
      this.hint.textContent = '[R] Roll \u00b7 [Space] End cycle'
      return
    }

    const dice = snapshot.dice.length
    const parts: string[] = []
    if (this.nearbyName !== null) parts.push(`[E] ${this.nearbyName}`)
    if (this.talkName !== null) parts.push(`[T] Talk to ${this.talkName}`)
    parts.push('[Space] End cycle')
    parts.push(dice === 0 ? 'No dice left' : `${dice} dice`)
    this.hint.textContent = parts.join(' \u00b7 ')
  }
}
