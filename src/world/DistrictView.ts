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
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  LinearFilter,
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
import type { InteriorScene } from './Interior'
import { EXIT_MAT, INTERIOR_WALLS, interiorWalls } from './Interior'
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

/**
 * The pavement is raised, so the ground under a drop kerb is not the ground a
 * pool can be laid on. 0.12 m of lip: the minimum that still casts (well, draws)
 * a line of its own at 12 px to the metre, and enough that a lamp pool spills up
 * the kerb instead of being sliced by it.
 */
const KERB_HEIGHT = 0.12

/** One 24 px paver tile covers this much ground: 0.4 m slabs, 5 cm joints. */
const PAVER_METRES = 1.2

/**
 * Pools sit just above the pavement, not the asphalt: a pool laid at road level
 * would be depth-sliced by the raised kerb in a straight line half a metre from
 * the post, which reads as a clipping bug rather than as light.
 */
const LAMP_POOL_Y = KERB_HEIGHT + 0.024

/**
 * The spill of a lamp on wet ground. A radial falloff baked once, drawn
 * additively so two pools overlapping a crossing get brighter instead of
 * z-fighting: this is what actually says "lamp" at 480x270, where a 3 px bulb
 * is a couple of pixels.
 */
function bakePoolTexture(): CanvasTexture {
  // 64 px and linear filtering: a 32 px nearest-filtered gradient bands into
  // visible rings once it is stretched over a 12 m crossing.
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('NIGHTSHIFT: lamp pool texture bake failed')

  const half = size / 2
  const gradient = ctx.createRadialGradient(half, half, 1, half, half, half)
  // Peach under the head, falling to nothing well before the quad edge, so the
  // quad has no rim to read as a plate.
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.9)')
  gradient.addColorStop(0.22, 'rgba(222, 232, 255, 0.5)')
  gradient.addColorStop(0.5, 'rgba(160, 180, 240, 0.2)')
  gradient.addColorStop(0.78, 'rgba(96, 116, 188, 0.05)')
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)

  const texture = new CanvasTexture(canvas)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  texture.colorSpace = NoColorSpace
  texture.needsUpdate = true
  registerTexture(texture, size, size)
  return texture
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

/**
 * The pavement, baked as a tile rather than painted flat. 3x3 slabs with 1 px
 * grout in a 24 px tile, repeated in world space from the mesh UVs, so every
 * paving stone in the district is 0.4 m and the joints line up across blocks.
 * Grout is the point: it gives the pavement a scale asphalt does not have, and
 * a scale is most of what makes a floor read as a pavement.
 */
