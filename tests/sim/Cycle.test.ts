import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { endCycle, startCycle } from '../../src/sim/Cycle';
import { mulberry32 } from '../../src/sim/DicePool';
import type { RunState } from '../../src/sim/types';

function freshState(overrides: Partial<RunState> = {}): RunState {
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
    ...overrides,
  };
}

describe('startCycle', () => {
  it('increments cycle, rolls a pool sized by condition, and emits cycle:started', () => {
    const state = freshState({ condition: 45 }); // poolSize -> floor(45/20)+1 = 3
    const bus = new EventBus();
    const started: { cycle: number; dice: readonly number[] }[] = [];
    bus.on('cycle:started', (p) => started.push(p));

    startCycle(state, bus, mulberry32(1));

    expect(state.cycle).toBe(1);
    expect(state.dice).toHaveLength(3);
    expect(started).toEqual([{ cycle: 1, dice: state.dice }]);
  });

  it('is a no-op once the run has ended', () => {
    const state = freshState({ ended: 'condition' });
    const bus = new EventBus();
    startCycle(state, bus, mulberry32(1));
    expect(state.cycle).toBe(0);
  });
});

describe('endCycle upkeep', () => {
  it('spends energy first: energy -1, condition untouched', () => {
    const state = freshState({ energy: 3, condition: 50 });
    const bus = new EventBus();
    const upkeep: { energyLost: number; conditionLost: number }[] = [];
    bus.on('upkeep:resolved', (p) => upkeep.push(p));

    endCycle(state, bus);

    expect(state.energy).toBe(2);
    expect(state.condition).toBe(50);
    expect(upkeep).toEqual([{ energyLost: 1, conditionLost: 0 }]);
  });

  it('when energy is already 0, condition takes the hit instead', () => {
    const state = freshState({ energy: 0, condition: 50 });
    const bus = new EventBus();
    const upkeep: { energyLost: number; conditionLost: number }[] = [];
    bus.on('upkeep:resolved', (p) => upkeep.push(p));

    endCycle(state, bus);

    expect(state.energy).toBe(0);
    expect(state.condition).toBe(49);
    expect(upkeep).toEqual([{ energyLost: 0, conditionLost: 1 }]);
  });

  it('condition reaching 0 via upkeep ends the run', () => {
    const state = freshState({ energy: 0, condition: 1 });
    const bus = new EventBus();
    const ended: unknown[] = [];
    bus.on('run:ended', (p) => ended.push(p));

    endCycle(state, bus);

    expect(state.condition).toBe(0);
    expect(state.ended).toBe('condition');
    expect(ended).toEqual([{ reason: 'condition' }]);
  });

  it('is a no-op once the run has ended (no further upkeep or events)', () => {
    const state = freshState({ ended: 'condition', energy: 5, condition: 0 });
    const bus = new EventBus();
    let fired = false;
    bus.on('upkeep:resolved', () => (fired = true));

    endCycle(state, bus);

    expect(state.energy).toBe(5); // untouched
    expect(fired).toBe(false);
  });

  it('emits cycle:ended', () => {
    const state = freshState();
    const bus = new EventBus();
    const ended: { cycle: number }[] = [];
    bus.on('cycle:ended', (p) => ended.push(p));

    endCycle(state, bus);

    expect(ended).toEqual([{ cycle: 0 }]);
  });
});
