// d6 pool: rolling, spending, and the risk-tier band table (brief §4.1).
import type { Rng } from '../core/Rng';
import type { Balance, Band, DieState, Risk } from './types';

const BANDS: readonly Band[] = ['negative', 'neutral', 'positive'];

export function bandFor(value: number, risk: Risk, bands: Balance['bands']): Band {
  if (!Number.isInteger(value) || value < 1 || value > 6) throw new Error(`DicePool: die value ${value} is not 1–6`);
  for (const band of BANDS) {
    const [lo, hi] = bands[risk][band];
    if (value >= lo && value <= hi) return band;
  }
  throw new Error(`DicePool: no ${risk} band covers ${value}`);
}

export function rollPool(n: number, rng: Rng): DieState[] {
  return Array.from({ length: n }, () => ({ value: rng.int(1, 6), spent: false }));
}

export function spend(dice: readonly DieState[], i: number): DieState[] {
  const die = dice[i];
  if (!die) throw new Error(`DicePool: no die ${i}`);
  if (die.spent) throw new Error(`DicePool: die ${i} already spent`);
  return dice.map((d, j) => (j === i ? { ...d, spent: true } : d));
}
