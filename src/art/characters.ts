// Characters: 16×32 frames, drawn in layers (legs, body/coat, arms, head, hair, accessory) from a
// small "look" description. Five directions are drawn (S, SE, E, NE, N); SW/W/NW mirror SE/E/NE.
// Each direction has 2 idle and 4 walk frames. The player carries an emissive rig-glow pixel.
import type { Atlas, Ctx2D } from '../render/Atlas';
import type { Facing } from '../world/Player';
import { P, dim, mix } from './palette';
import { hline, px, rect, vline } from './pixel';

export const FRAME_W = 16;
export const FRAME_H = 32;
export const DIRS = 5;
export const IDLE_FRAMES = 2;
export const WALK_FRAMES = 4;

type Hair = 'short' | 'long' | 'bald' | 'mohawk' | 'bun' | 'hood' | 'cap' | 'helmet' | 'hardhat' | 'headband';
type Coat = 'jacket' | 'longcoat' | 'apron' | 'vest' | 'suit' | 'labcoat' | 'shawl' | 'raincoat';
type Accessory = 'glasses' | 'backpack' | 'umbrella' | 'bag' | 'cybereye' | 'none';

export interface Look {
  id: string;
  skin: string;
  hair: string;
  hairStyle: Hair;
  coat: string;
  coatStyle: Coat;
  trim: string;
  pants: string;
  shoes: string;
  accessory: Accessory;
  /** Emissive accent colour (player rig glow, visors, eye implants). */
  glow?: string;
}

export const CHARACTERS: readonly Look[] = [
  { id: 'player', skin: P.steel3, hair: P.night1, hairStyle: 'hood', coat: P.cloth2, coatStyle: 'jacket', trim: P.cyan, pants: P.cloth0, shoes: P.night0, accessory: 'none', glow: P.cyan },
  { id: 'kudo', skin: P.skin1, hair: P.bone, hairStyle: 'headband', coat: P.paper, coatStyle: 'apron', trim: P.red, pants: P.cloth1, shoes: P.night0, accessory: 'none' },
  { id: 'ide', skin: P.skin2, hair: P.night0, hairStyle: 'bun', coat: P.bone, coatStyle: 'labcoat', trim: P.teal, pants: P.cloth0, shoes: P.night1, accessory: 'cybereye', glow: P.red },
  { id: 'oye', skin: P.skin0, hair: P.night0, hairStyle: 'hardhat', coat: P.amber, coatStyle: 'vest', trim: P.lime, pants: P.tile0, shoes: P.rust0, accessory: 'none' },
  { id: 'marrow', skin: P.skin2, hair: P.night1, hairStyle: 'cap', coat: P.fog, coatStyle: 'apron', trim: P.cyan, pants: P.steel0, shoes: P.ink, accessory: 'none' },
  { id: 'sel', skin: P.skin1, hair: P.night0, hairStyle: 'headband', coat: P.steel1, coatStyle: 'vest', trim: P.teal, pants: P.cloth0, shoes: P.night0, accessory: 'backpack' },
  { id: 'tide', skin: P.skin0, hair: P.night0, hairStyle: 'hardhat', coat: P.rust1, coatStyle: 'jacket', trim: P.amber, pants: P.night1, shoes: P.rust0, accessory: 'none' },
];

