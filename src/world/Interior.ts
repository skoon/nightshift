// Interiors: small dollhouse rooms floating in black. Walls are one building box in interior mode
// (only the far walls' inner faces draw), the floor is the ground shader over an interior tile map.
// Open rooms (the rooftop) get a parapet instead of walls; Game draws the skyline backdrop behind them.
import * as THREE from 'three';
import type { Atlases } from '../art/buildAtlases';
import { characterFrame } from '../art/characters';
import { FLOOR } from '../art/ground';
import type { IsoCamera } from '../render/Camera';
import { BuildingBatch, type BuildingInstance } from '../render/BuildingBatch';
import { Ground } from '../render/Ground';
import type { PointLight } from '../render/Lighting';
import { SpriteBatch, type SpriteInstance } from '../render/SpriteBatch';
import { Rng } from '../core/Rng';
import type { Vec2 } from '../sim/types';
import type { Plot } from './DistrictGen';
import { NavGrid } from './NavGrid';
import { facingFromWorldDir, type Facing } from './Player';

export const WALL_STYLES = { concrete: 0, tiled: 1, corrugated: 2, brick: 3, glass: 4, dark: 5, moss: 6, pastel: 7 } as const;
export const WALL_HEIGHT_M = 3.2;
const CELL = 0.5;
const EXIT_OUT_M = 0.8;
const TEXELS_PER_M = 16;

export interface InteriorDef {
  id: string;
  name: string;
  w: number;
  d: number;
  floor: string;
  walls: string;
  open?: boolean;
  exit: Vec2;
  npcs: { speaker: string; x: number; z: number; facing: number }[];
  props: { sprite: string; x: number; z: number; block?: [number, number]; yaw?: number; emissive?: number }[];
  anchors: { location: string; x: number; z: number }[];
  lights?: { x: number; y: number; z: number; color: string; radius: number; intensity: number }[];
}

/** Walking within this distance of a door point switches scenes (brief §4.4: door triggers). */
export const DOOR_TRIGGER_M = 0.55;
const EXIT_MIN_M = 0.6;
const EXIT_MAX_M = 1.5;

const inside = (def: InteriorDef, p: { x: number; z: number }): boolean => p.x > 0 && p.z > 0 && p.x < def.w && p.z < def.d;

/** The interior's door: the exit point projected onto the nearer camera-side wall (+X or +Z). */
export function interiorDoorPoint(def: InteriorDef): Vec2 {
  return def.w - def.exit.x <= def.d - def.exit.z ? { x: def.w, z: def.exit.z } : { x: def.exit.x, z: def.d };
}

/** Returns a list of problems; empty means valid. */
export function validateInterior(def: InteriorDef): string[] {
  const errs: string[] = [];
  const where = `interior "${def.id}"`;
  if (!(def.w >= 3 && def.w <= 40 && def.d >= 3 && def.d <= 40)) errs.push(`${where}: size ${def.w}×${def.d} outside 3–40 m`);
  if (!inside(def, def.exit)) errs.push(`${where}: exit (${def.exit.x}, ${def.exit.z}) is outside the room`);
  else {
    const door = interiorDoorPoint(def);
    const gap = Math.hypot(door.x - def.exit.x, door.z - def.exit.z);
    if (gap < EXIT_MIN_M || gap > EXIT_MAX_M) errs.push(`${where}: exit must stand ${EXIT_MIN_M}–${EXIT_MAX_M} m from the door on a camera-side wall (is ${gap.toFixed(2)} m)`);
  }
  for (const n of def.npcs) if (!inside(def, n)) errs.push(`${where}: npc "${n.speaker}" is outside the room`);
  for (const p of def.props) if (!inside(def, p)) errs.push(`${where}: prop "${p.sprite}" is outside the room`);
  for (const a of def.anchors) if (!inside(def, a)) errs.push(`${where}: anchor "${a.location}" is outside the room`);
  if (!(def.floor in FLOOR)) errs.push(`${where}: unknown floor "${def.floor}"`);
  if (!(def.walls in WALL_STYLES)) errs.push(`${where}: unknown wall style "${def.walls}"`);
  return errs;
}

/** Where the player stands after leaving through a plot's door: 0.8 m out, facing away from it. */
export function exitPosition(plot: Plot, cam: IsoCamera): { pos: Vec2; facing: Facing } {
  const nx = plot.face === '+x' ? 1 : 0;
  const nz = plot.face === '+z' ? 1 : 0;
  return { pos: { x: plot.x + nx * EXIT_OUT_M, z: plot.z + nz * EXIT_OUT_M }, facing: facingFromWorldDir(nx, nz, cam) };
}

export interface InteriorScene {
  def: InteriorDef;
  root: THREE.Group;
  nav: NavGrid;
  lights: { key: string; light: PointLight }[];
  npcSprites: { speaker: string; handle: number; facing: Facing }[];
  sprites: SpriteBatch;
  dispose(): void;
}

