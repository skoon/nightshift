// Per-cycle rain, from the run seed: every shift is wet, some are drizzle and some are downpours.
import { Rng } from '../core/Rng.ts';

export type RainKind = 'drizzle' | 'steady' | 'downpour';

export interface Weather {
  kind: RainKind;
  /** Rain sheet opacity and ripple rate, 0.25–1. */
  rain: number;
  /** Ground sheen, 0.5–1. */
  wet: number;
}

export function weatherForCycle(seed: number, cycle: number): Weather {
  const rng = Rng.fromSeed(`weather:${seed}:${cycle}`);
  const roll = rng.next();
  const kind: RainKind = roll < 0.2 ? 'drizzle' : roll < 0.75 ? 'steady' : 'downpour';
  const rain = kind === 'drizzle' ? rng.range(0.25, 0.4) : kind === 'steady' ? rng.range(0.45, 0.75) : rng.range(0.8, 1);
  return { kind, rain, wet: Math.min(1, 0.55 + rain * 0.45) };
}
