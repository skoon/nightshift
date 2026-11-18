/**
 * The directive bar: one line that always says what to do next.
 *
 * The district has no painted markers, so "walk until you bump into a job" was
 * the whole instruction set. This bar names the target, the key and the way to
 * it, which is what turns the streets into a route.
 */

import { installUiStyle, mustElement } from './theme'

export type ObjectiveTone = 'neutral' | 'thread' | 'urgent'

/** Screen-up arrow for a world direction, given the camera basis. */
export function bearingArrow(
  dx: number,
  dz: number,
  forwardX: number,
  forwardZ: number,
  rightX: number,
  rightZ: number,
): string {
  const ahead = dx * forwardX + dz * forwardZ
  const side = dx * rightX + dz * rightZ
  const index = Math.round(Math.atan2(side, ahead) / (Math.PI / 4))
  const arrows = ['\u2191', '\u2197', '\u2192', '\u2198', '\u2193', '\u2199', '\u2190', '\u2196']
  return arrows[((index % 8) + 8) % 8] ?? '\u2191'
}

export class ObjectiveView {
  private readonly root: HTMLElement
  private readonly label: HTMLElement
  private readonly text: HTMLElement
  private last = ''

  constructor() {
    installUiStyle()

    this.root = document.createElement('div')
    this.root.id = 'ns-objective'
    this.root.hidden = true
    this.root.innerHTML = `
      <span class="lead" data-label></span>
      <span class="main" data-text></span>
    `
    document.body.append(this.root)

    this.label = mustElement(this.root, '[data-label]')
    this.text = mustElement(this.root, '[data-text]')
  }

  /** Re-writes the bar only when the sentence actually changed. */
  set(label: string, text: string, tone: ObjectiveTone = 'neutral'): void {
    const next = `${tone}|${label}|${text}`
    if (next === this.last) return
    this.last = next
    this.label.textContent = label
    this.text.textContent = text
    this.root.className = tone
    this.root.hidden = false
  }

  hide(): void {
    if (this.last === 'hidden') return
    this.last = 'hidden'
    this.root.hidden = true
  }
}
