import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { Ambient, type AmbientNpc } from '../../src/narrative/Ambient';
import { BarkPool } from '../../src/narrative/LLMClient';
import { STATIC_BARKS, timeOfDayForCycle } from '../../src/narrative/barks';

const STATIC_TEXTS = new Set(STATIC_BARKS.map((b) => b.text));

/** Deterministic stand-in for mulberry32 — the sim bans Math.random(). */
function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

describe('BarkPool', () => {
  it('returns a static bark with no endpoint configured', () => {
    const pool = new BarkPool({ endpoint: '' });
    expect(pool.live).toBe(false);
    expect(STATIC_TEXTS.has(pool.take('vendor', 'night', seq(0.5)))).toBe(true);
  });

  it('never throws or blocks when the network is down', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('ERR_CONNECTION_REFUSED'));
    const pool = new BarkPool({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await pool.prime();
    expect(STATIC_TEXTS.has(pool.take('courier', 'day', seq(0.2)))).toBe(true);
    expect(pool.live).toBe(false);
  });

  it('serves generated barks matching archetype and time, then falls back', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ barks: [{ archetype: 'fixer', time: 'night', text: 'Paper moves at night.' }] }),
    );
    const pool = new BarkPool({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await pool.prime();
    expect(pool.size).toBe(1);
    expect(pool.take('fixer', 'night', seq(0.5))).toBe('Paper moves at night.');
    // Pool is drained; the next take is hand-written, not a repeat.
    expect(STATIC_TEXTS.has(pool.take('fixer', 'night', seq(0.5)))).toBe(true);
  });

  it('drops malformed, over-long, and multi-line entries', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        barks: [
          { archetype: 'ceo', time: 'night', text: 'unknown archetype' },
          { archetype: 'vendor', time: 'aeon', text: 'unknown time' },
          { archetype: 'vendor', time: 'night', text: 'x'.repeat(500) },
          { archetype: 'vendor', time: 'night', text: 'two\nlines' },
          { archetype: 'vendor', time: 'night', text: '   ' },
          { archetype: 'vendor', time: 'night' },
          null,
          { archetype: 'vendor', time: 'night', text: '  Kept.  ' },
        ],
      }),
    );
    const pool = new BarkPool({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await pool.prime();
    expect(pool.size).toBe(1);
    expect(pool.take('vendor', 'night', seq(0.5))).toBe('Kept.');
  });

  it('honours the session request ceiling', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse({ barks: [{ archetype: 'vendor', time: 'day', text: 'Hi.' }] }));
    const pool = new BarkPool({ fetchImpl: fetchImpl as unknown as typeof fetch, maxRequests: 2 });
    for (let i = 0; i < 6; i++) await pool.prime();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(pool.live).toBe(false);
  });

  it('does not stack concurrent refills', async () => {
    let release: (r: Response) => void = () => {};
    const fetchImpl = vi.fn(() => new Promise<Response>((res) => (release = res)));
    const pool = new BarkPool({ fetchImpl: fetchImpl as unknown as typeof fetch });
    const a = pool.prime();
    const b = pool.prime();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    release(jsonResponse({ barks: [{ archetype: 'vendor', time: 'day', text: 'Hi.' }] }));
    await Promise.all([a, b]);
    expect(pool.size).toBe(1);
  });
});

describe('Ambient', () => {
  const crowd: AmbientNpc[] = [
    { id: 'npc-a', archetype: 'vendor' },
    { id: 'npc-b', archetype: 'drifter' },
  ];

  function harness(nearby: () => readonly AmbientNpc[] = () => crowd) {
    const bus = new EventBus();
    const heard: { npc: string; text: string }[] = [];
    bus.on('bark:spoken', (p) => heard.push(p));
    const ambient = new Ambient(
      bus,
      new BarkPool({ endpoint: '' }),
      nearby,
      () => 'night',
      seq(0.5),
      { interval: 10, cooldown: 30 },
    );
    return { ambient, heard };
  }

  it('stays silent until the interval elapses, then speaks', () => {
    const { ambient, heard } = harness();
    ambient.update(4);
    ambient.update(4);
    expect(heard).toHaveLength(0);
    ambient.update(4); // rand 0.5 => interval * (0.5 + 0.5) = 10s
    expect(heard).toHaveLength(1);
    expect(heard[0]!.text.length).toBeGreaterThan(0);
  });

  it('respects the per-npc cooldown', () => {
    const solo: AmbientNpc[] = [{ id: 'only', archetype: 'vendor' }];
    const { ambient, heard } = harness(() => solo);
    for (let i = 0; i < 12; i++) ambient.update(5); // 60s total, 6 slots
    // 30s cooldown against a 10s interval means at most every third slot.
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.length).toBeLessThanOrEqual(2);
  });

  it('does nothing when nobody is nearby', () => {
    const { ambient, heard } = harness(() => []);
    for (let i = 0; i < 20; i++) ambient.update(5);
    expect(heard).toHaveLength(0);
  });
});

describe('timeOfDayForCycle', () => {
  it('rotates through the four phases and opens at night', () => {
    expect([0, 1, 2, 3, 4].map(timeOfDayForCycle)).toEqual([
      'night',
      'dawn',
      'day',
      'dusk',
      'night',
    ]);
  });

  it('never returns undefined for a restored or negative cycle', () => {
    for (const c of [-1, -4, 99, 1000]) expect(timeOfDayForCycle(c)).toBeTruthy();
  });
});
