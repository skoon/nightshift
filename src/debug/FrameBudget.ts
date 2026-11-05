/**
 * Frame budget enforcement (build prompt §2).
 *
 * Checked every frame, at every milestone gate. A metric that crosses its limit
 * logs a console error immediately, then re-reports at most once a second while
 * it stays over, and emits `budget:recovered` when it drops back under.
 */

import type { EventBus, GameEvents } from '../core/EventBus'

export interface BudgetLimits {
  /** Hard frame ceiling in milliseconds (33.3 = 30 FPS floor). */
  frameMs: number
  drawCalls: number
  triangles: number
  activeLights: number
  textureBytes: number
}

export interface FrameMetrics {
  frameMs: number
  drawCalls: number
  triangles: number
  activeLights: number
  textureBytes: number
}

export const DEFAULT_LIMITS: BudgetLimits = {
  frameMs: 33.3,
  drawCalls: 150,
  triangles: 120_000,
  activeLights: 8,
  textureBytes: 96 * 1024 * 1024,
}

const METRIC_KEYS = Object.keys(DEFAULT_LIMITS) as (keyof BudgetLimits)[]
const REPORT_INTERVAL_MS = 1000

function formatMetric(metric: keyof BudgetLimits, value: number): string {
  if (metric === 'textureBytes') return `${(value / (1024 * 1024)).toFixed(2)} MB`
  if (metric === 'frameMs') return `${value.toFixed(2)} ms`
  return `${Math.round(value)}`
}

export class FrameBudget {
  /** Unique metric names that have exceeded a budget at least once this session. */
  readonly exceeded = new Set<keyof BudgetLimits>()
  private readonly active = new Set<keyof BudgetLimits>()
  private readonly lastReport = new Map<keyof BudgetLimits, number>()

  constructor(
    private readonly limits: BudgetLimits = DEFAULT_LIMITS,
    private readonly bus?: EventBus<GameEvents>,
  ) {}

  check(metrics: FrameMetrics, now: number = performance.now()): void {
    for (const metric of METRIC_KEYS) {
      const value = metrics[metric]
      const limit = this.limits[metric]

      if (value <= limit) {
        if (this.active.delete(metric)) {
          this.lastReport.delete(metric)
          this.bus?.emit('budget:recovered', { metric })
        }
        continue
      }

      this.active.add(metric)
      this.exceeded.add(metric)

      const last = this.lastReport.get(metric) ?? Number.NEGATIVE_INFINITY
      if (now - last < REPORT_INTERVAL_MS) continue
      this.lastReport.set(metric, now)

      console.error(
        `[NIGHTSHIFT budget] ${metric} = ${formatMetric(metric, value)} exceeds ` +
          `${formatMetric(metric, limit)} (limit).`,
      )
      this.bus?.emit('budget:violation', { metric, value, limit })
    }
  }

  isViolating(metric: keyof BudgetLimits): boolean {
    return this.active.has(metric)
  }
}
