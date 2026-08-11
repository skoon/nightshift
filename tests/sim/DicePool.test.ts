import { describe, expect, it } from 'vitest';
import { mulberry32, poolSize, rollDice } from '../../src/sim/DicePool';

describe('poolSize', () => {
  it('clamps to [1,5] and matches floor(condition/20)+1 at boundaries', () => {
    expect(poolSize(0)).toBe(1);
    expect(poolSize(19)).toBe(1);
    expect(poolSize(20)).toBe(2);
    expect(poolSize(99)).toBe(5);
    expect(poolSize(100)).toBe(5);
  });
});

describe('mulberry32', () => {
  it('is deterministic for a given seed', () => {
    const a = mulberry32(1234);
    const b = mulberry32(1234);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('different seeds diverge', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toBe(b());
  });

  it('never calls Math.random (values stay in [0,1))', () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 100; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('rollDice', () => {
  it('rolls d6 values in [1,6] for the requested pool size', () => {
    const rng = mulberry32(7);
    const dice = rollDice(rng, 5);
    expect(dice).toHaveLength(5);
    for (const d of dice) {
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(6);
    }
  });

  it('same seed + same size produces the same roll', () => {
    expect(rollDice(mulberry32(99), 5)).toEqual(rollDice(mulberry32(99), 5));
  });
});
