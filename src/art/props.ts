// Street props, 16 px = 1 m. Billboards are drawn as seen from the camera; wall props head-on.
// Emissive parts (bulbs, screens, reflectors) are painted on both sheets.
import type { Atlas, Ctx2D } from '../render/Atlas';
import { P, dim, mix } from './palette';
import { dither, ellipse, frame, hline, px, rect, speckle, vline } from './pixel';
import { drawText } from './font';

function glow(c: Ctx2D, e: Ctx2D, x: number, y: number, w: number, h: number, col: string): void {
  rect(c, x, y, w, h, mix(col, P.white, 0.4));
  rect(e, x, y, w, h, col);
}

const DOOR_COLORS = [P.rust1, P.tile1, P.steel1, P.moss1] as const;
export const DOOR_VARIANTS = DOOR_COLORS.length;
export const STEAM_FRAMES = 4;

export function drawProps(a: Atlas): void {
  a.add('lamp', 14, 76, (c, e) => {
    rect(c, 6, 10, 2, 66, P.steel0);
    vline(c, 6, 10, 66, P.steel1);
    rect(c, 4, 70, 6, 6, P.steel0);
    hline(c, 4, 70, 6, P.steel1);
    // hood and bulb
    rect(c, 1, 3, 12, 3, P.steel1);
    hline(c, 2, 2, 10, P.steel2);
    rect(c, 5, 6, 4, 4, P.steel0);
    glow(c, e, 3, 6, 8, 2, P.warm);
  });
  a.add('vent', 14, 10, (c) => {
    rect(c, 0, 0, 14, 10, P.steel0);
    frame(c, 0, 0, 14, 10, P.steel2);
    for (let y = 2; y < 9; y += 2) hline(c, 2, y, 10, P.night0);
  });
  a.add('ac', 18, 14, (c) => {
    rect(c, 0, 0, 18, 13, P.concrete3);
    frame(c, 0, 0, 18, 13, P.concrete2);
    ellipse(c, 6, 6, 4, 4, P.concrete1);
    ellipse(c, 6, 6, 2, 2, P.night1);
    for (let y = 3; y < 11; y += 2) hline(c, 12, y, 4, P.concrete1);
    speckle(c, 0, 0, 18, 13, P.rust2, 0.08, 3);
    hline(c, 2, 13, 14, P.steel0);
  });
  a.add('crate', 14, 14, (c) => {
    rect(c, 0, 2, 14, 12, P.rust2);
    frame(c, 0, 2, 14, 12, P.rust0);
    hline(c, 1, 7, 12, P.rust1);
    vline(c, 7, 3, 10, P.rust1);
    hline(c, 0, 2, 14, P.rust3);
  });
  a.add('trash', 16, 11, (c) => {
    ellipse(c, 5, 6, 5, 5, P.night2);
    ellipse(c, 11, 7, 5, 4, P.cloth1);
    px(c, 4, 2, P.steel2);
    px(c, 11, 3, P.steel2);
    rect(c, 0, 9, 16, 2, P.night0);
  });
  a.add('vending', 14, 30, (c, e) => {
    rect(c, 0, 0, 14, 30, P.steel1);
    frame(c, 0, 0, 14, 30, P.steel0);
    glow(c, e, 2, 2, 10, 15, P.cyan);
    for (let y = 4; y < 16; y += 4) for (let x = 3; x < 12; x += 3) rect(c, x, y, 2, 2, [P.pink, P.amber, P.lime][(x + y) % 3] as string);
    rect(c, 2, 20, 10, 4, P.night0);
    glow(c, e, 10, 18, 2, 1, P.lime);
    rect(c, 1, 27, 12, 3, P.steel0);
  });
  for (let i = 0; i < STEAM_FRAMES; i++) {
    a.add(`steam:${i}`, 12, 28, (c) => {
      for (let k = 0; k < 4; k++) {
        const cy = 24 - k * 6 - ((i * 2) % 6);
        const cx = 6 + Math.round(Math.sin((k + i) * 1.7) * 2);
        ellipse(c, cx, cy, 4 - (k >> 1), 3, P.fog);
      }
      // thin it into a dither so the alpha-tested cutout reads as vapour
      c.globalCompositeOperation = 'destination-out';
      dither(c, 0, 0, 12, 28, '#000', i & 1);
      c.globalCompositeOperation = 'source-over';
    });
  }
  a.add('barrier', 22, 13, (c, e) => {
    rect(c, 0, 2, 22, 5, P.paper);
    for (let x = 0; x < 22; x += 6) rect(c, x, 2, 3, 5, P.red);
    rect(c, 2, 7, 2, 6, P.steel1);
    rect(c, 18, 7, 2, 6, P.steel1);
    glow(c, e, 10, 0, 2, 2, P.amber);
  });
  a.add('bike', 24, 14, (c) => {
    for (const cx of [5, 19]) {
      ellipse(c, cx, 9, 5, 5, P.night0);
      c.clearRect(cx - 3, 7, 7, 5);
      px(c, cx, 9, P.steel2);
    }
    hline(c, 6, 6, 12, P.red);
    vline(c, 12, 3, 4, P.red);
    hline(c, 10, 3, 5, P.night0);
    hline(c, 17, 2, 4, P.steel2);
  });
  a.add('pipe', 4, 128, (c) => {
    rect(c, 0, 0, 4, 128, P.steel0);
    vline(c, 1, 0, 128, P.steel1);
    for (let y = 6; y < 128; y += 24) hline(c, 0, y, 4, P.steel2);
    speckle(c, 0, 0, 4, 128, P.rust1, 0.1, 9);
  });
  a.add('dumpster', 26, 18, (c) => {
    rect(c, 0, 4, 26, 13, P.moss1);
    frame(c, 0, 4, 26, 13, P.moss0);
    rect(c, 0, 2, 26, 3, P.moss2);
    hline(c, 2, 9, 22, P.moss0);
    speckle(c, 0, 4, 26, 13, P.rust1, 0.08, 11);
    rect(c, 2, 17, 3, 1, P.night0);
    rect(c, 21, 17, 3, 1, P.night0);
  });
  a.add('plant', 10, 16, (c) => {
    rect(c, 2, 10, 6, 6, P.rust2);
    hline(c, 1, 10, 8, P.rust3);
    ellipse(c, 5, 6, 4, 5, P.moss1);
    px(c, 3, 3, P.moss2);
    px(c, 6, 5, P.moss2);
    px(c, 4, 8, P.moss2);
  });
  a.add('newsbox', 10, 16, (c, e) => {
    rect(c, 0, 2, 10, 11, P.tile1);
    frame(c, 0, 2, 10, 11, P.tile0);
    rect(c, 2, 4, 6, 4, P.paper);
    hline(c, 2, 5, 6, P.night2);
    glow(c, e, 2, 10, 2, 1, P.teal);
    rect(c, 1, 13, 2, 3, P.steel0);
    rect(c, 7, 13, 2, 3, P.steel0);
  });
  a.add('hydrant', 8, 11, (c) => {
    rect(c, 2, 3, 4, 8, P.red);
    rect(c, 1, 2, 6, 2, dim(P.red, 0.3));
    rect(c, 0, 5, 8, 2, dim(P.red, 0.2));
    px(c, 3, 1, P.rust3);
  });
  a.add('cone', 7, 10, (c, e) => {
    for (let y = 0; y < 8; y++) hline(c, 3 - (y >> 2), y + 1, 1 + (y >> 2) * 2, P.amber);
    glow(c, e, 2, 4, 3, 1, P.paper);
    rect(c, 0, 9, 7, 1, P.night0);
  });
  // Plot fixtures.
  DOOR_COLORS.forEach((col, i) => {
    a.add(`door:${i}`, 20, 40, (c, e) => {
      rect(c, 0, 4, 20, 36, P.concrete1);
      frame(c, 0, 4, 20, 36, P.concrete0);
      rect(c, 3, 9, 14, 31, col);
      frame(c, 3, 9, 14, 31, dim(col, 0.4));
      glow(c, e, 6, 12, 8, 6, P.warm);
      hline(c, 6, 15, 8, dim(P.warm, 0.4));
      px(c, 15, 26, P.bone);
      // lamp over the door
      rect(c, 7, 0, 6, 2, P.steel1);
      glow(c, e, 8, 2, 4, 1, i % 2 ? P.cyan : P.warm);
      rect(c, 0, 38, 20, 2, P.concrete2);
    });
  });
  a.add('stall', 44, 42, (c, e) => {
    // posts and counter
    rect(c, 2, 12, 2, 30, P.steel0);
    rect(c, 40, 12, 2, 30, P.steel0);
    rect(c, 1, 26, 42, 4, P.rust2);
    hline(c, 1, 26, 42, P.rust3);
    rect(c, 3, 30, 38, 11, P.rust1);
    for (let x = 6; x < 40; x += 6) vline(c, x, 31, 10, P.rust0);
    // striped awning
    for (let x = 0; x < 44; x += 4) rect(c, x, 6, 4, 6, x % 8 ? P.paper : P.red);
    hline(c, 0, 12, 44, dim(P.red, 0.4));
    // pots, steam, noren curtain
    rect(c, 10, 22, 8, 4, P.steel2);
    rect(c, 24, 22, 8, 4, P.steel2);
    for (let x = 14; x < 30; x += 4) rect(c, x, 13, 3, 6, P.night2);
    // paper lanterns
    for (const x of [6, 36]) {
      ellipse(c, x, 3, 3, 3, P.amber);
      ellipse(e, x, 3, 3, 3, P.amber);
    }
    glow(c, e, 12, 0, 20, 5, P.pink);
    drawText(c, 'かきく', 13, -1, P.night0);
    drawText(e, 'かきく', 13, -1, '#000000');
  });
  a.add('kiosk', 26, 38, (c, e) => {
    rect(c, 0, 6, 26, 32, P.tile1);
    frame(c, 0, 6, 26, 32, P.tile0);
    rect(c, 0, 2, 26, 5, P.tile2);
    glow(c, e, 3, 10, 20, 12, P.teal);
    for (let y = 12; y < 22; y += 3) hline(c, 4, y, 18, dim(P.teal, 0.3));
    rect(c, 2, 24, 22, 3, P.steel1);
    for (let x = 3; x < 23; x += 4) rect(c, x, 28, 3, 4, [P.pink, P.paper, P.amber][x % 3] as string);
    glow(c, e, 8, 3, 10, 2, P.magenta);
  });
  // Soft ground shadow decal for characters (dithered, alpha-tested).
  a.add('shadow', 14, 6, (c) => {
    ellipse(c, 7, 3, 6, 2, P.ink);
    c.globalCompositeOperation = 'destination-out';
    dither(c, 0, 0, 14, 6, '#000', 0);
    c.globalCompositeOperation = 'source-over';
  });
}
