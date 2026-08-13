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

  // Finishing every drive is the slice's other ending, and it belongs here for
  // the same reason Condition 0 lives in Resources.applyResourceDelta: both
  // mutation paths (Slots.spendDie and Sim.applyEffects) already funnel
  // through this function, so one guard here covers every caller. Ending the
  // run in state — not just showing a card in the HUD — is what makes the
  // autosave record `ended: 'authored'`, keeps the title screen from offering
  // Continue into a finished run, and lets the audio layer hear 'run:ended'.
  if (state.ended === null && driveDefs.every((d) => state.completedDrives.includes(d.id))) {
    state.ended = 'authored';
    bus.emit('run:ended', { reason: 'authored' });
  }
}
