/**
 * Entry point.
 *
 * Query flags:
 *   ?bench=cubes  — M0 acceptance: 200 unbatched cubes, budget check must fire
 *   ?bench=m1     — M1 acceptance: 2000 sprites + 300 buildings + full post FX
 *   ?seed=N       — district seed
 */

import { BoxGeometry, Color, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { Loop } from './core/Loop';
import { Atlas, createTileTexture } from './render/Atlas';
import { buildBuildings, type BuildingBox } from './render/BuildingMesh';
import {
  createBuildingMaterial,
  createGroundMaterial,
  createSpriteMaterial,
} from './render/Materials';
import { Renderer } from './render/Renderer';
import { SpriteBatch } from './render/SpriteBatch';
import {
  buildAtlas,
  drawGroundTile,
  FACADE_TILE,
  makeRng,
  PROP_SIZE,
  type PropKind,
} from './render/art/generate';
import { NEON } from './render/art/palette';

const params = new URLSearchParams(location.search);
const bench = params.get('bench') ?? 'm1';
const seed = Number(params.get('seed') ?? 1337);

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('missing #game canvas');

const renderer = new Renderer(canvas);
const rng = makeRng(seed);

// ── art ─────────────────────────────────────────────────────────────────────
const atlas = new Atlas(1024);
const index = buildAtlas(atlas, seed, 0.3);

const GROUND_TILE_PX = FACADE_TILE * 2;
const GROUND_TILE_M = GROUND_TILE_PX / 16;
const groundTex = createTileTexture(
  GROUND_TILE_PX,
  (a, e) => drawGroundTile(a, e, makeRng(seed ^ 0x9e37), 0.85),
  192 / GROUND_TILE_M,
);

const spriteMaterial = createSpriteMaterial(renderer.uniforms, atlas.texture, atlas.emissiveTexture);
const buildingMaterial = createBuildingMaterial(renderer.uniforms, atlas.texture);
const groundMaterial = createGroundMaterial(
  renderer.uniforms,
  groundTex,
  renderer.reflectionTexture,
);

// ── ground ──────────────────────────────────────────────────────────────────
const ground = new Mesh(new PlaneGeometry(192, 192), groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.updateMatrix();
ground.matrixAutoUpdate = false;
renderer.scene.add(ground);

// ── district ────────────────────────────────────────────────────────────────
/** Blocks on a street grid; the real seeded generator lands in M2. */
function layoutBlocks(count: number): BuildingBox[] {
  const boxes: BuildingBox[] = [];
  // The orthographic camera sees ~20 m × 11 m at 24 px/m, so the street grid
  // has to be tight enough that a building is always in frame. A 31 m pitch
  // (the obvious "city block" number) puts every wall outside the viewport and
  // the player walks through an empty void.
  const street = 10;
  const block = 13;
  const pitch = block + street;
  // Size the grid to the count and CENTRE it on the origin. Sizing it to a
  // generous bound and filling from one corner puts the whole district
  // hundreds of metres from where the player starts.
  const side = Math.max(1, Math.ceil(Math.sqrt(count / 4)));
  const half = Math.floor(side / 2);
  for (let gz = -half; gz < side - half && boxes.length < count; gz++) {
    for (let gx = -half; gx < side - half && boxes.length < count; gx++) {
      // Leave the origin block empty — the player starts here and needs to be
      // standing in a street, not inside a wall.
      if (gx === 0 && gz === 0) continue;
      const bx = gx * pitch;
      const bz = gz * pitch;
      // 2×2 buildings per block, jittered, so the skyline is not a checkerboard.
      for (let i = 0; i < 4 && boxes.length < count; i++) {
        const ox = (i % 2) * (block / 2) - block / 4;
        const oz = ((i / 2) | 0) * (block / 2) - block / 4;
        const w = 5 + rng() * 2.5;
        const d = 5 + rng() * 2.5;
        boxes.push({
          x: bx + ox + (rng() - 0.5) * 1.5,
          z: bz + oz + (rng() - 0.5) * 1.5,
          width: w,
          depth: d,
          // Heights are whole storeys (TILE_M = 3 m). The camera only sees
          // ~17 m of world vertically, so most frontage must be 1–3 storeys or
          // the street is permanently occluded and the player walks a canyon
          // floor they can never see.
          height: 3 * (1 + Math.floor(rng() * 3)) + (rng() < 0.14 ? 3 * (2 + Math.floor(rng() * 4)) : 0),
        });
      }
    }
  }
  return boxes;
}

const BUILDING_COUNT = bench === 'cubes' ? 40 : 300;
const boxes = layoutBlocks(BUILDING_COUNT);
renderer.scene.add(buildBuildings(boxes, index.facades, index.roofs, buildingMaterial, rng));

// ── sprites ─────────────────────────────────────────────────────────────────
const SPRITE_CAP = 2400;
const sprites = new SpriteBatch(spriteMaterial, SPRITE_CAP);
renderer.scene.add(sprites.mesh);

const PROP_KINDS = Object.keys(PROP_SIZE) as PropKind[];

/** Signs live on building faces; props and people live on the street. */
function populate(target: number): void {
  let placed = 0;
  // Signs: hung off the two visible walls of each building.
  for (const b of boxes) {
    if (placed >= target * 0.55) break;
    const n = 1 + ((rng() * 3) | 0);
    for (let i = 0; i < n && placed < target * 0.55; i++) {
      const region = index.signs[(rng() * index.signs.length) | 0]!;
      const onZ = rng() < 0.5;
      const y = 2 + rng() * Math.max(1, b.height - 4);
      sprites.add({
        region,
        x: onZ ? b.x + (rng() - 0.5) * b.width * 0.7 : b.x + b.width / 2 + 0.35,
        y,
        z: onZ ? b.z + b.depth / 2 + 0.35 : b.z + (rng() - 0.5) * b.depth * 0.7,
        emissive: 1,
      });
      placed++;
    }
  }
  // Street clutter.
  while (placed < target * 0.85) {
    const kind = PROP_KINDS[(rng() * PROP_KINDS.length) | 0]!;
    const variants = index.props[kind];
    sprites.add({
      region: variants[(rng() * variants.length) | 0]!,
      x: (rng() - 0.5) * 170,
      y: 0,
      z: (rng() - 0.5) * 170,
      emissive: 0.9,
    });
    placed++;
  }
  // Crowd.
  while (placed < target) {
    const look = index.characters[(rng() * index.characters.length) | 0]!;
    const dir = (rng() * look.length) | 0;
    sprites.add({
      region: look[dir]![0]!,
      x: (rng() - 0.5) * 170,
      y: 0,
      z: (rng() - 0.5) * 170,
      emissive: 1,
    });
    placed++;
  }
}
populate(bench === 'cubes' ? 200 : 2000);

// ── M0 acceptance: 200 unbatched cubes must trip the budget check ───────────
if (bench === 'cubes') {
  const geo = new BoxGeometry(1, 1, 1);
  for (let i = 0; i < 200; i++) {
    const m = new Mesh(geo, new MeshBasicMaterial({ color: 0x44ff88 }));
    m.position.set((rng() - 0.5) * 40, 0.5 + rng() * 3, (rng() - 0.5) * 40);
    renderer.scene.add(m);
  }
  console.warn('[bench] 200 unbatched cubes spawned — FrameBudget should report draw calls > 150');
}

// ── lights: the ≤8 that actually cast (§5) ──────────────────────────────────
const lightSpots = Array.from({ length: 12 }, () => ({
  pos: new Vector3((rng() - 0.5) * 120, 2.5 + rng() * 2, (rng() - 0.5) * 120),
  color: new Color(
    [NEON.magenta, NEON.cyan, NEON.amber, NEON.violet][(rng() * 4) | 0] ?? NEON.cyan,
  ),
  phase: rng() * Math.PI * 2,
  rate: 0.6 + rng() * 2.4,
}));

// ── camera drive ────────────────────────────────────────────────────────────
const held = new Set<string>();
addEventListener('keydown', (e) => held.add(e.code));
addEventListener('keyup', (e) => held.delete(e.code));

const walker = new Vector3(0, 0, 0);
let t = 0;

const loop = new Loop(
  (dt) => {
    t += dt;
    const speed = held.has('ShiftLeft') ? 24 : 8;
    // Screen-relative: the camera is locked at 45°, so W is "up-screen".
    const r = renderer.camera.right2D;
    let mx = 0;
    let mz = 0;
    if (held.has('KeyW')) (mx -= -r.y), (mz -= r.x);
    if (held.has('KeyS')) (mx += -r.y), (mz += r.x);
    if (held.has('KeyA')) (mx -= r.x), (mz -= r.y);
    if (held.has('KeyD')) (mx += r.x), (mz += r.y);
    const len = Math.hypot(mx, mz) || 1;
    walker.x += (mx / len) * speed * dt;
    walker.z += (mz / len) * speed * dt;

    renderer.camera.follow(walker.x, 0, walker.z, dt);

    // Flicker: a doorway light that cannot decide whether it is on.
    renderer.lighting.clear();
    for (let i = 0; i < lightSpots.length; i++) {
      const l = lightSpots[i]!;
      const flicker = 0.6 + 0.4 * Math.sin(t * l.rate + l.phase) ** 2;
      renderer.lighting.request({
        id: `spot-${i}`,
        position: l.pos,
        color: l.color,
        intensity: 1.6 * flicker,
        range: 14,
        priority: -l.pos.distanceToSquared(renderer.camera.target) / 1000,
      });
    }
  },
  (_alpha, frameMs) => {
    renderer.render(frameMs / 1000, frameMs);
  },
);

loop.start();

// Handy for the visual-critic pass: window.__nightshift.atlasPNG()
Object.assign(window, {
  __nightshift: {
    atlasPNG: () => atlas.toDataURL(),
    spriteCount: () => sprites.count,
    buildingCount: BUILDING_COUNT,
    drawCalls: () => renderer.gl.info.render.calls,
    triangles: () => renderer.gl.info.render.triangles,
  },
});
