import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { applyClockDelta } from '../../src/sim/Clocks';
import { checkDrives } from '../../src/sim/Drives';
import type { ClockDef, DriveDef, RunState } from '../../src/sim/types';

const clockDefs: ClockDef[] = [
  { id: 'a', label: 'A', segments: 2 },
  { id: 'b', label: 'B', segments: 3 },
];
const driveDefs: DriveDef[] = [
  { id: 'drive-1', label: 'Drive One', blurb: '', clocks: ['a', 'b'], completeWhen: ['a', 'b'] },
];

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

describe('checkDrives', () => {
  it('does not complete until every completeWhen clock is full', () => {
    const state = freshState();
    const bus = new EventBus();
    applyClockDelta(state, bus, clockDefs, 'a', 2); // full
    checkDrives(state, bus, driveDefs, clockDefs);
    expect(state.completedDrives).toEqual([]);
  });

  it('completes and emits drive:completed exactly once, never twice', () => {
    const state = freshState();
    const bus = new EventBus();
    const completed: unknown[] = [];
    bus.on('drive:completed', (p) => completed.push(p));

    applyClockDelta(state, bus, clockDefs, 'a', 2);
    applyClockDelta(state, bus, clockDefs, 'b', 3);
    checkDrives(state, bus, driveDefs, clockDefs);
    checkDrives(state, bus, driveDefs, clockDefs); // called again
    checkDrives(state, bus, driveDefs, clockDefs); // and again

    expect(state.completedDrives).toEqual(['drive-1']);
    expect(completed).toEqual([{ id: 'drive-1' }]);
  });

  it('stays completed even if a clock later regresses', () => {
    const state = freshState();
    const bus = new EventBus();
    applyClockDelta(state, bus, clockDefs, 'a', 2);
    applyClockDelta(state, bus, clockDefs, 'b', 3);
    checkDrives(state, bus, driveDefs, clockDefs);

    applyClockDelta(state, bus, clockDefs, 'a', -2); // regress
    checkDrives(state, bus, driveDefs, clockDefs);

    expect(state.completedDrives).toEqual(['drive-1']);
  });
});
