/**
 * The first-shift card: how the loop actually works.
 *
 * The title screen promises a shift and the HUD shows numbers, but nothing
 * explained that dice are spent at doors. Shown once when a new shift starts and
 * reopened with [H]; any key closes it and is swallowed, so a player reading the
 * card cannot spend a die by accident.
 */

import { installUiStyle, mustElement } from './theme'

const STEPS: readonly (readonly [string, string])[] = [
  ['[R]', 'Roll the shift. Condition decides how many dice you get.'],
  ['[WASD]', 'Walk. The bar at the top points at the nearest work and how far it is.'],
  ['[E]', 'At a door, spend a die on a slot. Safe pays little, dangerous pays a lot.'],
  ['[L]', 'Go in through a door, and leave from the exit pad. No door opens on its own.'],
  ['[T]', 'Where somebody is talking, hear them out. Threads change the district.'],
  ['[Space]', 'End the shift. Energy -\u20091; unspent dice cost Condition, and a night with no work costs a lot.'],
  ['[H]', 'This card again \u00b7 [F6] save \u00b7 [F9] load \u00b7 [M] sound'],
]

export class Briefing {
  private readonly root: HTMLElement
  private readonly body: HTMLElement

  constructor() {
    installUiStyle()

    this.root = document.createElement('div')
    this.root.id = 'ns-briefing'
    this.root.hidden = true
    this.root.innerHTML = `
      <div class="card">
        <div class="eyebrow">Your shift</div>
        <h2>Five dice, one night</h2>
        <div class="steps" data-steps></div>
        <div class="foot">[Any key] begin</div>
      </div>
    `
    document.body.append(this.root)

    this.body = mustElement(this.root, '[data-steps]')
    for (const [key, text] of STEPS) {
      const row = document.createElement('div')
      row.className = 'step'

      const chord = document.createElement('span')
      chord.className = 'key'
      chord.textContent = key

      const copy = document.createElement('span')
      copy.textContent = text

      row.append(chord, copy)
      this.body.append(row)
    }
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  show(): void {
    this.root.hidden = false
  }

  hide(): void {
    this.root.hidden = true
  }
}
