import { describe, expect, it } from 'vitest';
import balance from '../../src/content/district-01/balance.json';
import { Rng } from '../../src/core/Rng';
import { bandFor, rollPool, spend } from '../../src/sim/DicePool';
import type { Balance, Band, Risk } from '../../src/sim/types';

const B = (balance as Balance).bands;

describe('bandFor', () => {
  const table: Record<Risk, Band[]> = {
    safe: ['negative', 'neutral', 'neutral', 'neutral', 'positive', 'positive'],
    standard: ['negative', 'negative', 'neutral', 'neutral', 'positive', 'positive'],
    dangerous: ['negative', 'negative', 'negative', 'neutral', 'neutral', 'positive'],
  };
  for (const risk of ['safe', 'standard', 'dangerous'] as const) {
    for (let v = 1; v <= 6; v++) {
      it(`${risk} ${v} → ${table[risk][v - 1]}`, () => {
        expect(bandFor(v, risk, B)).toBe(table[risk][v - 1]);
      });
    }
  }

  it('throws for a value outside 1–6', () => {
    expect(() => bandFor(0, 'safe', B)).toThrow();
    expect(() => bandFor(7, 'safe', B)).toThrow();
    expect(() => bandFor(2.5, 'safe', B)).toThrow();
  });
});

describe('rollPool', () => {
  it('rolls n unspent d6, deterministically per seed', () => {
    const a = rollPool(5, Rng.fromSeed('dice'));
    expect(a).toHaveLength(5);
    for (const d of a) {
      expect(d.spent).toBe(false);
      expect(d.value).toBeGreaterThanOrEqual(1);
      expect(d.value).toBeLessThanOrEqual(6);
      expect(Number.isInteger(d.value)).toBe(true);
    }
    expect(rollPool(5, Rng.fromSeed('dice'))).toEqual(a);
  });

  it('covers all six faces over many rolls', () => {
    const rng = Rng.fromSeed('faces');
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) for (const d of rollPool(5, rng)) seen.add(d.value);
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('spend', () => {
  it('marks one die spent without mutating the input', () => {
    const dice = [
      { value: 3, spent: false },
      { value: 5, spent: false },
    ];
    const after = spend(dice, 1);
    expect(after).toEqual([
      { value: 3, spent: false },
      { value: 5, spent: true },
    ]);
    expect(dice[1]?.spent).toBe(false);
  });

  it('throws on a spent or out-of-range die', () => {
    const dice = spend([{ value: 3, spent: false }], 0);
    expect(() => spend(dice, 0)).toThrow(/already spent/);
    expect(() => spend(dice, 1)).toThrow(/no die/);
    expect(() => spend(dice, -1)).toThrow(/no die/);
  });
});
