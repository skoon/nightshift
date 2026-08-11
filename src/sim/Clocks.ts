/**
 * Progress clocks. Values live on RunState.clocks, clamped to [0, segments].
 * Filling one (crossing into segments from below) emits 'clock:filled'
 * exactly once per fill; clocks may regress and refill later.
 */

import type { EventBus } from '../core/EventBus';
import type { ClockDef, ClockId, RunState } from './types';

export function applyClockDelta(
  state: RunState,
  bus: EventBus,
  clockDefs: readonly ClockDef[],
  id: ClockId,
  delta: number,
): void {
  const def = clockDefs.find((c) => c.id === id);
  if (!def) throw new Error(`applyClockDelta: unknown clock "${id}"`);

  const from = state.clocks[id] ?? 0;
  const to = Math.max(0, Math.min(def.segments, from + delta));
  if (to === from) return;

  state.clocks[id] = to;
  bus.emit('clock:changed', { id, from, to, segments: def.segments });

  if (to === def.segments && from !== def.segments) {
    bus.emit('clock:filled', { id });
  }
}
