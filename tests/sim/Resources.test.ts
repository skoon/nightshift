import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { applyResourceDelta, clampResource } from '../../src/sim/Resources';
import type { RunState } from '../../src/sim/types';

function freshState(): RunState {
  return {
    version: 1,
    cycle: 0,
    condition: 50,
    energy: 3,
    cred: 10,
    dice: [],
    clocks: {},
    flags: [],
    slotUses: {},
    completedDrives: [],
    dialogue: {},
    ended: null,
  };
}

describe('clampResource', () => {
  it('clamps to [0, RESOURCE_MAX[kind]]', () => {
    expect(clampResource('condition', -5)).toBe(0);
    expect(clampResource('condition', 500)).toBe(100);
    expect(clampResource('energy', 10)).toBe(5);
    expect(clampResource('cred', -1)).toBe(0);
  });
});

describe('applyResourceDelta', () => {
  it('mutates state and emits resource:changed with the actual from/to', () => {
    const state = freshState();
    const bus = new EventBus();
    const events: unknown[] = [];
    bus.on('resource:changed', (p) => events.push(p));

    applyResourceDelta(state, bus, 'cred', 5);

    expect(state.cred).toBe(15);
    expect(events).toEqual([{ kind: 'cred', from: 10, to: 15 }]);
  });

  it('does not emit when clamping absorbs the delta entirely', () => {
    const state = freshState();
    state.energy = 5; // already at RESOURCE_MAX.energy
    const bus = new EventBus();
    let fired = false;
    bus.on('resource:changed', () => (fired = true));

    applyResourceDelta(state, bus, 'energy', 1);

    expect(state.energy).toBe(5);
    expect(fired).toBe(false);
  });

  it('condition reaching 0 ends the run exactly once', () => {
    const state = freshState();
    state.condition = 1;
    const bus = new EventBus();
    const ended: unknown[] = [];
    bus.on('run:ended', (p) => ended.push(p));

    applyResourceDelta(state, bus, 'condition', -1);
    expect(state.condition).toBe(0);
    expect(state.ended).toBe('condition');
    expect(ended).toEqual([{ reason: 'condition' }]);

    // Further condition drops (already at floor, no-op delta) must not re-fire.
    applyResourceDelta(state, bus, 'condition', -1);
    expect(ended).toHaveLength(1);
  });
});
