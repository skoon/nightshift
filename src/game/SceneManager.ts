// Switches between the street and interiors with a 250 ms fade through black: 125 ms out, swap
// (teleport + scene change), 125 ms in. Requests during a transition are ignored, so a held key or
// a double trigger can never queue a second switch.
import type { IsoCamera } from '../render/Camera';
import type { Vec2 } from '../sim/types';
import type { Plot } from '../world/DistrictGen';
import { exitPosition, type InteriorDef } from '../world/Interior';
import type { Facing } from '../world/Player';

const HALF_S = 0.125;

export interface Teleportable {
  teleport(p: Vec2, facing?: Facing): void;
}

export type Arrival = { pos: Vec2; facing: Facing };
/** `arrive` (district travel) runs at the black frame and says where to put the player. */
type Pending = { to: string; pos?: Vec2; facing?: Facing; arrive?: () => Arrival };

export class SceneManager {
  current: 'exterior' | string = 'exterior';
  fade = 1;
  private pending: Pending | null = null;
  private t = 0;
  private phase: 'idle' | 'out' | 'in' = 'idle';
  private returnTo: { pos: Vec2; facing: Facing } | null = null;
  private returnPlotId: string | null = null;

  constructor(
    private readonly interiors: ReadonlyMap<string, InteriorDef>,
    private readonly player: Teleportable,
    private readonly cam: IsoCamera,
    private readonly onSwitch: (to: 'exterior' | string) => void,
  ) {}

  get busy(): boolean {
    return this.phase !== 'idle';
  }

  enterInterior(id: string, fromDoor: Plot): void {
    const def = this.interiors.get(id);
    if (!def) throw new Error(`SceneManager: unknown interior "${id}"`);
    if (this.busy) return;
    this.returnTo = exitPosition(fromDoor, this.cam);
    this.returnPlotId = fromDoor.id;
    this.begin({ to: id, pos: def.exit });
  }

  /** The street door the player came in by, while inside (saved so a reload can walk back out). */
  get returnPlot(): string | null {
    return this.returnPlotId;
  }

  /** Puts the player straight into an interior with no fade (loading a save). */
  restoreInside(id: string, fromDoor: Plot, pos: Vec2, facing: Facing): void {
    if (!this.interiors.has(id)) throw new Error(`SceneManager: unknown interior "${id}"`);
    this.returnTo = exitPosition(fromDoor, this.cam);
    this.returnPlotId = fromDoor.id;
    this.current = id;
    this.player.teleport(pos, facing);
    this.onSwitch(id);
  }

  exitToStreet(): void {
    if (this.busy) return;
    if (this.current === 'exterior' || !this.returnTo) throw new Error('SceneManager: not inside an interior');
    this.begin({ to: 'exterior', pos: this.returnTo.pos, facing: this.returnTo.facing });
  }

  /** Fades to the street at `pos` (map travel), from the street or from inside. */
  travel(pos: Vec2, facing: Facing): void {
    if (this.busy) return;
    this.begin({ to: 'exterior', pos, facing });
  }

  /**
   * Fades to another district. `arrive` runs once at the black frame: it swaps the district and
   * returns where the player lands, so the old district is visible until the screen is black.
   */
  switchDistrict(arrive: () => Arrival): void {
    if (this.busy) return;
    this.begin({ to: 'exterior', arrive });
  }

  private begin(p: Pending): void {
    this.pending = p;
    this.phase = 'out';
    this.t = 0;
  }

  update(dtS: number): void {
    if (this.phase === 'idle') return;
    this.t += dtS;
    if (this.phase === 'out') {
      this.fade = Math.max(0, 1 - this.t / HALF_S);
      if (this.t >= HALF_S) {
        const p = this.pending as Pending;
        this.current = p.to;
        if (p.to === 'exterior') this.returnPlotId = null;
        const at = p.arrive ? p.arrive() : { pos: p.pos as Vec2, facing: p.facing };
        this.player.teleport(at.pos, at.facing);
        this.onSwitch(p.to);
        this.pending = null;
        this.phase = 'in';
        this.t -= HALF_S;
      }
    }
    if (this.phase === 'in') {
      this.fade = Math.min(1, this.t / HALF_S);
      if (this.t >= HALF_S) {
        this.fade = 1;
        this.phase = 'idle';
      }
    }
  }
}
