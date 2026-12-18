import { describe, expect, it } from 'vitest';
import atmosphere from '../../src/content/district-01/atmosphere.json';
import params from '../../src/content/district-01/district.json';
import { mergeDistricts, type DistrictFolder } from '../../src/content/merge';
import type { DistrictParams } from '../../src/world/DistrictGen';

const band = (text: string): { text: string } => ({ text });

function folder(id: string, n: string): DistrictFolder {
  return {
    meta: { id, name: `District ${n}`, setting: 'somewhere wet', moodClock: `clock-${n}`, sky: { top: '#000000', horizon: '#111111', glow: '#222222' } },
    params: { ...(params as DistrictParams), spawnPlot: `loc-${n}` },
    atmosphere,
    locations: [{ id: `loc-${n}`, name: `Place ${n}`, blurb: 'b', plot: 'door', interior: null, speaker: null, dialogue: null, slots: [`slot-${n}`], shop: [] }],
    slots: [{ id: `slot-${n}`, location: `loc-${n}`, label: 'Work', risk: 'safe', unlockIf: null, outcomes: { positive: band('p'), neutral: band('n'), negative: band('x') } }],
    clocks: [{ id: `clock-${n}`, label: 'Clock', segments: 4 }],
    drives: [{ id: `drive-${n}`, label: 'Drive', summary: 's', clocks: [`clock-${n}`], unlockIf: null, completeWhen: { clock: `clock-${n}`, min: 4 } }],
    flags: { [`flag-${n}`]: 'a flag' },
    speakers: { [`person-${n}`]: { name: 'Person' } },
    barks: { archetypes: ['vendor'], barks: [{ archetype: 'vendor', text: 'Fish.' }] },
    interiors: [],
    dialogue: [{ id: `talk-${n}`, nodes: { start: { speaker: `person-${n}`, text: 'Hi.', end: true } } }],
  };
}

const shared = { speakers: { narrator: { name: '', italic: true } } };

describe('mergeDistricts', () => {
  it('merges two folders into one sim namespace', () => {
    const m = mergeDistricts([folder('district-02', '2'), folder('district-01', '1')], shared);
    expect(m.districts.map((d) => d.meta.id)).toEqual(['district-01', 'district-02']);
    expect(m.simContent.slots.map((s) => s.id)).toEqual(['slot-1', 'slot-2']);
    expect(m.simContent.clocks.map((c) => c.id)).toEqual(['clock-1', 'clock-2']);
    expect(m.simContent.drives.map((d) => d.id)).toEqual(['drive-1', 'drive-2']);
    expect(m.simContent.locations.map((l) => l.id)).toEqual(['loc-1', 'loc-2']);
    expect(Object.keys(m.flags)).toEqual(['flag-1', 'flag-2']);
    expect(Object.keys(m.speakers).sort()).toEqual(['narrator', 'person-1', 'person-2']);
    expect([...m.dialogue.keys()]).toEqual(['talk-1', 'talk-2']);
  });

  it('rejects a flag declared in two districts', () => {
    const b = folder('district-02', '2');
    b.flags = { 'met-x': 'x' };
    const a = folder('district-01', '1');
    a.flags = { 'met-x': 'x' };
    expect(() => mergeDistricts([a, b], shared)).toThrow(/duplicate flag "met-x"/);
  });

  it('rejects a location id reused across districts', () => {
    const a = folder('district-01', '1');
    const b = folder('district-02', '2');
    a.locations = [{ ...(a.locations[0] as DistrictFolder['locations'][number]), id: 'a', slots: [] }];
    b.locations = [{ ...(b.locations[0] as DistrictFolder['locations'][number]), id: 'a', slots: [] }];
    expect(() => mergeDistricts([a, b], shared)).toThrow(/duplicate location "a"/);
  });

  it('rejects a district speaker that shadows a shared one', () => {
    const a = folder('district-01', '1');
    a.speakers = { narrator: { name: 'Bob' } };
    expect(() => mergeDistricts([a], shared)).toThrow(/duplicate speaker "narrator"/);
  });

  it("keeps each district's own locations, slots, clocks, drives, keyframes and plot requests", () => {
    const m = mergeDistricts([folder('district-01', '1'), folder('district-02', '2')], shared);
    const d2 = m.districts[1];
    expect(d2?.plotRequests).toEqual([{ id: 'loc-2', kind: 'door' }]);
    expect(d2?.locations.map((l) => l.id)).toEqual(['loc-2']);
    expect(d2?.slots.map((s) => s.id)).toEqual(['slot-2']);
    expect(d2?.clocks.map((c) => c.id)).toEqual(['clock-2']);
    expect(d2?.drives.map((d) => d.id)).toEqual(['drive-2']);
    expect(d2?.keyframes[0]?.hour).toBe(20);
  });
});
