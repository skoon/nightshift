// Street pedestrians: they wander between sidewalk waypoints along A* paths, walk through the player
// (no collision; brief §6 asks only that they never block play), and give barks an anchor.
// Pathing is budgeted to one A* search per fixed step so a crowd of 20 never spikes a frame.
import { PEDESTRIANS } from '../art/characters.ts';
import type { Rng } from '../core/Rng.ts';
import type { Archetype } from '../narrative/barks.ts';
import type { Vec2 } from '../sim/types.ts';
import { TILE } from '../world/DistrictGen.ts';
import type { NavGrid } from '../world/NavGrid.ts';

/** Which bark archetype each pedestrian look speaks as. */
export const WALKER_ARCHETYPE: Readonly<Record<string, Archetype>> = {
  salaryman: 'gambler',
  courier: 'courier',
  punk: 'kid',
  elder: 'pilgrim',
  worker: 'dockworker',
  student: 'tenant',
  raincoat: 'vendor',
  chromer: 'synth',
};

export interface Walker {
  look: string;
  archetype: Archetype;
}

export function walkerFor(i: number): Walker {
  const look = PEDESTRIANS[i % PEDESTRIANS.length];
  if (!look) throw new Error('Npcs: no pedestrian looks');
  const archetype = WALKER_ARCHETYPE[look.id.split('.')[0] as string];
  if (!archetype) throw new Error(`Npcs: no bark archetype for look "${look.id}"`);
  return { look: look.id, archetype };
}

export interface Pedestrian {
  readonly id: number;
  readonly look: string;
  readonly archetype: Archetype;
  pos: Vec2;
  prev: Vec2;
  dir: Vec2;
  walking: boolean;
  speed: number;
  path: Vec2[];
  waitS: number;
  queued: boolean;
}

const MIN_HOP_M = 6;
const MAX_HOP_M = 30;
const TARGET_TRIES = 6;

export class Crowd {
  private readonly peds: Pedestrian[];
  private readonly queue: number[] = [];
  private paths = 0;

  constructor(
    private readonly nav: NavGrid,
    private readonly waypoints: readonly Vec2[],
    private readonly rng: Rng,
    walkers: readonly Walker[],
  ) {
    if (waypoints.length < 2) throw new Error(`Npcs: need at least 2 waypoints, got ${waypoints.length}`);
    this.peds = walkers.map((w, id) => {
      const at = { ...this.pick() };
      return { id, look: w.look, archetype: w.archetype, pos: at, prev: { ...at }, dir: { x: 0, z: 1 }, walking: false, speed: rng.range(1.0, 1.6), path: [], waitS: rng.range(0, 2), queued: false };
    });
    // Plan every first path now, while the district loads: the first A* searches run cold (~15 ms each)
    // and would otherwise land as a burst in the opening seconds of play.
    for (const p of this.peds) {
      this.queue.push(p.id);
      p.queued = true;
      this.planOne();
    }
  }

  get pedestrians(): readonly Pedestrian[] {
    return this.peds;
  }

  get pathsComputed(): number {
    return this.paths;
  }

  step(dtS: number): void {
    for (const p of this.peds) {
      p.prev = { ...p.pos };
      p.walking = false;
      if (p.waitS > 0) {
        p.waitS = Math.max(0, p.waitS - dtS);
        continue;
      }
      const next = p.path[0];
      if (!next) {
        if (!p.queued) {
          p.queued = true;
          this.queue.push(p.id);
        }
        continue;
      }
      const dx = next.x - p.pos.x;
      const dz = next.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      const stepM = p.speed * dtS;
      if (d <= stepM) {
        p.pos = { ...next };
        p.path.shift();
        if (p.path.length === 0) p.waitS = this.rng.range(1, 4);
      } else {
        p.pos = { x: p.pos.x + (dx / d) * stepM, z: p.pos.z + (dz / d) * stepM };
      }
      if (d > 0) {
        p.dir = { x: dx / d, z: dz / d };
        p.walking = true;
      }
    }
    this.planOne();
  }

  nearest(at: Vec2, maxM: number, skip: (id: number) => boolean = () => false): Pedestrian | null {
    let best: Pedestrian | null = null;
    let bestD = maxM;
    for (const p of this.peds) {
      if (skip(p.id)) continue;
      const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z);
      if (d <= bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  private planOne(): void {
    const id = this.queue.shift();
    if (id === undefined) return;
    const p = this.peds[id] as Pedestrian;
    p.queued = false;
    this.paths++;
    const path = this.nav.findPath(p.pos, this.target(p.pos));
    if (path && path.length > 0) p.path = path;
    else p.waitS = 1;
  }

  private target(from: Vec2): Vec2 {
    for (let i = 0; i < TARGET_TRIES; i++) {
      const w = this.pick();
      const d = Math.hypot(w.x - from.x, w.z - from.z);
      if (d >= MIN_HOP_M && d <= MAX_HOP_M) return w;
    }
    let w = this.pick();
    while (w.x === from.x && w.z === from.z) w = this.pick();
    return w;
  }

  private pick(): Vec2 {
    return this.waypoints[this.rng.int(0, this.waypoints.length - 1)] as Vec2;
  }
}

/** Centers of walkable sidewalk cells, shuffled and thinned so no two are closer than `minSpacingM`. */
export function sidewalkWaypoints(tiles: Uint8Array, tilesW: number, nav: NavGrid, rng: Rng, max: number, minSpacingM: number): Vec2[] {
  const cells: number[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const cx = i % tilesW;
    const cz = (i - cx) / tilesW;
    if (tiles[i] === TILE.sidewalk && nav.cellWalkable(cx, cz)) cells.push(i);
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [cells[i], cells[j]] = [cells[j] as number, cells[i] as number];
  }
  const out: Vec2[] = [];
  for (const i of cells) {
    if (out.length >= max) break;
    const cx = i % tilesW;
    const c = nav.centerOf(cx, (i - cx) / tilesW);
    if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) >= minSpacingM)) out.push(c);
  }
  return out;
}
