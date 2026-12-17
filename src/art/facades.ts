// Facade sheet: 8 styles × (upper-floor bay + street-level bay), 32×48 texels each, plus 4 roof tiles.
// Emissive sheet convention: white = window glass (lit per window by the shader), other colors =
// signage that always glows, black = nothing.
import * as THREE from 'three';
import { FACADE } from '../render/shaders/building';
import { registerTexture } from '../render/TextureRegistry';
import { P, dim, mix } from './palette';
import { dither, frame, hline, px, rect, speckle, vline } from './pixel';
import { drawText } from './font';

type C = CanvasRenderingContext2D;
const W = FACADE.tileW;
const H = FACADE.tileH;
const WIN = '#ffffff';

function glass(c: C, e: C, x: number, y: number, w: number, h: number, curtain: string): void {
  rect(c, x, y, w, h, P.night1);
  // blinds / curtain detail read through the glow
  for (let j = 1; j < h; j += 3) hline(c, x, y + j, w, curtain);
  rect(e, x, y, w, h, WIN);
}

function windowFrame(c: C, x: number, y: number, w: number, h: number, col: string, sill: string): void {
  frame(c, x - 1, y - 1, w + 2, h + 2, col);
  hline(c, x - 2, y + h + 1, w + 4, sill);
}

function grime(c: C, x: number, y: number, w: number, h: number, seed: number): void {
  speckle(c, x, y, w, h, 'rgba(0,0,0,0.18)', 0.12, seed);
}

function shutter(c: C, x: number, y: number, w: number, h: number, seed: number): void {
  rect(c, x, y, w, h, P.steel1);
  for (let j = 0; j < h; j += 2) hline(c, x, y + j, w, P.steel0);
  hline(c, x, y + h - 1, w, P.steel2);
  speckle(c, x, y, w, h, P.rust1, 0.05, seed);
}

type StyleFn = (c: C, e: C, ox: number) => void;

