// Progress clocks (brief §4.2): segments that fill or regress. A full clock locks and fires once.
import type { ClockDef, ClockState } from './types';

const DELTA = /^([a-z0-9][a-z0-9-]*):([+-])([1-9][0-9]*)$/;

export function parseClockDelta(s: string): { id: string; delta: number } {
  const m = DELTA.exec(s);
  if (!m) throw new Error(`Clocks: bad clock delta "${s}" (expected "id:+n" or "id:-n")`);
  const [, id, sign, n] = m as unknown as [string, string, string, string];
  return { id, delta: (sign === '-' ? -1 : 1) * Number(n) };
}

export function initClocks(defs: readonly ClockDef[]): Record<string, ClockState> {
  return Object.fromEntries(defs.map((d) => [d.id, { value: 0, segments: d.segments, filled: false, hidden: d.hidden ?? false }]));
}

export function advanceClock(
  state: Readonly<Record<string, ClockState>>,
  id: string,
  delta: number,
): { state: Record<string, ClockState>; filled: boolean } {
  const c = state[id];
  if (!c) throw new Error(`Clocks: unknown clock "${id}"`);
  if (c.filled) return { state: { ...state }, filled: false };
  const value = Math.min(c.segments, Math.max(0, c.value + delta));
  const filled = value >= c.segments;
  return { state: { ...state, [id]: { ...c, value, filled } }, filled };
}
