import { describe, expect, it } from 'vitest';
import budgetJson from '../../src/config/budget.json';
import { checkBudget, FrameBudget, type Budget, type FrameMetrics } from '../../src/debug/FrameBudget';

const budget: Budget = budgetJson;
const ok: FrameMetrics = { frameMs: 10, drawCalls: 20, triangles: 5000, textureBytes: 1024, activeLights: 2 };

describe('budget.json', () => {
  it('holds the brief §2 limits exactly', () => {
    expect(budget.frameMs).toBe(33.3);
    expect(budget.drawCalls).toBe(150);
    expect(budget.triangles).toBe(120000);
    expect(budget.activeLights).toBe(8);
    expect(budget.textureBytes).toBe(96 * 1024 * 1024);
  });
});

describe('checkBudget', () => {
  it('reports nothing within budget', () => {
    expect(checkBudget(ok, budget)).toEqual([]);
  });
  it('flags 151 draw calls but not 150', () => {
    expect(checkBudget({ ...ok, drawCalls: 150 }, budget)).toEqual([]);
    expect(checkBudget({ ...ok, drawCalls: 151 }, budget)).toEqual([{ metric: 'drawCalls', value: 151, limit: 150 }]);
  });
  it('flags a 33.4 ms frame', () => {
    expect(checkBudget({ ...ok, frameMs: 33.4 }, budget).map((v) => v.metric)).toEqual(['frameMs']);
  });
  it('flags texture memory one byte over 96 MiB', () => {
    expect(checkBudget({ ...ok, textureBytes: 96 * 1024 * 1024 + 1 }, budget).map((v) => v.metric)).toEqual([
      'textureBytes',
    ]);
  });
  it('flags triangles and lights', () => {
    const v = checkBudget({ ...ok, triangles: 120001, activeLights: 9 }, budget).map((x) => x.metric);
    expect(v).toEqual(['triangles', 'activeLights']);
  });
});

describe('FrameBudget', () => {
  it('reports a sustained violation once, then at most every 5 s', () => {
    const msgs: string[] = [];
    const fb = new FrameBudget(budget, (m) => msgs.push(m));
    fb.resetWarmup(-10_000);
    for (let t = 0; t < 4000; t += 16) fb.observe({ ...ok, drawCalls: 200 }, t);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain('drawCalls 200 > 150');
    fb.observe({ ...ok, drawCalls: 200 }, 5001);
    expect(msgs).toHaveLength(2);
  });
  it('ignores frame time during warm-up but not other metrics', () => {
    const msgs: string[] = [];
    const fb = new FrameBudget(budget, (m) => msgs.push(m));
    fb.resetWarmup(0);
    fb.observe({ ...ok, frameMs: 80, drawCalls: 151 }, 500);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain('drawCalls');
    fb.observe({ ...ok, frameMs: 80 }, 1200);
    expect(msgs).toHaveLength(2);
    expect(msgs[1]).toContain('frameMs 80.0 > 33.3');
  });
});