function parapet(def: InteriorDef): BuildingInstance[] {
  const t = 0.3;
  const h = 0.7;
  const wall = (x: number, z: number, w: number, d: number): BuildingInstance => ({ x, z, w, d, h, y0: 0, facade: WALL_STYLES.concrete, roof: 0, seed: 7, lit: 0, interior: false });
  return [wall(def.w / 2, -t / 2, def.w + 2 * t, t), wall(-t / 2, def.d / 2, t, def.d)];
}

export function buildInterior(def: InteriorDef, atlases: Atlases, viewDir: THREE.Vector3): InteriorScene {
  const errs = validateInterior(def);
  if (errs.length) throw new Error(errs.join('\n'));
  const root = new THREE.Group();
  const n = Math.ceil(Math.max(def.w, def.d) / CELL);
  const floorType = FLOOR[def.floor as keyof typeof FLOOR];
  const tiles = new Uint8Array(n * n);
  const rng = Rng.fromSeed(`floor:${def.id}`);
  for (let cz = 0; cz < n; cz++) {
    for (let cx = 0; cx < n; cx++) {
      const inRoom = (cx + 0.5) * CELL < def.w && (cz + 0.5) * CELL < def.d;
      tiles[cz * n + cx] = inRoom ? floorType | (rng.int(0, 3) << 5) : 0;
    }
  }
  const ground = new Ground(tiles, n, CELL, { x: 0, z: 0 }, atlases.ground, viewDir, 0, 0);
  // Outside the room the floor plane must not draw: shrink it to the room.
  ground.mesh.geometry.dispose();
  ground.mesh.geometry = new THREE.PlaneGeometry(def.w, def.d).rotateX(-Math.PI / 2);
  ground.mesh.position.set(def.w / 2, 0, def.d / 2);
  root.add(ground.mesh);

  const boxes: BuildingInstance[] = def.open
    ? parapet(def)
    : [{ x: def.w / 2, z: def.d / 2, w: def.w, d: def.d, h: WALL_HEIGHT_M, y0: 0, facade: WALL_STYLES[def.walls as keyof typeof WALL_STYLES], roof: 0, seed: 11, lit: 0, interior: true }];
  const walls = new BuildingBatch(atlases.facades, boxes.length);
  walls.setAll(boxes);
  root.add(walls.mesh);

  const nav = new NavGrid(Math.ceil(def.w / CELL), Math.ceil(def.d / CELL), CELL, 0, 0);
  const frame = (name: string) => atlases.sprites.frame(name);
  const sprites = new SpriteBatch(`interior:${def.id}`, atlases.sprite, def.props.length + def.npcs.length + 64, true);
  for (const p of def.props) {
    const f = frame(p.sprite);
    const s: SpriteInstance = {
      x: p.x,
      y: 0,
      z: p.z,
      frame: f,
      widthM: f.w / TEXELS_PER_M,
      heightM: f.h / TEXELS_PER_M,
      mode: p.yaw === undefined ? 'billboard' : { yaw: p.yaw },
      emissive: p.emissive ?? 1.2,
      flipX: false,
      lit: 1,
    };
    sprites.add(s);
    if (p.block) nav.blockRect(p.x - p.block[0] / 2, p.z - p.block[1] / 2, p.x + p.block[0] / 2, p.z + p.block[1] / 2);
  }
  const npcSprites: InteriorScene['npcSprites'] = [];
  for (const npc of def.npcs) {
    const facing = (((npc.facing % 8) + 8) % 8) as Facing;
    const cf = characterFrame(npc.speaker, facing, 'idle', 0);
    const f = frame(cf.name);
    const handle = sprites.add({ x: npc.x, y: 0, z: npc.z, frame: f, widthM: f.w / TEXELS_PER_M, heightM: f.h / TEXELS_PER_M, mode: 'billboard', emissive: 1, flipX: cf.flipX, lit: 1 });
    const sh = frame('shadow');
    sprites.add({ x: npc.x, y: 0.01, z: npc.z, frame: sh, widthM: sh.w / TEXELS_PER_M, heightM: sh.h / TEXELS_PER_M, mode: 'ground', emissive: 0, flipX: false, lit: 0 });
    nav.blockRect(npc.x - 0.3, npc.z - 0.3, npc.x + 0.3, npc.z + 0.3);
    npcSprites.push({ speaker: npc.speaker, handle, facing });
  }
  sprites.flush();
  root.add(sprites.mesh);

  const lights = (def.lights ?? []).map((l, i) => ({
    key: `int:${def.id}:${i}`,
    light: { x: l.x, y: l.y, z: l.z, color: parseInt(l.color.slice(1), 16), radius: l.radius, intensity: l.intensity, priority: 2 },
  }));

  return {
    def,
    root,
    nav,
    lights,
    npcSprites,
    sprites,
    dispose() {
      ground.dispose();
      walls.mesh.geometry.dispose();
      (walls.mesh.material as THREE.Material).dispose();
      sprites.mesh.geometry.dispose();
      (sprites.mesh.material as THREE.Material).dispose();
    },
  };
}
