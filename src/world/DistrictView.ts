/**
 * Pushes a `District` into the render batches.
 *
 * This is the only module that knows both the world model and the renderer, and
 * it is the whole reason a generated district costs 5 draw calls: every block
 * goes into one instanced batch and every prop into another.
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
import type { Block, District, Prop, StreetLamp } from './Block'
import type { BuildingBatch } from '../render/BuildingBatch'
import type { Lighting } from '../render/Lighting'
import type { SpriteBatch } from '../render/SpriteBatch'
import { registerTexture } from '../render/TextureRegistry'

/** Wet asphalt: dark, mottled, with faint cyan streaks where light collects. */
function bakeAsphaltTexture(): CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('NIGHTSHIFT: asphalt texture bake failed')

  ctx.fillStyle = '#0b1118'
  ctx.fillRect(0, 0, size, size)

  let seed = 7
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  for (let index = 0; index < 520; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    const value = random()
    ctx.fillStyle = value > 0.84 ? '#18242d' : value > 0.42 ? '#0f161d' : '#070c11'
    ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1)
  }

  for (let index = 0; index < 18; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    ctx.fillStyle = 'rgba(58, 104, 118, 0.18)'
    ctx.fillRect(x, y, 2 + Math.floor(random() * 10), 1 + Math.floor(random() * 2))
  }

  const texture = new CanvasTexture(canvas)
  texture.magFilter = NearestFilter
  texture.minFilter = NearestFilter
  texture.generateMipmaps = false
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = NoColorSpace
  texture.needsUpdate = true
  registerTexture(texture, size, size)
  return texture
}

export class DistrictView {
  private ground: Mesh | null = null
  private groundMaterial: MeshBasicMaterial | null = null

  constructor(
    private readonly scene: Scene,
    private readonly sprites: SpriteBatch,
    private readonly buildings: BuildingBatch,
    private readonly lights: Lighting,
  ) {}

  build(district: District): void {
    this.buildGround(district.size)
    this.pushBlocks(district.blocks)
    this.pushProps(district.props)
    this.pushLamps(district.lamps)
  }

  private buildGround(size: number): void {
    if (this.ground === null) {
      this.groundMaterial = new MeshBasicMaterial({
        map: bakeAsphaltTexture(),
        color: new Color(0.85, 0.92, 1.0),
      })
      const material = this.groundMaterial
      // Repeats so a 64 px tile covers ~4 m: asphalt grain stays pixel-scale.
      const map = material.map
      if (map !== null) map.repeat.set((size * 2.2) / 4, (size * 2.2) / 4)
      this.ground = new Mesh(new PlaneGeometry(size * 2.2, size * 2.2, 1, 1), material)
      this.ground.rotation.x = -Math.PI / 2
      this.ground.position.y = -0.02
      this.scene.add(this.ground)
      return
    }
    this.ground.geometry.dispose()
    this.ground.geometry = new PlaneGeometry(size * 2.2, size * 2.2, 1, 1)
  }

  private pushBlocks(blocks: readonly Block[]): void {
    this.buildings.begin()
    for (const block of blocks) {
      this.buildings.add({
        x: block.x,
        z: block.z,
        width: block.width,
        depth: block.depth,
        height: block.height,
        tint: new Color(block.tint[0], block.tint[1], block.tint[2]),
      })
    }
    this.buildings.end()
  }

  private pushProps(props: readonly Prop[]): void {
    this.sprites.begin()
    for (const prop of props) {
      this.sprites.add(prop.sprite, prop.x, prop.y, prop.z, {
        scale: prop.scale,
        flip: prop.flip,
        tint: new Color(prop.tint[0], prop.tint[1], prop.tint[2]),
        emissive: prop.emissive,
      })
    }
    this.sprites.end()
  }

  private pushLamps(lamps: readonly StreetLamp[]): void {
    this.lights.clear()
    for (const lamp of lamps) {
      this.lights.add({
        position: new Vector3(lamp.x, lamp.y, lamp.z),
        color: new Color(1.0, 0.68, 0.32),
        intensity: lamp.intensity,
        range: lamp.range,
        flicker: lamp.flicker,
      })
    }
  }

  dispose(): void {
    if (this.ground !== null) {
      this.scene.remove(this.ground)
      this.ground.geometry.dispose()
      this.ground = null
    }
    if (this.groundMaterial !== null) {
      this.groundMaterial.map?.dispose()
      this.groundMaterial.dispose()
      this.groundMaterial = null
    }
  }
}
