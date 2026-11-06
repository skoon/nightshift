/**
 * Batched ambient bark transport.
 *
 * The game never waits for this. A request is fired once per district load and
 * its reply is merged into a pool the bark picker already filled with static
 * lines, so a missing network, a bad key or a malformed model reply changes
 * nothing the player can see.
 *
 * Policy lives here too: one refill per five cycles, a hard ceiling of eight
 * requests per session, one request in flight at a time, and a cache keyed by
 * the prompt so revisiting a district costs nothing.
 */

export interface BarkLine {
  readonly archetype: string
  readonly text: string
}

export interface BarkRequest {
  readonly mood: string
  readonly timeOfDay: string
  readonly archetypes: readonly string[]
  readonly count: number
}

export type BarkFailure =
  | 'disabled'
  | 'budget'
  | 'in-flight'
  | 'refill-gate'
  | 'timeout'
  | 'network'
  | 'status'
  | 'parse'
  | 'empty'

export type BarkOutcome =
  | { readonly ok: true; readonly barks: readonly BarkLine[]; readonly source: 'llm' | 'cache' }
  | { readonly ok: false; readonly reason: BarkFailure; readonly detail?: string }

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

export interface LLMClientOptions {
  /** Empty string disables the layer; the static table then carries the game. */
  readonly endpoint: string
  readonly fetchImpl?: FetchLike
  readonly timeoutMs?: number
  readonly maxRequests?: number
  readonly maxBarks?: number
  readonly refillEveryCycles?: number
}

export interface LLMStats {
  readonly requests: number
  readonly failures: number
  readonly cacheHits: number
  readonly delivered: number
  readonly inFlight: boolean
  readonly lastError: string | null
}

const MIN_CHARS = 8
const MAX_CHARS = 180
/**
 * A bark may not carry anything mechanical. This is the strict half of "barks
 * are flavour only": a line that numbers Cred, Energy, Condition or a clock is
 * dropped rather than shown, so the layer cannot quietly become load-bearing.
 */
const MECHANICAL = /\b(cred|creds|energy|condition|clock|clocks|drive|drives|quest|quests|slot|slots|upkeep|dice|die)\b/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Returns a clean flavour line, or null when the text is unusable or says
 * something a bark must not say. Exported so the static table is held to the
 * same rule as the network.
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

/**
 * Accepts `{ barks: [...] }` (the proxy's shape) or a bare array, and drops
 * every entry that is not a short, unique, flavour-only line for one of the
 * archetypes the prompt asked for.
 */
export function parseBarkPayload(payload: unknown, request: BarkRequest, max: number): BarkLine[] {
  const list = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.barks)
      ? payload.barks
      : null
  if (list === null) return []

  const allowed = new Set(request.archetypes)
  const seen = new Set<string>()
  const lines: BarkLine[] = []
  for (const entry of list) {
    if (!isRecord(entry)) continue
    const archetype = typeof entry.archetype === 'string' ? entry.archetype.trim() : ''
    if (!allowed.has(archetype)) continue
    const text = sanitizeBarkText(entry.text)
    if (text === null) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    lines.push({ archetype, text })
    if (lines.length >= max) break
  }
  return lines
}

export class LLMClient {
  private readonly fetchImpl: FetchLike
  private readonly timeoutMs: number
  private readonly maxRequests: number
  private readonly maxBarks: number
  private readonly refillEveryCycles: number
  private readonly cache = new Map<string, readonly BarkLine[]>()

  private requestCount = 0
  private failureCount = 0
  private cacheHitCount = 0
  private deliveredCount = 0
  private lastError: string | null = null
  private active: AbortController | null = null
  private lastBatchCycle: number | null = null
  private disposed = false

  constructor(private readonly options: LLMClientOptions) {
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init))
    this.timeoutMs = options.timeoutMs ?? 4000
    this.maxRequests = options.maxRequests ?? 8
    this.maxBarks = options.maxBarks ?? 40
    this.refillEveryCycles = options.refillEveryCycles ?? 5
  }

  get stats(): LLMStats {
    return {
      requests: this.requestCount,
      failures: this.failureCount,
      cacheHits: this.cacheHitCount,
      delivered: this.deliveredCount,
      inFlight: this.active !== null,
      lastError: this.lastError,
    }
  }

  /** Never rejects: every failure comes back as a value the picker can ignore. */
  async request(kind: 'load' | 'refill', request: BarkRequest, cycle: number): Promise<BarkOutcome> {
    const endpoint = this.options.endpoint.trim()
    if (this.disposed || endpoint === '') return { ok: false, reason: 'disabled' }

    const count = Math.max(1, Math.min(this.maxBarks, Math.floor(request.count)))
    const normalised: BarkRequest = { ...request, count }
    const key = `${normalised.mood}\u0000${normalised.timeOfDay}\u0000${normalised.archetypes.join(',')}`

    const cached = this.cache.get(key)
    if (cached !== undefined) {
      this.cacheHitCount += 1
      return { ok: true, barks: cached, source: 'cache' }
    }
    if (this.active !== null) return { ok: false, reason: 'in-flight' }
    if (this.requestCount >= this.maxRequests) return { ok: false, reason: 'budget' }
    // Any batch — a district load or a refill — starts the five-cycle clock.
    if (
      kind === 'refill' &&
      this.lastBatchCycle !== null &&
      cycle - this.lastBatchCycle < this.refillEveryCycles
    ) {
      return { ok: false, reason: 'refill-gate' }
    }
    this.lastBatchCycle = cycle

    this.requestCount += 1
    const controller = new AbortController()
    this.active = controller
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      const response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(normalised),
        signal: controller.signal,
      })
      if (!response.ok) {
        this.fail(`status ${response.status}`)
        return { ok: false, reason: 'status', detail: String(response.status) }
      }

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        this.fail('response is not JSON')
        return { ok: false, reason: 'parse' }
      }

      const barks = parseBarkPayload(payload, normalised, count)
      if (barks.length === 0) {
        this.fail('response held no usable barks')
        return { ok: false, reason: 'empty' }
      }

      this.cache.set(key, barks)
      this.deliveredCount += barks.length
      return { ok: true, barks, source: 'llm' }
    } catch (error) {
      if (controller.signal.aborted) {
        this.fail('request timed out')
        return { ok: false, reason: 'timeout' }
      }
      this.fail(error instanceof Error ? error.message : String(error))
      return { ok: false, reason: 'network' }
    } finally {
      clearTimeout(timer)
      if (this.active === controller) this.active = null
    }
  }

  dispose(): void {
    this.disposed = true
    this.active?.abort()
    this.active = null
  }

  private fail(detail: string): void {
    this.failureCount += 1
    this.lastError = detail
  }
}
