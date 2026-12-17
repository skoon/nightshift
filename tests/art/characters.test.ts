import { describe, expect, it } from 'vitest';
import { CHARACTERS, characterFrame, characterFrameNames, PEDESTRIANS } from '../../src/art/characters';

describe('character frames', () => {
  it('defines the player, three named NPCs and 8 pedestrian archetypes in 2 tints', () => {
    expect(CHARACTERS.map((c) => c.id).slice(0, 4)).toEqual(['player', 'kudo', 'ide', 'oye']);
    expect(PEDESTRIANS).toHaveLength(16);
    expect(new Set(PEDESTRIANS.map((p) => p.id.split('.')[0])).size).toBe(8);
  });

  it('lists 5 drawn directions × (2 idle + 4 walk) = 30 frames per character', () => {
    const names = characterFrameNames('kudo');
    expect(names).toHaveLength(30);
    expect(new Set(names).size).toBe(30);
    expect(names).toContain('kudo:0:idle1');
    expect(names).toContain('kudo:4:walk3');
  });

  it('maps the 8 facings onto 5 drawn directions, mirroring the west-side three', () => {
    const map = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => characterFrame('player', f as 0, 'walk', 2));
    expect(map.map((m) => m.name)).toEqual([
      'player:0:walk2', // S
      'player:1:walk2', // SW = SE mirrored
      'player:2:walk2', // W = E mirrored
      'player:3:walk2', // NW = NE mirrored
      'player:4:walk2', // N
      'player:3:walk2', // NE
      'player:2:walk2', // E
      'player:1:walk2', // SE
    ]);
    expect(map.map((m) => m.flipX)).toEqual([false, true, true, true, false, false, false, false]);
  });

  it('rejects out-of-range animation frames', () => {
    expect(() => characterFrame('player', 0, 'idle', 2)).toThrow();
    expect(() => characterFrame('player', 0, 'walk', 4)).toThrow();
  });
});
