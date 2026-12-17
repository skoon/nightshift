// Turns a generated District into draw calls: ground (1), buildings (1), props + signs + plot
// fixtures (1), cables (1). Owns the district's light sources and feeds the LightPool each frame.
import * as THREE from 'three';
import type { Atlases } from '../art/buildAtlases';
import { DOOR_VARIANTS, STEAM_FRAMES } from '../art/props';
import type { AtlasFrame } from '../render/Atlas';
import { BuildingBatch } from '../render/BuildingBatch';
import { buildCables } from '../render/Cables';
import { Ground } from '../render/Ground';
import type { LightPool, PointLight } from '../render/Lighting';
import { SpriteBatch, type SpriteInstance } from '../render/SpriteBatch';
import type { District, Plot } from './DistrictGen';
import { TILE } from './DistrictGen';
import { isSign, type PropPlacement } from './Props';

const TEXELS_PER_M = 16;
const LIGHT_RANGE_M = 30;
const STEAM_FPS = 6;
const PLOT_LIGHT_PRIORITY = 2;
const PLOT_COLORS = [0xffcf7a, 0x38e7ff, 0xff3d8b, 0x2fffc0] as const;

export type FrameLookup = (name: string) => AtlasFrame;

export function frameForProp(kind: string): string {
  return kind === 'steam' ? 'steam:0' : kind;
}


export function spriteForProp(p: PropPlacement, frame: FrameLookup): SpriteInstance {
  const f = frame(frameForProp(p.kind));
  return {
    x: p.x,
    y: p.y,
    z: p.z,
    frame: f,
    widthM: f.w / TEXELS_PER_M,
    heightM: f.h / TEXELS_PER_M,
    mode: p.mode,
    emissive: p.emissive,
    flipX: false,
    ...(p.sign ? { sign: p.sign } : {}),
    lit: isSign(p.kind) ? 0 : 1,
  };
}

export function propLight(p: PropPlacement): PointLight | null {
  if (!p.light) return null;
  return { x: p.x, y: p.light.y, z: p.z, color: p.light.color, radius: p.light.radius, intensity: p.light.intensity, priority: 1 };
}

/** The sprites that dress an authored plot, and the light that marks it. */
export function plotFixtures(plot: Plot, variant: number, frame: FrameLookup): { sprites: SpriteInstance[]; light: PointLight } {
  const nx = plot.face === '+x' ? 1 : 0;
  const nz = plot.face === '+z' ? 1 : 0;
  const out = (m: number): { x: number; z: number } => ({ x: plot.x + nx * m, z: plot.z + nz * m });
  const sized = (name: string, at: { x: number; z: number }, mode: SpriteInstance['mode']): SpriteInstance => {
    const f = frame(name);
    return { ...at, y: 0, frame: f, widthM: f.w / TEXELS_PER_M, heightM: f.h / TEXELS_PER_M, mode, emissive: 1.4, flipX: false, lit: 1 };
  };
  const sprites: SpriteInstance[] = [];
  if (plot.kind === 'door') sprites.push(sized(`door:${variant % DOOR_VARIANTS}`, out(0.03), { yaw: plot.yaw }));
  if (plot.kind === 'stall') sprites.push(sized('stall', out(1.2), 'billboard'));
  if (plot.kind === 'kiosk') sprites.push(sized('kiosk', out(0.5), 'billboard'));
  const l = out(plot.kind === 'stall' ? 1.6 : 1.1);
  return {
    sprites,
    light: { x: l.x, y: 2.6, z: l.z, color: PLOT_COLORS[variant % PLOT_COLORS.length] ?? 0xffcf7a, radius: 6, intensity: 1.2, priority: PLOT_LIGHT_PRIORITY },
  };
}

export class DistrictView {
  readonly root = new THREE.Group();
  readonly lights: { key: string; light: PointLight }[] = [];
  private readonly ground: Ground;
  private readonly buildings: BuildingBatch;
  private readonly sprites: SpriteBatch;
  private readonly cables: THREE.LineSegments;
  private readonly steam: { handle: number; phase: number }[] = [];
  private lastSteamFrame = -1;
  private readonly frameOf: FrameLookup;

  constructor(
    readonly district: District,
    private readonly atlases: Atlases,
    viewDir: THREE.Vector3,
  ) {
    this.frameOf = (name) => atlases.sprites.frame(name);
    const d = district;
    this.ground = new Ground(d.tiles, d.tilesW, d.nav.cell, { x: 0, z: 0 }, atlases.ground, viewDir, 40, TILE.building);
    this.root.add(this.ground.mesh);

    this.buildings = new BuildingBatch(atlases.facades, d.buildings.length);
    this.buildings.setAll(d.buildings);
    this.root.add(this.buildings.mesh);

    const capacity = d.props.length + d.plots.length * 2;
    this.sprites = new SpriteBatch('district', atlases.sprite, capacity, false);
    d.props.forEach((p, i) => {
      const handle = this.sprites.add(spriteForProp(p, this.frameOf));
      if (p.kind === 'steam') this.steam.push({ handle, phase: i % STEAM_FRAMES });
      const l = propLight(p);
      if (l) this.lights.push({ key: `prop${i}`, light: l });
    });
    d.plots.forEach((plot, i) => {
      const fx = plotFixtures(plot, i, this.frameOf);
      for (const s of fx.sprites) this.sprites.add(s);
      this.lights.push({ key: `plot:${plot.id}`, light: fx.light });
    });
    this.sprites.flush();
    this.root.add(this.sprites.mesh);

    this.cables = buildCables(d.cables);
    this.root.add(this.cables);
  }

  update(timeS: number): void {
    const f = Math.floor(timeS * STEAM_FPS);
    if (f === this.lastSteamFrame) return;
    this.lastSteamFrame = f;
    for (const s of this.steam) {
      const cur = this.sprites.get(s.handle);
      this.sprites.set(s.handle, { ...cur, frame: this.frameOf(`steam:${(f + s.phase) % STEAM_FRAMES}`) });
    }
    if (this.steam.length > 0) this.sprites.flush();
  }

  /** Requests every district light within range of the focus; the pool keeps the best 8. */
  requestLights(pool: LightPool, focus: { x: number; z: number }): void {
    for (const { key, light } of this.lights) {
      if (Math.abs(light.x - focus.x) > LIGHT_RANGE_M || Math.abs(light.z - focus.z) > LIGHT_RANGE_M) continue;
      pool.request(key, light);
    }
  }

  dispose(): void {
    this.ground.dispose();
    this.buildings.mesh.geometry.dispose();
    (this.buildings.mesh.material as THREE.Material).dispose();
    this.sprites.mesh.geometry.dispose();
    (this.sprites.mesh.material as THREE.Material).dispose();
    this.cables.geometry.dispose();
    (this.cables.material as THREE.Material).dispose();
    void this.atlases;
  }
}
