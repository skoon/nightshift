import { describe, expect, it } from 'vitest';
import STATIC from '../../src/content/district-01/barks.json';
import { BARK_MAX_CHARS, sanitizeBark } from '../../src/narrative/sanitize';

describe('sanitizeBark', () => {
  it('passes ordinary text through, trimmed', () => {
    expect(sanitizeBark('  Rain again. Of course rain again.  ')).toBe('Rain again. Of course rain again.');
  });

  it('rejects non-strings', () => {
    for (const v of [undefined, null, 42, {}, ['a'], true]) expect(sanitizeBark(v)).toBeNull();
  });

  it('rejects empty and whitespace-only strings', () => {
    expect(sanitizeBark('')).toBeNull();
    expect(sanitizeBark('   ')).toBeNull();
  });

  it(`rejects text over ${BARK_MAX_CHARS} characters`, () => {
    expect(sanitizeBark('a'.repeat(BARK_MAX_CHARS))).toBe('a'.repeat(BARK_MAX_CHARS));
    expect(sanitizeBark('a'.repeat(BARK_MAX_CHARS + 1))).toBeNull();
  });

  it('rejects newlines and control characters', () => {
    expect(sanitizeBark('two\nlines')).toBeNull();
    expect(sanitizeBark('carriage\rreturn')).toBeNull();
    expect(sanitizeBark('tab\there')).toBeNull();
    expect(sanitizeBark('bell\u0007')).toBeNull();
    expect(sanitizeBark('del\u007f')).toBeNull();
  });

  it('keeps markup as literal text (the bubble sets textContent)', () => {
    expect(sanitizeBark('<b>loud</b> & proud')).toBe('<b>loud</b> & proud');
  });

  it('rejects anything that reads like a game number or mechanic', () => {
    expect(sanitizeBark('Got 5 cred for you')).toBeNull();
    expect(sanitizeBark('cred 12, take it or leave it')).toBeNull();
    expect(sanitizeBark('Roll 2 dice tonight')).toBeNull();
    expect(sanitizeBark('a 6 die never lies')).toBeNull();
    expect(sanitizeBark('The clock is ticking')).toBeNull();
    expect(sanitizeBark('Long drive home')).toBeNull();
    expect(sanitizeBark('Your drives are showing')).toBeNull();
  });

  it('allows the words on their own when no mechanic is implied', () => {
    expect(sanitizeBark("I'd die for a dry pair of socks.")).toBe("I'd die for a dry pair of socks.");
    expect(sanitizeBark('Nobody has any cred down here.')).toBe('Nobody has any cred down here.');
    expect(sanitizeBark('Tower 9 flooded again.')).toBe('Tower 9 flooded again.');
  });
});

describe('shipped static barks', () => {
  it('has about 30 barks covering all 8 archetypes, each passing the sanitizer unchanged', () => {
    expect(STATIC.archetypes).toHaveLength(8);
    expect(STATIC.barks.length).toBeGreaterThanOrEqual(30);
    for (const a of STATIC.archetypes) expect(STATIC.barks.filter((b) => b.archetype === a).length, a).toBeGreaterThanOrEqual(3);
    for (const b of STATIC.barks) {
      expect(STATIC.archetypes).toContain(b.archetype);
      expect(sanitizeBark(b.text), b.text).toBe(b.text);
    }
  });
});
