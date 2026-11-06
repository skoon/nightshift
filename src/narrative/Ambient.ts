/**
 * Ambient bark picker.
 *
 * The pool is filled from `barks.json` before the first frame and recycled when
 * it empties, so the street has chatter with no network, no key and no proxy.
 * Barks are flavour only: the parser rejects digits and mechanical vocabulary,
 * which keeps a line from ever becoming load-bearing.
 */

import type { RandomSource } from '../sim/Random'
import { asArray, asNumber, asRecord, asString, fail } from '../sim/Validation'

export interface BarkLine {
  readonly archetype: string
  readonly text: string
}

export interface BarkContent {
  readonly archetypes: readonly string[]
  readonly fallbacks: readonly BarkLine[]
}

export interface AmbientOptions {
  readonly content: BarkContent
  readonly random: RandomSource
  readonly onBark: (bark: BarkLine) => void
}

export interface AmbientStats {
  readonly pool: number
  readonly served: number
}

const MIN_CHARS = 8
const MAX_CHARS = 180
/**
 * A bark may not carry anything mechanical. This is the strict half of "barks
 * are flavour only": a line that names Cred, Energy, Condition or a clock is
 * dropped rather than shown, so the layer cannot quietly become load-bearing.
 */
const MECHANICAL = /\b(cred|creds|energy|condition|clock|clocks|drive|drives|quest|quests|slot|slots|upkeep|dice|die)\b/i
const MIN_GAP_SECONDS = 11
const GAP_SPREAD_SECONDS = 6

/**
 * Returns a clean flavour line, or null when the text is unusable or says
 * something a bark must not say.
 */
export function sanitizeBarkText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, '')
  if (text.length < MIN_CHARS || text.length > MAX_CHARS) return null
  if (/\d/.test(text)) return null
  if (MECHANICAL.test(text)) return null
  return text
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

  return { archetypes, fallbacks }
}

export class Ambient {
  private readonly content: BarkContent
  private readonly random: RandomSource
  private readonly onBark: (bark: BarkLine) => void

  private pool: BarkLine[] = []
  private timer = 0
  private gap = MIN_GAP_SECONDS
  private paused = true
  private servedCount = 0

  constructor(options: AmbientOptions) {
    this.content = options.content
    this.random = options.random
    this.onBark = options.onBark
  }

  get stats(): AmbientStats {
    return { pool: this.pool.length, served: this.servedCount }
  }

  /** Fills and shuffles the pool; the table is the only source of barks. */
  onDistrictLoad(): void {
    this.pool = [...this.content.fallbacks]
    this.shuffle(this.pool)
    this.servedCount = 0
    this.timer = 0
    this.gap = this.nextGap()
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
    let bark = this.pool.shift()
    if (bark === undefined) {
      // A full pass through the table is a bag, not the end of the street.
      this.pool = [...this.content.fallbacks]
      this.shuffle(this.pool)
      bark = this.pool.shift()
    }
    if (bark === undefined) fail('barks.fallbacks is empty')

    this.servedCount += 1
    this.onBark(bark)
    return bark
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