const archetypes: readonly [Omit<Look, 'id' | 'coat' | 'trim'> & { name: string }, [string, string], [string, string]][] = [
  [{ name: 'salaryman', skin: P.skin2, hair: P.night0, hairStyle: 'short', coatStyle: 'suit', pants: P.night1, shoes: P.ink, accessory: 'umbrella' }, [P.steel1, P.cyan], [P.cloth1, P.pink]],
  [{ name: 'courier', skin: P.skin1, hair: P.night0, hairStyle: 'helmet', coatStyle: 'jacket', pants: P.cloth0, shoes: P.night0, accessory: 'backpack', glow: P.lime }, [P.teal, P.lime], [P.red, P.amber]],
  [{ name: 'punk', skin: P.skin3, hair: P.magenta, hairStyle: 'mohawk', coatStyle: 'jacket', pants: P.night1, shoes: P.ink, accessory: 'none' }, [P.night2, P.pink], [P.rust1, P.cyan]],
  [{ name: 'elder', skin: P.skin1, hair: P.fog, hairStyle: 'bun', coatStyle: 'shawl', pants: P.cloth1, shoes: P.night0, accessory: 'bag' }, [P.moss1, P.amber], [P.violet, P.warm]],
  [{ name: 'worker', skin: P.skin0, hair: P.night0, hairStyle: 'cap', coatStyle: 'vest', pants: P.tile0, shoes: P.rust0, accessory: 'none' }, [P.amber, P.paper], [P.lime, P.paper]],
  [{ name: 'student', skin: P.skin2, hair: P.night1, hairStyle: 'long', coatStyle: 'jacket', pants: P.cloth0, shoes: P.paper, accessory: 'bag' }, [P.tile1, P.paper], [P.night2, P.red]],
  [{ name: 'raincoat', skin: P.skin3, hair: P.rust1, hairStyle: 'hood', coatStyle: 'raincoat', pants: P.cloth1, shoes: P.night0, accessory: 'none' }, [P.fog, P.cyan], [P.warm, P.pink]],
  [{ name: 'chromer', skin: P.steel2, hair: P.night0, hairStyle: 'bald', coatStyle: 'longcoat', pants: P.night0, shoes: P.ink, accessory: 'glasses', glow: P.magenta }, [P.cloth0, P.magenta], [P.rust0, P.teal]],
];

export const PEDESTRIANS: readonly Look[] = archetypes.flatMap(([base, a, b]) =>
  [a, b].map(([coat, trim], i): Look => {
    const { name, ...rest } = base;
    return { ...rest, id: `${name}.${i}`, coat, trim };
  }),
);

export const ALL_LOOKS: readonly Look[] = [...CHARACTERS, ...PEDESTRIANS];

export type AnimState = 'idle' | 'walk';

export function characterFrameNames(id: string): string[] {
  const out: string[] = [];
  for (let d = 0; d < DIRS; d++) {
    for (let i = 0; i < IDLE_FRAMES; i++) out.push(`${id}:${d}:idle${i}`);
    for (let i = 0; i < WALK_FRAMES; i++) out.push(`${id}:${d}:walk${i}`);
  }
  return out;
}

// facing (0 = S, clockwise) → [drawn direction, mirrored]
const FACING_TO_DIR: readonly (readonly [number, boolean])[] = [
  [0, false],
  [1, true],
  [2, true],
  [3, true],
  [4, false],
  [3, false],
  [2, false],
  [1, false],
];

export function characterFrame(id: string, facing: Facing, state: AnimState, frame: number): { name: string; flipX: boolean } {
  const max = state === 'idle' ? IDLE_FRAMES : WALK_FRAMES;
  if (!Number.isInteger(frame) || frame < 0 || frame >= max) throw new Error(`characterFrame: ${state} frame ${frame} out of range`);
  const [dir, flipX] = FACING_TO_DIR[facing] as readonly [number, boolean];
  return { name: `${id}:${dir}:${state}${frame}`, flipX };
}

// ---------------------------------------------------------------------------------------------

interface Pose {
  bob: number;
  /** Per-leg lift in pixels (front/back views) or stride offset (side views). */
  legA: number;
  legB: number;
  armA: number;
  armB: number;
}

function poseFor(state: AnimState, i: number): Pose {
  if (state === 'idle') return { bob: i === 1 ? 1 : 0, legA: 0, legB: 0, armA: 0, armB: 0 };
  const table: Pose[] = [
    { bob: 0, legA: 2, legB: -2, armA: -1, armB: 1 },
    { bob: -1, legA: 0, legB: 0, armA: 0, armB: 0 },
    { bob: 0, legA: -2, legB: 2, armA: 1, armB: -1 },
    { bob: -1, legA: 0, legB: 0, armA: 0, armB: 0 },
  ];
  return table[i] as Pose;
}

