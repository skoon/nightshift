/**
 * Ambient bark picker.
 *
 * The pool is filled from `barks.json` before the first frame, so the street is
 * never silent while a request is in flight. Network lines are merged in front of
 * the static ones when they arrive; when the pool empties it is refilled from the
 * authored table, so no failure path can leave the game quieter than the file.
 */

import type { RandomSource } from '../sim/Random'
import { asArray, asNumber, asRecord, asString, fail } from '../sim/Validation'
import {
  sanitizeBarkText,
  type BarkLine,
  type BarkOutcome,
  type BarkRequest,
  type LLMStats,
} from './LLMClient'

export interface BarkContent {
  readonly archetypes: readonly string[]
  readonly times: readonly string[]
  readonly moods: readonly string[]
  readonly fallbacks: readonly BarkLine[]
}

/** The slice of `LLMClient` the picker needs, so tests can supply a stub. */
export interface BarkProvider {
  request(kind: 'load' | 'refill', request: BarkRequest, cycle: number): Promise<BarkOutcome>
  readonly stats: LLMStats
}

export interface AmbientOptions {
  readonly client: BarkProvider
  readonly content: BarkContent
  readonly random: RandomSource
  readonly onBark: (bark: BarkLine, source: 'llm' | 'fallback') => void
}

export interface AmbientStats {
  readonly pool: number
  readonly served: number
  readonly llmServed: number
  readonly fallbackServed: number
  readonly lastMergeMs: number
  readonly client: LLMStats
}

const BARK_COUNT = 40
const LOW_POOL = 10
const MIN_GAP_SECONDS = 11
const GAP_SPREAD_SECONDS = 6
const ARCHETYPE_SAMPLE = 6

interface PoolEntry {
  readonly bark: BarkLine
  readonly source: 'llm' | 'fallback'
}

function parseLabels(raw: unknown, path: string): readonly string[] {
  const labels = asArray(raw, path).map((entry, index) => {
    const label = asString(entry, `${path}[${index}]`)
    if (label.length < 2 || label.length > 40) fail(`${path}[${index}] must be 2-40 characters`)
    return label
  })
  if (labels.length === 0) fail(`${path} must not be empty`)
  if (new Set(labels).size !== labels.length) fail(`${path} contains a duplicate`)
  return labels
}

export function parseBarkContent(raw: unknown): BarkContent {
  const root = asRecord(raw, 'barks')
  const version = asNumber(root.version, 'barks.version', { integer: true, min: 1 })
  if (version !== 1) fail(`barks.version ${version} is not supported (expected 1)`)

  const archetypes = parseLabels(root.archetypes, 'barks.archetypes')
  const times = parseLabels(root.times, 'barks.times')
  const moods = parseLabels(root.moods, 'barks.moods')
  const known = new Set(archetypes)
  const seen = new Set<string>()

  const fallbacks = asArray(root.fallbacks, 'barks.fallbacks').map((entry, index): BarkLine => {
    const path = `barks.fallbacks[${index}]`
    const record = asRecord(entry, path)
    const archetype = asString(record.archetype, `${path}.archetype`)
    if (!known.has(archetype)) fail(`${path}.archetype "${archetype}" is not in barks.archetypes`)
    const text = sanitizeBarkText(record.text)
    if (text === null) fail(`${path}.text must be a short flavour line without digits or mechanics`)
    if (seen.has(text)) fail(`${path}.text repeats an earlier bark`)
    seen.add(text)
    return { archetype, text }
  })
  if (fallbacks.length === 0) fail('barks.fallbacks must not be empty')

  return { archetypes, times, moods, fallbacks }
}

export class Ambient {
  private readonly content: BarkContent
  private readonly client: BarkProvider
  private readonly random: RandomSource
  private readonly onBark: (bark: BarkLine, source: 'llm' | 'fallback') => void

  private pool: PoolEntry[] = []
  private seed = 0
  private cycle = 0
  private timer = 0
  private gap = MIN_GAP_SECONDS
  private paused = true
  private servedCount = 0
  private llmServedCount = 0
  private lastMergeMs = 0

