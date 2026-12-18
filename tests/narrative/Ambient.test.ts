import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/Rng';
import { AmbientPool, BarkSwitch, moodForClock, type BarkSource } from '../../src/narrative/Ambient';
import type { Bark, BarkRequest } from '../../src/narrative/barks';
import { LLMClient } from '../../src/narrative/LLMClient';

const STATICS: Bark[] = [
  { archetype: 'vendor', text: 'static vendor a' },
  { archetype: 'vendor', text: 'static vendor b' },
  { archetype: 'kid', text: 'static kid' },
];
const ARCH = ['vendor', 'kid'];
const SETTING = 'a drowned market under a cold tower';

class FakeSource implements BarkSource {
  readonly calls: BarkRequest[] = [];
  private resolvers: ((b: Bark[]) => void)[] = [];
  requestBarks(req: BarkRequest): Promise<Bark[]> {
    this.calls.push(req);
    return new Promise((r) => this.resolvers.push(r));
  }
  resolve(barks: Bark[]): Promise<void> {
    const r = this.resolvers.shift();
    if (!r) throw new Error('nothing pending');
    r(barks);
    return Promise.resolve().then(() => undefined);
  }
}
const live = (n: number, archetype = 'vendor'): Bark[] => Array.from({ length: n }, (_, i) => ({ archetype, text: `live ${archetype} ${i}` }));
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('AmbientPool', () => {
  it('loadDistrict makes exactly one request for 40 barks with the mood, hour and archetypes', () => {
    const src = new FakeSource();
    const pool = new AmbientPool(src, STATICS, Rng.fromSeed(1), ARCH, SETTING);
    pool.loadDistrict('quiet', 21);
    expect(src.calls).toEqual([{ mood: 'quiet', hour: 21, archetypes: ARCH, count: 40, setting: SETTING }]);
  });

  it('sends a clock hour 0–23 when the shift clock has run past midnight (26:00 is 02:00)', () => {
    const src = new FakeSource();
    const pool = new AmbientPool(src, STATICS, Rng.fromSeed(1), ARCH, SETTING);
    pool.loadDistrict('tense', 26);
    expect(src.calls[0]?.hour).toBe(2);
    const late = new AmbientPool(src, STATICS, Rng.fromSeed(1), ARCH, SETTING);
    late.loadDistrict('grim', 30);
    expect(src.calls[1]?.hour).toBe(6);
  });

  it('take answers from statics immediately while the request is pending', () => {
    const src = new FakeSource();
    const pool = new AmbientPool(src, STATICS, Rng.fromSeed(1), ARCH, SETTING);
    pool.loadDistrict('quiet', 21);
    const b = pool.take('vendor');
    expect(b.archetype).toBe('vendor');
    expect(b.text).toMatch(/^static vendor/);
    expect(pool.take('kid').text).toBe('static kid');
  });

  it('prefers live barks once they arrive, and uses each once', async () => {
    const src = new FakeSource();
    const pool = new AmbientPool(src, STATICS, Rng.fromSeed(1), ARCH, SETTING);
    pool.loadDistrict('quiet', 21);
    await src.resolve(live(2));
    await flush();
    expect(pool.liveCount).toBe(2);
    const a = pool.take('vendor').text;
    const b = pool.take('vendor').text;
    expect([a, b].sort()).toEqual(['live vendor 0', 'live vendor 1']);
    expect(pool.take('vendor').text).toMatch(/^static vendor/);
    expect(pool.liveCount).toBe(0);
  });

  it('falls back to any static when an archetype has none of its own', () => {
    const pool = new AmbientPool(new FakeSource(), STATICS, Rng.fromSeed(1), ARCH, SETTING);
    expect(STATICS.map((s) => s.text)).toContain(pool.take('gambler').text);
  });

  it('throws when constructed with no static barks (there would be nothing to fall back on)', () => {
    expect(() => new AmbientPool(new FakeSource(), [], Rng.fromSeed(1), ARCH, SETTING)).toThrow(/static/);
  });

  it('refills below 10 barks, at most once per 5 cycles, and never while a request is pending', async () => {
    const src = new FakeSource();
    const pool = new AmbientPool(src, STATICS, Rng.fromSeed(1), ARCH, SETTING);
    pool.onCycle(1, 20);
    pool.loadDistrict('tense', 20);
    pool.onCycle(2, 20);
    expect(src.calls).toHaveLength(1); // pending
    await src.resolve(live(12));
    await flush();
    for (let c = 3; c <= 6; c++) pool.onCycle(c, 20);
    expect(src.calls).toHaveLength(1); // 12 ≥ 10
    for (let i = 0; i < 4; i++) pool.take('vendor');
    expect(pool.liveCount).toBe(8);
    pool.onCycle(6, 22);
    expect(src.calls).toHaveLength(2); // 5 cycles since the load at cycle 1
    expect(src.calls[1]).toEqual({ mood: 'tense', hour: 22, archetypes: ARCH, count: 40, setting: SETTING });
    await src.resolve([]);
    await flush();
    for (let c = 7; c <= 10; c++) pool.onCycle(c, 20);
    expect(src.calls).toHaveLength(2);
    pool.onCycle(11, 20);
    expect(src.calls).toHaveLength(3);
  });

  it('never makes more than 8 requests across 50 cycles with a real client', async () => {
    let requests = 0;
    const fetchFn = (async () => {
      requests++;
      return new Response(JSON.stringify({ barks: [] }), { status: 200 });
    }) as typeof fetch;
    const client = new LLMClient({ endpoint: '/api/barks', fetch: fetchFn, warn: () => undefined });
    const pool = new AmbientPool(client, STATICS, Rng.fromSeed(2), ARCH, SETTING);
    pool.onCycle(1, 20);
    pool.loadDistrict('quiet', 20);
    for (let c = 1; c <= 50; c++) {
      await flush();
      pool.onCycle(c, 20);
      pool.take('vendor');
    }
    await flush();
    expect(requests).toBe(8);
  });

  it('keeps answering from statics forever when the client always fails', async () => {
    const warnings: string[] = [];
    const fetchFn = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    const client = new LLMClient({ endpoint: '/api/barks', fetch: fetchFn, warn: (m) => warnings.push(m) });
    const pool = new AmbientPool(client, STATICS, Rng.fromSeed(3), ARCH, SETTING);
    pool.loadDistrict('grim', 2);
    for (let c = 1; c <= 60; c++) {
      await flush();
      pool.onCycle(c, 20);
      for (let i = 0; i < 5; i++) expect(STATICS.map((s) => s.text)).toContain(pool.take(i % 2 ? 'kid' : 'vendor').text);
    }
    expect(warnings.length).toBeGreaterThan(0);
  });
});

