/**
 * PerfHUD — §2 budgets on screen at all times.
 *
 * Reads a metrics snapshot every frame, smooths frame time over the last second,
 * and paints the offending row red when FrameBudget reports a violation.
 */

import type { FrameMetrics } from './FrameBudget'

const REFRESH_MS = 100
const FRAME_WINDOW = 60

type RowKey = 'fps' | 'frame' | 'draws' | 'tris' | 'lights' | 'vram'

const ROW_LABELS: Record<RowKey, string> = {
  fps: 'FPS',
  frame: 'FRAME',
  draws: 'DRAWS',
  tris: 'TRIS',
  lights: 'LIGHTS',
  vram: 'VRAM',
}

/** Metric name from FrameBudget -> HUD row it colours. */
const METRIC_ROWS: Record<string, RowKey> = {
  frameMs: 'frame',
  drawCalls: 'draws',
  triangles: 'tris',
  activeLights: 'lights',
  textureBytes: 'vram',
}

const STYLE = `
#perf-hud {
  position: fixed;
  left: 8px;
  bottom: 8px;
  z-index: 20;
  padding: 6px 8px;
  font: 11px/1.45 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  color: #8ff3c6;
  background: rgba(3, 8, 12, 0.78);
  border: 1px solid rgba(68, 214, 168, 0.28);
  border-radius: 3px;
  letter-spacing: 0.04em;
  pointer-events: none;
  user-select: none;
  white-space: pre;
}
#perf-hud .row { display: flex; gap: 8px; }
#perf-hud .label { color: #3f7f6c; width: 46px; }
#perf-hud .row.bad { color: #ff5d7a; }
#perf-hud .row.bad .label { color: #a83348; }
#perf-hud .hint { margin-top: 3px; color: #2f5c50; }
`

export class PerfHUD {
  private readonly root: HTMLDivElement
  private readonly valueNodes = new Map<RowKey, HTMLSpanElement>()
  private readonly rowNodes = new Map<RowKey, HTMLDivElement>()
  private readonly frameSamples: number[] = []
  private readonly violating = new Set<RowKey>()
  private lastRefresh = 0

  constructor(parent: HTMLElement = document.body) {
    const style = document.createElement('style')
    style.textContent = STYLE
    document.head.append(style)

    this.root = document.createElement('div')
    this.root.id = 'perf-hud'

    for (const key of Object.keys(ROW_LABELS) as RowKey[]) {
      const row = document.createElement('div')
      row.className = 'row'

      const label = document.createElement('span')
      label.className = 'label'
      label.textContent = ROW_LABELS[key]

      const value = document.createElement('span')
      value.textContent = '--'

      row.append(label, value)
      this.root.append(row)
      this.rowNodes.set(key, row)
      this.valueNodes.set(key, value)
    }

    const hint = document.createElement('div')
    hint.className = 'hint'
    hint.textContent = '[B] budget probe'
    this.root.append(hint)

    parent.append(this.root)
  }

  /** Colour a row red until FrameBudget reports the metric has recovered. */
  flagViolation(metric: string): void {
    const row = METRIC_ROWS[metric]
    if (row === undefined) return
    this.violating.add(row)
    this.rowNodes.get(row)?.classList.add('bad')
  }

  clearViolation(metric: string): void {
    const row = METRIC_ROWS[metric]
    if (row === undefined) return
    this.violating.delete(row)
    this.rowNodes.get(row)?.classList.remove('bad')
  }

  update(metrics: FrameMetrics, now: number = performance.now()): void {
    this.frameSamples.push(metrics.frameMs)
    if (this.frameSamples.length > FRAME_WINDOW) this.frameSamples.shift()

    if (now - this.lastRefresh < REFRESH_MS) return
    this.lastRefresh = now

    let sum = 0
    let max = 0
    for (const sample of this.frameSamples) {
      sum += sample
      if (sample > max) max = sample
    }
    const avg = this.frameSamples.length > 0 ? sum / this.frameSamples.length : 0
    const fps = avg > 0 ? 1000 / avg : 0

    this.set('fps', fps.toFixed(0))
    this.set('frame', `${avg.toFixed(1)}/${max.toFixed(1)} ms`)
    this.set('draws', `${metrics.drawCalls}`)
    this.set('tris', `${metrics.triangles}`)
    this.set('lights', `${metrics.activeLights}`)
    this.set('vram', `${(metrics.textureBytes / (1024 * 1024)).toFixed(2)} MB`)
  }

  private set(key: RowKey, value: string): void {
    const node = this.valueNodes.get(key)
    if (node !== undefined) node.textContent = value
  }
}