function legs(c: Ctx2D, L: Look, dir: number, p: Pose): void {
  const top = 22;
  if (dir === 2) {
    // side: stride
    const back = dim(L.pants, 0.3);
    rect(c, 7 + p.legB, top, 2, 8, back);
    rect(c, 7 + p.legB, 30, 3, 2, dim(L.shoes, 0.2));
    rect(c, 7 + p.legA, top, 2, 8, L.pants);
    rect(c, 7 + p.legA, 30, 3, 2, L.shoes);
    return;
  }
  const liftA = p.legA > 0 ? 1 : 0;
  const liftB = p.legB > 0 ? 1 : 0;
  const [xa, xb] = dir === 1 || dir === 3 ? [6, 9] : [5, 9];
  rect(c, xa, top, 2, 8 - liftA, L.pants);
  rect(c, xa, 30 - liftA, 2, 2, L.shoes);
  rect(c, xb, top, 2, 8 - liftB, dim(L.pants, 0.15));
  rect(c, xb, 30 - liftB, 2, 2, L.shoes);
}

function torso(c: Ctx2D, L: Look, dir: number, y: number): void {
  const [x, w] = dir === 2 ? [6, 4] : dir === 0 || dir === 4 ? [4, 8] : [5, 6];
  const coatLen: Record<Coat, number> = { jacket: 10, longcoat: 15, apron: 10, vest: 10, suit: 11, labcoat: 15, shawl: 9, raincoat: 14 };
  const len = coatLen[L.coatStyle];
  const shade = dim(L.coat, 0.25);
  if (L.coatStyle === 'shawl' || L.coatStyle === 'apron' || L.coatStyle === 'vest') {
    // shirt under it
    rect(c, x, y, w, 10, L.coatStyle === 'vest' ? P.cloth1 : P.cloth2);
  }
  if (L.coatStyle === 'apron') {
    rect(c, x, y, w, 10, P.cloth2);
    if (dir !== 4) rect(c, x + (dir === 2 ? 2 : 1), y + 3, dir === 2 ? 2 : w - 2, 12, L.coat);
    hline(c, x, y + 4, w, L.trim);
  } else if (L.coatStyle === 'vest') {
    rect(c, x, y, w, 9, L.coat);
    hline(c, x, y + 5, w, L.trim);
    if (dir === 0) vline(c, x + (w >> 1), y, 9, dim(L.coat, 0.3));
  } else if (L.coatStyle === 'shawl') {
    rect(c, x - 1, y, w + 2, 5, L.coat);
    hline(c, x - 1, y + 4, w + 2, L.trim);
  } else {
    rect(c, x, y, w, len, L.coat);
    if (len > 10) rect(c, x, y + 10, w, len - 10, shade);
    vline(c, x + w - 1, y, len, shade);
    if (dir === 0 || dir === 1) {
      const zip = dir === 0 ? x + (w >> 1) : x + w - 2;
      vline(c, zip, y + 1, len - 1, L.coatStyle === 'suit' ? P.paper : L.trim);
      if (L.coatStyle === 'suit') px(c, zip, y + 2, P.red);
    }
    if (L.coatStyle === 'raincoat') {
      // translucent sheen
      for (let k = 1; k < len; k += 3) px(c, x + 1, y + k, mix(L.coat, P.white, 0.5));
    }
  }
  hline(c, x, y, w, mix(L.coat, P.white, 0.15));
}

function arms(c: Ctx2D, L: Look, dir: number, y: number, p: Pose): void {
  const sleeve = L.coatStyle === 'vest' || L.coatStyle === 'apron' ? P.cloth2 : dim(L.coat, 0.1);
  if (dir === 2) {
    const hx = 8 + p.armA;
    vline(c, 8, y + 1, 6, sleeve);
    rect(c, hx, y + 7, 1, 2, sleeve);
    px(c, hx, y + 9, L.skin);
    return;
  }
  const [xl, xr] = dir === 0 || dir === 4 ? [3, 12] : [4, 11];
  rect(c, xl, y + 1, 1, 7 + (p.armA > 0 ? 1 : 0), sleeve);
  rect(c, xr, y + 1, 1, 7 + (p.armB > 0 ? 1 : 0), dim(sleeve, 0.2));
  if (dir !== 4) {
    px(c, xl, y + 8 + (p.armA > 0 ? 1 : 0), L.skin);
    px(c, xr, y + 8 + (p.armB > 0 ? 1 : 0), L.skin);
  }
}