describe('moodForClock', () => {
  it('matches the heat mapping at 4 segments: the street darkens as heat rises', () => {
    expect([0, 1, 2, 3, 4].map((v) => moodForClock(v, 4))).toEqual(['quiet', 'restless', 'tense', 'grim', 'grim']);
  });

  it('scales to a 6-segment clock', () => {
    expect([0, 2, 3, 5].map((v) => moodForClock(v, 6))).toEqual(['quiet', 'restless', 'tense', 'grim']);
  });
});

describe('district pools', () => {
  it('sends the district setting with the request', () => {
    const src = new FakeSource();
    new AmbientPool(src, STATICS, Rng.fromSeed(1), ARCH, 'the sea wall in fog').loadDistrict('quiet', 20);
    expect(src.calls[0]?.setting).toBe('the sea wall in fog');
  });

  it('BarkSwitch takes from the pool in use and throws with none', () => {
    const sw = new BarkSwitch();
    expect(() => sw.take('vendor')).toThrow(/no bark pool/);
    const kidOnly = new AmbientPool(new FakeSource(), [{ archetype: 'kid', text: 'only kid' }], Rng.fromSeed(1), ['kid'], SETTING);
    sw.use(new AmbientPool(new FakeSource(), STATICS, Rng.fromSeed(1), ARCH, SETTING));
    expect(STATICS.map((b) => b.text)).toContain(sw.take('vendor').text);
    sw.use(kidOnly);
    expect(sw.take('vendor').text).toBe('only kid');
  });

  it('four district pools on one client never exceed the session cap', async () => {
    let requests = 0;
    const fetchFn = (async () => {
      requests++;
      return new Response(JSON.stringify({ barks: [] }), { status: 200 });
    }) as typeof fetch;
    const client = new LLMClient({ endpoint: '/api/barks', fetch: fetchFn, sessionCap: 8, warn: () => undefined });
    const pools = [1, 2, 3, 4].map((n) => new AmbientPool(client, STATICS, Rng.fromSeed(n), ARCH, `district ${n}`));
    for (const p of pools) p.loadDistrict('quiet', 20);
    for (let c = 1; c <= 40; c++) {
      await flush();
      for (const p of pools) p.onCycle(c, 20);
    }
    await flush();
    expect(requests).toBeLessThanOrEqual(8);
    expect(client.requestsMade).toBe(8);
  });
});
