/**
 * Dialogue box, drawn as a Stack dossier.
 *
 * Header rule with the speaker and their file number, a mugshot column with the
 * role stamp, then the line and its options as hairline-separated entries. The
 * box takes the whole lower third while it is open: a conversation is the
 * scene, not an overlay on one.
 *
 * Two ways to pick: the number keys, or the arrow keys and Enter. Both stay
 * live because a list you cannot walk invites a wrong press on a four-option
 * node.
 *
 * The typewriter is skippable with any key, because a player who has already
 * decided should never wait for prose to finish. Choices appear only once the
 * line is fully revealed, so a press cannot silently pick a reply the player
 * has not read yet.
 *
 * The mugshot is the plate from `portraits.ts`: a finished file from
 * `content/art/portrait-art/` when one covers the id, the glyph bust when none
 * does. A file that decodes while the dossier is open repaints it in place.
 */

import type { PortraitArt } from '../content/art/portraitArt'
import {
  drawPortraitPlate,
  portraitBase,
  PORTRAIT_ART_HEIGHT,
  PORTRAIT_ART_WIDTH,
  PORTRAIT_CARDS,
  type PortraitId,
} from '../content/art/portraits'
import type { ChoiceView, DialogueDirector, DialogueSession } from '../narrative/DialogueGraph'
import { installUiStyle, mustElement } from './theme'

const TYPE_MS = 18
const TYPE_STEP = 2
const MODE = 'dossier'

export class DialogueView {
  private readonly root: HTMLElement
  private readonly speakerNode: HTMLElement
  private readonly caseNode: HTMLElement
  private readonly stampName: HTMLElement
  private readonly stampRole: HTMLElement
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
  private cursor = 0
  private shownPortrait: PortraitId | null = null

  constructor(
    private readonly director: DialogueDirector,
    private readonly portraits: PortraitArt,
  ) {
    installUiStyle()

    this.root = document.createElement('div')
    this.root.id = 'ns-dialogue'
    this.root.dataset.mode = MODE
    this.root.hidden = true
    this.root.innerHTML = `
      <div class="head">
        <span class="mark" aria-hidden="true">\u259b</span>
        <span class="speaker" data-speaker></span>
        <span class="case" data-case></span>
      </div>
      <div class="cols">
        <div class="portrait">
          <canvas width="${PORTRAIT_ART_WIDTH}" height="${PORTRAIT_ART_HEIGHT}" data-portrait></canvas>
          <div class="stamp"><span class="who" data-stamp-name></span><span class="role" data-role></span></div>
        </div>
        <div class="body">
          <div class="text" data-text></div>
          <div class="choices" data-choices></div>
        </div>
      </div>
      <div class="foot" data-foot></div>
    `
    document.body.append(this.root)

    this.speakerNode = mustElement(this.root, '[data-speaker]')
    this.caseNode = mustElement(this.root, '[data-case]')
    this.stampName = mustElement(this.root, '[data-stamp-name]')
    this.stampRole = mustElement(this.root, '[data-role]')
    this.textNode = mustElement(this.root, '[data-text]')
    this.choicesNode = mustElement(this.root, '[data-choices]')
    this.foot = mustElement(this.root, '[data-foot]')
    this.canvas = mustElement(this.root, '[data-portrait]')
    this.portraits.onReady(() => {
      if (this.shownPortrait !== null && !this.root.hidden) this.paintPortrait(this.shownPortrait)
    })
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
    this.cursor = 0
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
      if (code === 'ArrowUp' || code === 'ArrowLeft') {
        this.moveCursor(-1)
        return true
      }
      if (code === 'ArrowDown' || code === 'ArrowRight') {
        this.moveCursor(1)
        return true
      }

      const digit = digitIndex(code)
      if (digit !== null) {
        const choice = this.session.choices()[digit]
        if (choice !== undefined && choice.available) {
          this.cursor = digit
          this.session.choose(digit)
          this.afterMove()
        }
        return true
      }

      if (code === 'Space' || code === 'Enter') {
        const choice = this.session.choices()[this.cursor]
        if (choice !== undefined && choice.available) {
          this.session.choose(this.cursor)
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
    const card = PORTRAIT_CARDS[portraitBase(node.portrait)]

    this.speakerNode.textContent = node.speaker
    this.stampName.textContent = node.speaker
    this.stampRole.textContent = card.role
    this.caseNode.textContent = `Asset ${card.asset}`
    this.paintPortrait(node.portrait)

    if (node.id !== this.lastNodeId) {
      this.lastNodeId = node.id
      this.cursor = 0
      this.fullText = node.text
      this.revealed = 0
      this.startTyping()
      return
    }

    this.textNode.textContent = this.fullText
    this.revealed = this.fullText.length
    this.renderChoices()
  }

  private paintPortrait(id: PortraitId): void {
    this.shownPortrait = id
    const context = this.canvas.getContext('2d')
    if (context === null) return
    drawPortraitPlate(context, id, this.portraits.imageFor(id))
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

  /** Walks only the rows that can actually be taken: a locked row is a note, not a stop. */
  private moveCursor(delta: number): void {
    const session = this.session
    if (session === null) return
    const open = session
      .choices()
      .filter((view) => view.available)
      .map((view) => view.index)
    if (open.length === 0) return
    const at = open.indexOf(this.cursor)
    const next = at === -1 ? 0 : (at + delta + open.length) % open.length
    this.cursor = open[next] ?? this.cursor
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
    if (views[this.cursor]?.available !== true) {
      const first = views.findIndex((view) => view.available)
      this.cursor = first === -1 ? 0 : first
    }

    views.forEach((view) => {
      this.choicesNode.append(this.choiceRow(view))
    })
    this.foot.textContent = '[1-9] or [\u2191\u2193 Enter] Choose \u00b7 [Esc] Leave'
  }

  private choiceRow(view: ChoiceView): HTMLElement {
    const row = document.createElement('div')
    row.className = 'row'
    if (!view.available) row.classList.add('locked')
    if (view.index === this.cursor) row.classList.add('sel')

    const line = document.createElement('div')
    line.className = 'line'

    const label = document.createElement('span')
    label.className = 'label'
    label.textContent = view.text

    const key = document.createElement('span')
    key.className = 'key'
    key.textContent = view.available ? `${view.index + 1}` : '\u00b7'

    line.append(label, key)

    const note = document.createElement('div')
    note.className = 'note'
    if (!view.available) note.textContent = `locked \u00b7 ${view.reason}`
    else if (view.cost !== '') note.textContent = `asks ${view.cost}`

    row.append(line)
    if (note.textContent !== '') row.append(note)
    return row
  }
}

function digitIndex(code: string): number | null {
  if (!/^Digit[1-9]$/.test(code)) return null
  return Number.parseInt(code.slice(5), 10) - 1
}
