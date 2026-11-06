/**
 * Pushes the world into the render batches.
 *
 * This is the only module that knows both the world model and the renderer, and
 * it is the whole reason a generated district costs 5 draw calls: every block
 * goes into one instanced batch and every prop into another. Interiors are built
 * at their own origins in the same batches, so travelling indoors costs nothing
 * in draw calls.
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
import type { Block, District, Prop } from './Block'
import type { InteriorScene } from './Interior'
import { INTERIOR_WALLS } from './Interior'
import type { BuildingBatch } from '../render/BuildingBatch'
import type { Lighting } from '../render/Lighting'
import type { SpriteBatch } from '../render/SpriteBatch'
import { registerTexture } from '../render/TextureRegistry'

const DEFAULT_WINDOW_GLOW = new Color(1.0, 0.72, 0.36)

/** A stable per-block window colour: sodium mostly, with advertising accents. */
function windowGlowFor(block: Block): Color {
  const hash = Math.imul(block.id + 1, 2654435761) >>> 0
  const roll = ((hash >>> 8) % 1000) / 1000
  if (roll < 0.16) return new Color(0.85, 0.96, 1.0)
  if (roll < 0.3) return new Color(1.0, 0.34, 0.7)
  if (roll < 0.42) return new Color(0.3, 1.0, 0.92)
  return DEFAULT_WINDOW_GLOW
}

export interface LightSource {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly intensity: number
  readonly range: number
  readonly flicker?: number
}

/** Wet asphalt: dark, mottled, with faint cyan streaks where light collects. */
function bakeAsphaltTexture(): CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('NIGHTSHIFT: asphalt texture bake failed')

  ctx.fillStyle = '#101922'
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
    ctx.fillStyle = value > 0.84 ? '#26343e' : value > 0.42 ? '#18222c' : '#0b1219'
    ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1)
  }

  for (let index = 0; index < 18; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    ctx.fillStyle = random() > 0.65 ? 'rgba(120, 46, 84, 0.16)' : 'rgba(58, 104, 118, 0.22)'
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

  build(district: District, interiors: readonly InteriorScene[] = []): void {
    this.buildGround(district.size)

    this.buildings.begin()
    for (const block of district.blocks) this.addBlock(block)
    for (const interior of interiors) this.addInteriorShell(interior)
    this.buildings.end()

    this.sprites.begin()
    for (const prop of district.props) this.addProp(prop, 0, 0, 0)
    for (const interior of interiors) {
      for (const prop of interior.props) {
        this.addProp(
          {
            sprite: prop.sprite,
            x: prop.x,
            y: interior.floorY,
            z: prop.z,
            scale: prop.scale,
            flip: false,
            tint: [1, 1, 1],
            emissive: 0.1,
          },
          interior.originX,
          interior.originZ,
          0,
        )
      }
    }
    this.sprites.end()
  }

  /** Swaps the dynamic light pool when the player moves between scenes. */
  setLights(lights: readonly LightSource[], color: Color, originX = 0, originZ = 0): void {
    this.lights.clear()
    for (const light of lights) {
      this.lights.add({
        position: new Vector3(light.x + originX, light.y, light.z + originZ),
        color,
        intensity: light.intensity,
        range: light.range,
        flicker: light.flicker ?? 0.02,
      })
    }
  }

  private addBlock(block: Block): void {
    this.buildings.add({
      x: block.x,
      z: block.z,
      width: block.width,
      depth: block.depth,
      height: block.height,
      tint: new Color(block.tint[0], block.tint[1], block.tint[2]),
      glow: windowGlowFor(block),
    })
  }

  private addProp(prop: Prop, originX: number, originZ: number, extraY: number): void {
    this.sprites.add(prop.sprite, prop.x + originX, prop.y + extraY, prop.z + originZ, {
      scale: prop.scale,
      flip: prop.flip,
      tint: new Color(prop.tint[0], prop.tint[1], prop.tint[2]),
      emissive: prop.emissive,
    })
  }

  /** Floor slab plus four walls; no ceiling, because the camera looks down into the room. */
  private addInteriorShell(interior: InteriorScene): void {
    const { thickness, height, floorThickness } = INTERIOR_WALLS
    const wall = new Color(interior.wallColor[0], interior.wallColor[1], interior.wallColor[2])
    const halfWidth = interior.width / 2
    const halfDepth = interior.depth / 2

    this.buildings.add({
      x: interior.originX,
      z: interior.originZ,
      width: interior.width,
      depth: interior.depth,
      height: floorThickness,
      tint: wall.clone().multiplyScalar(0.45),
    })

    const shells: Array<{ x: number; z: number; width: number; depth: number }> = [
      { x: interior.originX, z: interior.originZ - halfDepth + thickness / 2, width: interior.width, depth: thickness },
      { x: interior.originX, z: interior.originZ + halfDepth - thickness / 2, width: interior.width, depth: thickness },
      { x: interior.originX - halfWidth + thickness / 2, z: interior.originZ, width: thickness, depth: interior.depth },
      { x: interior.originX + halfWidth - thickness / 2, z: interior.originZ, width: thickness, depth: interior.depth },
    ]

    for (const shell of shells) {
      this.buildings.add({
        x: shell.x,
        z: shell.z,
        width: shell.width,
        depth: shell.depth,
        height: height,
        tint: wall,
      })
    }
  }

  private buildGround(size: number): void {
    if (this.ground === null) {
      this.groundMaterial = new MeshBasicMaterial({
        map: bakeAsphaltTexture(),
        color: new Color(0.85, 0.92, 1.0),
      })
      const material = this.groundMaterial
      const map = material.map
      // A 64 px tile covers ~4 m, so asphalt grain stays at pixel scale.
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
