import { describe, expect, it } from 'vitest';
import { weatherForCycle } from '../../src/game/Weather';

describe('weatherForCycle', () => {
  it('is deterministic for a seed and cycle', () => {
    expect(weatherForCycle(42, 3)).toEqual(weatherForCycle(42, 3));
  });

  it('always rains at least a drizzle, and the ground is always wet (it rains every night in the Sump)', () => {
    for (let c = 1; c <= 200; c++) {
      const w = weatherForCycle(7, c);
      expect(w.rain).toBeGreaterThanOrEqual(0.25);
      expect(w.rain).toBeLessThanOrEqual(1);
      expect(w.wet).toBeGreaterThanOrEqual(0.5);
      expect(w.wet).toBeLessThanOrEqual(1);
      expect(w.wet).toBeGreaterThanOrEqual(w.rain * 0.5);
    }
  });

  it('varies by cycle, with drizzles, steady rain and downpours all turning up', () => {
    const kinds = new Set(Array.from({ length: 100 }, (_, i) => weatherForCycle(11, i + 1).kind));
    expect(kinds).toEqual(new Set(['drizzle', 'steady', 'downpour']));
  });

  it('differs between seeds', () => {
    const a = Array.from({ length: 10 }, (_, i) => weatherForCycle(1, i + 1).rain);
    const b = Array.from({ length: 10 }, (_, i) => weatherForCycle(2, i + 1).rain);
    expect(a).not.toEqual(b);
  });
});