const styles: StyleFn[] = [
  // 0 — precast concrete panels, square windows
  (c, e, ox) => {
    rect(c, ox, 0, W, H, P.concrete2);
    hline(c, ox, 23, W, P.concrete1);
    vline(c, ox + 15, 0, H, P.concrete1);
    grime(c, ox, 0, W, H, 1);
    glass(c, e, ox + 8, 12, 14, 14, P.night2);
    windowFrame(c, ox + 8, 12, 14, 14, P.concrete3, P.concrete3);
    dither(c, ox + 8, 29, 14, 6, 'rgba(0,0,0,0.22)', 0);
    // street level: shutter with a tag
    rect(c, ox, H, W, H, P.concrete1);
    shutter(c, ox + 3, H + 14, 26, 34, 2);
    hline(c, ox + 2, H + 13, 28, P.concrete3);
    rect(c, ox + 7, H + 26, 10, 3, P.magenta);
    rect(c, ox + 9, H + 29, 12, 2, dim(P.cyan, 0.3));
  },
  // 1 — tiled apartment block with balconies
  (c, e, ox) => {
    rect(c, ox, 0, W, H, P.tile1);
    for (let j = 0; j < H; j += 4) hline(c, ox, j, W, P.tile0);
    for (let i = 0; i < W; i += 4) vline(c, ox + i, 0, H, mix(P.tile0, P.tile1, 0.5));
    glass(c, e, ox + 6, 8, 20, 22, P.cloth1);
    windowFrame(c, ox + 6, 8, 20, 22, P.steel2, P.tile2);
    rect(c, ox, 34, W, 3, P.concrete3);
    hline(c, ox, 37, W, P.concrete1);
    for (let i = 1; i < W; i += 3) vline(c, ox + i, 38, 6, P.steel2);
    hline(c, ox, 38, W, P.steel3);
    rect(c, ox + 22, 39, 4, 5, P.moss2); // potted plant
    // street level: shopfront glass
    rect(c, ox, H, W, H, P.tile0);
    rect(c, ox, H, W, 9, P.night2);
    glass(c, e, ox + 2, H + 14, 28, 26, P.night3);
    frame(c, ox + 1, H + 13, 30, 28, P.steel2);
    vline(c, ox + 16, H + 14, 26, P.steel2);
  },
  // 2 — corrugated metal, slit windows
  (c, e, ox) => {
    rect(c, ox, 0, W, H, P.steel1);
    for (let i = 0; i < W; i += 2) vline(c, ox + i, 0, H, P.steel0);
    speckle(c, ox, 0, W, H, P.rust2, 0.06, 3);
    glass(c, e, ox + 3, 18, 26, 6, P.night2);
    windowFrame(c, ox + 3, 18, 26, 6, P.steel3, P.steel3);
    rect(c, ox + 3, 30, 26, 1, P.steel3);
    // street level: garage door
    rect(c, ox, H, W, H, P.steel0);
    shutter(c, ox + 1, H + 10, 30, 38, 4);
    rect(c, ox + 1, H + 6, 30, 3, P.amber);
    rect(e, ox + 1, H + 6, 30, 3, dim(P.amber, 0.35));
  },
  // 3 — rusted brick, arched windows
  (c, e, ox) => {
    rect(c, ox, 0, W, H, P.rust1);
    for (let j = 0; j < H; j += 3) {
      hline(c, ox, j, W, P.rust0);
      for (let i = (j / 3) % 2 === 0 ? 0 : 3; i < W; i += 6) vline(c, ox + i, j, 3, P.rust0);
    }
    speckle(c, ox, 0, W, H, P.rust2, 0.08, 5);
    glass(c, e, ox + 10, 13, 12, 18, P.cloth2);
    rect(c, ox + 11, 12, 10, 1, P.night1);
    rect(e, ox + 11, 12, 10, 1, WIN);
    frame(c, ox + 9, 11, 14, 21, P.concrete3);
    hline(c, ox + 8, 32, 16, P.concrete3);
    // street level: door with a pink sign
    rect(c, ox, H, W, H, P.rust0);
    rect(c, ox + 4, H + 20, 11, 28, P.night1);
    frame(c, ox + 3, H + 19, 13, 29, P.steel2);
    px(c, ox + 13, H + 34, P.warm);
    rect(c, ox + 18, H + 10, 12, 18, P.night0);
    drawText(c, 'BAR', ox + 19, H + 12, P.pink);
    drawText(e, 'BAR', ox + 19, H + 12, P.pink);
    rect(c, ox + 19, H + 21, 10, 3, P.pink);
    rect(e, ox + 19, H + 21, 10, 3, dim(P.pink, 0.3));
  },
  // 4 — glass curtain wall
  (c, e, ox) => {
    rect(c, ox, 0, W, H, P.steel0);
    glass(c, e, ox + 1, 2, 30, 40, P.night2);
    vline(c, ox + 16, 2, 40, P.steel1);
    hline(c, ox, 43, W, P.steel2);
    hline(c, ox, 44, W, P.steel1);
    // street level: lobby glass with an awning
    rect(c, ox, H, W, H, P.night2);
    glass(c, e, ox + 1, H + 16, 30, 32, P.night3);
    vline(c, ox + 10, H + 16, 32, P.steel1);
    vline(c, ox + 21, H + 16, 32, P.steel1);
    rect(c, ox, H + 11, W, 4, P.steel2);
    hline(c, ox, H + 15, W, P.ink);
  },
  // 5 — dark concrete, AC units and a pipe
  (c, e, ox) => {
    rect(c, ox, 0, W, H, P.concrete1);
    grime(c, ox, 0, W, H, 6);
    glass(c, e, ox + 4, 12, 12, 14, P.night2);
    windowFrame(c, ox + 4, 12, 12, 14, P.concrete2, P.concrete3);
    rect(c, ox + 19, 22, 10, 8, P.steel2);
    frame(c, ox + 19, 22, 10, 8, P.steel1);
    for (let j = 24; j < 29; j += 2) hline(c, ox + 21, j, 6, P.steel0);
    px(c, ox + 24, 31, P.tile2);
    px(c, ox + 24, 33, P.tile2);
    vline(c, ox + 30, 0, H, P.steel1);
    vline(c, ox + 31, 0, H, P.steel0);
    // street level: food counter with warm light
    rect(c, ox, H, W, H, P.concrete0);
    glass(c, e, ox + 2, H + 18, 28, 14, P.rust1);
    rect(c, ox + 2, H + 32, 28, 4, P.steel2);
    rect(c, ox + 2, H + 36, 28, 12, P.concrete1);
    for (let i = 0; i < 4; i++) rect(c, ox + 4 + i * 7, H + 11, 5, 6, i % 2 ? P.paper : P.red);
  },
  // 6 — moss-stained stucco, shuttered windows
  (c, e, ox) => {
    rect(c, ox, 0, W, H, mix(P.moss1, P.concrete2, 0.5));
    for (let i = 0; i < W; i += 5) vline(c, ox + i, 30, 18, 'rgba(10,20,14,0.25)');
    speckle(c, ox, 0, W, H, P.moss0, 0.1, 8);
    glass(c, e, ox + 10, 12, 12, 16, P.cloth1);
    rect(c, ox + 5, 12, 5, 16, P.moss2);
    rect(c, ox + 22, 12, 5, 16, P.moss2);
    for (let j = 13; j < 28; j += 2) {
      hline(c, ox + 5, j, 5, P.moss1);
      hline(c, ox + 22, j, 5, P.moss1);
    }
    hline(c, ox + 4, 29, 24, P.concrete3);
    // street level: posters and a vent
    rect(c, ox, H, W, H, P.moss1);
    rect(c, ox + 3, H + 18, 9, 13, P.paper);
    rect(c, ox + 4, H + 20, 7, 4, P.red);
    rect(c, ox + 13, H + 20, 8, 11, P.warm);
    hline(c, ox + 14, H + 23, 6, P.ink);
    rect(c, ox + 23, H + 34, 7, 6, P.steel1);
    for (let j = 35; j < 40; j += 2) hline(c, ox + 24, H + j, 5, P.ink);
  },
  // 7 — faded pastel, laundry
  (c, e, ox) => {
    rect(c, ox, 0, W, H, mix('#5a7f86', P.concrete2, 0.45));
    speckle(c, ox, 0, W, H, 'rgba(255,255,255,0.06)', 0.2, 9);
    glass(c, e, ox + 7, 10, 18, 18, P.cloth2);
    windowFrame(c, ox + 7, 10, 18, 18, P.bone, P.bone);
    hline(c, ox, 33, W, P.steel3);
    rect(c, ox + 4, 34, 4, 6, P.pink);
    rect(c, ox + 11, 34, 5, 8, P.paper);
    rect(c, ox + 20, 34, 4, 5, P.cyan);
    // street level: kiosk with a cyan sign
    rect(c, ox, H, W, H, mix('#5a7f86', P.concrete1, 0.6));
    rect(c, ox + 3, H + 8, 26, 9, P.night0);
    drawText(c, 'ぃぇかけ', ox + 4, H + 9, P.cyan);
    drawText(e, 'ぃぇかけ', ox + 4, H + 9, P.cyan);
    shutter(c, ox + 3, H + 22, 26, 26, 11);
  },
];

