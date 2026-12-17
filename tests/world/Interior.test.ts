import { describe, expect, it } from 'vitest';
import { IsoCamera } from '../../src/render/Camera';
import { SceneManager } from '../../src/game/SceneManager';
import type { Plot } from '../../src/world/DistrictGen';
import { DOOR_TRIGGER_M, exitPosition, interiorDoorPoint, validateInterior, type InteriorDef } from '../../src/world/Interior';
import { facingFromWorldDir, type Facing } from '../../src/world/Player';
import type { Vec2 } from '../../src/sim/types';

const room = (over: Partial<InteriorDef> = {}): InteriorDef => ({
  id: 'clinic',
  name: 'Clinic',
  w: 8,
  d: 6,
  floor: 'checker',
  walls: 'tiled',
  exit: { x: 6.5, z: 5.2 },
  npcs: [{ speaker: 'ide', x: 2, z: 2, facing: 0 }],
  props: [{ sprite: 'crate', x: 4, z: 1 }],
  anchors: [{ location: 'ide-clinic', x: 2, z: 3 }],
  ...over,
});

const plot = (face: Plot['face']): Plot => ({
  id: 'ide-clinic',
  kind: 'door',
  x: 10,
  z: 20,
  face,
  yaw: face === '+x' ? Math.PI / 2 : 0,
  doorCell: face === '+x' ? { x: 11, z: 20 } : { x: 10, z: 21 },
  lot: 0,
});

describe('validateInterior', () => {
  it('accepts a well-formed room', () => {
    expect(validateInterior(room())).toEqual([]);
  });

  it('rejects an exit outside the room', () => {
    expect(validateInterior(room({ exit: { x: 9, z: 5 } }))).toContainEqual(expect.stringContaining('exit'));
    expect(validateInterior(room({ exit: { x: 3, z: -0.1 } }))).toContainEqual(expect.stringContaining('exit'));
  });

  it('rejects npcs, props and anchors outside the room, and unknown floor or wall styles', () => {
    const errs = validateInterior(
      room({
        npcs: [{ speaker: 'ide', x: 20, z: 2, facing: 0 }],
        props: [{ sprite: 'crate', x: 4, z: 9 }],
        anchors: [{ location: 'x', x: -1, z: 1 }],
        floor: 'lava',
        walls: 'cheese',
      }),
    );
    expect(errs).toHaveLength(5);
  });
});

describe('door triggers', () => {
  it('puts the interior door on the camera-side wall nearest the exit point', () => {
    expect(interiorDoorPoint(room())).toEqual({ x: 6.5, z: 6 });
    expect(interiorDoorPoint(room({ exit: { x: 7.3, z: 2 } }))).toEqual({ x: 8, z: 2 });
  });

  it('rejects an exit too far from the camera-side walls or inside the trigger', () => {
    expect(validateInterior(room({ exit: { x: 3, z: 3 } }))).toContainEqual(expect.stringContaining('door'));
    expect(validateInterior(room({ exit: { x: 6.5, z: 5.8 } }))).toContainEqual(expect.stringContaining('door'));
  });

  it('places street and interior arrival points outside their door triggers', () => {
    const cam = new IsoCamera();
    const p = plot('+x');
    const out = exitPosition(p, cam).pos;
    expect(Math.hypot(out.x - p.x, out.z - p.z)).toBeGreaterThan(DOOR_TRIGGER_M);
    const def = room();
    const door = interiorDoorPoint(def);
    expect(Math.hypot(def.exit.x - door.x, def.exit.z - door.z)).toBeGreaterThan(DOOR_TRIGGER_M);
  });
});

describe('exitPosition', () => {
  it('stands the player 0.8 m out from the door along the face normal, facing away', () => {
    const cam = new IsoCamera();
    const px = exitPosition(plot('+x'), cam);
    expect(px.pos.x).toBeCloseTo(10.8);
    expect(px.pos.z).toBeCloseTo(20);
    expect(px.facing).toBe(facingFromWorldDir(1, 0, cam));
    const pz = exitPosition(plot('+z'), cam);
    expect(pz.pos).toEqual({ x: 10, z: 20.8 });
    expect(pz.facing).toBe(facingFromWorldDir(0, 1, cam));
  });

  it('maps the two camera-facing normals to the down-screen diagonals', () => {
    const cam = new IsoCamera();
    expect(facingFromWorldDir(1, 0, cam)).toBe(7); // +X walks toward the lower right
    expect(facingFromWorldDir(0, 1, cam)).toBe(1); // +Z walks toward the lower left
  });
});

describe('SceneManager', () => {
  class FakePlayer {
    pos: Vec2 = { x: 0, z: 0 };
    facing: Facing = 0;
    teleport(p: Vec2, f?: Facing): void {
      this.pos = { ...p };
      if (f !== undefined) this.facing = f;
    }
  }

  const setup = (): { sm: SceneManager; player: FakePlayer; switched: string[] } => {
    const player = new FakePlayer();
    const switched: string[] = [];
    const sm = new SceneManager(new Map([['clinic', room()]]), player, new IsoCamera(), (to) => switched.push(to));
    return { sm, player, switched };
  };

  it('fades out, switches to the interior at its exit point, and fades back in over 250 ms', () => {
    const { sm, player, switched } = setup();
    sm.enterInterior('clinic', plot('+x'));
    expect(sm.current).toBe('exterior');
    sm.update(0.1);
    expect(sm.fade).toBeLessThan(1);
    sm.update(0.05);
    expect(sm.current).toBe('clinic');
    expect(switched).toEqual(['clinic']);
    expect(player.pos).toEqual({ x: 6.5, z: 5.2 });
    sm.update(0.2);
    expect(sm.fade).toBe(1);
    expect(sm.busy).toBe(false);
  });

  it('reports the door it came in by and restores straight into an interior from a save', () => {
    const { sm, player, switched } = setup();
    expect(sm.returnPlot).toBeNull();
    const p = plot('+x');
    sm.restoreInside('clinic', p, { x: 2, z: 3 }, 5);
    expect(sm.current).toBe('clinic');
    expect(sm.returnPlot).toBe('ide-clinic');
    expect(player.pos).toEqual({ x: 2, z: 3 });
    expect(switched).toEqual(['clinic']);
    expect(sm.busy).toBe(false);
    sm.exitToStreet();
    sm.update(0.3);
    expect(player.pos).toEqual(exitPosition(p, new IsoCamera()).pos);
    expect(sm.returnPlot).toBeNull();
    expect(() => sm.restoreInside('nope', p, { x: 0, z: 0 }, 0)).toThrow(/nope/);
  });

  it('restores the exterior position to exactly the door exit point on leaving', () => {
    const { sm, player } = setup();
    const p = plot('+z');
    sm.enterInterior('clinic', p);
    sm.update(0.3);
    player.teleport({ x: 3, z: 3 });
    sm.exitToStreet();
    sm.update(0.3);
    expect(sm.current).toBe('exterior');
    expect(player.pos).toEqual(exitPosition(p, new IsoCamera()).pos);
  });

  it('ignores scene requests while a transition is running', () => {
    const { sm, switched } = setup();
    sm.enterInterior('clinic', plot('+x'));
    sm.enterInterior('clinic', plot('+x'));
    sm.exitToStreet();
    sm.update(0.3);
    expect(switched).toEqual(['clinic']);
  });

  it('fails loudly on an unknown interior or leaving while outside', () => {
    const { sm } = setup();
    expect(() => sm.enterInterior('nope', plot('+x'))).toThrow(/unknown interior/);
    expect(() => sm.exitToStreet()).toThrow(/not inside/);
  });
});
