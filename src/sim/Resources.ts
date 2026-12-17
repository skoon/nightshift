// Condition, energy and cred: pool sizing, clamped deltas and end-of-cycle upkeep (brief §4.1).
import type { Balance, Effects, Resources } from './types';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function poolSize(condition: number, b: Balance): number {
  return clamp(Math.floor(condition / b.pool.conditionPerDie) + 1, b.pool.min, b.pool.max);
}

export function applyDelta(r: Resources, e: Effects, b: Balance): Resources {
  return {
    condition: clamp(r.condition + (e.condition ?? 0), 0, b.limits.conditionMax),
    energy: clamp(r.energy + (e.energy ?? 0), 0, b.limits.energyMax),
    cred: Math.max(0, r.cred + (e.cred ?? 0)),
  };
}

export function canAfford(r: Resources, cost: number): boolean {
  return r.cred >= cost;
}

/** Energy −1; if that leaves energy at 0, condition drops (brief §4.1, applied literally). */
export function resolveUpkeep(r: Resources, b: Balance): { after: Resources; energyLost: number; conditionLost: number } {
  const energy = Math.max(0, r.energy - b.upkeep.energyPerCycle);
  const energyLost = r.energy - energy;
  const conditionLost = energy === 0 ? Math.min(r.condition, b.upkeep.starvingConditionLoss) : 0;
  return { after: { ...r, energy, condition: r.condition - conditionLost }, energyLost, conditionLost };
}
