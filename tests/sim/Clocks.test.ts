import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { applyClockDelta } from '../../src/sim/Clocks';
import type { ClockDef, RunState } from '../../src/sim/types';

const defs: ClockDef[] = [{ id: 'trust', label: 'Trust', segments: 4 }];

function freshState(): RunState {
  return {
    version: 1,
    cycle: 0,
    condition: 100,
    energy: 5,
    cred: 0,
    dice: [],
    clocks: {},
    flags: [],
    slotUses: {},
    completedDrives: [],
    dialogue: {},
    ended: null,
  };
}

describe('applyClockDelta', () => {
  it('fills and clamps at the top', () => {
    const state = freshState();
    const bus = new EventBus();
    const filled: unknown[] = [];
    bus.on('clock:filled', (p) => filled.push(p));

    applyClockDelta(state, bus, defs, 'trust', 10); // overshoot
    expect(state.clocks.trust).toBe(4);
    expect(filled).toEqual([{ id: 'trust' }]);
  });

  it('clock:filled fires exactly once per fill, not on subsequent no-op deltas', () => {
    const state = freshState();
    const bus = new EventBus();
    let fillCount = 0;
    bus.on('clock:filled', () => fillCount++);

    applyClockDelta(state, bus, defs, 'trust', 4); // fills
    applyClockDelta(state, bus, defs, 'trust', 1); // already full, clamped no-op
    expect(fillCount).toBe(1);
  });

  it('regresses and clamps at the bottom (0)', () => {
    const state = freshState();
    const bus = new EventBus();

    applyClockDelta(state, bus, defs, 'trust', 2);
    expect(state.clocks.trust).toBe(2);

    applyClockDelta(state, bus, defs, 'trust', -10); // undershoot
    expect(state.clocks.trust).toBe(0);
  });

  it('can regress off full and refill, firing clock:filled again', () => {
    const state = freshState();
    const bus = new EventBus();
    let fillCount = 0;
    bus.on('clock:filled', () => fillCount++);

    applyClockDelta(state, bus, defs, 'trust', 4); // fill #1
    applyClockDelta(state, bus, defs, 'trust', -1); // regress off full
    applyClockDelta(state, bus, defs, 'trust', 1); // fill #2
    expect(fillCount).toBe(2);
  });

  it('emits clock:changed with from/to/segments on real change', () => {
    const state = freshState();
    const bus = new EventBus();
    const changes: unknown[] = [];
    bus.on('clock:changed', (p) => changes.push(p));

    applyClockDelta(state, bus, defs, 'trust', 1);
    expect(changes).toEqual([{ id: 'trust', from: 0, to: 1, segments: 4 }]);
  });

  it('throws on an unknown clock id (content bug, fail fast)', () => {
    const state = freshState();
    const bus = new EventBus();
    expect(() => applyClockDelta(state, bus, defs, 'nonexistent', 1)).toThrow();
  });
});
