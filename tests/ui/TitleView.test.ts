import { describe, expect, it } from 'vitest';
import * as SaveGame from '../../src/core/SaveGame';
import type { KeyValueStore } from '../../src/core/SaveGame';
import type { DialogueSnapshot } from '../../src/narrative/DialogueGraph';
import type { RunState } from '../../src/sim/types';
import { resumableRun } from '../../src/ui/TitleView';

/** Same in-memory stand-in as SaveGame.test.ts — the Node test environment
 *  has no localStorage, which is why the store is a parameter. */
function fakeStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function run(overrides: Partial<RunState> = {}): RunState {
  return {
    version: 1,
    cycle: 4,
    condition: 62,
    energy: 3,
    cred: 11,
    dice: [],
    clocks: { 'rent-debt': 10 },
    flags: ['met-voss'],
    slotUses: {},
    completedDrives: ['square-the-ledger'],
    dialogue: {},
    ended: null,
    ...overrides,
  };
}

const dialogue: DialogueSnapshot = { openGraph: null, currentNode: null, graphs: {} };

describe('resumableRun — what CONTINUE offers', () => {
  it('is null with no save at all', () => {
    expect(resumableRun(fakeStore())).toBeNull();
  });

  it('summarises a live run for the title screen', () => {
    const store = fakeStore();
    SaveGame.save(store, 99, run(), dialogue);
    expect(resumableRun(store)).toEqual({ cycle: 4, condition: 62, drivesDone: 1 });
  });

  it('refuses a run that already ended — resuming one is a softlock, not a continue', () => {
    const store = fakeStore();
    SaveGame.save(store, 99, run({ ended: 'condition', condition: 0 }), dialogue);
    expect(resumableRun(store)).toBeNull();
  });

  it('refuses a corrupt save rather than offering a broken continue', () => {
    const store = fakeStore();
    store.setItem('nightshift:save', '{ not json');
    expect(resumableRun(store)).toBeNull();
  });

  it('is null again once the save is cleared', () => {
    const store = fakeStore();
    SaveGame.save(store, 99, run(), dialogue);
    SaveGame.clearSave(store);
    expect(resumableRun(store)).toBeNull();
  });
});
