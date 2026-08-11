/**
 * Condition / Energy / Cred: clamp to RESOURCE_MAX, mutate RunState, emit
 * 'resource:changed'. This is also the single place condition-hits-zero is
 * checked, so every path that touches condition (slot outcome, upkeep)
 * gets run-ending behavior for free.
 */

import type { EventBus } from '../core/EventBus';
import { RESOURCE_MAX, type ResourceKind, type RunState } from './types';

export function clampResource(kind: ResourceKind, value: number): number {
  return Math.max(0, Math.min(RESOURCE_MAX[kind], value));
}

export function applyResourceDelta(
  state: RunState,
  bus: EventBus,
  kind: ResourceKind,
  delta: number,
): void {
  const from = kind === 'condition' ? state.condition : kind === 'energy' ? state.energy : state.cred;
  const to = clampResource(kind, from + delta);
  if (to === from) return;

  if (kind === 'condition') state.condition = to;
  else if (kind === 'energy') state.energy = to;
  else state.cred = to;

  bus.emit('resource:changed', { kind, from, to });

  if (kind === 'condition' && to <= 0 && state.ended === null) {
    state.ended = 'condition';
    bus.emit('run:ended', { reason: 'condition' });
  }
}
