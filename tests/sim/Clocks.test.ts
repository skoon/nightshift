import { describe, expect, it } from 'vitest';
import { advanceClock, initClocks, parseClockDelta } from '../../src/sim/Clocks';
import type { ClockDef } from '../../src/sim/types';

const defs: ClockDef[] = [
  { id: 'kudo-trust', label: "Kudo's trust", segments: 6, onFill: 'kudo-back-room' },
  { id: 'heat', label: 'Heat', segments: 4, hidden: true },
];

describe('parseClockDelta', () => {
  it('parses signed deltas', () => {
    expect(parseClockDelta('kudo-trust:+1')).toEqual({ id: 'kudo-trust', delta: 1 });
    expect(parseClockDelta('heat:-2')).toEqual({ id: 'heat', delta: -2 });
  });

  it('throws on bad syntax', () => {
    for (const bad of ['x:+a', 'x:1', 'x+1', ':+1', 'x:+', 'x:+1.5', 'x:+0']) expect(() => parseClockDelta(bad)).toThrow();
  });
});

describe('initClocks', () => {
  it('starts every clock empty with its segments and visibility', () => {
    expect(initClocks(defs)).toEqual({
      'kudo-trust': { value: 0, segments: 6, filled: false, hidden: false },
      heat: { value: 0, segments: 4, filled: false, hidden: true },
    });
  });
});

describe('advanceClock', () => {
  it('caps at its segments and reports the fill exactly once', () => {
    let s = initClocks(defs);
    const a = advanceClock(s, 'kudo-trust', 4);
    expect(a.filled).toBe(false);
    s = a.state;
    const b = advanceClock(s, 'kudo-trust', 3);
    expect(b.filled).toBe(true);
    expect(b.state['kudo-trust']).toEqual({ value: 6, segments: 6, filled: true, hidden: false });
    const c = advanceClock(b.state, 'kudo-trust', 1);
    expect(c.filled).toBe(false);
    expect(c.state['kudo-trust']?.value).toBe(6);
  });

  it('locks a filled clock against regress', () => {
    const full = advanceClock(initClocks(defs), 'heat', 4).state;
    expect(advanceClock(full, 'heat', -1).state.heat?.value).toBe(4);
  });

  it('floors regress at 0', () => {
    const one = advanceClock(initClocks(defs), 'heat', 1).state;
    expect(advanceClock(one, 'heat', -2).state.heat?.value).toBe(0);
  });

  it('does not mutate the input state', () => {
    const s = initClocks(defs);
    advanceClock(s, 'heat', 2);
    expect(s.heat?.value).toBe(0);
  });

  it('throws on an unknown clock', () => {
    expect(() => advanceClock(initClocks(defs), 'nope', 1)).toThrow(/unknown clock/);
  });
});
