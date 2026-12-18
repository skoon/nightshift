import { describe, expect, it } from 'vitest';
import { districtById, INTERIORS, LOCATIONS } from '../../src/content';
import { validateInterior } from '../../src/world/Interior';

describe('interiors and locations', () => {
  it('gives District 01 12 locations with unique ids and the four interiors from the sketch', () => {
    const d01 = districtById('district-01').locations;
    expect(d01).toHaveLength(12);
    expect(new Set(d01.map((l) => l.id)).size).toBe(12);
    expect(d01.flatMap((l) => (l.interior ? [l.interior] : [])).sort()).toEqual(['clinic', 'laundromat', 'pump', 'rooftop']);
  });

  it('validates every interior', () => {
    for (const def of INTERIORS.values()) expect(validateInterior(def)).toEqual([]);
  });

  it('resolves every location interior and only puts interiors behind doors', () => {
    for (const l of LOCATIONS) {
      if (l.interior === null) continue;
      expect(INTERIORS.has(l.interior)).toBe(true);
      expect(l.plot).toBe('door');
    }
  });

  it('anchors each interior to a location that points back at it', () => {
    for (const def of INTERIORS.values()) {
      for (const a of def.anchors) expect(LOCATIONS.find((l) => l.id === a.location)?.interior).toBe(def.id);
    }
  });
});
