import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/Rng';
import type { Bark } from '../../src/narrative/barks';
import { BarkDirector, type Speaker } from '../../src/ui/Barks';

const pool = () => {
  const asked: string[] = [];
  let n = 0;
  return { asked, take: (archetype: string): Bark => (asked.push(archetype), { archetype, text: `${archetype} line ${n++}` }) };
};
const crowdOf = (speakers: (Speaker & { x: number; z: number })[]) => ({
  nearest: (at: { x: number; z: number }, maxM: number, skip: (id: number) => boolean) => {
    let best: Speaker | null = null;
    let bestD = maxM;
    for (const s of speakers) {
      const d = Math.hypot(s.x - at.x, s.z - at.z);
      if (d <= bestD && !skip(s.id)) [best, bestD] = [s, d];
    }
    return best;
  },
});
const ME = { x: 0, z: 0 };
const run = (d: BarkDirector, seconds: number, crowd: ReturnType<typeof crowdOf>, paused = false) => {
  for (let t = 0; t < seconds * 60; t++) d.update(1 / 60, ME, crowd, paused);
};

describe('BarkDirector', () => {
  const near = crowdOf([{ id: 1, archetype: 'kid', x: 3, z: 0 }, { id: 2, archetype: 'synth', x: 5, z: 0 }]);

  it('first speaks between 6 and 12 seconds in, in the nearest pedestrian\'s archetype', () => {
    const p = pool();
    const d = new BarkDirector(p, Rng.fromSeed(1));
    run(d, 5.9, near);
    expect(d.active).toHaveLength(0);
    run(d, 6.2, near);
    expect(d.active).toHaveLength(1);
    expect(d.active[0]).toMatchObject({ speaker: 1, text: 'kid line 0' });
    expect(p.asked).toEqual(['kid']);
  });

  it('keeps a bubble up for its lifetime, fading out at the end', () => {
    const d = new BarkDirector(pool(), Rng.fromSeed(2), { minS: 1, maxS: 1, lifeS: 4 });
    run(d, 1.05, near);
    expect(d.active[0]?.alpha).toBe(1);
    run(d, 3.7, near);
    const fading = d.active.find((b) => b.speaker === 1);
    expect(fading?.alpha).toBeGreaterThan(0);
    expect(fading?.alpha).toBeLessThan(1);
    run(d, 0.5, near);
    expect(d.active.find((b) => b.speaker === 1 && b.text === 'kid line 0')).toBeUndefined();
  });

  it('shows at most two bubbles, never two from one speaker', () => {
    const d = new BarkDirector(pool(), Rng.fromSeed(3), { minS: 1, maxS: 1, lifeS: 10 });
    run(d, 3.5, near);
    expect(d.active).toHaveLength(2);
    expect(new Set(d.active.map((b) => b.speaker)).size).toBe(2);
  });

  it('stays quiet when nobody is within range', () => {
    const p = pool();
    const d = new BarkDirector(p, Rng.fromSeed(4), { rangeM: 9 });
    run(d, 60, crowdOf([{ id: 1, archetype: 'kid', x: 20, z: 0 }]));
    expect(d.active).toHaveLength(0);
    expect(p.asked).toEqual([]);
  });

  it('clears and holds while paused (a panel is open or the player is indoors)', () => {
    const p = pool();
    const d = new BarkDirector(p, Rng.fromSeed(5), { minS: 1, maxS: 1 });
    run(d, 1.1, near);
    expect(d.active).toHaveLength(1);
    run(d, 30, near, true);
    expect(d.active).toHaveLength(0);
    expect(p.asked).toHaveLength(1);
  });

  it('rejects a nonsensical schedule', () => {
    expect(() => new BarkDirector(pool(), Rng.fromSeed(6), { minS: 5, maxS: 2 })).toThrow(/minS/);
  });
});
