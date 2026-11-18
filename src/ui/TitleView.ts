/**
 * The two screens that bookend a shift.
 *
 * The title sits above the running district instead of replacing it, so the
 * first frame behind the text is already the game. The same view becomes the
 * ending card; Enter there reloads the page, which is the only "new run" path
 * and guarantees no simulation state survives a restart.
 */

import { installUiStyle, mustElement } from './theme'

export interface EndStats {
  readonly cycle: number
  readonly cred: number
  readonly drives: number
  readonly total: number
}

export type TitleAction = 'start' | 'continue'

export class TitleView {
  private readonly root: HTMLElement
  private readonly heading: HTMLElement
  private readonly body: HTMLElement
  private readonly prompt: HTMLElement
  private readonly stats: HTMLElement
  private readonly savedCycle: number | null
  private ending = false

  constructor(hasSave: boolean, savedCycle: number | null) {
    installUiStyle()
    this.savedCycle = savedCycle

    this.root = document.createElement('div')
    this.root.id = 'ns-title'
    this.root.innerHTML = `
      <div class="card">
        <div class="eyebrow">District 01 · a cycle-based survival story</div>
        <h1 data-heading>NIGHTSHIFT</h1>
        <div class="rule"></div>
        <div class="body" data-body></div>
        <div class="prompt" data-prompt></div>
        <div class="stats" data-stats hidden></div>
        <div class="controls">WASD move · E work · T talk · R roll · Space end cycle<br>F6 save · F9 load · M sound</div>
      </div>
    `
    document.body.append(this.root)
    document.body.classList.add('title-open')

    this.heading = mustElement(this.root, '[data-heading]')
    this.body = mustElement(this.root, '[data-body]')
    this.prompt = mustElement(this.root, '[data-prompt]')
    this.stats = mustElement(this.root, '[data-stats]')

    this.body.textContent =
      'You are a synthetic contractor with a decaying body, five dice, and a debt that compounds while you sleep. Work the district. Keep the lights on.'
    this.prompt.textContent = hasSave
      ? `[Enter] Begin a new shift\n[C] Continue from cycle ${savedCycle ?? 0}`
      : '[Enter] Begin a new shift'
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  /** Consumes the key and reports whether the title wants a new or restored run. */
  handleKey(code: string): TitleAction | null {
    if (this.ending) {
      if (code === 'Enter' || code === 'Space') window.location.reload()
      return null
    }
    if (code === 'Enter') {
      this.hide()
      return 'start'
    }
    if (code === 'KeyC' && this.savedCycle !== null) {
      this.hide()
      return 'continue'
    }
    return null
  }

  showEnd(heading: string, detail: string, stats: EndStats): void {
    this.ending = true
    this.root.hidden = false
    document.body.classList.add('title-open')
    this.root.classList.add('end')
    this.heading.textContent = heading
    this.body.textContent = detail
    this.prompt.textContent = '[Enter] Start a new shift'
    this.stats.hidden = false
    this.stats.textContent = `Cycle ${stats.cycle} · ${stats.cred} Cred · ${stats.drives}/${stats.total} threads closed`
  }

  hide(): void {
    this.root.hidden = true
    document.body.classList.remove('title-open')
  }
}
