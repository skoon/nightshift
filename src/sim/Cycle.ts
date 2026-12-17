// Shift phases: awaitingRoll → (roll) → shift → (end shift: upkeep) → awaitingRoll of the next cycle.
import type { SimSnapshot } from './types';

export type Phase = SimSnapshot['phase'];

/** null when the command may run in this phase; otherwise the rejection reason. */
export function phaseBlock(command: 'roll' | 'assign' | 'end' | 'buy' | 'effects', phase: Phase): string | null {
  if (phase === 'ended') return 'the run has ended';
  if (command === 'roll' && phase !== 'awaitingRoll') return 'already rolled this shift';
  if ((command === 'assign' || command === 'end') && phase !== 'shift') return 'roll the dice to start the shift first';
  return null;
}
