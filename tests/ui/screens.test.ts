import { describe, expect, it } from 'vitest';
import type { LoadResult, SaveV2 } from '../../src/core/SaveGame';
import type { LocationDef } from '../../src/sim/types';
import { mapModel, restoreFailedModel, titleModel } from '../../src/ui/screens';

const save = { version: 2, district: 'district-01', savedAt: '2026-12-16T00:00:00Z', seed: 1, sim: { cycle: 4, runEnded: null } } as unknown as SaveV2;

describe('titleModel', () => {
  it('offers Continue with the saved cycle when the save loads', () => {
    const m = titleModel({ ok: true, save });
    expect(m.canContinue).toBe(true);
    expect(m.continueLabel).toBe('Continue: cycle 4');
    expect(m.note).toBeNull();
    expect(m.newLabel).toBe('New shift (replaces your saved run)');
  });

  it('does not offer to continue a run that already ended (Condition 0)', () => {
    const dead = { ...save, sim: { cycle: 9, runEnded: { reason: 'condition' } } } as unknown as SaveV2;
    const m = titleModel({ ok: true, save: dead });
    expect(m.canContinue).toBe(false);
    expect(m.continueLabel).toBeNull();
    expect(m.note).toBe('Your last run ended at cycle 9 (Condition 0). Start a new shift.');
    expect(m.newLabel).toBe('New shift');
  });

  it('reports a save that loaded but could not be restored, and offers only a new shift', () => {
    const m = restoreFailedModel('Sim.restore: unknown clock "old-clock"');
    expect(m).toEqual({
      canContinue: false,
      continueLabel: null,
      note: 'Your saved run couldn\'t be restored (Sim.restore: unknown clock "old-clock"). It may be from an older build. A new shift will replace it.',
      newLabel: 'New shift',
    });
  });

  it('hides Continue and says nothing when there is no save', () => {
    const m = titleModel({ ok: false, error: 'none' });
    expect(m).toEqual({ canContinue: false, continueLabel: null, note: null, newLabel: 'New shift' });
  });

  it('explains an unreadable save instead of hiding it silently', () => {
    const r: LoadResult = { ok: false, error: "the save can't be read (no version)" };
    const m = titleModel(r);
    expect(m.canContinue).toBe(false);
    expect(m.note).toBe("Your last run couldn't be loaded: the save can't be read (no version). A new shift will replace it.");
    expect(m.newLabel).toBe('New shift');
  });
});

const loc = (id: string, name: string): LocationDef => ({ id, name, blurb: '', plot: 'door', interior: null, speaker: null, dialogue: null, slots: [], shop: [] });
const LOCS = [loc('the-vent', 'The Vent'), loc('kudo-stand', "Kudo's Noodles"), loc('ide-clinic', 'Ide Clinic'), loc('pump-station', 'Pump Station')];

const DISTRICTS = [
  { id: 'district-01', name: 'District 01 · Lantern Sump' },
  { id: 'district-02', name: 'District 02 · Cold Market' },
];
const ALL = new Set([...LOCS.map((l) => l.id), 'fish-auction']);
const map = (locations: LocationDef[], discovered: Set<string>, here: string | null, current = 'district-01') =>
  mapModel(DISTRICTS, current, locations, discovered, here, ALL);

describe('mapModel', () => {
  it('lists every district and marks the current one', () => {
    expect(map(LOCS, new Set(), null).districts).toEqual([
      { id: 'district-01', name: 'District 01 · Lantern Sump', current: true },
      { id: 'district-02', name: 'District 02 · Cold Market', current: false },
    ]);
    expect(map([], new Set(), null, 'district-02').districts.map((d) => d.current)).toEqual([false, true]);
  });

  it('lists only discovered places, sorted by name, with travel keys and the one you are at', () => {
    const m = map(LOCS, new Set(['kudo-stand', 'the-vent', 'ide-clinic']), 'the-vent');
    expect(m.places).toEqual([
      { id: 'ide-clinic', name: 'Ide Clinic', key: '1', here: false },
      { id: 'kudo-stand', name: "Kudo's Noodles", key: '2', here: false },
      { id: 'the-vent', name: 'The Vent', key: '3', here: true },
    ]);
  });

  it("lists only the current district's discovered places, keyed 1–9 within it", () => {
    const m = map([loc('fish-auction', 'The Dawn Auction')], new Set(['kudo-stand', 'fish-auction']), null, 'district-02');
    expect(m.places).toEqual([{ id: 'fish-auction', name: 'The Dawn Auction', key: '1', here: false }]);
  });

  it('throws on a discovered id no district has, rather than drawing a blank row', () => {
    expect(() => map(LOCS, new Set(['nowhere']), null)).toThrow(/nowhere/);
  });

  it('gives keys 1–9 only, so a tenth place has no key but is still listed', () => {
    const many = Array.from({ length: 10 }, (_, i) => loc(`p${i}`, `Place ${String(i).padStart(2, '0')}`));
    const m = mapModel(DISTRICTS, 'district-01', many, new Set(many.map((l) => l.id)), null, new Set(many.map((l) => l.id)));
    expect(m.places.map((p) => p.key)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', null]);
  });
});