function bakePaverTexture(): CanvasTexture {
  const size = 24
  const cell = 8
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('NIGHTSHIFT: paver texture bake failed')

  ctx.fillStyle = '#5c5c78'
  ctx.fillRect(0, 0, size, size)

  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      // Per-slab value jitter, hashed from the grid position so the tile bakes
      // the same every run and the pattern does not visibly repeat.
      let hash = Math.imul(row * 3 + col + 1, 2654435761) >>> 0
      hash ^= hash >>> 13
      const jitter = (hash % 1000) / 1000
      const value = Math.round(186 + jitter * 36)
      ctx.fillStyle = `rgb(${value}, ${value}, ${value + 8})`
      ctx.fillRect(col * cell + 1, row * cell + 1, cell - 1, cell - 1)
      // A worn corner on every third slab: an unbroken grid of identical quads
      // reads as printed wallpaper, not as stone.
      if (hash % 3 === 0) {
        ctx.fillStyle = 'rgba(84, 86, 116, 0.6)'
        ctx.fillRect(col * cell + 2, row * cell + cell - 3, 2, 1)
      }
    }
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
  private lampPools: Mesh | null = null
  private lampPoolMaterial: MeshBasicMaterial | null = null

  constructor(
    private readonly scene: Scene,
    private readonly sprites: SpriteBatch,
    private readonly buildings: BuildingBatch,
    private readonly lights: Lighting,
  ) {}

  build(district: District, interiors: readonly InteriorScene[], lampColor: Color): void {
    this.buildGround(district.size)
    this.buildSidewalks(district.blocks)
    this.buildRoadPaint(district)
    this.buildLampPools(district.lamps, lampColor)

    this.buildings.begin()
    for (const block of district.blocks) this.addBlock(block)
    for (const interior of interiors) this.addInterior(interior)
    this.buildings.end()

    this.sprites.begin()
    for (const prop of district.props) this.addProp(prop)
    // The posts the lights hang from. Not cuttable: a lamp that dissolves with
    // the facade leaves its own pool lit by nothing. Half emissive: a 1 px bulb
    // at this lens blooms into a star, and a star is not a street lamp.
    for (const lamp of district.lamps) {
      this.sprites.add('street-lamp', lamp.x, 0, lamp.z, { emissive: 0.5, cuttable: false })
    }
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

  private addProp(prop: Prop): void {
    // A prop that carries a wall normal is mounted flat on that wall; anything
    // else turns to face the fixed camera.
    const panel =
      prop.facing === undefined ? undefined : { nx: prop.facing[0], nz: prop.facing[1] }
    const span = prop.span === undefined ? undefined : { nx: prop.span[0], nz: prop.span[1] }
    this.sprites.add(prop.sprite, prop.x, prop.y, prop.z, {
      scale: prop.scale,
      flip: prop.flip,
      tint: new Color(prop.tint[0], prop.tint[1], prop.tint[2]),
      emissive: prop.emissive,
      ...(panel === undefined ? {} : { panel }),
      ...(span === undefined ? {} : { span }),
    })
  }

  /**
   * Floor slab, four walls, skirting, furniture and the way out. No ceiling,
   * because the camera looks down into the room.
   */
  private addInterior(interior: InteriorScene): void {
    const { thickness, height, floorThickness } = INTERIOR_WALLS
    const wall = new Color(interior.wallColor[0], interior.wallColor[1], interior.wallColor[2])
    const floor = new Color(interior.floorColor[0], interior.floorColor[1], interior.floorColor[2])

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

    const walls = interiorWalls(interior.width, interior.depth)
    for (const slab of walls) {
      this.buildings.add({
        x: interior.originX + slab.x,
        z: interior.originZ + slab.z,
        width: slab.width,
        depth: slab.depth,
        height,
        tint: wall,
        plain: true,
      })
    }

    // A dark skirting where wall meets floor, one thin box hugging each wall's
    // inner face. Four boxes is what makes the walls read as walls rather than
    // as the edges of a hole. Derived from the slabs, so it cannot drift off them.
    const skirt = wall.clone().multiplyScalar(0.42)
    const skirtHeight = 0.16
    const skirtDepth = 0.07
    const skirtInset = (thickness + skirtDepth) / 2
    for (const slab of walls) {
      const alongWall = slab.nx === 0 ? slab.width : slab.depth
      this.buildings.add({
        x: interior.originX + slab.x + slab.nx * skirtInset,
        z: interior.originZ + slab.z + slab.nz * skirtInset,
        width: slab.nx === 0 ? alongWall - thickness * 2 : skirtDepth,
        depth: slab.nx === 0 ? skirtDepth : alongWall - thickness * 2,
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
   * A raised pavement ring around every footprint: a 0.12 m kerb with its own
   * lit face, topped with the baked paver tile.
   *
   * Sidewalks are the one thing that tells the eye where a street is when the
   * foreground facade is cut away; a flat quad only says "a lighter rectangle".
   * The edge is the read, and an edge needs height to exist. Still one merged
   * mesh, still one draw call, 32 triangles a block.
   */
  private buildSidewalks(blocks: readonly Block[]): void {
    const width = 0.78
    const positions: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    const indices: number[] = []

    const TOP: readonly [number, number, number] = [1, 1, 1]
    /** Kerbs are pale concrete: brighter than the paving, which is the cue. */
    const KERB: readonly [number, number, number] = [1.3, 1.28, 1.36]
    /** The returns at a corner catch less light than the run itself. */
    const RETURN: readonly [number, number, number] = [1.12, 1.12, 1.2]
    /** A kerb face is a single course of stone: one row of the paver tile. */
    const KERB_V = 0.19

    const vertex = (
      x: number,
      y: number,
      z: number,
      u: number,
      v: number,
      tint: readonly [number, number, number],
    ): number => {
      positions.push(x, y, z)
      uvs.push(u, v)
      colors.push(tint[0], tint[1], tint[2])
      return positions.length / 3 - 1
    }

    /** Paving top. UVs are in metres, so the tile grid is continuous. */
    const top = (x0: number, z0: number, x1: number, z1: number): void => {
      const a = vertex(x0, KERB_HEIGHT, z0, x0 / PAVER_METRES, z0 / PAVER_METRES, TOP)
      const b = vertex(x1, KERB_HEIGHT, z0, x1 / PAVER_METRES, z0 / PAVER_METRES, TOP)
      const c = vertex(x1, KERB_HEIGHT, z1, x1 / PAVER_METRES, z1 / PAVER_METRES, TOP)
      const d = vertex(x0, KERB_HEIGHT, z1, x0 / PAVER_METRES, z1 / PAVER_METRES, TOP)
      // Wound so the normal points up; the camera looks down at these strips.
      indices.push(a, c, b, a, d, c)
    }

    /** Kerb face: road level up to the paving, joints running along it. */
    const face = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      tint: readonly [number, number, number],
    ): void => {
      const u = Math.hypot(x1 - x0, z1 - z0) / PAVER_METRES
      const a = vertex(x0, 0, z0, 0, KERB_V, tint)
      const b = vertex(x1, 0, z1, u, KERB_V, tint)
      const c = vertex(x1, KERB_HEIGHT, z1, u, KERB_V, tint)
      const d = vertex(x0, KERB_HEIGHT, z0, 0, KERB_V, tint)
      indices.push(a, c, b, a, d, c)
    }

    for (const block of blocks) {
      const west = block.x - block.width / 2
      const east = block.x + block.width / 2
      const north = block.z - block.depth / 2
      const south = block.z + block.depth / 2

      // The two long bands own the corners, so no two bands overlap: a shared
      // corner quad would be coplanar with itself and z-fight.
      top(west - width, north - width, east + width, north)
      top(west - width, south, east + width, south + width)
      top(west - width, north, west, south)
      top(east, north, east + width, south)

      // Only street-facing sides get a face; the fourth side of every band is
      // against the building and never seen.
      face(west - width, north - width, east + width, north - width, KERB)
      face(west - width, south + width, east + width, south + width, KERB)
      face(west - width, north, west - width, south, KERB)
      face(east + width, north, east + width, south, KERB)

      // A kerb returns around the corner. Without these the band ends in an
      // open step that shows as a notch at every intersection.
      face(west - width, north - width, west - width, north, RETURN)
      face(east + width, north - width, east + width, north, RETURN)
      face(west - width, south, west - width, south + width, RETURN)
      face(east + width, south, east + width, south + width, RETURN)
    }

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    geometry.setIndex(indices)

    if (this.sidewalks === null) {
      this.sidewalkMaterial = new MeshBasicMaterial({
        map: bakePaverTexture(),
        color: new Color(0.36, 0.36, 0.54),
        vertexColors: true,
        // Kerbs are seen from both ends of the street; culling would leave a
        // dark notch on the far side of every corner return.
        side: DoubleSide,
      })
      this.sidewalks = new Mesh(geometry, this.sidewalkMaterial)
      this.sidewalks.frustumCulled = false
      this.scene.add(this.sidewalks)
      return
    }
    this.sidewalks.geometry.dispose()
    this.sidewalks.geometry = geometry
  }

  /**
   * One additive quad per lamp, merged into a single mesh. The radius follows
   * the light's own range so a wide-range lamp spills wider, and the brightest
   * part of the texture stays under the head rather than washing the whole
   * crossing.
   */
  private buildLampPools(lamps: readonly StreetLamp[], color: Color): void {
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    const quad = (x: number, z: number, radius: number): void => {
      const base = positions.length / 3
      positions.push(
        x - radius, LAMP_POOL_Y, z - radius,
        x + radius, LAMP_POOL_Y, z - radius,
        x + radius, LAMP_POOL_Y, z + radius,
        x - radius, LAMP_POOL_Y, z + radius,
      )
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }

    for (const lamp of lamps) quad(lamp.x, lamp.z, lamp.range * 0.42)

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)

    if (this.lampPools === null) {
      this.lampPoolMaterial = new MeshBasicMaterial({
        map: bakePoolTexture(),
        color: color.clone().multiplyScalar(0.9),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      })
      this.lampPools = new Mesh(geometry, this.lampPoolMaterial)
      this.lampPools.frustumCulled = false
      this.lampPools.renderOrder = 1
      this.scene.add(this.lampPools)
      return
    }
    this.lampPools.geometry.dispose()
    this.lampPools.geometry = geometry
    this.lampPoolMaterial?.color.copy(color).multiplyScalar(0.9)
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

    // Zebra crossings at every intersection. Stripes run with the traffic and
    // stop short of the kerb, which is what separates a crossing from a second
    // set of lane lines; the whole lot folds into the paint mesh, so it is free.
    const BAR = 0.46
    const BAR_GAP = 0.5
    const STRIPE = 2.4
    const STANDOFF = 0.9
    const zebra = (axis: 'x' | 'z', centre: number, halfWidth: number, at: number): void => {
      if (Math.abs(at) + STRIPE / 2 > limit) return
      const from = centre - halfWidth + 0.55
      const to = centre + halfWidth - 0.55
      for (let across = from; across + BAR <= to; across += BAR + BAR_GAP) {
        if (axis === 'z') quad(across, at - STRIPE / 2, across + BAR, at + STRIPE / 2)
        else quad(at - STRIPE / 2, across, at + STRIPE / 2, across + BAR)
      }
    }
    const downStreets = district.streets.filter((street) => street.axis === 'z')
    const crossStreets = district.streets.filter((street) => street.axis === 'x')
    for (const down of downStreets) {
      for (const across of crossStreets) {
        const downOffset = across.width / 2 + STRIPE / 2 + STANDOFF
        const acrossOffset = down.width / 2 + STRIPE / 2 + STANDOFF
        zebra('z', down.centre, down.width / 2, across.centre + downOffset)
        zebra('z', down.centre, down.width / 2, across.centre - downOffset)
        zebra('x', across.centre, across.width / 2, down.centre + acrossOffset)
        zebra('x', across.centre, across.width / 2, down.centre - acrossOffset)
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
      this.sidewalkMaterial.map?.dispose()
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
    if (this.lampPools !== null) {
      this.scene.remove(this.lampPools)
      this.lampPools.geometry.dispose()
      this.lampPools = null
    }
    if (this.lampPoolMaterial !== null) {
      this.lampPoolMaterial.map?.dispose()
      this.lampPoolMaterial.dispose()
      this.lampPoolMaterial = null
    }
  }
}
