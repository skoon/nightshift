// Neon signage drawn with the bitmap font. 16 wall signs (flat on a facade) and 12 blade signs
// (perpendicular to it). Tube parts are painted on both sheets; the emissive copy drives bloom.
import type { Atlas, Ctx2D } from '../render/Atlas';
import { BLADE_SIGN_VARIANTS, WALL_SIGN_VARIANTS } from '../world/Props';
import { drawText, drawTextVertical, GLYPH_H, KANA, measureText } from './font';
import { P, dim, mix } from './palette';
import { frame, hline, rect, vline } from './pixel';

type Style = 'tube' | 'backlit' | 'kana';

interface WallSign {
  text: string;
  color: string;
  style: Style;
  accent?: string;
}

const WALL: readonly WallSign[] = [
  { text: 'BAR', color: P.pink, style: 'tube' },
  { text: 'RAMEN', color: P.amber, style: 'backlit' },
  { text: 'HOTEL', color: P.cyan, style: 'tube', accent: P.magenta },
  { text: '24H', color: P.lime, style: 'backlit' },
  { text: 'CLINIC', color: P.teal, style: 'tube' },
  { text: 'PAWN', color: P.warm, style: 'backlit' },
  { text: 'KARAOKE', color: P.magenta, style: 'tube', accent: P.cyan },
  { text: 'NOODLE', color: P.red, style: 'tube' },
  { text: 'OPEN', color: P.pink, style: 'tube' },
  { text: 'LIVE', color: P.violet, style: 'tube', accent: P.pink },
  { text: 'CAFE', color: P.warm, style: 'backlit' },
  { text: 'REPAIR', color: P.cyan, style: 'backlit' },
  { text: 'ぁぇか', color: P.pink, style: 'kana' },
  { text: 'きけこ', color: P.cyan, style: 'kana' },
  { text: 'さしじ', color: P.amber, style: 'kana' },
  { text: 'INN', color: P.teal, style: 'tube', accent: P.amber },
];

const BLADE: readonly { text: string; color: string; frameColor: string }[] = [
  { text: 'ぁぃぅぇ', color: P.pink, frameColor: P.cyan },
  { text: 'BAR', color: P.cyan, frameColor: P.pink },
  { text: 'HOTEL', color: P.magenta, frameColor: P.amber },
  { text: 'かきく', color: P.amber, frameColor: P.teal },
  { text: 'SAKE', color: P.red, frameColor: P.warm },
  { text: 'けこさし', color: P.teal, frameColor: P.violet },
  { text: 'INN', color: P.warm, frameColor: P.red },
  { text: 'GAME', color: P.lime, frameColor: P.magenta },
  { text: 'がぎぐ', color: P.violet, frameColor: P.cyan },
  { text: 'MAH', color: P.pink, frameColor: P.lime },
  { text: 'げござじ', color: P.cyan, frameColor: P.amber },
  { text: 'FIX', color: P.amber, frameColor: P.cyan },
];

if (WALL.length !== WALL_SIGN_VARIANTS || BLADE.length !== BLADE_SIGN_VARIANTS) {
  throw new Error('signs: variant counts disagree with world/Props');
}
if (KANA.length < 24) throw new Error('signs: kana glyph set too small');

function both(c: Ctx2D, e: Ctx2D, f: (ctx: Ctx2D, color: string) => void, col: string): void {
  f(c, mix(col, P.white, 0.35));
  f(e, col);
}

function wallSign(atlas: Atlas, i: number, s: WallSign): void {
  if (s.style === 'kana') {
    const w = 13;
    const h = s.text.length * (GLYPH_H + 1) + 7;
    atlas.add(`wallsign:${i}`, w, h, (c, e) => {
      rect(c, 0, 0, w, h, P.night0);
      frame(c, 0, 0, w, h, P.steel0);
      both(c, e, (ctx, col) => frame(ctx, 1, 1, w - 2, h - 2, col), dim(s.color, 0.35));
      both(c, e, (ctx, col) => drawTextVertical(ctx, s.text, 4, 4, col), s.color);
    });
    return;
  }
  const tw = measureText(s.text);
  const w = tw + 10;
  const h = GLYPH_H + 8;
  atlas.add(`wallsign:${i}`, w, h, (c, e) => {
    if (s.style === 'backlit') {
      // lightbox: glowing panel, dark letters
      rect(c, 0, 0, w, h, P.steel0);
      rect(c, 1, 1, w - 2, h - 2, mix(s.color, P.white, 0.5));
      rect(e, 1, 1, w - 2, h - 2, dim(s.color, 0.45));
      drawText(c, s.text, 5, 4, P.night1);
      drawText(e, s.text, 5, 4, '#000000');
      hline(c, 1, h - 2, w - 2, dim(s.color, 0.2));
    } else {
      // open neon tubes on a black backing board, with mounting standoffs
      rect(c, 0, 1, w, h - 2, P.night0);
      for (const x of [1, w - 2]) vline(c, x, 0, h, P.steel1);
      both(c, e, (ctx, col) => drawText(ctx, s.text, 5, 4, col), s.color);
      if (s.accent) {
        const a = s.accent;
        both(c, e, (ctx, col) => hline(ctx, 3, 2, w - 6, col), a);
        both(c, e, (ctx, col) => hline(ctx, 3, h - 3, w - 6, col), a);
      }
    }
  });
}

function bladeSign(atlas: Atlas, i: number, s: (typeof BLADE)[number]): void {
  const w = 11;
  const h = s.text.length * (GLYPH_H + 1) + 9;
  atlas.add(`blade:${i}`, w, h + 3, (c, e) => {
    // bracket arm at the top
    hline(c, 0, 0, w, P.steel1);
    vline(c, 2, 0, 3, P.steel0);
    vline(c, w - 3, 0, 3, P.steel0);
    rect(c, 0, 3, w, h, P.night0);
    both(c, e, (ctx, col) => frame(ctx, 0, 3, w, h, col), s.frameColor);
    both(c, e, (ctx, col) => drawTextVertical(ctx, s.text, 3, 7, col), s.color);
  });
}

export const SIGN_TEXTS: readonly string[] = [...WALL.map((w) => w.text), ...BLADE.map((b) => b.text)];

export function drawSigns(atlas: Atlas): void {
  WALL.forEach((s, i) => wallSign(atlas, i, s));
  BLADE.forEach((s, i) => bladeSign(atlas, i, s));
}
