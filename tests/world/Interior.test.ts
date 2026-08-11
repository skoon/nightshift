import { describe, expect, it } from 'vitest';
import {
  buildInteriorWalls,
  doorPoint,
  entryPoint,
  InteriorBounds,
  InteriorManager,
  INTERIORS,
  type DistrictDoor,
  type InteriorDef,
} from '../../src/world/Interior';

describe('Interior data', () => {
  it('defines exactly the three authored-thread interiors', () => {
    expect(Object.keys(INTERIORS).sort()).toEqual(['kudo-noodle', 'signal-booth', 'voss-office']);
  });

  it('gives every interior a non-overlapping coordinate patch', () => {
    const defs = Object.values(INTERIORS);
    for (let i = 0; i < defs.length; i++) {
      for (let j = i + 1; j < defs.length; j++) {
        const dist = Math.hypot(defs[i]!.originX - defs[j]!.originX, defs[i]!.originZ - defs[j]!.originZ);
        expect(dist).toBeGreaterThan(defs[i]!.width + defs[j]!.width);
      }
    }
  });

  it('builds a wall ring with a door gap', () => {
    for (const def of Object.values(INTERIORS)) {
      const walls = buildInteriorWalls(def);
      expect(walls.length).toBe(5);
      const door = doorPoint(def);
      // The door point itself must not be covered by any wall segment.
      for (const w of walls) {
        const inside = Math.abs(w.x - door.x) < w.width / 2 && Math.abs(w.z - door.z) < w.depth / 2;
        expect(inside).toBe(false);
      }
    }
  });
});

describe('InteriorBounds', () => {
  it('clamps movement to the room rectangle', () => {
    const def = INTERIORS['signal-booth']!;
    const bounds = new InteriorBounds(def);
    const [x, z] = bounds.resolveMove(def.originX, def.originZ, 100, 100);
    expect(x).toBeLessThan(def.originX + def.width / 2);
    expect(z).toBeLessThan(def.originZ + def.depth / 2);
  });
});

describe('InteriorManager', () => {
  it('enters when the player steps onto a door with an authored interior, and preserves the return position', () => {
    const mgr = new InteriorManager();
    const kudoDoor: DistrictDoor = { id: 'kudo-noodle', x: 4, z: 2 };
    expect(mgr.checkEnter(4, 2, [kudoDoor])).toBeTruthy();
    expect(mgr.active?.id).toBe('kudo-noodle');

    const back = exitAt(mgr, INTERIORS['kudo-noodle']!);
    expect(back).toEqual({ x: 4, z: 2 });
    expect(mgr.active).toBeNull();
  });

  it('does not re-enter immediately: entryPoint is outside the exit trigger radius', () => {
    const def = INTERIORS['voss-office']!;
    const entry = entryPoint(def);
    const door = doorPoint(def);
    const dist = Math.hypot(entry.x - door.x, entry.z - door.z);
    expect(dist).toBeGreaterThan(1.2); // DOOR_TRIGGER_RADIUS
  });

  it('does not immediately re-enter the door just exited while still standing on it', () => {
    const mgr = new InteriorManager();
    const kudoDoor: DistrictDoor = { id: 'kudo-noodle', x: 4, z: 2 };
    mgr.checkEnter(4, 2, [kudoDoor]);
    exitAt(mgr, INTERIORS['kudo-noodle']!);
    // Still standing exactly where the return placed us — must not re-trigger.
    expect(mgr.checkEnter(4, 2, [kudoDoor])).toBeNull();
    // Step away and back — now it should trigger again.
    mgr.checkEnter(4 + 5, 2, [kudoDoor]);
    expect(mgr.checkEnter(4, 2, [kudoDoor])).toBeTruthy();
  });

  it('ignores doors with no authored interior', () => {
    const mgr = new InteriorManager();
    const noInterior: DistrictDoor = { id: 'scrapyard', x: -20, z: -15 };
    expect(mgr.checkEnter(-20, -15, [noInterior])).toBeNull();
    expect(mgr.active).toBeNull();
  });
});

function exitAt(mgr: InteriorManager, def: InteriorDef): { x: number; z: number } | null {
  const p = doorPoint(def);
  expect(mgr.checkExitTrigger(p.x, p.z)).toBe(true);
  return mgr.exit();
}
