/**
 * Dev-only portrait contact sheet.
 *
 * Every id the dossier can ask for, drawn through the plate it uses, with where
 * the art came from under each face: `file` for a finished drawing, `glyph` for
 * the procedural fallback. Press `P` to open it, so a file can be checked
 * without walking to the speaker who wears it.
 *
 * Built inside `import.meta.env.DEV` only, so a build has no sheet and no key.
 */

import type { PortraitArt } from '../content/art/portraitArt'
import {
  drawPortraitPlate,
  PORTRAIT_ART_HEIGHT,
  PORTRAIT_ART_WIDTH,
  PORTRAIT_IDS,
  type PortraitId,
} from '../content/art/portraits'

const STYLE = `
#ns-portraits {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  padding: 9px 10px 10px;
  background: rgba(4, 7, 11, 0.95);
  font: 9px/1.4 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #b9cbd8;
}
#ns-portraits[hidden] { display: none; }
#ns-portraits .head {
  flex: 0 0 auto;
  display: flex; align-items: baseline; gap: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid #2a3746;
  color: #2ee6d6;
}
#ns-portraits .head .count { color: #5a6f85; letter-spacing: 0.04em; }
#ns-portraits .head .hint { margin-left: auto; color: #5a6f85; }
#ns-portraits .grid {
  flex: 1 1 auto; min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, 100px);
  justify-content: center;
  align-content: start;
  gap: 9px 4px;
  padding-top: 9px;
}
#ns-portraits figure { margin: 0; display: flex; flex-direction: column; gap: 2px; align-items: center; }
#ns-portraits canvas {
  width: 96px; height: 120px;
  image-rendering: pixelated;
  background: #05080c;
  box-shadow: 0 0 0 1px #2a3746;
}
#ns-portraits .id { color: #e8f1f5; }
#ns-portraits .src { color: #5a6f85; letter-spacing: 0.04em; }
#ns-portraits .src.file { color: #2ee6d6; }
`

interface Cell {
  readonly id: PortraitId
  readonly canvas: HTMLCanvasElement
  readonly source: HTMLElement
}

export class PortraitSheet {
  private readonly root: HTMLElement
  private readonly count: HTMLElement
  private readonly cells: readonly Cell[]

  constructor(private readonly art: PortraitArt) {
    const style = document.createElement('style')
    style.textContent = STYLE
    document.head.append(style)

    this.root = document.createElement('div')
    this.root.id = 'ns-portraits'
    this.root.hidden = true

    const head = document.createElement('div')
    head.className = 'head'
    const title = document.createElement('span')
    title.textContent = 'Portrait sheet'
    this.count = document.createElement('span')
    this.count.className = 'count'
    const hint = document.createElement('span')
    hint.className = 'hint'
    hint.textContent = '[P] close'
    head.append(title, this.count, hint)

    const grid = document.createElement('div')
    grid.className = 'grid'
    this.cells = PORTRAIT_IDS.map((id) => {
      const figure = document.createElement('figure')
      figure.dataset.id = id

      const canvas = document.createElement('canvas')
      canvas.width = PORTRAIT_ART_WIDTH
      canvas.height = PORTRAIT_ART_HEIGHT

      const label = document.createElement('div')
      label.className = 'id'
      label.textContent = id

      const source = document.createElement('div')
      source.className = 'src'

      figure.append(canvas, label, source)
      grid.append(figure)
      return { id, canvas, source }
    })
    this.root.append(head, grid)
    document.body.append(this.root)

    // A file that finishes while the sheet is up appears without reopening it.
    this.art.onReady(() => {
      if (this.isOpen) this.paint()
    })
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  toggle(): boolean {
    if (this.isOpen) this.root.hidden = true
    else {
      this.root.hidden = false
      this.paint()
    }
    return this.isOpen
  }

  /** Repaints from the same lookup the dossier uses, so the sheet cannot lie. */
  private paint(): void {
    // A base file answers for its expressions, so distinct files and drawn ids
    // are different numbers: one `kudo.jpg` lights up four cells.
    const urls = new Set<string>()
    let drawn = 0
    for (const cell of this.cells) {
      const url = this.art.urlFor(cell.id)
      if (url !== null) {
        urls.add(url)
        drawn += 1
      }

      cell.source.textContent = url === null ? 'glyph' : 'file'
      cell.source.classList.toggle('file', url !== null)
      cell.canvas.title = url ?? ''

      const context = cell.canvas.getContext('2d')
      if (context !== null) drawPortraitPlate(context, cell.id, this.art.imageFor(cell.id))
    }

    this.root.dataset.files = String(urls.size)
    this.root.dataset.drawn = String(drawn)
    this.count.textContent = `${this.cells.length} ids \u00b7 ${urls.size} file${
      urls.size === 1 ? '' : 's'
    } \u00b7 ${this.cells.length - drawn} glyph`
  }
}
