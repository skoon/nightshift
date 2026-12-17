import { describe, expect, it } from 'vitest';
import { glyphRows } from '../../src/art/font';
import { SIGN_TEXTS } from '../../src/art/signs';

describe('sign texts', () => {
  it('only use glyphs the bitmap font has', () => {
    expect(SIGN_TEXTS.length).toBe(28);
    for (const t of SIGN_TEXTS) for (const ch of t) expect(() => glyphRows(ch)).not.toThrow();
  });
});
