// Fetches flavor barks from the local proxy. Never load-bearing (brief §6): every failure resolves to []
// and is reported through `warn`, and the caller always has static barks to fall back on.
import { sanitizeBark } from './sanitize.ts';
import type { Bark, BarkRequest } from './barks.ts';

export type { Bark, BarkRequest } from './barks.ts';

export interface LLMClientOptions {
  endpoint: string;
  fetch: typeof fetch;
  timeoutMs?: number;
  sessionCap?: number;
  warn?: (message: string) => void;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export class LLMClient {
  private readonly endpoint: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly sessionCap: number;
  private readonly warn: (message: string) => void;
  private made = 0;
  private capWarned = false;

  constructor(o: LLMClientOptions) {
    this.endpoint = o.endpoint;
    this.fetchFn = o.fetch;
    this.timeoutMs = o.timeoutMs ?? 8000;
    this.sessionCap = o.sessionCap ?? 8;
    this.warn = o.warn ?? ((m) => console.warn(m));
  }

  get requestsMade(): number {
    return this.made;
  }

  async requestBarks(req: BarkRequest): Promise<Bark[]> {
    if (this.made >= this.sessionCap) {
      if (!this.capWarned) this.warn(`barks: session cap of ${this.sessionCap} requests reached; static barks only from here`);
      this.capWarned = true;
      return [];
    }
    this.made++;
    const body = JSON.stringify({ mood: req.mood, hour: req.hour, archetypes: req.archetypes, count: req.count, setting: req.setting });
    const abort = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchFn(this.endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: abort.signal });
    } catch (e) {
      this.warn(timedOut ? `barks: timed out after ${this.timeoutMs} ms` : `barks: request failed: ${e instanceof Error ? e.message : String(e)}`);
      return [];
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      this.warn(`barks: HTTP ${res.status}`);
      return [];
    }
    let data: unknown;
    try {
      data = await res.json();
    } catch (e) {
      this.warn(`barks: unreadable response (${e instanceof Error ? e.message : String(e)})`);
      return [];
    }
    if (!isObj(data) || !Array.isArray(data.barks)) {
      this.warn('barks: response has no barks array');
      return [];
    }
    const out: Bark[] = [];
    for (const b of data.barks) {
      if (!isObj(b) || typeof b.archetype !== 'string' || !req.archetypes.includes(b.archetype)) continue;
      const text = sanitizeBark(b.text);
      if (text !== null) out.push({ archetype: b.archetype, text });
    }
    if (out.length < data.barks.length) this.warn(`barks: dropped ${data.barks.length - out.length} of ${data.barks.length} from the model`);
    return out;
  }
}
