import { describe, expect, it } from 'vitest';
import { Loop } from '../../src/core/Loop';

function makeLoop(): { loop: Loop; steps: number[]; alphas: number[] } {
  const steps: number[] = [];
  const alphas: number[] = [];
  const loop = new Loop({ hz: 60, maxFrameMs: 250, step: (dt) => steps.push(dt), render: (a) => alphas.push(a) });
  return { loop, steps, alphas };
}

describe('Loop', () => {
  it('runs exactly one step per 1/60 s tick', () => {
    const { loop, steps } = makeLoop();
    loop.tick(0);
    for (let i = 1; i <= 6; i++) loop.tick((i * 1000) / 60 + 0.001);
    expect(steps).toHaveLength(6);
    expect(steps[0]).toBeCloseTo(1 / 60, 10);
  });

  it('runs the same number of steps whatever the frame split', () => {
    const a = makeLoop();
    a.loop.tick(0);
    a.loop.tick(100);
    const b = makeLoop();
    b.loop.tick(0);
    for (let t = 10; t <= 100; t += 10) b.loop.tick(t);
    expect(a.steps).toHaveLength(6);
    expect(b.steps).toHaveLength(6);
  });

  it('clamps a 5 s gap (backgrounded tab) to 250 ms of catch-up', () => {
    const { loop, steps, alphas } = makeLoop();
    loop.tick(0);
    loop.tick(5000);
    expect(steps.length).toBeLessThanOrEqual(15);
    const alpha = alphas.at(-1) ?? -1;
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThan(1);
  });

  it('renders once per tick with alpha in [0, 1)', () => {
    const { loop, alphas } = makeLoop();
    loop.tick(0);
    loop.tick(25);
    expect(alphas).toHaveLength(2);
    expect(alphas[1]).toBeCloseTo((25 - 1000 / 60) / (1000 / 60), 5);
  });
});
