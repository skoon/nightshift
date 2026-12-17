import { describe, expect, it } from 'vitest';
import {
  exteriorInteractables,
  interiorInteractables,
  nearestInteractable,
  type Interactable,
} from '../../src/game/Interaction';
import type { LocationDef } from '../../src/sim/types';
import type { Plot } from '../../src/world/DistrictGen';
import type { InteriorDef } from '../../src/world/Interior';

const npc = (x: number, z: number): Interactable => ({ kind: 'npc', speaker: 'kudo', location: 'kudo-stand', x, z });
const loc = (x: number, z: number): Interactable => ({ kind: 'location', location: 'kudo-stand', x, z });
const door = (x: number, z: number): Interactable => ({ kind: 'door', target: 'clinic', x, z, plot: null });

describe('nearestInteractable', () => {
  it('picks the nearest candidate within reach', () => {
    const a = loc(1, 0);
    const b = door(0.5, 0);
    expect(nearestInteractable({ x: 0, z: 0 }, [a, b])).toBe(b);
  });

  it('returns null when nothing is within 1.5 m', () => {
    expect(nearestInteractable({ x: 0, z: 0 }, [loc(1.6, 0), npc(0, -2)])).toBeNull();
    expect(nearestInteractable({ x: 0, z: 0 }, [])).toBeNull();
  });

  it('includes a candidate exactly at the reach limit and honours a custom reach', () => {
    expect(nearestInteractable({ x: 0, z: 0 }, [loc(1.5, 0)])).not.toBeNull();
    expect(nearestInteractable({ x: 0, z: 0 }, [loc(1, 0)], 0.8)).toBeNull();
  });

  it('breaks ties npc, then location, then door', () => {
    const n = npc(1, 0);
    const l = loc(0, 1);
    const d = door(-1, 0);
    expect(nearestInteractable({ x: 0, z: 0 }, [d, l, n])).toBe(n);
    expect(nearestInteractable({ x: 0, z: 0 }, [d, l])).toBe(l);
  });

  it('counts distances within 0.25 m of each other as a tie', () => {
    const n = npc(1.2, 0);
    const d = door(1.0, 0);
    expect(nearestInteractable({ x: 0, z: 0 }, [d, n])).toBe(n);
    expect(nearestInteractable({ x: 0, z: 0 }, [door(0.5, 0), n])?.kind).toBe('door');
  });
});

const location = (id: string, over: Partial<LocationDef> = {}): LocationDef => ({
  id,
  name: id,
  blurb: '',
  plot: 'door',
  interior: null,
  speaker: null,
  dialogue: null,
  slots: [],
  shop: [],
  ...over,
});

const plot = (id: string, x: number, z: number): Plot =>
  ({ id, kind: 'door', x, z, face: '+x', yaw: 0, doorCell: { x: x + 1, z }, lot: { x: 0, z: 0, w: 1, d: 1 } }) as unknown as Plot;

describe('exteriorInteractables', () => {
  it('makes interior plots doors and every other plot a location at its door cell', () => {
    const locs = [location('ide-clinic', { interior: 'clinic' }), location('kudo-stand', { plot: 'stall' })];
    const list = exteriorInteractables([plot('ide-clinic', 10, 5), plot('kudo-stand', 20, 5)], locs);
    expect(list).toEqual([
      { kind: 'door', target: 'clinic', x: 11, z: 5, plot: expect.objectContaining({ id: 'ide-clinic' }) },
      { kind: 'location', location: 'kudo-stand', x: 21, z: 5 },
    ]);
  });

  it('throws for a plot with no location', () => {
    expect(() => exteriorInteractables([plot('ghost', 0, 0)], [])).toThrow(/ghost/);
  });
});

describe('interiorInteractables', () => {
  const def: InteriorDef = {
    id: 'clinic',
    name: 'Clinic',
    w: 9,
    d: 7,
    floor: 'checker',
    walls: 'tiled',
    exit: { x: 7.5, z: 6.3 },
    npcs: [{ speaker: 'ide', x: 3, z: 2.4, facing: 0 }],
    props: [],
    anchors: [{ location: 'ide-clinic', x: 3, z: 3.4 }],
  };

  it('lists npcs (linked to the location they speak for), anchors and the exit', () => {
    const list = interiorInteractables(def, [location('ide-clinic', { interior: 'clinic', speaker: 'ide' })]);
    expect(list).toEqual([
      { kind: 'npc', speaker: 'ide', location: 'ide-clinic', x: 3, z: 2.4 },
      { kind: 'location', location: 'ide-clinic', x: 3, z: 3.4 },
      { kind: 'door', target: 'exterior', x: 7.5, z: 6.3, plot: null },
    ]);
  });

  it('gives an npc no location when no location names it as speaker', () => {
    const list = interiorInteractables(def, [location('ide-clinic', { interior: 'clinic' })]);
    expect(list[0]).toEqual({ kind: 'npc', speaker: 'ide', location: null, x: 3, z: 2.4 });
  });
});
