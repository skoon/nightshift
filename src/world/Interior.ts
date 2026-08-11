/**
 * Interior scenes (§7 M3): entered by walking into a door trigger, exited by
 * walking back into the same door, preserving the district position the
 * player stood at when they entered.
 *
 * Each interior is a small room living at its own coordinate patch, far
 * enough from the district and from every other interior that the camera's
 * ~30m x 17m view never shows two "scenes" at once — that's the entire scene
 * transition mechanism, no visibility toggling required. Room geometry is
 * plain `BuildingBox` data merged into the same single building mesh as the
 * district (see main.ts), so interiors cost zero extra draw calls.
 *
 * The three interiors below are the three locations with an authored
 * dialogue thread in content/district-01/locations.json (kudo-noodle,
 * voss-office, signal-booth) — this is the JSON-shaped data an authored
 * interior would load from; it lives here as a typed const rather than a
 * fourth content file because this agent's file allowlist doesn't include
 * adding new content/ JSON.
 */

import type { BuildingBox } from '../render/BuildingMesh';
import type { MoveResolver } from './NavGrid';

export interface InteriorDef {
  readonly id: string;
  readonly name: string;
  readonly originX: number;
  readonly originZ: number;
  readonly width: number;
  readonly depth: number;
}

const WALL_T = 0.6;
const DOOR_GAP = 1.6;
/** Keeps every interior's coordinate patch clear of the district and of each
 *  other — comfortably larger than any room or the camera's view extent. */
const ORIGIN_SPACING = 500;

function makeInterior(index: number, id: string, name: string, width: number, depth: number): InteriorDef {
  return { id, name, originX: (index + 1) * ORIGIN_SPACING, originZ: (index + 1) * ORIGIN_SPACING, width, depth };
}

export const INTERIORS: Readonly<Record<string, InteriorDef>> = {
  'kudo-noodle': makeInterior(0, 'kudo-noodle', "Kudo's Noodle Stand", 7, 5),
  'voss-office': makeInterior(1, 'voss-office', "Voss's Collections Window", 6, 5),
  'signal-booth': makeInterior(2, 'signal-booth', 'The Signal Booth', 4, 4),
};

/** World point of an interior's door, on its south wall gap. Also the point
 *  the player must approach from inside to exit. */
export function doorPoint(def: InteriorDef): { x: number; z: number } {
  return { x: def.originX, z: def.originZ + def.depth / 2 };
}

/** Where the player lands just inside the room after entering. Kept further
 *  from the door than DOOR_TRIGGER_RADIUS so landing here doesn't
 *  immediately re-trigger the exit check on the next frame. */
export function entryPoint(def: InteriorDef): { x: number; z: number } {
  return { x: def.originX, z: def.originZ + def.depth / 2 - (DOOR_TRIGGER_RADIUS + 0.8) };
}

/** Four wall segments (south wall split around the door gap) as plain
 *  building boxes, ready to merge into the shared building mesh. */
export function buildInteriorWalls(def: InteriorDef): BuildingBox[] {
  const { originX: ox, originZ: oz, width: w, depth: d } = def;
  const wallHeight = 3;
  const southSegW = (w - DOOR_GAP) / 2;
  return [
    // North wall.
    { x: ox, z: oz - d / 2, width: w, depth: WALL_T, height: wallHeight },
    // West / east walls.
    { x: ox - w / 2, z: oz, width: WALL_T, depth: d, height: wallHeight },
    { x: ox + w / 2, z: oz, width: WALL_T, depth: d, height: wallHeight },
    // South wall, split around the door gap.
    { x: ox - DOOR_GAP / 2 - southSegW / 2, z: oz + d / 2, width: southSegW, depth: WALL_T, height: wallHeight },
    { x: ox + DOOR_GAP / 2 + southSegW / 2, z: oz + d / 2, width: southSegW, depth: WALL_T, height: wallHeight },
  ];
}

const ROOM_MARGIN = 0.6;

/** Collision surface for the player while inside a room: clamp to the floor
 *  rect, inset from the walls. Interiors don't need a NavGrid — a rectangle
 *  is the whole footprint. */
export class InteriorBounds implements MoveResolver {
  constructor(private readonly def: InteriorDef) {}

  resolveMove(x: number, z: number, dx: number, dz: number): readonly [number, number] {
    const { originX: ox, originZ: oz, width: w, depth: d } = this.def;
    const nx = clamp(x + dx, ox - w / 2 + ROOM_MARGIN, ox + w / 2 - ROOM_MARGIN);
    const nz = clamp(z + dz, oz - d / 2 + ROOM_MARGIN, oz + d / 2 - ROOM_MARGIN);
    return [nx, nz];
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

export const DOOR_TRIGGER_RADIUS = 1.2;

export interface DistrictDoor {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

interface Session {
  readonly interiorId: string;
  readonly returnX: number;
  readonly returnZ: number;
}

/** Tracks whether the player is inside an interior and remembers the
 *  district position to restore on exit. */
export class InteriorManager {
  #session: Session | null = null;
  /** The door just exited through — suppressed until the player leaves its
   *  radius, otherwise landing back at the door re-triggers entry on the
   *  very next frame. */
  #suppressDoorId: string | null = null;

  get active(): InteriorDef | null {
    return this.#session ? INTERIORS[this.#session.interiorId]! : null;
  }

  /** Call each frame while in the district. Returns the entered interior's
   *  def if the player just stepped onto a door with an authored interior. */
  checkEnter(playerX: number, playerZ: number, doors: readonly DistrictDoor[]): InteriorDef | null {
    if (this.#session) return null;
    for (const d of doors) {
      const def = INTERIORS[d.id];
      if (!def) continue;
      const inRange = within(playerX, playerZ, d.x, d.z, DOOR_TRIGGER_RADIUS);
      if (d.id === this.#suppressDoorId) {
        if (!inRange) this.#suppressDoorId = null;
        continue;
      }
      if (inRange) {
        this.#session = { interiorId: d.id, returnX: playerX, returnZ: playerZ };
        return def;
      }
    }
    return null;
  }

  /** Call each frame while inside an interior. True once the player has
   *  walked back into the door gap. */
  checkExitTrigger(playerX: number, playerZ: number): boolean {
    if (!this.#session) return false;
    const def = INTERIORS[this.#session.interiorId]!;
    const p = doorPoint(def);
    return within(playerX, playerZ, p.x, p.z, DOOR_TRIGGER_RADIUS);
  }

  /** Consume the active session, returning the district position to restore. */
  exit(): { x: number; z: number } | null {
    if (!this.#session) return null;
    const { interiorId, returnX, returnZ } = this.#session;
    this.#suppressDoorId = interiorId;
    this.#session = null;
    return { x: returnX, z: returnZ };
  }
}

function within(ax: number, az: number, bx: number, bz: number, r: number): boolean {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz <= r * r;
}
