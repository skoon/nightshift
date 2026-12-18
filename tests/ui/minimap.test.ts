import { describe, expect, it } from 'vitest';
import { PUDDLE_BIT, TILE } from '../../src/world/DistrictGen';
import type { LocationDef } from '../../src/sim/types';
import type { Plot } from '../../src/world/DistrictGen';
import type { MapModel } from '../../src/ui/screens';
import { MINIMAP_PX, minimapModel, minimapPixels, TILE_SHADE, toMap } from '../../src/ui/minimap';

const S45 = Math.SQRT1_2;

describe('toMap', () => {
  it('puts the district centre at the canvas centre', () => {
    const p = toMap(64, 64, 128, 256);
    expect(p.u).toBeCloseTo(128, 10);
    expect(p.v).toBeCloseTo(128, 10);
  });

  it('turns the map to match the camera: screen-up is up on the map', () => {
    const p = toMap(64 - 10 * S45, 64 - 10 * S45, 128, 256);
    expect(p.v).toBeLessThan(128);
    expect(p.u).toBeCloseTo(128, 10);
  });

  it('turns the map to match the camera: screen-right is right on the map', () => {
    const p = toMap(64 + 10 * S45, 64 - 10 * S45, 128, 256);
    expect(p.u).toBeGreaterThan(128);
    expect(p.v).toBeCloseTo(128, 10);
  });

  it('keeps all four district corners inside the canvas', () => {
    for (const [x, z] of [[0, 0], [128, 0], [0, 128], [128, 128]] as const) {
      const p = toMap(x, z, 128, MINIMAP_PX);
      for (const c of [p.u, p.v]) {
        expect(c).toBeGreaterThanOrEqual(-1e-9);
        expect(c).toBeLessThanOrEqual(MINIMAP_PX + 1e-9);
      }
    }
  });
});

describe('minimapPixels', () => {
  // 4×4 tiles over a 2 m district: row 0 (z ∈ [0, 0.5)) is road, the rest building.
  const tiles = new Uint8Array(16).fill(TILE.building);
  for (let i = 0; i < 4; i++) tiles[i] = TILE.road;
  const px = 16;
  const rgba = (img: Uint8ClampedArray, x: number, y: number): number[] => Array.from(img.slice((y * px + x) * 4, (y * px + x) * 4 + 4));
  const opaque = (img: Uint8ClampedArray): number[][] => {
    const out: number[][] = [];
    for (let i = 0; i < img.length; i += 4) if (img[i + 3] === 255) out.push(Array.from(img.slice(i, i + 3)));
    return out;
  };

  it('returns px × px RGBA', () => {
    expect(minimapPixels(tiles, 4, 2, px)).toHaveLength(px * px * 4);
  });

  it('draws the tile under each pixel and leaves the outside of the diamond transparent', () => {
    const img = minimapPixels(tiles, 4, 2, px);
    expect(rgba(img, 8, 8)).toEqual([...TILE_SHADE[TILE.building] as readonly number[], 255]);
    expect(rgba(img, 0, 0)[3]).toBe(0);
    const street = TILE_SHADE[TILE.road] as readonly number[];
    expect(opaque(img).some((c) => c.every((v, i) => v === street[i]))).toBe(true);
  });

  it('ignores the puddle bit', () => {
    const wet = tiles.map((t) => (t === TILE.road ? t | PUDDLE_BIT : t));
    expect(minimapPixels(wet, 4, 2, px)).toEqual(minimapPixels(tiles, 4, 2, px));
  });

  it('has a shade for every tile kind, with buildings darkest', () => {
    const lum = (c: readonly number[]): number => (c[0] as number) + (c[1] as number) + (c[2] as number);
    for (const t of Object.values(TILE)) expect(TILE_SHADE[t], `tile ${t}`).toBeDefined();
    for (const t of Object.values(TILE)) if (t !== TILE.building) expect(lum(TILE_SHADE[t] as readonly number[])).toBeGreaterThan(lum(TILE_SHADE[TILE.building] as readonly number[]));
  });
});

describe('minimapModel', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'];
  const locations = ids.map((id) => ({ id, name: `Place ${id.toUpperCase()}` }) as unknown as LocationDef);
  const plots = ids.map((id, i) => ({ id, doorCell: { x: 10 + i, z: 20 } }) as unknown as Plot);
  const place = (id: string, key: string | null, here = false): MapModel['places'][number] => ({ id, name: `Place ${id.toUpperCase()}`, key, here });
  const known = [place('c', '1'), place('a', '2')];
  const model = (places = known, here: string | null = null, player: { x: number; z: number } | null = null) =>
    minimapModel(locations, plots, places, here, player, 128, MINIMAP_PX);

  it('gives every location one marker, ordered by id, at its door', () => {
    const m = model();
    expect(m.px).toBe(MINIMAP_PX);
    expect(m.markers.map((k) => k.id)).toEqual(ids);
    const b = m.markers[1];
    const at = toMap(11, 20, 128, MINIMAP_PX);
    expect(b?.u).toBeCloseTo(at.u, 10);
    expect(b?.v).toBeCloseTo(at.v, 10);
  });

  it('marks only the locations it is given', () => {
    const m = minimapModel(locations.slice(0, 2), plots, [], null, null, 128, MINIMAP_PX);
    expect(m.markers.map((k) => k.id)).toEqual(['a', 'b']);
  });

  it('labels a known place with its travel key and name', () => {
    const c = model().markers.find((k) => k.id === 'c');
    expect(c).toMatchObject({ known: true, label: '1', name: 'Place C', here: false });
  });

  it('shows an unvisited place as an unnamed "?"', () => {
    const b = model().markers.find((k) => k.id === 'b');
    expect(b).toMatchObject({ known: false, label: '?', name: null, here: false });
  });

  it('marks a known place past the ninth key with a dot', () => {
    const j = model([...known, place('j', null)]).markers.find((k) => k.id === 'j');
    expect(j).toMatchObject({ known: true, label: '•', name: 'Place J' });
  });

  it('highlights only the place you are in', () => {
    const m = model(known, 'a');
    expect(m.markers.filter((k) => k.here).map((k) => k.id)).toEqual(['a']);
  });

  it('shows you on the street, and not at all indoors', () => {
    expect(model().you).toBeNull();
    const you = model(known, null, { x: 64, z: 64 }).you;
    expect(you?.u).toBeCloseTo(MINIMAP_PX / 2, 10);
    expect(you?.v).toBeCloseTo(MINIMAP_PX / 2, 10);
  });

  it('fails loudly when a location has no plot', () => {
    expect(() => minimapModel([...locations, { id: 'x', name: 'X' } as unknown as LocationDef], plots, known, null, null, 128, MINIMAP_PX)).toThrow(
      /minimapModel: no plot for location "x"/,
    );
  });
});
