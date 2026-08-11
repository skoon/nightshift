/**
 * Location slots: unlock gating (Requirement), the `uses` cap, and spending
 * a rolled die on a slot (band lookup via RISK_BANDS, applying the band's
 * Outcome effects, emitting 'die:spent').
 */

import type { EventBus } from '../core/EventBus';
import { RISK_BANDS, type DriveDef, type ClockDef, type LocationId, type Requirement, type RunState, type SlotDef, type SlotId } from './types';
import { applyResourceDelta } from './Resources';
import { applyClockDelta } from './Clocks';
import { checkDrives } from './Drives';

export function meetsRequirement(
  state: RunState,
  req: Requirement | null | undefined,
  driveDefs: readonly DriveDef[],
): boolean {
  if (!req) return true;

  if (req.clockAtLeast) {
    for (const [id, min] of Object.entries(req.clockAtLeast)) {
      if ((state.clocks[id] ?? 0) < min) return false;
    }
  }
  if (req.clockAtMost) {
    for (const [id, max] of Object.entries(req.clockAtMost)) {
      if ((state.clocks[id] ?? 0) > max) return false;
    }
  }
  if (req.resourceAtLeast) {
    if (req.resourceAtLeast.condition !== undefined && state.condition < req.resourceAtLeast.condition) return false;
    if (req.resourceAtLeast.energy !== undefined && state.energy < req.resourceAtLeast.energy) return false;
    if (req.resourceAtLeast.cred !== undefined && state.cred < req.resourceAtLeast.cred) return false;
  }
  if (req.flags) {
    for (const f of req.flags) if (!state.flags.includes(f)) return false;
  }
  if (req.notFlags) {
    for (const f of req.notFlags) if (state.flags.includes(f)) return false;
  }
  if (req.driveActive) {
    const drive = driveDefs.find((d) => d.id === req.driveActive);
    if (!drive) return false;
    if (state.completedDrives.includes(drive.id)) return false;
    if (!drive.clocks.some((id) => (state.clocks[id] ?? 0) > 0)) return false;
  }

  return true;
}

function hasUsesLeft(state: RunState, def: SlotDef): boolean {
  const cap = def.uses ?? 0;
  if (cap <= 0) return true;
  return (state.slotUses[def.id] ?? 0) < cap;
}

export function availableSlots(
  state: RunState,
  slotDefs: readonly SlotDef[],
  driveDefs: readonly DriveDef[],
  location: LocationId,
): SlotDef[] {
  return slotDefs.filter(
    (def) => def.location === location && meetsRequirement(state, def.unlockIf, driveDefs) && hasUsesLeft(state, def),
  );
}

export function spendDie(
  state: RunState,
  bus: EventBus,
  slotDefs: readonly SlotDef[],
  clockDefs: readonly ClockDef[],
  driveDefs: readonly DriveDef[],
  slotId: SlotId,
  dieIndex: number,
): void {
  const def = slotDefs.find((d) => d.id === slotId);
  if (!def) throw new Error(`spendDie: unknown slot "${slotId}"`);
  if (dieIndex < 0 || dieIndex >= state.dice.length) {
    throw new RangeError(`spendDie: die index ${dieIndex} out of range (pool size ${state.dice.length})`);
  }
  if (!meetsRequirement(state, def.unlockIf, driveDefs)) {
    throw new Error(`spendDie: slot "${slotId}" is locked`);
  }
  if (!hasUsesLeft(state, def)) {
    throw new Error(`spendDie: slot "${slotId}" has no uses left`);
  }

  const value = state.dice[dieIndex];
  const band = RISK_BANDS[def.risk][value - 1];
  const outcome = def.outcomes[band];

  if (outcome.condition) applyResourceDelta(state, bus, 'condition', outcome.condition);
  if (outcome.energy) applyResourceDelta(state, bus, 'energy', outcome.energy);
  if (outcome.cred) applyResourceDelta(state, bus, 'cred', outcome.cred);
  if (outcome.clocks) {
    for (const [id, delta] of Object.entries(outcome.clocks)) {
      applyClockDelta(state, bus, clockDefs, id, delta);
    }
  }
  for (const f of outcome.flags ?? []) {
    if (!state.flags.includes(f)) state.flags.push(f);
  }

  state.slotUses[slotId] = (state.slotUses[slotId] ?? 0) + 1;
  state.dice.splice(dieIndex, 1);

  bus.emit('die:spent', { slot: slotId, value, band });

  checkDrives(state, bus, driveDefs, clockDefs);
}
