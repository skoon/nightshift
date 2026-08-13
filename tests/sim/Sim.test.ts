import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { Sim, type SimContent } from '../../src/sim/Sim';
import type { RunState } from '../../src/sim/types';

const content: SimContent = {
  slots: [
    {
      id: 'grind',
      location: 'street',
      label: 'Grind for cred',
      risk: 'standard',
      unlockIf: null,
      outcomes: {
        positive: { text: 'nice haul', cred: 3, clocks: { progress: 1 } },
        neutral: { text: 'scraped by', cred: 1 },
        negative: { text: 'rough night', energy: -1 },
      },
    },
  ],
  clocks: [{ id: 'progress', label: 'Progress', segments: 5 }],
  drives: [{ id: 'drive-x', label: 'Drive X', blurb: '', clocks: ['progress'], completeWhen: ['progress'] }],
};

function runTwentyCycles(seed: number): RunState {
  const bus = new EventBus();
  const sim = new Sim(bus, content, seed);

  for (let i = 0; i < 20; i++) {
    if (!sim.running) break;
    sim.startCycle();
    const snap = sim.snapshot();
    for (let dieIndex = snap.dice.length - 1; dieIndex >= 0 && sim.running; dieIndex--) {
      sim.spendDie('grind', 0); // pool shrinks by one each spend; always take index 0
    }
    sim.endCycle();
  }

  return sim.snapshot();
}

describe('snapshot/restore round trip', () => {
  it('restore(snapshot()) reproduces an identical RunState', () => {
    const bus = new EventBus();
    const sim = new Sim(bus, content, 42);
    sim.startCycle();
    sim.spendDie('grind', 0);

    const snap = sim.snapshot();
    const sim2 = new Sim(bus, content, 999, snap);
    expect(sim2.snapshot()).toEqual(snap);
  });

  it('snapshot is a deep copy — mutating it does not affect the live sim', () => {
    const bus = new EventBus();
    const sim = new Sim(bus, content, 1);
    sim.startCycle();
    const snap = sim.snapshot();
    snap.dice.push(9);
    snap.flags.push('tampered');

    expect(sim.snapshot().dice).not.toContain(9);
    expect(sim.snapshot().flags).not.toContain('tampered');
  });

  it('restore fully replaces state, including nested clocks/flags', () => {
    const bus = new EventBus();
    const sim = new Sim(bus, content, 1);
    sim.startCycle();
    sim.spendDie('grind', 0);

    const before = sim.snapshot();
    // mutate live sim further
    sim.startCycle();
    sim.spendDie('grind', 0);
    expect(sim.snapshot()).not.toEqual(before);

    sim.restore(before);
    expect(sim.snapshot()).toEqual(before);
  });
});

describe('scripted 20-cycle run', () => {
  it('runs to completion (or run-end) touching only sim/ and core/EventBus, ending in a defined state', () => {
    const final = runTwentyCycles(1234);

    expect(final.cycle).toBeGreaterThan(0);
    expect(final.cycle).toBeLessThanOrEqual(20);
    expect(final.condition).toBeGreaterThanOrEqual(0);
    expect(final.condition).toBeLessThanOrEqual(100);
    expect(final.energy).toBeGreaterThanOrEqual(0);
    expect(final.energy).toBeLessThanOrEqual(5);
    // Fully spent each cycle before endCycle — unless the run ended mid-cycle,
    // which now happens on the win too (last drive) and leaves dice in hand.
    if (final.ended === null) expect(final.dice).toEqual([]);
    expect([null, 'condition', 'authored']).toContain(final.ended);
  });

  it('same seed + same actions produces an identical outcome', () => {
    const a = runTwentyCycles(555);
    const b = runTwentyCycles(555);
    expect(a).toEqual(b);
  });

  it('different seeds can diverge', () => {
    const a = runTwentyCycles(1);
    const b = runTwentyCycles(2);
    // Not a strict guarantee for all possible seeds, but true for these two.
    expect(a).not.toEqual(b);
  });
});
