import { describe, expect, it } from 'vitest';
import { fitRect } from '../../src/render/fitRect';

describe('fitRect', () => {
  it('fills 1080p at exactly 4×', () => {
    expect(fitRect(1920, 1080)).toEqual({ x: 0, y: 0, w: 1920, h: 1080, scale: 4 });
  });
  it('fills 4K at exactly 8×', () => {
    expect(fitRect(3840, 2160).scale).toBe(8);
  });
  it('fits 1366×768 by height with no side bars', () => {
    const r = fitRect(1366, 768);
    expect(r).toMatchObject({ w: 1365, h: 768, x: 0, y: 0 });
  });
  it('letterboxes a square window top and bottom', () => {
    expect(fitRect(1000, 1000)).toMatchObject({ x: 0, y: 218, w: 1000, h: 563 });
  });
  it('pillarboxes an ultrawide window', () => {
    const r = fitRect(3440, 1440);
    expect(r.h).toBe(1440);
    expect(r.w).toBe(2560);
    expect(r.x).toBe(440);
  });
  it('preserves 16:9 to within a pixel for many window sizes', () => {
    for (const [w, h] of [[800, 600], [1280, 1024], [1600, 900], [2560, 1600], [1024, 768], [1440, 900]] as const) {
      const r = fitRect(w, h);
      expect(Math.abs(r.w / r.h - 480 / 270) * r.h).toBeLessThanOrEqual(1);
      expect(r.x + r.w).toBeLessThanOrEqual(w);
      expect(r.y + r.h).toBeLessThanOrEqual(h);
    }
  });
});
