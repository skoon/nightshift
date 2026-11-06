/**
 * Dialogue box: portrait, speaker, typewriter prose, numbered choices.
 *
 * The typewriter is skippable with any key, because a player who has already
 * decided should never wait for prose to finish. Choices appear only once the
 * line is fully revealed, so a number press cannot silently pick a reply the
 * player has not read yet.
 */

import { drawPortrait, isPortraitId, PORTRAIT_SIZE } from '../content/art/portraits'
import type { DialogueDirector, DialogueSession } from '../narrative/DialogueGraph'
import { installUiStyle, mustElement } from './theme'

const TYPE_MS = 18
const TYPE_STEP = 2

export class DialogueView {
  private readonly root: HTMLElement
  private readonly speakerNode: HTMLElement
  private readonly textNode: HTMLElement
  private readonly choicesNode: HTMLElement
  private readonly foot: HTMLElement
  private readonly canvas: HTMLCanvasElement
  private session: DialogueSession | null = null
  private fullText = ''
  private revealed = 0
  private timer = 0
  private ended = false
  private lastNodeId = ''

  constructor(private readonly director: DialogueDirector) {
    installUiStyle()

    this.root = document.createElement('div')
    this.root.id = 'ns-dialogue'
    this.root.hidden = true
    this.root.innerHTML = `
      <div class="portrait"><canvas width="${PORTRAIT_SIZE}" height="${PORTRAIT_SIZE}" data-portrait></canvas></div>
      <div class="body">
        <div class="speaker" data-speaker></div>
        <div class="text" data-text></div>
        <div class="choices" data-choices></div>
        <div class="foot" data-foot></div>
      </div>
    `
    document.body.append(this.root)

    this.speakerNode = mustElement(this.root, '[data-speaker]')
    this.textNode = mustElement(this.root, '[data-text]')
    this.choicesNode = mustElement(this.root, '[data-choices]')
    this.foot = mustElement(this.root, '[data-foot]')
    this.canvas = mustElement(this.root, '[data-portrait]')
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  /** Closes any open conversation without routing a key through it. */
  dismiss(): void {
    if (this.session !== null) this.close()
  }

  show(session: DialogueSession): void {
    this.session = session
    this.ended = false
    this.lastNodeId = ''
    this.root.hidden = false
    this.render()
  }

  /** Returns true when the key belonged to the dialogue. */
  handleKey(code: string): boolean {
    if (this.session === null) return false

    if (this.ended) {
      // The closing line still deserves to be read: the first press finishes
      // the typewriter, the next one dismisses the box.
      if (this.revealed < this.fullText.length) this.revealAll()
      else if (code === 'Space' || code === 'Enter' || code === 'Escape') this.close()
      return true
    }

    // Escape always leaves, even mid-typewriter: a player backing out should
    // not have to read the rest of a line they have already given up on.
    if (code === 'Escape') {
      this.close()
      return true
    }

    if (this.revealed < this.fullText.length) {
      this.revealAll()
      return true
    }

    const node = this.session.node()
    if (node.choices.length > 0) {
      const index = digitIndex(code)
      if (index !== null) {
        const choice = this.session.choices()[index]
        if (choice !== undefined && choice.available) {
          this.session.choose(index)
          this.afterMove()
        }
        return true
      }
      return true
    }

    if (code === 'Space' || code === 'Enter') {
      this.session.advance()
      this.afterMove()
    }
    return true
  }

  private close(): void {
    window.clearInterval(this.timer)
    this.root.hidden = true
    this.session = null
    this.director.close()
  }

  private afterMove(): void {
    if (this.session === null) return
    if (this.session.isEnded) {
      this.ended = true
      this.render()
      return
    }
    this.render()
  }

  private render(): void {
    const session = this.session
    if (session === null) return
    const node = session.node()

    this.speakerNode.textContent = node.speaker
    this.paintPortrait(node.portrait)

    if (node.id !== this.lastNodeId) {
      this.lastNodeId = node.id
      this.fullText = node.text
      this.revealed = 0
      this.startTyping()
      return
    }

    this.textNode.textContent = this.fullText
    this.revealed = this.fullText.length
    this.renderChoices()
  }

  private paintPortrait(id: string): void {
    const context = this.canvas.getContext('2d')
    if (context === null) return
    drawPortrait(context, isPortraitId(id) ? id : 'player')
  }

  private startTyping(): void {
    window.clearInterval(this.timer)
    this.textNode.textContent = ''
    this.choicesNode.textContent = ''
    this.foot.textContent = '[Space] Skip'

    this.timer = window.setInterval(() => {
      this.revealed = Math.min(this.fullText.length, this.revealed + TYPE_STEP)
      this.textNode.textContent = this.fullText.slice(0, this.revealed)
      if (this.revealed >= this.fullText.length) {
        window.clearInterval(this.timer)
        this.renderChoices()
      }
    }, TYPE_MS)
  }

  private revealAll(): void {
    window.clearInterval(this.timer)
    this.revealed = this.fullText.length
    this.textNode.textContent = this.fullText
    this.renderChoices()
  }

  private renderChoices(): void {
    this.choicesNode.textContent = ''

    if (this.ended || this.session?.isEnded === true) {
      this.foot.textContent = '[Space] Close'
      return
    }

    const session = this.session
    if (session === null) return
    const node = session.node()

    if (node.choices.length === 0) {
      this.foot.textContent = '[Space] Continue'
      return
    }

    const views = session.choices()
    views.forEach((view, index) => {
      const row = document.createElement('div')
      row.className = view.available ? 'row' : 'row locked'

      const key = document.createElement('span')
      key.className = 'key'
      key.textContent = view.available ? `${index + 1}` : '\u00b7'

      const text = document.createElement('span')
      text.textContent = view.available ? view.text : `${view.text} \u2014 ${view.reason}`

      row.append(key, text)
      this.choicesNode.append(row)
    })
    this.foot.textContent = '[1-9] Choose \u00b7 [Esc] Leave'
  }
}

function digitIndex(code: string): number | null {
  if (!/^Digit[1-9]$/.test(code)) return null
  return Number.parseInt(code.slice(5), 10) - 1
}