const roofs: ((c: C, ox: number, oy: number) => void)[] = [
  (c, ox, oy) => {
    rect(c, ox, oy, 32, 32, P.concrete1);
    speckle(c, ox, oy, 32, 32, P.concrete0, 0.25, 21);
    speckle(c, ox, oy, 32, 32, P.concrete2, 0.1, 22);
  },
  (c, ox, oy) => {
    rect(c, ox, oy, 32, 32, P.steel1);
    for (let i = 0; i < 32; i += 8) vline(c, ox + i, oy, 32, P.steel0);
    speckle(c, ox, oy, 32, 32, P.rust1, 0.05, 23);
  },
  (c, ox, oy) => {
    rect(c, ox, oy, 32, 32, P.rust1);
    for (let j = 0; j < 32; j += 4) hline(c, ox, oy + j, 32, P.rust0);
    speckle(c, ox, oy, 32, 32, P.rust2, 0.08, 24);
  },
  (c, ox, oy) => {
    rect(c, ox, oy, 32, 32, P.concrete2);
    frame(c, ox, oy, 32, 32, P.concrete1);
    rect(c, ox + 10, oy + 10, 6, 6, P.steel2);
    frame(c, ox + 10, oy + 10, 6, 6, P.steel0);
    speckle(c, ox, oy, 32, 32, P.moss1, 0.06, 25);
  },
];

export function buildFacadeTextures(): { color: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const mk = (): { canvas: HTMLCanvasElement; ctx: C } => {
    const canvas = document.createElement('canvas');
    canvas.width = FACADE.sheetW;
    canvas.height = FACADE.sheetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('facades: no 2D context');
    return { canvas, ctx };
  };
  const col = mk();
  const em = mk();
  em.ctx.fillStyle = '#000';
  em.ctx.fillRect(0, 0, FACADE.sheetW, FACADE.sheetH);
  styles.forEach((fn, i) => fn(col.ctx, em.ctx, i * W));
  roofs.forEach((fn, i) => fn(col.ctx, i * FACADE.roofSize, FACADE.roofY));
  const tex = (canvas: HTMLCanvasElement, label: string): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    registerTexture(`facades.${label}`, FACADE.sheetW, FACADE.sheetH, 4, false);
    return t;
  };
  return { color: tex(col.canvas, 'color'), emissive: tex(em.canvas, 'emissive') };
}

export const FACADE_COUNT = styles.length;
export const ROOF_COUNT = roofs.length;
