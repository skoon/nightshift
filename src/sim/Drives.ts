/**
 * Drives complete when every clock in `completeWhen` is full. Completion is
 * recorded in RunState.completedDrives, which also guards against emitting
 * 'drive:completed' more than once for the same drive.
 */

import type { EventBus } from '../core/EventBus';
import type { ClockDef, DriveDef, RunState } from './types';

export function checkDrives(
  state: RunState,
  bus: EventBus,
  driveDefs: readonly DriveDef[],
  clockDefs: readonly ClockDef[],
): void {
  for (const drive of driveDefs) {
    if (state.completedDrives.includes(drive.id)) continue;

    const complete = drive.completeWhen.every((id) => {
      const def = clockDefs.find((c) => c.id === id);
      if (!def) throw new Error(`checkDrives: unknown clock "${id}" in drive "${drive.id}"`);
      return (state.clocks[id] ?? 0) >= def.segments;
    });

    if (complete) {
      state.completedDrives.push(drive.id);
      bus.emit('drive:completed', { id: drive.id });
    }
  }
}
