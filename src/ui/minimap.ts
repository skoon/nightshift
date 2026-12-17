// The map dialog's mini-map (pure, tested in tests/ui/minimap.test.ts). The district is drawn from its
// tile grid and turned to match the 45° camera, so up on the map is up on screen and the square
// district reads as a diamond.
import type { LocationDef } from '../sim/types';
import { TILE, type Plot } from '../world/DistrictGen';
import type { MapModel } from './screens';

export const MINIMAP_PX = 256;

// Unit ground axes of the camera (render/Camera.ts): screen-right and screen-up, as (x, z).
const S = Math.SQRT1_2;
const RIGHT = { x: S, z: -S };
const UP = { x: -S, z: -S };

type Rgb = readonly [number, number, number];
const STREET: Rgb = [70, 66, 96];
const WALK: Rgb = [104, 98, 130];
const BACKWAY: Rgb = [52, 48, 72];

export const TILE_SHADE: Readonly<Record<number, Rgb>> = {
  [TILE.building]: [18, 16, 30],
  [TILE.road]: STREET,
  [TILE.marking]: STREET,
  [TILE.grate]: STREET,
  [TILE.crosswalk]: STREET,
  [TILE.sidewalk]: WALK,
  [TILE.curb]: WALK,
  [TILE.alley]: BACKWAY,
  [TILE.plaza]: BACKWAY,
};

const scaleFor = (sizeM: number, px: number): number => px / (sizeM * Math.SQRT2);

/** World ground position → canvas pixel (v grows downward); the district centre is the canvas centre. */
export function toMap(x: number, z: number, sizeM: number, px: number): { u: number; v: number } {
  const dx = x - sizeM / 2;
  const dz = z - sizeM / 2;
  const k = scaleFor(sizeM, px);
  return { u: px / 2 + (dx * RIGHT.x + dz * RIGHT.z) * k, v: px / 2 - (dx * UP.x + dz * UP.z) * k };
}

/** RGBA for a px × px canvas: each pixel shows the tile under its centre; outside the district is clear. */
export function minimapPixels(tiles: Uint8Array, tilesW: number, sizeM: number, px: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px * px * 4);
  const k = scaleFor(sizeM, px);
  const cell = sizeM / tilesW;
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const a = (x + 0.5 - px / 2) / k;
      const b = (px / 2 - (y + 0.5)) / k;
      const wx = sizeM / 2 + a * RIGHT.x + b * UP.x;
      const wz = sizeM / 2 + a * RIGHT.z + b * UP.z;
      if (wx < 0 || wz < 0 || wx >= sizeM || wz >= sizeM) continue;
      const t = (tiles[Math.floor(wz / cell) * tilesW + Math.floor(wx / cell)] as number) & 0x0f;
      const shade = TILE_SHADE[t];
      if (!shade) throw new Error(`minimapPixels: no shade for tile ${t}`);
      const i = (y * px + x) * 4;
      out[i] = shade[0];
      out[i + 1] = shade[1];
      out[i + 2] = shade[2];
      out[i + 3] = 255;
    }
  }
  return out;
}

export interface MinimapMarker {
  id: string;
  u: number;
  v: number;
  known: boolean;
  /** The travel key, '•' for a known place past the ninth key, '?' for a place not yet visited. */
  label: string;
  /** Null until the place is known: the map never names a place you haven't found. */
  name: string | null;
  here: boolean;
}

export interface MinimapModel {
  px: number;
  markers: MinimapMarker[];
  /** Your dot on the street; null indoors, where the place you're in is highlighted instead. */
  you: { u: number; v: number } | null;
}

/** One marker per location at its door, labelled from the map list's travel keys. */
export function minimapModel(
  locations: readonly LocationDef[],
  plots: readonly Plot[],
  places: MapModel['places'],
  here: string | null,
  player: { x: number; z: number } | null,
  sizeM: number,
  px: number,
): MinimapModel {
  const markers = [...locations]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((l): MinimapMarker => {
      const plot = plots.find((p) => p.id === l.id);
      if (!plot) throw new Error(`minimapModel: no plot for location "${l.id}"`);
      const place = places.find((p) => p.id === l.id);
      return {
        id: l.id,
        ...toMap(plot.doorCell.x, plot.doorCell.z, sizeM, px),
        known: place !== undefined,
        label: place ? (place.key ?? '•') : '?',
        name: place ? l.name : null,
        here: l.id === here,
      };
    });
  return { px, markers, you: player ? toMap(player.x, player.z, sizeM, px) : null };
}
