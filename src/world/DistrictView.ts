/**
 * Pushes the world into the render batches.
 *
 * This is the only module that knows both the world model and the renderer, and
 * it keeps the district scene at seven draw calls: building lit/emissive, sprite
 * lit/emissive, ground, kerbs and lane paint. Every block goes into one instanced
 * batch and every prop into another. Interiors are built at their own origins in
 * the same batches, so travelling indoors costs nothing in draw calls.
 */

import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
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
import { EXIT_MAT, INTERIOR_WALLS } from './Interior'
import type { BuildingBatch } from '../render/BuildingBatch'
import type { Lighting } from '../render/Lighting'
import type { SpriteBatch } from '../render/SpriteBatch'
import { registerTexture } from '../render/TextureRegistry'

/** A stable per-block window colour: cold fluorescent mostly, with accents. */
function windowGlowFor(block: Block): Color {
  const hash = Math.imul(block.id + 1, 2654435761) >>> 0
  const roll = ((hash >>> 8) % 1000) / 1000
  if (roll < 0.44) return new Color(0.6, 0.9, 1.0)
  if (roll < 0.66) return new Color(0.4, 0.85, 1.0)
  if (roll < 0.78) return new Color(1.0, 0.7, 0.38)
  if (roll < 0.88) return new Color(1.0, 0.38, 0.74)
  return new Color(0.55, 1.0, 0.86)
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

  ctx.fillStyle = '#1c2140'
  ctx.fillRect(0, 0, size, size)

  let seed = 7
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  // Fewer, larger grains than the first pass: half the speckle density reads as
  // wet asphalt rather than as noise across the whole street.
  for (let index = 0; index < 300; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    const value = random()
    ctx.fillStyle = value > 0.86 ? '#262a4a' : value > 0.46 ? '#141731' : '#0c0e22'
    ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1)
  }

  for (let index = 0; index < 16; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    ctx.fillStyle = random() > 0.6 ? 'rgba(150, 70, 200, 0.22)' : 'rgba(70, 130, 190, 0.28)'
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
  private sidewalks: Mesh | null = null
  private sidewalkMaterial: MeshBasicMaterial | null = null
  private roadPaint: Mesh | null = null
  private roadPaintMaterial: MeshBasicMaterial | null = null

  constructor(
    private readonly scene: Scene,
    private readonly sprites: SpriteBatch,
    private readonly buildings: BuildingBatch,
    private readonly lights: Lighting,
  ) {}

  build(district: District, interiors: readonly InteriorScene[] = []): void {
    this.buildGround(district.size)
    this.buildSidewalks(district.blocks)
    this.buildRoadPaint(district)

    this.buildings.begin()
    for (const block of district.blocks) this.addBlock(block)
    for (const interior of interiors) this.addInteriorShell(interior)
    this.buildings.end()

    this.sprites.begin()
    for (const prop of district.props) this.addProp(prop, 0, 0, 0)
    for (const interior of interiors) {
      for (const prop of interior.props) {
        const panel =
          prop.facing === null ? undefined : { nx: prop.facing[0], nz: prop.facing[1] }
        this.sprites.add(
          prop.sprite,
          interior.originX + prop.x,
          interior.floorY + prop.y,
          interior.originZ + prop.z,
          {
            scale: prop.scale,
            emissive: prop.emissive,
            ...(panel === undefined ? {} : { panel }),
          },
        )
      }
      // The people the location's work belongs to. They are billboards like the
      // street crowd, so they turn to the lens; the counter in front of them is
      // real depth and hides the half of them that should be hidden.
      for (const person of interior.people) {
        this.sprites.add(
          person.sprite,
          interior.originX + person.x,
          interior.floorY,
          interior.originZ + person.z,
          {
            scale: person.scale,
            tint: new Color(person.tint[0], person.tint[1], person.tint[2]),
            // Indoors the walls are lighter than the street, so the cast needs
            // more of its own light than the district's pedestrians do.
            emissive: 0.8,
          },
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
    // A prop that carries a wall normal is mounted flat on that wall; anything
    // else turns to face the fixed camera.
    const panel =
      prop.facing === undefined ? undefined : { nx: prop.facing[0], nz: prop.facing[1] }
    const span = prop.span === undefined ? undefined : { nx: prop.span[0], nz: prop.span[1] }
    this.sprites.add(prop.sprite, prop.x + originX, prop.y + extraY, prop.z + originZ, {
      scale: prop.scale,
      flip: prop.flip,
      tint: new Color(prop.tint[0], prop.tint[1], prop.tint[2]),
      emissive: prop.emissive,
      ...(panel === undefined ? {} : { panel }),
      ...(span === undefined ? {} : { span }),
    })
  }

  /** Floor slab plus four walls; no ceiling, because the camera looks down into the room. */
  private addInteriorShell(interior: InteriorScene): void {
    const { thickness, height, floorThickness } = INTERIOR_WALLS
    const wall = new Color(interior.wallColor[0], interior.wallColor[1], interior.wallColor[2])
    const floor = new Color(interior.floorColor[0], interior.floorColor[1], interior.floorColor[2])
    const halfWidth = interior.width / 2
    const halfDepth = interior.depth / 2

    // Everything indoors is a plain volume: the facade texture belongs outside.
    this.buildings.add({
      x: interior.originX,
      z: interior.originZ,
      width: interior.width,
      depth: interior.depth,
      height: floorThickness,
      tint: floor,
      plain: true,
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
        plain: true,
      })
    }

    // A dark skirting where wall meets floor. It costs four boxes and is what
    // makes the walls read as walls rather than as the edges of a hole.
    const skirt = wall.clone().multiplyScalar(0.42)
    const skirtHeight = 0.16
    const skirtDepth = 0.07
    const skirts: Array<{ x: number; z: number; width: number; depth: number }> = [
      {
        x: interior.originX,
        z: interior.originZ - halfDepth + thickness + skirtDepth / 2,
        width: interior.width - thickness * 2,
        depth: skirtDepth,
      },
      {
        x: interior.originX,
        z: interior.originZ + halfDepth - thickness - skirtDepth / 2,
        width: interior.width - thickness * 2,
        depth: skirtDepth,
      },
      {
        x: interior.originX - halfWidth + thickness + skirtDepth / 2,
        z: interior.originZ,
        width: skirtDepth,
        depth: interior.depth - thickness * 2,
      },
      {
        x: interior.originX + halfWidth - thickness - skirtDepth / 2,
        z: interior.originZ,
        width: skirtDepth,
        depth: interior.depth - thickness * 2,
      },
    ]
    for (const board of skirts) {
      this.buildings.add({
        x: board.x,
        z: board.z,
        width: board.width,
        depth: board.depth,
        height: skirtHeight,
        tint: skirt,
        baseY: interior.floorY,
        plain: true,
      })
    }

    for (const fixture of interior.fixtures) {
      this.buildings.add({
        x: interior.originX + fixture.x,
        z: interior.originZ + fixture.z,
        width: fixture.width,
        depth: fixture.depth,
        height: fixture.height,
        tint: new Color(fixture.tint[0], fixture.tint[1], fixture.tint[2]),
        baseY: interior.floorY + fixture.y,
        plain: true,
      })
    }

    // The way out is painted on the floor, so [L]'s pad is a thing you can see
    // rather than a radius the bar happens to notice.
    this.buildings.add({
      x: interior.originX + interior.exit.x,
      z: interior.originZ + interior.exit.z,
      width: EXIT_MAT.width,
      depth: EXIT_MAT.depth,
      height: EXIT_MAT.height,
      tint: new Color(0.62, 0.4, 0.16),
      baseY: interior.floorY,
      plain: true,
    })
  }

  private buildGround(size: number): void {
    if (this.ground === null) {
      this.groundMaterial = new MeshBasicMaterial({
        map: bakeAsphaltTexture(),
        color: new Color(1.35, 1.3, 1.6),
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

  /**
   * A light kerb strip around every footprint. Sidewalks are the one thing that
   * tells the eye where a street is when the foreground facade is cut away;
   * asphalt alone reads as a black hole. One merged mesh keeps this at a single
   * draw call.
   */
  private buildSidewalks(blocks: readonly Block[]): void {
    const width = 0.78
    const positions: number[] = []
    const indices: number[] = []
    const quad = (x0: number, z0: number, x1: number, z1: number): void => {
      const base = positions.length / 3
      positions.push(x0, 0.012, z0, x1, 0.012, z0, x1, 0.012, z1, x0, 0.012, z1)
      // Wound so the normal points up; the camera looks down at these strips.
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }

    for (const block of blocks) {
      const halfWidth = block.width / 2
      const halfDepth = block.depth / 2
      quad(block.x - halfWidth - width, block.z - halfDepth - width, block.x + halfWidth + width, block.z - halfDepth)
      quad(block.x - halfWidth - width, block.z + halfDepth, block.x + halfWidth + width, block.z + halfDepth + width)
      quad(block.x - halfWidth - width, block.z - halfDepth, block.x - halfWidth, block.z + halfDepth)
      quad(block.x + halfWidth, block.z - halfDepth, block.x + halfWidth + width, block.z + halfDepth)
    }

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)

    if (this.sidewalks === null) {
      this.sidewalkMaterial = new MeshBasicMaterial({ color: new Color(0.3, 0.3, 0.48) })
      this.sidewalks = new Mesh(geometry, this.sidewalkMaterial)
      this.sidewalks.frustumCulled = false
      this.scene.add(this.sidewalks)
      return
    }
    this.sidewalks.geometry.dispose()
    this.sidewalks.geometry = geometry
  }

  /** Dashed centre lines make a cutaway patch read as a street, not a void. */
  private buildRoadPaint(district: District): void {
    const width = 0.11
    const dash = 1.7
    const stride = 4.2
    const positions: number[] = []
    const indices: number[] = []
    const quad = (x0: number, z0: number, x1: number, z1: number): void => {
      const base = positions.length / 3
      positions.push(x0, 0.018, z0, x1, 0.018, z0, x1, 0.018, z1, x0, 0.018, z1)
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }

    const limit = district.size / 2 - 1
    for (const street of district.streets) {
      for (let along = -limit; along <= limit; along += stride) {
        if (street.axis === 'z') {
          quad(street.centre - width / 2, along - dash / 2, street.centre + width / 2, along + dash / 2)
        } else {
          quad(along - dash / 2, street.centre - width / 2, along + dash / 2, street.centre + width / 2)
        }
      }
    }

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)

    if (this.roadPaint === null) {
      this.roadPaintMaterial = new MeshBasicMaterial({ color: new Color(0.44, 0.5, 0.74) })
      this.roadPaint = new Mesh(geometry, this.roadPaintMaterial)
      this.roadPaint.frustumCulled = false
      this.scene.add(this.roadPaint)
      return
    }
    this.roadPaint.geometry.dispose()
    this.roadPaint.geometry = geometry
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
    if (this.sidewalks !== null) {
      this.scene.remove(this.sidewalks)
      this.sidewalks.geometry.dispose()
      this.sidewalks = null
    }
    if (this.sidewalkMaterial !== null) {
      this.sidewalkMaterial.dispose()
      this.sidewalkMaterial = null
    }
    if (this.roadPaint !== null) {
      this.scene.remove(this.roadPaint)
      this.roadPaint.geometry.dispose()
      this.roadPaint = null
    }
    if (this.roadPaintMaterial !== null) {
      this.roadPaintMaterial.dispose()
      this.roadPaintMaterial = null
    }
  }
}
