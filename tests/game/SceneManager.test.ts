import { describe, expect, it } from 'vitest';
import { SceneManager, type Teleportable } from '../../src/game/SceneManager';
import { IsoCamera } from '../../src/render/Camera';
import type { Vec2 } from '../../src/sim/types';
import type { Plot } from '../../src/world/DistrictGen';
import type { InteriorDef } from '../../src/world/Interior';
import type { Facing } from '../../src/world/Player';

class FakePlayer implements Teleportable {
  readonly at: { p: Vec2; facing?: Facing }[] = [];
  teleport(p: Vec2, facing?: Facing): void {
    this.at.push({ p, facing });
  }
}

const room = { id: 'room', exit: { x: 1, z: 1 } } as unknown as InteriorDef;
const door: Plot = { id: 'shop', kind: 'door', x: 10, z: 10, face: '+x', yaw: 0, doorCell: { x: 11, z: 10 }, lot: 0 };

function setup() {
  const player = new FakePlayer();
  const switches: string[] = [];
  const scenes = new SceneManager(new Map([['room', room]]), player, new IsoCamera(), (to) => switches.push(to));
  return { player, switches, scenes };
}

describe('SceneManager.switchDistrict', () => {
  it('calls arrive once at the black frame and teleports there', () => {
    const { player, switches, scenes } = setup();
    let calls = 0;
    scenes.switchDistrict(() => {
      calls++;
      return { pos: { x: 50, z: 60 }, facing: 2 };
    });
    expect(scenes.busy).toBe(true);
    scenes.update(0.1);
    expect(calls).toBe(0);
    expect(player.at).toEqual([]);
    scenes.update(0.05);
    expect(calls).toBe(1);
    expect(player.at).toEqual([{ p: { x: 50, z: 60 }, facing: 2 }]);
    expect(switches).toEqual(['exterior']);
    scenes.update(0.2);
    expect(calls).toBe(1);
    expect(scenes.busy).toBe(false);
    expect(scenes.fade).toBe(1);
  });

  it('from inside an interior, lands on the street with no return plot', () => {
    const { scenes } = setup();
    scenes.enterInterior('room', door);
    scenes.update(0.3);
    expect(scenes.current).toBe('room');
    expect(scenes.returnPlot).toBe('shop');
    scenes.switchDistrict(() => ({ pos: { x: 5, z: 5 }, facing: 0 }));
    scenes.update(0.3);
    expect(scenes.current).toBe('exterior');
    expect(scenes.returnPlot).toBeNull();
  });

  it('ignores switchDistrict while a fade is running', () => {
    const { scenes } = setup();
    scenes.enterInterior('room', door);
    let called = false;
    scenes.switchDistrict(() => {
      called = true;
      return { pos: { x: 0, z: 0 }, facing: 0 };
    });
    scenes.update(0.3);
    expect(called).toBe(false);
    expect(scenes.current).toBe('room');
  });
});
