import { describe, expect, it } from 'vitest';
import { describe as describeCond, evaluate } from '../../src/sim/Conditions';
import type { Condition, Labels, SimSnapshot } from '../../src/sim/types';

const snap = (over: Partial<SimSnapshot> = {}): SimSnapshot => ({
  cycle: 1,
  hour: 20,
  phase: 'shift',
  resources: { condition: 60, energy: 2, cred: 5 },
  dice: [],
  clocks: { 'kudo-trust': { value: 4, segments: 6, filled: false, hidden: false } },
  drives: { counter: 'active', paper: 'locked' },
  flags: ['met-kudo'],
  slotUses: {},
  runEnded: null,
  ...over,
});

const labels: Labels = {
  clock: (id) => ({ 'kudo-trust': "Kudo's trust", heat: 'Heat' })[id] ?? id,
  drive: (id) => ({ counter: 'A Seat at the Counter' })[id] ?? id,
  flag: (id) => ({ 'met-kudo': 'met Kudo' })[id] ?? id,
};

describe('evaluate', () => {
  it('checks clock bounds inclusively', () => {
    const at = (c: Condition): boolean => evaluate(c, snap());
    expect(at({ clock: 'kudo-trust', min: 4 })).toBe(true);
    expect(at({ clock: 'kudo-trust', min: 5 })).toBe(false);
    expect(at({ clock: 'kudo-trust', max: 4 })).toBe(true);
    expect(at({ clock: 'kudo-trust', max: 3 })).toBe(false);
    expect(at({ clock: 'kudo-trust', min: 3, max: 5 })).toBe(true);
  });

  it('checks resource bounds inclusively', () => {
    expect(evaluate({ resource: 'cred', min: 5 }, snap())).toBe(true);
    expect(evaluate({ resource: 'cred', min: 6 }, snap())).toBe(false);
    expect(evaluate({ resource: 'energy', max: 1 }, snap())).toBe(false);
    expect(evaluate({ resource: 'energy', max: 2 }, snap())).toBe(true);
  });

  it('checks flags set and unset', () => {
    expect(evaluate({ flag: 'met-kudo' }, snap())).toBe(true);
    expect(evaluate({ flag: 'met-kudo', set: false }, snap())).toBe(false);
    expect(evaluate({ flag: 'met-ide', set: false }, snap())).toBe(true);
    expect(evaluate({ flag: 'met-ide' }, snap())).toBe(false);
  });

  it('checks drive status', () => {
    expect(evaluate({ drive: 'counter', status: 'active' }, snap())).toBe(true);
    expect(evaluate({ drive: 'counter', status: 'complete' }, snap())).toBe(false);
    expect(evaluate({ drive: 'paper', status: 'active' }, snap())).toBe(false);
  });

  it('nests all, any and not', () => {
    const c: Condition = {
      all: [{ flag: 'met-kudo' }, { any: [{ resource: 'cred', min: 100 }, { not: { clock: 'kudo-trust', max: 2 } }] }],
    };
    expect(evaluate(c, snap())).toBe(true);
    expect(evaluate(c, snap({ flags: [] }))).toBe(false);
    expect(evaluate({ all: [] }, snap())).toBe(true);
    expect(evaluate({ any: [] }, snap())).toBe(false);
  });

  it('fails loudly on an unknown clock or drive', () => {
    expect(() => evaluate({ clock: 'nope', min: 1 }, snap())).toThrow(/unknown clock/);
    expect(() => evaluate({ drive: 'nope', status: 'active' }, snap())).toThrow(/unknown drive/);
  });
});

describe('describe', () => {
  it('renders readable requirements', () => {
    expect(describeCond({ clock: 'kudo-trust', min: 4 }, labels)).toBe("Kudo's trust 4+");
    expect(describeCond({ clock: 'heat', max: 2 }, labels)).toBe('Heat 2 or less');
    expect(describeCond({ clock: 'heat', min: 1, max: 3 }, labels)).toBe('Heat 1–3');
    expect(describeCond({ resource: 'cred', min: 10 }, labels)).toBe('10+ cred');
    expect(describeCond({ flag: 'met-kudo' }, labels)).toBe('met Kudo');
    expect(describeCond({ flag: 'met-kudo', set: false }, labels)).toBe('not met Kudo');
    expect(describeCond({ drive: 'counter', status: 'complete' }, labels)).toBe('A Seat at the Counter complete');
  });

  it('joins a nested all with " and " and an any with " or "', () => {
    const c: Condition = { all: [{ clock: 'kudo-trust', min: 4 }, { any: [{ flag: 'met-kudo' }, { resource: 'cred', min: 10 }] }] };
    expect(describeCond(c, labels)).toBe("Kudo's trust 4+ and (met Kudo or 10+ cred)");
    expect(describeCond({ not: { flag: 'met-kudo' } }, labels)).toBe('not (met Kudo)');
  });
});
