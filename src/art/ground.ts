// Ground sheet: 16 tile types (columns) × 4 variants (rows), 32×32 texels each = 2 m at 16 texels/m.
// Each tile is seamless with itself, so a run of same-type cells reads as one surface.
import * as THREE from 'three';
import { registerTexture } from '../render/TextureRegistry';
import { P, dim, mix } from './palette';
import { frame, hline, px, rect, speckle, vline } from './pixel';

export const GROUND = { tile: 32, cols: 16, rows: 4, metersPerTile: 2 } as const;
export const GROUND_W = GROUND.tile * GROUND.cols;
export const GROUND_H = GROUND.tile * GROUND.rows;

/** Interior floor types continue after the street types in DistrictGen.TILE. */
export const FLOOR = { wood: 9, checker: 10, carpet: 11, metal: 12, tatami: 13, tar: 14, concrete: 15 } as const;

type C = CanvasRenderingContext2D;
type TileFn = (c: C, x: number, y: number, v: number) => void;
const T = GROUND.tile;

const asphalt = (c: C, x: number, y: number, v: number): void => {
  rect(c, x, y, T, T, mix(P.night2, P.concrete0, 0.5));
  speckle(c, x, y, T, T, P.night1, 0.22, 40 + v);
  speckle(c, x, y, T, T, P.concrete1, 0.08, 50 + v);
  if (v === 1) {
    // a crack
    for (let i = 0; i < 14; i++) px(c, x + 6 + i, y + 10 + Math.round(Math.sin(i * 0.8) * 2), P.ink);
  }
  if (v === 2) rect(c, x + 12, y + 18, 8, 5, dim(P.night2, 0.2));
};

const tiles: readonly TileFn[] = [
  // 0 building footprint (rooftop gravel, rarely seen)
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.concrete0);
    speckle(c, x, y, T, T, P.concrete1, 0.3, 10 + v);
  },
  // 1 road
  asphalt,
  // 2 sidewalk pavers
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.concrete1);
    for (let k = 0; k < T; k += 8) {
      hline(c, x, y + k, T, P.concrete0);
      vline(c, x + k + ((k >> 3) % 2 ? 4 : 0), y, T, P.concrete0);
    }
    speckle(c, x, y, T, T, P.concrete2, 0.06, 20 + v);
    if (v === 3) rect(c, x + 9, y + 9, 7, 7, dim(P.concrete1, 0.25));
  },
  // 3 curb
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.concrete2);
    speckle(c, x, y, T, T, P.concrete3, 0.1, 30 + v);
    speckle(c, x, y, T, T, P.concrete1, 0.12, 31 + v);
  },
  // 4 centre marking: raised studs
  (c, x, y, v) => {
    asphalt(c, x, y, v & 1);
    for (let k = 4; k < T; k += 16) {
      rect(c, x + k, y + k, 3, 3, P.warm);
      px(c, x + k + 1, y + k + 1, P.paper);
    }
  },
  // 5 alley: patched, stained concrete
  (c, x, y, v) => {
    rect(c, x, y, T, T, mix(P.concrete0, P.moss0, 0.4));
    speckle(c, x, y, T, T, P.moss1, 0.1, 60 + v);
    speckle(c, x, y, T, T, P.night1, 0.15, 61 + v);
    if (v & 1) rect(c, x + 4, y + 20, 12, 6, P.concrete1);
  },
  // 6 plaza tiles
  (c, x, y, v) => {
    for (let j = 0; j < T; j += 8) {
      for (let i = 0; i < T; i += 8) rect(c, x + i, y + j, 8, 8, ((i + j) >> 3) % 2 ? P.tile1 : P.tile0);
    }
    for (let k = 0; k < T; k += 8) {
      hline(c, x, y + k, T, P.night1);
      vline(c, x + k, y, T, P.night1);
    }
    speckle(c, x, y, T, T, P.tile2, 0.04, 70 + v);
  },
  // 7 storm grate
  (c, x, y, v) => {
    asphalt(c, x, y, v);
    rect(c, x + 8, y + 8, 16, 16, P.steel0);
    frame(c, x + 8, y + 8, 16, 16, P.steel1);
    for (let k = 10; k < 24; k += 3) hline(c, x + 9, y + k, 14, P.ink);
  },
  // 8 crosswalk paint (stripes come from alternating cells)
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.bone);
    speckle(c, x, y, T, T, mix(P.night2, P.concrete0, 0.5), 0.12 + v * 0.04, 80 + v);
  },
  // 9 wood floor
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.rust1);
    for (let k = 0; k < T; k += 4) hline(c, x, y + k, T, P.rust0);
    for (let k = 0; k < T; k += 4) vline(c, x + ((k * 7 + v * 5) % T), y + k, 4, P.rust0);
    speckle(c, x, y, T, T, P.rust2, 0.06, 90 + v);
  },
  // 10 checker tile
  (c, x, y) => {
    for (let j = 0; j < T; j += 8) for (let i = 0; i < T; i += 8) rect(c, x + i, y + j, 8, 8, ((i + j) >> 3) % 2 ? P.bone : P.steel1);
  },
  // 11 carpet
  (c, x, y, v) => {
    rect(c, x, y, T, T, mix(P.rust0, P.violet, 0.25));
    speckle(c, x, y, T, T, mix(P.rust1, P.violet, 0.3), 0.25, 110 + v);
  },
  // 12 metal plate
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.steel0);
    for (let j = 2; j < T; j += 6) for (let i = (j >> 1) % 6; i < T; i += 6) px(c, x + i, y + j, P.steel2);
    frame(c, x, y, T, T, P.night1);
    speckle(c, x, y, T, T, P.rust1, 0.04, 120 + v);
  },
  // 13 tatami
  (c, x, y, v) => {
    rect(c, x, y, T, T, mix(P.moss2, P.paper, 0.35));
    for (let k = 1; k < T; k += 2) hline(c, x, y + k, T, mix(P.moss2, P.paper, 0.25));
    frame(c, x, y, T, T, P.moss0);
    speckle(c, x, y, T, T, P.moss1, 0.03, 130 + v);
  },
  // 14 rooftop tar
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.night2);
    speckle(c, x, y, T, T, P.steel0, 0.15, 140 + v);
    if (v & 1) hline(c, x, y + 15, T, P.steel1);
  },
  // 15 concrete floor
  (c, x, y, v) => {
    rect(c, x, y, T, T, P.concrete1);
    speckle(c, x, y, T, T, P.concrete2, 0.1, 150 + v);
    speckle(c, x, y, T, T, P.concrete0, 0.1, 151 + v);
  },
];

if (tiles.length !== GROUND.cols) throw new Error('ground: tile count must equal GROUND.cols');

export function buildGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = GROUND_W;
  canvas.height = GROUND_H;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('ground: no 2D context');
  tiles.forEach((fn, col) => {
    for (let row = 0; row < GROUND.rows; row++) {
      c.save();
      c.beginPath();
      c.rect(col * T, row * T, T, T);
      c.clip();
      fn(c, col * T, row * T, row);
      c.restore();
    }
  });
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  registerTexture('ground.color', GROUND_W, GROUND_H, 4, false);
  return t;
}
