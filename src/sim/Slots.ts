// Whether a slot can take a die right now, and why not (the UI shows the reason).
import { describe as describeCondition, evaluate } from './Conditions';
import type { Labels, SimSnapshot, SlotDef } from './types';

export const DEFAULT_USES_PER_CYCLE = 1;

export function usesLeft(slot: SlotDef, s: SimSnapshot): number {
  return (slot.usesPerCycle ?? DEFAULT_USES_PER_CYCLE) - (s.slotUses[slot.id] ?? 0);
}

/** null when the slot is open; otherwise a player-facing reason. */
export function slotBlock(slot: SlotDef, s: SimSnapshot, labels?: Labels): string | null {
  if (slot.unlockIf && !evaluate(slot.unlockIf, s)) {
    return labels ? `locked: needs ${describeCondition(slot.unlockIf, labels)}` : 'locked';
  }
  if (usesLeft(slot, s) <= 0) return 'already worked this shift';
  return null;
}
