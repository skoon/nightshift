/**
 * The message line: what just happened, and the answer to a key that could not
 * do what the player hoped.
 *
 * Deliberately not a control strip. The objective bar names the next action and
 * the HUD carries cycle, dice and vitals, so a bottom hint repeating them put
 * the same instruction on screen twice.
 */

import type { Simulation } from '../sim/Simulation'
import type { SlotResolution } from '../sim/Slots'
import type { UpkeepSummary } from '../sim/Cycle'
import { installUiStyle } from './theme'

const MESSAGE_MS = 5200

export class CycleView {
  private readonly message: HTMLElement
  private hideTimer = 0

  constructor(private readonly sim: Simulation) {
    installUiStyle()

    this.message = document.createElement('div')
    this.message.id = 'ns-message'

    document.body.append(this.message)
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
      return
    }
    const parts = [`Cycle ${summary.cycle} ends`, `Energy ${summary.energy}`]
    const cause: string[] = []
    if (summary.starved) cause.push('starved')
    if (summary.conditionCost > 0 && summary.idleDice > 0) {
      cause.push(summary.workedDice === 0 ? 'no work done' : `${summary.idleDice} dice unspent`)
    }
    if (cause.length > 0) parts.push(`${cause.join(' \u00b7 ')} \u00b7 Condition \u2212${summary.conditionCost}`)
    this.show(parts.join(' \u00b7 '), cause.length > 0 ? 'negative' : 'neutral')
  }

  private show(text: string, tone: 'positive' | 'neutral' | 'negative'): void {
    this.message.textContent = text
    this.message.className = `visible ${tone}`
    window.clearTimeout(this.hideTimer)
    this.hideTimer = window.setTimeout(() => {
      this.message.className = ''
    }, MESSAGE_MS)
  }
}