  constructor(options: AmbientOptions) {
    this.content = options.content
    this.client = options.client
    this.random = options.random
    this.onBark = options.onBark
  }

  get stats(): AmbientStats {
    return {
      pool: this.pool.length,
      served: this.servedCount,
      llmServed: this.llmServedCount,
      fallbackServed: this.servedCount - this.llmServedCount,
      lastMergeMs: this.lastMergeMs,
      client: this.client.stats,
    }
  }

  /**
   * Starts a district: resets the pool to the authored table, then asks for one
   * batch. The request is optional in every sense — a rejection changes nothing.
   */
  async onDistrictLoad(seed: number, cycle = 0): Promise<void> {
    this.seed = seed
    this.cycle = cycle
    this.pool = this.content.fallbacks.map((bark) => ({ bark, source: 'fallback' }))
    this.shuffle(this.pool)
    this.servedCount = 0
    this.llmServedCount = 0
    this.timer = 0
    this.gap = this.nextGap()
    this.merge(await this.client.request('load', this.buildRequest(), cycle))
  }

  /** Refills in the background once the pool is low; the client owns the cycle gate. */
  async onCycleAdvanced(cycle: number): Promise<void> {
    this.cycle = cycle
    if (this.pool.length >= LOW_POOL) return
    this.merge(await this.client.request('refill', this.buildRequest(), cycle))
  }

  setPaused(paused: boolean): void {
    this.paused = paused
  }

  update(stepSeconds: number): void {
    if (this.paused) return
    this.timer += stepSeconds
    if (this.timer < this.gap) return
    this.timer = 0
    this.gap = this.nextGap()
    this.take()
  }

  /** Emits a line right now, ignoring the ambient gap. Used by the dev handle. */
  forceBark(): BarkLine {
    return this.take()
  }

  private take(): BarkLine {
    let entry = this.pool.shift()
    if (entry === undefined) {
      // The pool may run out of network lines, never of barks.
      this.pool = this.content.fallbacks.map((bark) => ({ bark, source: 'fallback' }))
      this.shuffle(this.pool)
      entry = this.pool.shift()
    }
    if (entry === undefined) fail('barks.fallbacks is empty')

    this.servedCount += 1
    if (entry.source === 'llm') this.llmServedCount += 1
    this.onBark(entry.bark, entry.source)
    return entry.bark
  }

  private merge(outcome: BarkOutcome): void {
    if (!outcome.ok) return
    const started = performance.now()
    const entries: PoolEntry[] = outcome.barks.map((bark) => ({ bark, source: 'llm' as const }))
    this.pool.unshift(...entries)
    this.lastMergeMs = performance.now() - started
  }

  private buildRequest(): BarkRequest {
    const timeOfDay = this.content.times[this.cycle % this.content.times.length]
    const mood = this.content.moods[Math.abs(this.seed) % this.content.moods.length]
    if (timeOfDay === undefined) fail('barks.times is empty')
    if (mood === undefined) fail('barks.moods is empty')
    return {
      mood,
      timeOfDay,
      archetypes: this.sampleArchetypes(),
      count: BARK_COUNT,
    }
  }

  /** Seed-derived, not shuffled, so the same district asks the same prompt and hits the cache. */
  private sampleArchetypes(): string[] {
    const all = this.content.archetypes
    const start = Math.abs(this.seed) % all.length
    const picked: string[] = []
    for (let index = 0; index < Math.min(ARCHETYPE_SAMPLE, all.length); index += 1) {
      const archetype = all[(start + index) % all.length]
      if (archetype !== undefined) picked.push(archetype)
    }
    return picked
  }

  private shuffle<T>(list: T[]): void {
    for (let index = list.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(this.random.next() * (index + 1))
      const current = list[index]
      const other = list[swap]
      if (current === undefined || other === undefined) continue
      list[index] = other
      list[swap] = current
    }
  }

  private nextGap(): number {
    return MIN_GAP_SECONDS + this.random.next() * GAP_SPREAD_SECONDS
  }
}
