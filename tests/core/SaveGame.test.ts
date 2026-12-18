import { describe, expect, it } from 'vitest';
import { loadGame, saveGame, SAVE_KEY, type SaveStorage, type SaveV2 } from '../../src/core/SaveGame';

class MemoryStorage implements SaveStorage {
  readonly data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

const save = (): SaveV2 => ({
  version: 2,
  district: 'district-01',
  savedAt: '2026-12-16T02:00:00.000Z',
  seed: 1234,
  sim: {
    cycle: 3,
    phase: 'shift',
    resources: { condition: 60, energy: 2, cred: 9 },
    dice: [
      { value: 4, spent: true },
      { value: 2, spent: false },
    ],
    clocks: { 'kudo-trust': 3, heat: 1 },
    flags: ['met-kudo'],
    slotUses: { 'kudo-dishes': 1 },
    runEnded: null,
    completedDrives: [],
    rng: [1, 2, 3, 4],
  },
  scene: 'clinic',
  player: { x: 4.5, z: 3.25, facing: 3 },
  returnPlot: 'ide-clinic',
  dialogue: { graph: 'ide', node: 'beacon-talk', visited: ['beacon-talk', 'start'], taken: ['start#1'] },
  discovered: ['kudo-stand', 'ide-clinic'],
  memory: { kudo: { visited: ['start', 'work'], taken: ['start#3'] } },
});

const v1 = (): Record<string, unknown> => {
  const { district: _d, ...rest } = save();
  return { ...rest, version: 1 };
};

describe('SaveGame', () => {
  it('migrates a v1 save to v2 in District 01', () => {
    const st = new MemoryStorage();
    st.setItem(SAVE_KEY, JSON.stringify(v1()));
    const r = loadGame(st);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.version).toBe(2);
    expect(r.save.district).toBe('district-01');
    expect(r.save).toEqual(save());
  });

  it('rejects a v2 save with no district', () => {
    const st = new MemoryStorage();
    const { district: _d, ...rest } = save();
    st.setItem(SAVE_KEY, JSON.stringify(rest));
    const r = loadGame(st);
    expect(!r.ok && r.error).toMatch(/bad district/);
  });

  it('round-trips a v2 save in District 03', () => {
    const st = new MemoryStorage();
    const s = { ...save(), district: 'district-03', scene: 'exterior', returnPlot: null };
    expect(saveGame(s, st)).toEqual({ ok: true });
    expect(loadGame(st)).toEqual({ ok: true, save: s });
  });

  it('round-trips a mid-conversation save deep-equal', () => {
    const st = new MemoryStorage();
    expect(saveGame(save(), st)).toEqual({ ok: true });
    expect(loadGame(st)).toEqual({ ok: true, save: save() });
  });

  it('reports no save as "none"', () => {
    expect(loadGame(new MemoryStorage())).toEqual({ ok: false, error: 'none' });
  });

  it("says a truncated save can't be read", () => {
    const st = new MemoryStorage();
    saveGame(save(), st);
    st.setItem(SAVE_KEY, (st.getItem(SAVE_KEY) as string).slice(0, 40));
    const r = loadGame(st);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/can't be read/);
  });

  it('rejects an unsupported version', () => {
    const st = new MemoryStorage();
    st.setItem(SAVE_KEY, JSON.stringify({ ...save(), version: 99 }));
    const r = loadGame(st);
    expect(!r.ok && r.error).toMatch(/unsupported save version 99/);
  });

  it('rejects wrong field types anywhere in the save', () => {
    const cases: unknown[] = [
      { ...save(), seed: '1234' },
      { ...save(), player: { x: 1, z: 'two', facing: 0 } },
      { ...save(), sim: { ...save().sim, rng: [1, 2, 3] } },
      { ...save(), sim: { ...save().sim, phase: 'nap' } },
      { ...save(), sim: { ...save().sim, dice: [{ value: '4', spent: true }] } },
      { ...save(), dialogue: { graph: 'ide', node: 5, visited: [], taken: [] } },
      { ...save(), discovered: 'kudo-stand' },
      { ...save(), memory: { kudo: { visited: 'start', taken: [] } } },
    ];
    for (const c of cases) {
      const st = new MemoryStorage();
      st.setItem(SAVE_KEY, JSON.stringify(c));
      const r = loadGame(st);
      expect(r.ok, JSON.stringify(c).slice(0, 80)).toBe(false);
    }
  });

  it('surfaces a storage write failure instead of throwing', () => {
    const full: SaveStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('quota exceeded', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    const r = saveGame(save(), full);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/quota/i);
  });
});
