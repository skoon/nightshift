import { describe, expect, it } from 'vitest';
import { RollingStats } from '../../src/debug/PerfHUD';

describe('RollingStats', () => {
  it('reports average, max and fps over the last second', () => {
    const s = new RollingStats(1000);
    for (let i = 1; i <= 60; i++) s.push(i * 16.667, i === 30 ? 40 : 10);
    const r = s.summary();
    expect(r.max).toBe(40);
    expect(r.avg).toBeCloseTo((59 * 10 + 40) / 60, 5);
    expect(r.fps).toBe(60);
  });
  it('drops samples older than the window', () => {
    const s = new RollingStats(1000);
    s.push(0, 100);
    s.push(1500, 10);
    expect(s.summary().max).toBe(10);
    expect(s.summary().fps).toBe(1);
  });
  it('returns zeros when empty', () => {
    expect(new RollingStats(1000).summary()).toEqual({ avg: 0, max: 0, fps: 0 });
  });
});
