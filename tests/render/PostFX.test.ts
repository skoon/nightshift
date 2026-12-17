import { describe, expect, it } from 'vitest';
import { heightFogAmount } from '../../src/render/fog';

const p = { density: 0.04, height: 1, falloff: 0.15 };

describe('heightFogAmount', () => {
  it('is zero at zero distance', () => {
    expect(heightFogAmount(0, 0, p)).toBe(0);
  });
  it('increases with distance', () => {
    expect(heightFogAmount(20, 0, p)).toBeGreaterThan(heightFogAmount(10, 0, p));
  });
  it('decreases with height above the fog base', () => {
    expect(heightFogAmount(20, 20, p)).toBeLessThan(heightFogAmount(20, 2, p));
  });
  it('is flat below the fog base', () => {
    expect(heightFogAmount(20, -3, p)).toBe(heightFogAmount(20, 1, p));
  });
  it('stays within [0, 1]', () => {
    for (const d of [0, 1, 50, 500, 1e6]) {
      for (const y of [-10, 0, 5, 100]) {
        const v = heightFogAmount(d, y, p);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});
