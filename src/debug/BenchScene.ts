/**
 * M1 gate scene: 300 building boxes and 2000 instanced sprites under the full
 * post chain. Deliberately synthetic and seeded — M2 replaces it with the real
 * procedural district — but dense enough to prove the pipeline has headroom.
 */

import {
  CanvasTexture,
  Color,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  NoColorSpace,
  PlaneGeometry,
  RepeatWrapping,
  Vector3,
  type Scene,
} from 'three'
import type { BuildingBatch } from '../render/BuildingBatch'
import type { Lighting } from '../render/Lighting'
import type { SpriteBatch } from '../render/SpriteBatch'
import { registerTexture } from '../render/TextureRegistry'

const SIGN_SPRITES = ['sign-noodle', 'sign-clinic', 'holo-ad', 'banner', 'vending'] as const
const PROP_SPRITES = ['crate', 'dumpster', 'vent', 'barrel', 'aircon', 'antenna', 'trash', 'puddle'] as const
const PEOPLE_SPRITES = ['contractor-idle', 'contractor-walk', 'npc-stocky', 'npc-tall'] as const

const NEON_TINTS = [
  new Color(1.0, 0.72, 0.36),
  new Color(0.55, 1.0, 0.95),
  new Color(1.0, 0.5, 0.75),
  new Color(1.0, 0.95, 0.85),
]

const PEOPLE_TINTS = [
  new Color(1.0, 0.95, 0.9),
  new Color(0.85, 0.95, 1.0),
  new Color(1.0, 0.85, 0.75),
  new Color(0.8, 0.9, 0.85),
]

export interface BenchCounts {
  readonly buildings: number
  readonly sprites: number
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function buildAsphaltTexture(): CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('NIGHTSHIFT: asphalt texture bake failed')

  ctx.fillStyle = '#0c1218'
  ctx.fillRect(0, 0, size, size)

  let seed = 90210
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  for (let index = 0; index < 420; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    const value = random()
    ctx.fillStyle = value > 0.82 ? '#18232c' : value > 0.4 ? '#0f161d' : '#080d12'
    ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1)
  }

  // Wet puddle streaks: the ground reads as sodium-lit and soaked.
  for (let index = 0; index < 14; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    ctx.fillStyle = 'rgba(60, 110, 120, 0.16)'
    ctx.fillRect(x, y, 2 + Math.floor(random() * 9), 1 + Math.floor(random() * 2))
  }

  const texture = new CanvasTexture(canvas)
  texture.magFilter = NearestFilter
  texture.minFilter = NearestFilter
  texture.generateMipmaps = false
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = NoColorSpace
  texture.repeat.set(28, 28)
  texture.needsUpdate = true
  registerTexture(texture, size, size)
  return texture
}

export class BenchScene {
  private readonly random = mulberry32(20261105)

  constructor(
    private readonly scene: Scene,
    private readonly sprites: SpriteBatch,
    private readonly buildings: BuildingBatch,
    private readonly lights: Lighting,
  ) {}

  build(counts: BenchCounts): void {
    this.buildGround()
    this.buildBuildings(counts.buildings)
    this.buildSprites(counts.sprites)
    this.buildLights()
  }

  /** Draw-call cost of the bench scene, for the gate report. */
  get expectedDrawCalls(): number {
    return 5
  }

  private buildGround(): void {
    const geometry = new PlaneGeometry(260, 260, 1, 1)
    const material = new MeshBasicMaterial({ map: buildAsphaltTexture(), color: new Color(0.85, 0.92, 1.0) })
    const ground = new Mesh(geometry, material)
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.02
    this.scene.add(ground)
  }

  private buildBuildings(count: number): void {
    this.buildings.begin()
    for (let index = 0; index < count; index += 1) {
      const side = index % 2 === 0 ? -1 : 1
      const row = Math.floor(index / 2)
      const lane = Math.floor(row / 20)
      const z = -62 + (row % 20) * 6.4 + (this.random() - 0.5) * 1.4
      const x = side * (8.5 + lane * 7.5 + this.random() * 2.5)
      const shade = 0.78 + this.random() * 0.4

      this.buildings.add({
        x,
        z,
        width: 5 + this.random() * 4,
        depth: 4.5 + this.random() * 3,
        height: 9 + this.random() * 19,
        tint: new Color(shade * 0.92, shade * 0.95, shade * 1.06),
      })
    }
    this.buildings.end()
  }

  private buildSprites(count: number): void {
    this.sprites.begin()
    const signBudget = Math.floor(count * 0.4)
    const peopleBudget = Math.floor(count * 0.3)

    const signIds = SIGN_SPRITES
    const propIds = PROP_SPRITES
    const peopleIds = PEOPLE_SPRITES

    for (let index = 0; index < signBudget; index += 1) {
      const id = signIds[Math.floor(this.random() * signIds.length)] ?? 'sign-noodle'
      const side = this.random() > 0.5 ? -1 : 1
      const x = side * (7.3 + this.random() * 0.6)
      const z = -62 + this.random() * 124
      const y = 2.6 + this.random() * 9
      const tint = NEON_TINTS[Math.floor(this.random() * NEON_TINTS.length)] ?? NEON_TINTS[0]
      this.sprites.add(id, x, y, z, {
        tint,
        flip: side > 0,
        emissive: 1,
        scale: 0.9 + this.random() * 0.7,
      })
    }

    for (let index = 0; index < count - signBudget - peopleBudget; index += 1) {
      const id = propIds[Math.floor(this.random() * propIds.length)] ?? 'crate'
      const side = this.random() > 0.5 ? -1 : 1
      const onWall = id === 'vent' || id === 'aircon' || id === 'antenna'
      const x = side * (6.2 + this.random() * 1.1)
      const y = onWall ? 2.4 + this.random() * 4.5 : 0
      const z = -62 + this.random() * 124
      this.sprites.add(id, x, y, z, {
        tint: NEON_TINTS[Math.floor(this.random() * NEON_TINTS.length)] ?? NEON_TINTS[0],
        flip: side > 0,
        emissive: id === 'vent' ? 0.8 : id === 'puddle' ? 0 : 0.15,
        scale: 0.85 + this.random() * 0.5,
      })
    }

    for (let index = 0; index < peopleBudget; index += 1) {
      const id = peopleIds[Math.floor(this.random() * peopleIds.length)] ?? 'npc-stocky'
      const x = (this.random() - 0.5) * 12
      const z = -62 + this.random() * 124
      this.sprites.add(id, x, 0, z, {
        tint: PEOPLE_TINTS[Math.floor(this.random() * PEOPLE_TINTS.length)] ?? PEOPLE_TINTS[0],
        flip: this.random() > 0.5,
        emissive: 0.35,
      })
    }

    this.sprites.end()
  }

  private buildLights(): void {
    this.lights.clear()
    for (let index = 0; index < 6; index += 1) {
      const side = index % 2 === 0 ? -1 : 1
      this.lights.add({
        position: new Vector3(side * 4.2, 3.4, -26 + index * 10.5),
        color: new Color(1.0, 0.66, 0.3),
        intensity: 0.55,
        range: 13,
        flicker: index === 2 ? 0.35 : undefined,
      })
    }
  }
}