function head(c: Ctx2D, e: Ctx2D, L: Look, dir: number, y: number): void {
  const [x, w] = dir === 2 ? [6, 5] : [5, 6];
  rect(c, x, y, w, 6, L.skin);
  hline(c, x, y + 5, w, dim(L.skin, 0.2));
  rect(c, 7, y + 6, 2, 1, dim(L.skin, 0.3)); // neck
  if (dir === 4) return;
  const eye = P.ink;
  if (dir === 0) {
    px(c, 6, y + 3, eye);
    px(c, 9, y + 3, eye);
  } else if (dir === 1) {
    px(c, 8, y + 3, eye);
    px(c, 10, y + 3, eye);
  } else if (dir === 2) {
    px(c, 9, y + 3, eye);
    px(c, 11, y + 4, L.skin);
  } else if (dir === 3) {
    px(c, 10, y + 3, dim(L.skin, 0.3));
  }
  if (L.accessory === 'cybereye' && L.glow && dir <= 2) {
    const ex = dir === 0 ? 9 : dir === 1 ? 10 : 9;
    px(c, ex, y + 3, L.glow);
    px(e, ex, y + 3, L.glow);
  }
  if (L.accessory === 'glasses' && dir <= 2) {
    const g = L.glow ?? P.steel2;
    const gx = dir === 0 ? 5 : dir === 1 ? 7 : 8;
    hline(c, gx, y + 3, dir === 2 ? 3 : 6 - (dir === 1 ? 1 : 0), g);
    if (L.glow) hline(e, gx, y + 3, dir === 2 ? 3 : 5, dim(L.glow, 0.3));
  }
}

function hair(c: Ctx2D, e: Ctx2D, L: Look, dir: number, y: number): void {
  const h = L.hair;
  const [x, w] = dir === 2 ? [6, 5] : [5, 6];
  const back = dir === 4;
  const hd = dim(h, 0.25);
  switch (L.hairStyle) {
    case 'bald':
      hline(c, x + 1, y, w - 2, mix(L.skin, P.white, 0.3));
      break;
    case 'short':
    case 'headband':
    case 'bun':
      rect(c, x, y - 1, w, 2, h);
      if (back) rect(c, x, y, w, 4, h);
      else if (dir === 2) rect(c, x, y, 2, 3, h);
      else {
        vline(c, x, y, 2, hd);
        vline(c, x + w - 1, y, 2, hd);
      }
      if (L.hairStyle === 'headband') hline(c, x, y + 1, w, L.trim);
      if (L.hairStyle === 'bun') rect(c, dir === 2 ? x : x + 2, y - 3, 2, 2, h);
      break;
    case 'long':
      rect(c, x, y - 1, w, 2, h);
      if (back) rect(c, x, y, w, 8, h);
      else {
        rect(c, x - (dir === 0 ? 0 : 0), y, 1, 7, hd);
        if (dir !== 2) rect(c, x + w - 1, y, 1, 7, hd);
        else rect(c, x, y, 2, 7, hd);
      }
      break;
    case 'mohawk':
      rect(c, dir === 2 ? x + 1 : x + 2, y - 4, dir === 2 ? 3 : 2, 4, h);
      hline(c, x, y, w, dim(L.skin, 0.15));
      break;
    case 'hood': {
      rect(c, x - 1, y - 2, w + 2, 3, L.coat);
      if (back) rect(c, x - 1, y, w + 2, 6, L.coat);
      else if (dir === 2) rect(c, x - 1, y, 3, 6, L.coat);
      else {
        vline(c, x - 1, y, 6, dim(L.coat, 0.2));
        vline(c, x + w, y, 6, dim(L.coat, 0.2));
      }
      hline(c, x - 1, y - 2, w + 2, mix(L.coat, P.white, 0.15));
      break;
    }
    case 'cap':
      rect(c, x, y - 1, w, 2, L.coat);
      if (dir === 0) hline(c, x - 1, y + 1, w + 2, dim(L.coat, 0.3));
      if (dir === 1 || dir === 2) hline(c, x + 2, y + 1, w, dim(L.coat, 0.3));
      if (back) rect(c, x, y + 1, w, 3, h);
      break;
    case 'helmet':
      rect(c, x - 1, y - 2, w + 2, 5, L.coat);
      hline(c, x - 1, y - 2, w + 2, mix(L.coat, P.white, 0.25));
      if (!back && L.glow) {
        const vx = dir === 2 ? x + 2 : x;
        const vw = dir === 2 ? 4 : w;
        hline(c, vx, y + 2, vw, L.glow);
        hline(e, vx, y + 2, vw, dim(L.glow, 0.2));
      }
      break;
    case 'hardhat':
      rect(c, x, y - 2, w, 3, L.coat);
      hline(c, x - 1, y + 1, w + 2, dim(L.coat, 0.2));
      hline(c, x, y - 2, w, mix(L.coat, P.white, 0.3));
      if (back) rect(c, x, y + 2, w, 2, h);
      break;
  }
}

