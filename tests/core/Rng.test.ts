import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/Rng';

describe('Rng', () => {
  it('repeats the same 1,000 values for the same seed', () => {
    const a = Rng.fromSeed(42);
    const b = Rng.fromSeed(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });
  it('accepts string seeds deterministically and differs between seeds', () => {
    expect(Rng.fromSeed('sump').next()).toBe(Rng.fromSeed('sump').next());
    expect(Rng.fromSeed(1).next()).not.toBe(Rng.fromSeed(2).next());
  });
  it('continues identically after restoring state', () => {
    const a = Rng.fromSeed(9);
    for (let i = 0; i < 17; i++) a.next();
    const b = Rng.restore(a.state());
    for (let i = 0; i < 100; i++) expect(b.next()).toBe(a.next());
  });
  it('rolls every d6 face within 5% of uniform over 60k rolls', () => {
    const r = Rng.fromSeed(3);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60000; i++) {
      const v = r.int(1, 6);
      counts[v - 1] = (counts[v - 1] ?? 0) + 1;
    }
    for (const c of counts) expect(Math.abs(c - 10000)).toBeLessThan(500);
  });
  it('next() stays in [0, 1)', () => {
    const r = Rng.fromSeed(5);
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it('pick throws on an empty array', () => {
    expect(() => Rng.fromSeed(1).pick([])).toThrow(/empty/);
  });
});
