import { describe, expect, it } from 'vitest';
import * as SaveGame from '../../src/core/SaveGame';
import type { KeyValueStore } from '../../src/core/SaveGame';
import type { DialogueSnapshot } from '../../src/narrative/DialogueGraph';
import type { RunState } from '../../src/sim/types';

/** In-memory stand-in for `localStorage` — Node's vitest environment has no
 *  functional localStorage global, and SaveGame takes the store as a
 *  parameter for exactly this reason. */
function fakeStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function freshRun(overrides: Partial<RunState> = {}): RunState {
  return {
    version: 1,
    cycle: 3,
    condition: 78,
    energy: 2,
    cred: 14,
    dice: [4, 6, 1],
    clocks: { 'kudo-trust': 3, heat: 1 },
    flags: ['met-kudo', 'voss-work-unlocked'],
    slotUses: { 'kudo-dishwash': 2 },
    completedDrives: [],
    dialogue: {},
    ended: null,
    ...overrides,
  };
}

function freshDialogue(): DialogueSnapshot {
  return {
    openGraph: 'kudo-thread',
    currentNode: 'work-offer',
    graphs: {
      'kudo-thread': { visitedOnceNodes: ['start'], consumedOnceChoices: ['start#2'] },
    },
  };
}

describe('SaveGame round trip', () => {
  it('save -> load restores an identical RunState and DialogueSnapshot', () => {
    const store = fakeStore();
    const run = freshRun();
    const dialogue = freshDialogue();

    SaveGame.save(store, 12345, run, dialogue);
    const loaded = SaveGame.load(store);

    expect(loaded).not.toBeNull();
    expect(loaded!.seed).toBe(12345);
    expect(loaded!.run).toEqual(run);
    expect(loaded!.dialogue).toEqual(dialogue);
  });

  it('preserves a run that has ended', () => {
    const store = fakeStore();
    const run = freshRun({ ended: 'condition', condition: 0 });
    SaveGame.save(store, 1, run, freshDialogue());

    const loaded = SaveGame.load(store);
    expect(loaded!.run.ended).toBe('condition');
  });

  it('hasSave / clearSave reflect store state', () => {
    const store = fakeStore();
    expect(SaveGame.hasSave(store)).toBe(false);
    SaveGame.save(store, 1, freshRun(), freshDialogue());
    expect(SaveGame.hasSave(store)).toBe(true);
    SaveGame.clearSave(store);
    expect(SaveGame.hasSave(store)).toBe(false);
  });
});

describe('SaveGame defensive loading', () => {
  it('returns null when there is no save', () => {
    expect(SaveGame.load(fakeStore())).toBeNull();
  });

  it('returns null on corrupt JSON rather than throwing', () => {
    const store = fakeStore();
    store.setItem('nightshift:save', '{not valid json');
    expect(() => SaveGame.load(store)).not.toThrow();
    expect(SaveGame.load(store)).toBeNull();
  });

  it('returns null on well-formed JSON that is not a save payload', () => {
    const store = fakeStore();
    store.setItem('nightshift:save', JSON.stringify({ hello: 'world' }));
    expect(SaveGame.load(store)).toBeNull();
  });

  it('refuses a payload from a different version instead of loading it', () => {
    const store = fakeStore();
    const staleRun = freshRun();
    store.setItem(
      'nightshift:save',
      JSON.stringify({ version: SaveGame.SAVE_VERSION + 1, seed: 1, run: staleRun, dialogue: freshDialogue() }),
    );
    expect(SaveGame.load(store)).toBeNull();
  });
});