function accessoryBehind(c: Ctx2D, L: Look, dir: number, y: number): void {
  if (L.accessory === 'backpack' && dir !== 4) {
    if (dir === 2) rect(c, 3, y + 1, 3, 7, L.trim);
    else if (dir === 1) rect(c, 4, y + 1, 2, 7, L.trim);
  }
}

function accessoryFront(c: Ctx2D, e: Ctx2D, L: Look, dir: number, y: number, hy: number): void {
  switch (L.accessory) {
    case 'backpack':
      if (dir === 4 || dir === 3) {
        rect(c, 5, y + 1, 6, 8, L.trim);
        hline(c, 5, y + 1, 6, mix(L.trim, P.white, 0.3));
        hline(c, 5, y + 5, 6, dim(L.trim, 0.3));
      } else if (dir === 0) {
        vline(c, 5, y, 6, dim(L.trim, 0.2));
        vline(c, 10, y, 6, dim(L.trim, 0.2));
      }
      break;
    case 'bag': {
      const bx = dir === 2 ? 5 : 11;
      rect(c, bx, y + 6, 3, 4, L.trim);
      px(c, bx + 1, y + 5, dim(L.trim, 0.3));
      break;
    }
    case 'umbrella': {
      // canopy above the head, held by the right hand
      const ux = dir === 2 ? 1 : 0;
      for (let k = 0; k < 3; k++) hline(c, ux + 2 - k, hy - 6 + k, 12 + k * 2 - 2, k === 0 ? mix(L.trim, P.white, 0.3) : L.trim);
      for (let k = ux; k < ux + 14; k += 4) px(c, k, hy - 3, dim(L.trim, 0.4));
      vline(c, ux + 7, hy - 3, 13, P.steel1);
      px(e, ux + 7, hy - 6, dim(L.trim, 0.5));
      break;
    }
    default:
      break;
  }
}

function rigGlow(c: Ctx2D, e: Ctx2D, L: Look, dir: number, hy: number): void {
  if (L.id !== 'player' || !L.glow) return;
  const spots: readonly [number, number][] = [
    [10, hy + 1],
    [6, hy + 2],
    [6, hy + 3],
    [6, hy + 3],
    [8, hy + 5],
  ];
  const [x, y] = spots[dir] as [number, number];
  px(c, x, y, L.glow);
  px(e, x, y, L.glow);
  // chest status light
  if (dir === 0 || dir === 1) {
    px(c, dir === 0 ? 6 : 7, hy + 9, L.glow);
    px(e, dir === 0 ? 6 : 7, hy + 9, dim(L.glow, 0.3));
  }
}

export function drawCharacter(c: Ctx2D, e: Ctx2D, L: Look, dir: number, state: AnimState, i: number): void {
  const p = poseFor(state, i);
  const ty = 12 + p.bob;
  const hy = 5 + p.bob;
  accessoryBehind(c, L, dir, ty);
  legs(c, L, dir, p);
  torso(c, L, dir, ty);
  arms(c, L, dir, ty, p);
  head(c, e, L, dir, hy);
  hair(c, e, L, dir, hy);
  accessoryFront(c, e, L, dir, ty, hy);
  rigGlow(c, e, L, dir, hy);
}

/** Adds every character frame to the sprite atlas (an AtlasContributor). */
export function drawCharacters(atlas: Atlas): void {
  for (const L of ALL_LOOKS) {
    for (let d = 0; d < DIRS; d++) {
      for (const [state, n] of [
        ['idle', IDLE_FRAMES],
        ['walk', WALK_FRAMES],
      ] as const) {
        for (let i = 0; i < n; i++) atlas.add(`${L.id}:${d}:${state}${i}`, FRAME_W, FRAME_H, (c, e) => drawCharacter(c, e, L, d, state, i));
      }
    }
  }
}
