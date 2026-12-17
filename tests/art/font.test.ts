import { describe, expect, it } from 'vitest';
import { GLYPHS, glyphRows, measureText } from '../../src/art/font';

describe('bitmap font', () => {
  it('advances 6 px per glyph minus the trailing gap', () => {
    expect(measureText('NOODLE')).toBe(35);
    expect(measureText('')).toBe(0);
  });
  it('covers A–Z, 0–9 and basic punctuation', () => {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:!?-/&\'+') expect(GLYPHS.has(ch)).toBe(true);
  });
  it('has 24 pseudo-kana glyphs addressed as \\u3041+', () => {
    let n = 0;
    for (const k of GLYPHS.keys()) if (k >= 'ぁ' && k <= 'じ') n++;
    expect(n).toBe(24);
  });
  it('every glyph is 7 rows of 5 columns', () => {
    for (const ch of GLYPHS.keys()) {
      const rows = glyphRows(ch);
      expect(rows).toHaveLength(7);
      for (const r of rows) expect(r).toHaveLength(5);
    }
  });
  it('treats lowercase as uppercase and throws on unknown glyphs', () => {
    expect(glyphRows('a')).toEqual(glyphRows('A'));
    expect(() => glyphRows('€')).toThrow(/no glyph/);
  });
});
