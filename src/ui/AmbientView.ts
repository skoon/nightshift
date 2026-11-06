/**
 * The overheard line in the lower-left corner.
 *
 * Not a speech bubble: the district has no visible NPCs, so chatter reads as
 * something passing behind the player. One DOM node, no draw calls, and it only
 * touches the DOM when a bark actually changes.
 */

import type { BarkLine } from '../narrative/LLMClient'
import { installUiStyle } from './theme'

const VISIBLE_MS = 6500

export class AmbientView {
  private readonly root: HTMLElement
  private readonly who: HTMLElement
  private readonly line: HTMLElement
  private timer = 0

  constructor() {
    installUiStyle()

    this.root = document.createElement('div')
    this.root.id = 'ns-bark'

    this.who = document.createElement('span')
    this.who.className = 'who'

    this.line = document.createElement('span')
    this.line.className = 'line'

    this.root.append(this.who, this.line)
    document.body.append(this.root)
  }

  show(bark: BarkLine): void {
    this.who.textContent = bark.archetype
    this.line.textContent = `\u201c${bark.text}\u201d`
    this.root.className = 'visible'
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      this.root.className = ''
    }, VISIBLE_MS)
  }
}
