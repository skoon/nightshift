/**
 * Cycle advance: rolling the dice pool at cycle start, and resolving upkeep
 * at cycle end. Advancing is always an explicit call — never a timer.
 */

import type { EventBus } from '../core/EventBus';
import type { RunState } from './types';
import { poolSize, rollDice } from './DicePool';
import { applyResourceDelta } from './Resources';

export function startCycle(state: RunState, bus: EventBus, rng: () => number): void {
  if (state.ended !== null) return;
  state.cycle += 1;
  state.dice = rollDice(rng, poolSize(state.condition));
  bus.emit('cycle:started', { cycle: state.cycle, dice: state.dice });
}

/** Energy -1; if energy was already 0, condition -1 instead. §4.1 */
export function endCycle(state: RunState, bus: EventBus): void {
  if (state.ended !== null) return;

  let energyLost = 0;
  let conditionLost = 0;
  if (state.energy > 0) {
    applyResourceDelta(state, bus, 'energy', -1);
    energyLost = 1;
  } else {
    applyResourceDelta(state, bus, 'condition', -1);
    conditionLost = 1;
  }
  bus.emit('upkeep:resolved', { energyLost, conditionLost });
  bus.emit('cycle:ended', { cycle: state.cycle });
}
