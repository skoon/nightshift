import { describe, expect, it } from 'vitest';
import balance from '../../src/content/district-01/balance.json';
import { applyDelta, canAfford, poolSize, resolveUpkeep } from '../../src/sim/Resources';
import type { Balance, Resources } from '../../src/sim/types';

const B = balance as Balance;
const r = (condition: number, energy: number, cred: number): Resources => ({ condition, energy, cred });

describe('poolSize', () => {
  it('is floor(condition / 20) + 1 clamped to 1–5', () => {
    const cases: [number, number][] = [
      [0, 1],
      [19, 1],
      [20, 2],
      [39, 2],
      [40, 3],
      [60, 4],
      [80, 5],
      [100, 5],
    ];
    for (const [c, n] of cases) expect(poolSize(c, B)).toBe(n);
  });
});

describe('resolveUpkeep', () => {
  it('spends one energy and costs no condition while energy remains', () => {
    expect(resolveUpkeep(r(50, 3, 4), B)).toEqual({ after: r(50, 2, 4), energyLost: 1, conditionLost: 0 });
  });

  it('starves when the spend reaches energy 0', () => {
    expect(resolveUpkeep(r(50, 1, 4), B)).toEqual({ after: r(40, 0, 4), energyLost: 1, conditionLost: 10 });
  });

  it('stays at energy 0 and keeps starving', () => {
    expect(resolveUpkeep(r(50, 0, 4), B)).toEqual({ after: r(40, 0, 4), energyLost: 0, conditionLost: 10 });
  });

  it('clamps condition at 0', () => {
    expect(resolveUpkeep(r(5, 0, 0), B)).toEqual({ after: r(0, 0, 0), energyLost: 0, conditionLost: 5 });
  });
});

describe('applyDelta', () => {
  it('adds deltas and clamps to the limits', () => {
    expect(applyDelta(r(95, 4, 3), { condition: 10, energy: 3, cred: 2 }, B)).toEqual(r(100, 5, 5));
    expect(applyDelta(r(5, 1, 3), { condition: -10, energy: -2, cred: -9 }, B)).toEqual(r(0, 0, 0));
  });

  it('leaves resources untouched by effects that do not name them', () => {
    expect(applyDelta(r(50, 2, 3), { clock: 'x:+1', flags: ['a'] }, B)).toEqual(r(50, 2, 3));
  });

  it('does not mutate its input', () => {
    const before = r(50, 2, 3);
    applyDelta(before, { cred: 5 }, B);
    expect(before).toEqual(r(50, 2, 3));
  });
});

describe('canAfford', () => {
  it('compares cred to a cost', () => {
    expect(canAfford(r(50, 2, 3), 3)).toBe(true);
    expect(canAfford(r(50, 2, 3), 4)).toBe(false);
  });
});
