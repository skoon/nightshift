/**
 * Ambient bark generation against a single LLM proxy endpoint (§ "LLM ambient
 * layer"). Everything here is enrichment. The three rules that shape the whole
 * design:
 *
 *  1. Never block gameplay on a network call. `take()` is synchronous and
 *     always returns a line — from the pool if one is waiting, from the static
 *     table otherwise. Refill happens in the background and nobody awaits it.
 *  2. Always ship the static fallback. With the network blocked the game plays
 *     identically; STATIC_BARKS covers every archetype and time of day.
 *  3. Barks are flavour only. Nothing mechanical ever comes back through here,
 *     so a malformed, hostile, or absent response is a cosmetic loss and we can
 *     drop it on the floor without telling anyone.
 */

import { STATIC_BARKS, pickBark, type Bark, type NpcArchetype, type TimeOfDay } from './barks';

const ARCHETYPES = new Set<string>(STATIC_BARKS.map((b) => b.archetype));
const TIMES = new Set<string>(['dawn', 'day', 'dusk', 'night']);

export interface LLMConfig {
  /** Proxy URL. Empty string disables the layer — static barks only. */
  readonly endpoint: string;
  /** Hard ceiling on requests for the whole session. Cost, not rate limiting. */
  readonly maxRequests: number;
  /** Barks per batched request. */
  readonly batchSize: number;
  /** Refill when the pool drops below this. */
  readonly lowWater: number;
  readonly timeoutMs: number;
  /** Injectable for tests. */
  readonly fetchImpl: typeof fetch;
}

export const DEFAULT_LLM_CONFIG: LLMConfig = {
  endpoint: '/api/barks',
  maxRequests: 8,
  batchSize: 40,
  lowWater: 10,
  timeoutMs: 6000,
  fetchImpl: (...args) => fetch(...args),
};

/** Longest line we will show. Anything longer is a prompt-injection smell or a monologue. */
const MAX_BARK_CHARS = 160;

function parseBarks(body: unknown): Bark[] {
  if (typeof body !== 'object' || body === null) return [];
  const raw = (body as { barks?: unknown }).barks;
  if (!Array.isArray(raw)) return [];

  const out: Bark[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const { archetype, time, text } = item as Record<string, unknown>;
    if (typeof archetype !== 'string' || !ARCHETYPES.has(archetype)) continue;
    if (typeof time !== 'string' || !TIMES.has(time)) continue;
    if (typeof text !== 'string') continue;
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_BARK_CHARS) continue;
    // Single line only. A bark renders in one speech bubble over a sprite.
    if (/[\r\n]/.test(trimmed)) continue;
    out.push({ archetype: archetype as NpcArchetype, time: [time as TimeOfDay], text: trimmed });
  }
  return out;
}

export class BarkPool {
  readonly #config: LLMConfig;
  readonly #pool: Bark[] = [];
  #requests = 0;
  #inFlight: Promise<void> | null = null;
  /** Set after any failure. One dead endpoint is enough; stop paying for retries. */
  #disabled = false;

  constructor(config: Partial<LLMConfig> = {}) {
    this.#config = { ...DEFAULT_LLM_CONFIG, ...config };
    this.#disabled = this.#config.endpoint === '';
  }

  get size(): number {
    return this.#pool.length;
  }

  get requestsUsed(): number {
    return this.#requests;
  }

  get live(): boolean {
    return !this.#disabled && this.#requests < this.#config.maxRequests;
  }

  /** Fire the first batch at district load. Safe to ignore the promise. */
  prime(): Promise<void> {
    return this.#refill();
  }

  /**
   * Synchronous, never throws, never blocks. Returns a generated line matching
   * archetype+time when one is waiting, otherwise a hand-written one.
   */
  take(archetype: NpcArchetype, time: TimeOfDay, rand: () => number): string {
    const i = this.#pool.findIndex((b) => b.archetype === archetype && b.time.includes(time));
    let text: string;
    if (i >= 0) {
      text = this.#pool.splice(i, 1)[0]!.text;
    } else {
      text = pickBark(archetype, time, rand);
    }
    if (this.#pool.length < this.#config.lowWater) void this.#refill();
    return text;
  }

  /** Idempotent while a request is outstanding — never stacks refills. */
  #refill(): Promise<void> {
    if (this.#inFlight) return this.#inFlight;
    if (!this.live) return Promise.resolve();

    this.#requests++;
    this.#inFlight = this.#fetchBatch()
      .then((barks) => {
        if (barks.length === 0) {
          // An empty or unparseable body is indistinguishable from a broken
          // proxy, and retrying it burns the session ceiling for nothing.
          this.#disabled = true;
          return;
        }
        this.#pool.push(...barks);
      })
      .catch(() => {
        this.#disabled = true;
      })
      .finally(() => {
        this.#inFlight = null;
      });
    return this.#inFlight;
  }

  async #fetchBatch(): Promise<Bark[]> {
    const { endpoint, batchSize, timeoutMs, fetchImpl } = this.#config;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ count: batchSize, archetypes: [...ARCHETYPES], times: [...TIMES] }),
        signal: controller.signal,
      });
      if (!res.ok) return [];
      return parseBarks(await res.json());
    } finally {
      clearTimeout(timer);
    }
  }
}
