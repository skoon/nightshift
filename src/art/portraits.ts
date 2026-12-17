// 64×64 dialogue portraits drawn in code from the same Look the sprites use, so Kudo's headband and
// Ide's red cybereye match on the street and in conversation. Busts lit from the right by neon.
import type { Ctx2D } from '../render/Atlas';
import { CHARACTERS, type Look } from './characters';
import { P, dim, mix } from './palette';
import { dither, ellipse, hline, px, rect } from './pixel';

export const PORTRAIT_SIZE = 64;

export function portraitLook(id: string): Look {
  const look = CHARACTERS.find((l) => l.id === id);
  if (!look) throw new Error(`portraits: no look for "${id}"`);
  return look;
}

function backdrop(c: Ctx2D, L: Look): void {
  const rim = L.glow ?? L.trim;
  for (let y = 0; y < PORTRAIT_SIZE; y++) hline(c, 0, y, PORTRAIT_SIZE, mix(P.night0, P.night2, y / PORTRAIT_SIZE));
  dither(c, 44, 0, 20, PORTRAIT_SIZE, dim(rim, 0.25));
  for (let y = 6; y < PORTRAIT_SIZE; y += 9) hline(c, 0, y, 10, P.night3);
}

function shoulders(c: Ctx2D, L: Look): void {
  const apron = L.coatStyle === 'apron';
  const body = apron ? P.cloth1 : L.coat;
  ellipse(c, 32, 64, 27, 16, body);
  ellipse(c, 34, 66, 20, 12, mix(body, P.ink, 0.25));
  if (apron) {
    rect(c, 23, 50, 18, 14, L.coat);
    rect(c, 23, 50, 2, 14, L.trim);
    rect(c, 39, 50, 2, 14, L.trim);
  } else if (L.coatStyle === 'labcoat') {
    rect(c, 27, 50, 10, 14, L.trim);
    rect(c, 26, 50, 2, 14, mix(L.coat, P.ink, 0.2));
    rect(c, 36, 50, 2, 14, mix(L.coat, P.ink, 0.2));
  } else if (L.coatStyle === 'vest') {
    rect(c, 24, 50, 3, 14, L.trim);
    rect(c, 37, 50, 3, 14, L.trim);
  } else {
    hline(c, 14, 52, 36, L.trim);
  }
  rect(c, 28, 44, 9, 8, mix(L.skin, P.ink, 0.25));
}

function face(c: Ctx2D, L: Look): void {
  ellipse(c, 32, 30, 12, 15, L.skin);
  ellipse(c, 36, 32, 8, 12, mix(L.skin, P.warm, 0.08));
  for (let y = 18; y < 44; y++) px(c, 21 + Math.round(Math.abs(y - 30) / 5), y, mix(L.skin, P.ink, 0.35));
  const eye = L.id === 'player' ? L.glow ?? P.cyan : P.ink;
  rect(c, 26, 30, 3, 2, eye);
  rect(c, 35, 30, 3, 2, eye);
  if (L.accessory === 'cybereye') {
    rect(c, 34, 29, 5, 4, P.steel1);
    rect(c, 35, 30, 3, 2, L.glow ?? P.red);
  }
  hline(c, 25, 27, 4, mix(L.hair, L.skin, 0.3));
  hline(c, 35, 27, 4, mix(L.hair, L.skin, 0.3));
  px(c, 32, 35, mix(L.skin, P.ink, 0.3));
  hline(c, 29, 39, 6, mix(L.skin, P.rust1, 0.5));
}

function hair(c: Ctx2D, L: Look): void {
  switch (L.hairStyle) {
    case 'hood':
      ellipse(c, 32, 26, 16, 18, L.coat);
      ellipse(c, 32, 31, 11, 13, L.skin);
      hline(c, 20, 18, 24, L.trim);
      break;
    case 'headband':
      ellipse(c, 32, 19, 12, 7, L.hair);
      rect(c, 20, 21, 25, 3, L.trim);
      rect(c, 44, 22, 4, 2, L.trim);
      break;
    case 'bun':
      ellipse(c, 32, 19, 13, 7, L.hair);
      ellipse(c, 32, 10, 5, 4, L.hair);
      rect(c, 19, 20, 3, 12, L.hair);
      break;
    case 'hardhat':
      ellipse(c, 32, 18, 15, 8, L.coat);
      rect(c, 16, 21, 32, 3, mix(L.coat, P.ink, 0.2));
      rect(c, 30, 11, 4, 2, P.paper);
      break;
    default:
      ellipse(c, 32, 19, 13, 7, L.hair);
  }
}

export function drawPortrait(c: Ctx2D, id: string): void {
  const L = portraitLook(id);
  backdrop(c, L);
  shoulders(c, L);
  face(c, L);
  hair(c, L);
}

const cache = new Map<string, HTMLCanvasElement>();

/** A fresh copy of the cached 64×64 portrait (one canvas can sit in only one place in the DOM). */
export function portraitCanvas(id: string): HTMLCanvasElement {
  let cv = cache.get(id);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = PORTRAIT_SIZE;
    cv.height = PORTRAIT_SIZE;
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('portraits: no 2D context');
    drawPortrait(ctx, id);
    cache.set(id, cv);
  }
  return copy(cv);
}

function copy(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  out.getContext('2d')?.drawImage(src, 0, 0);
  return out;
}
