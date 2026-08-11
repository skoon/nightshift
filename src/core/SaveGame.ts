/**
 * localStorage save/load (§3, §7 M5). The payload is versioned; a version
 * mismatch is refused outright rather than risking a crash trying to load a
 * shape from an older build.
 *
 * The storage backend is injected (`KeyValueStore`) rather than reaching for
 * the `localStorage` global directly, so this is unit-testable under plain
 * Node/vitest without a DOM — callers pass the real `localStorage` in the
 * browser (see main.ts).
 *
 * ponytail: only the RNG *seed* is persisted, not mulberry32's internal
 * stream position (DicePool doesn't expose it, and extending it is out of
 * this milestone's file scope). A loaded run's future dice draws restart
 * from that seed rather than continuing whatever position an unsaved session
 * would be at. Harmless — nothing depends on matching an unsaved session,
 * and reloading the same save always replays identically — but worth
 * revisiting if a later milestone wants bit-exact replay across a save.
 */

import type { DialogueSnapshot } from '../narrative/DialogueGraph';
import type { RunState } from '../sim/types';

export const SAVE_VERSION = 1;
const KEY = 'nightshift:save';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SavePayload {
  readonly version: number;
  readonly seed: number;
  readonly run: RunState;
  readonly dialogue: DialogueSnapshot;
}

function isRunStateShaped(v: unknown): v is RunState {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.version === 'number' &&
    typeof r.cycle === 'number' &&
    typeof r.condition === 'number' &&
    typeof r.energy === 'number' &&
    typeof r.cred === 'number' &&
    Array.isArray(r.dice) &&
    typeof r.clocks === 'object' &&
    r.clocks !== null &&
    Array.isArray(r.flags) &&
    typeof r.slotUses === 'object' &&
    r.slotUses !== null &&
    Array.isArray(r.completedDrives) &&
    typeof r.dialogue === 'object' &&
    r.dialogue !== null &&
    (r.ended === null || typeof r.ended === 'string')
  );
}

function isPayloadShaped(v: unknown): v is SavePayload {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.version === 'number' &&
    typeof p.seed === 'number' &&
    isRunStateShaped(p.run) &&
    typeof p.dialogue === 'object' &&
    p.dialogue !== null
  );
}

export function save(store: KeyValueStore, seed: number, run: RunState, dialogue: DialogueSnapshot): void {
  const payload: SavePayload = { version: SAVE_VERSION, seed, run, dialogue };
  store.setItem(KEY, JSON.stringify(payload));
}

/** Never throws: corrupt JSON, a payload that doesn't look right, or a
 *  version mismatch all just return null so the caller falls back to a
 *  fresh run instead of crashing. */
export function load(store: KeyValueStore): SavePayload | null {
  const raw = store.getItem(KEY);
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPayloadShaped(parsed)) return null;
  if (parsed.version !== SAVE_VERSION) return null;
  return parsed;
}

export function hasSave(store: KeyValueStore): boolean {
  return store.getItem(KEY) !== null;
}

export function clearSave(store: KeyValueStore): void {
  store.removeItem(KEY);
}
