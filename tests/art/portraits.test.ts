import { describe, expect, it } from 'vitest';
import speakers from '../../src/content/district-01/speakers.json';
import { portraitLook } from '../../src/art/portraits';

describe('portraits', () => {
  it('has a look for every speaker portrait the content names', () => {
    const named = Object.values(speakers as Record<string, { portrait?: string }>).flatMap((s) => (s.portrait ? [s.portrait] : []));
    expect(named.length).toBeGreaterThanOrEqual(4);
    for (const id of named) expect(portraitLook(id).id).toBe(id);
  });

  it('throws for an unknown portrait', () => {
    expect(() => portraitLook('nobody')).toThrow(/nobody/);
  });
});
