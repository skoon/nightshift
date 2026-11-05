/**
 * Instanced low-poly building blocks.
 *
 * Flat-shaded extruded boxes with nearest-filtered pixel textures and world-
 * space UV tiling so window rows keep a constant physical size regardless of a
 * building's footprint. The buildings are the 3D that makes the 2D read as
 * HD-2D, so they stay deliberately crude: hard normals, no smooth shading, no
 * real lights (window glow comes from the emissive pass).
 */

import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  NoColorSpace,
  RepeatWrapping,
  ShaderMaterial,
  type Texture,
} from 'three'
import { LAYER_EMISSIVE, LAYER_LIT } from './Screen'
import { PALETTE } from '../content/art/palette'
import { registerTexture } from './TextureRegistry'

const MAX_BOXES = 512
/** Metres of facade per window-texture tile. */
const TILE_METRES = 3.2

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 iOffset;
  attribute vec3 iScale;
  attribute vec3 iTint;

  uniform float uUvScale;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vUpness;

  void main() {
    vec3 world = iOffset + position * iScale;
    vec3 n = normal;

    vec2 faceUv;
    if (abs(n.y) > 0.5) {
      faceUv = vec2(world.x, world.z);
      vUpness = 1.0;
    } else {
      faceUv = vec2(abs(n.x) > 0.5 ? world.z : world.x, world.y);
      vUpness = 0.0;
    }

    vUv = faceUv * uUvScale;
    vTint = iTint;

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`

const ALBEDO_FRAGMENT = /* glsl */ `
  uniform sampler2D uAlbedo;
  uniform vec3 uAmbient;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vUpness;

  void main() {
    vec3 texel = texture2D(uAlbedo, vUv).rgb;
    vec3 base = texel * vTint;
    vec3 color = base * (uAmbient + mix(vec3(0.10), vec3(0.30), vUpness));
    gl_FragColor = vec4(color, 1.0);
  }
`

const GLOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uGlow;
  uniform vec3 uWindowColor;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vUpness;

  void main() {
    float mask = texture2D(uGlow, vUv).r;
    if (vUpness > 0.5) mask *= 0.0;
    gl_FragColor = vec4(uWindowColor * vTint * mask * 1.6, 1.0);
  }
`

function makeTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas)
  texture.magFilter = NearestFilter
  texture.minFilter = NearestFilter
  texture.generateMipmaps = false
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = NoColorSpace
  texture.needsUpdate = true
  registerTexture(texture, canvas.width, canvas.height)
  return texture
}

/** Concrete facade with dark window insets, plus a matching lit-window mask. */
function buildFacadeTextures(): { albedo: CanvasTexture; glow: CanvasTexture } {
  const size = 32
  const albedo = document.createElement('canvas')
  const glow = document.createElement('canvas')
  albedo.width = size
  albedo.height = size
  glow.width = size
  glow.height = size

  const albedoCtx = albedo.getContext('2d')
  const glowCtx = glow.getContext('2d')
  if (albedoCtx === null || glowCtx === null) throw new Error('NIGHTSHIFT: facade texture bake failed')

  albedoCtx.fillStyle = PALETTE[2] ?? '#1b2430'
  albedoCtx.fillRect(0, 0, size, size)
  glowCtx.fillStyle = '#000000'
  glowCtx.fillRect(0, 0, size, size)

  // Deterministic mottling so facades are not flat slabs.
  let seed = 1337
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  for (let index = 0; index < 90; index += 1) {
    const x = Math.floor(random() * size)
    const y = Math.floor(random() * size)
    const shade = random() > 0.5 ? PALETTE[1] : PALETTE[3]
    albedoCtx.fillStyle = shade ?? '#2a3746'
    albedoCtx.fillRect(x, y, 2, 1)
  }

  // Two window rows per tile, four columns, some lit.
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const x = 3 + column * 8
      const y = 5 + row * 14
      albedoCtx.fillStyle = PALETTE[1] ?? '#0f1620'
      albedoCtx.fillRect(x, y, 5, 7)
      albedoCtx.fillStyle = PALETTE[0] ?? '#05080c'
      albedoCtx.fillRect(x + 1, y + 1, 3, 5)

      if ((row + column * 3) % 4 !== 0) {
        glowCtx.fillStyle = '#ffffff'
        glowCtx.fillRect(x + 1, y + 1, 3, 5)
      }
    }
  }

  return { albedo: makeTexture(albedo), glow: makeTexture(glow) }
}

export interface BuildingBox {
  readonly x: number
  readonly z: number
  readonly width: number
  readonly depth: number
  readonly height: number
  readonly tint: Color
}

export class BuildingBatch {
  readonly litMesh: Mesh
  readonly glowMesh: Mesh
  private readonly geometry: InstancedBufferGeometry
  private readonly offsets = new Float32Array(MAX_BOXES * 3)
  private readonly scales = new Float32Array(MAX_BOXES * 3)
  private readonly tints = new Float32Array(MAX_BOXES * 3)
  private readonly attributes: InstancedBufferAttribute[] = []
  private count = 0

  constructor(uAmbient: { value: Color }) {
    const { albedo, glow } = buildFacadeTextures()

    const base = new BoxGeometry(1, 1, 1)
    base.translate(0, 0.5, 0)

    this.geometry = new InstancedBufferGeometry()
    this.geometry.index = base.index
    this.geometry.setAttribute('position', base.getAttribute('position'))
    this.geometry.setAttribute('normal', base.getAttribute('normal'))
    this.geometry.setAttribute('uv', base.getAttribute('uv'))
    this.geometry.instanceCount = 0

    const iOffset = new InstancedBufferAttribute(this.offsets, 3)
    const iScale = new InstancedBufferAttribute(this.scales, 3)
    const iTint = new InstancedBufferAttribute(this.tints, 3)
    for (const attribute of [iOffset, iScale, iTint]) {
      attribute.setUsage(DynamicDrawUsage)
      this.attributes.push(attribute)
    }
    this.geometry.setAttribute('iOffset', iOffset)
    this.geometry.setAttribute('iScale', iScale)
    this.geometry.setAttribute('iTint', iTint)

    const litMaterial = new ShaderMaterial({
      uniforms: {
        uAlbedo: { value: albedo as Texture },
        uAmbient,
        uUvScale: { value: 1 / TILE_METRES },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: ALBEDO_FRAGMENT,
      depthTest: true,
      depthWrite: true,
    })

    const glowMaterial = new ShaderMaterial({
      uniforms: {
        uGlow: { value: glow as Texture },
        uWindowColor: { value: new Color(1.0, 0.72, 0.36) },
        uUvScale: { value: 1 / TILE_METRES },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: GLOW_FRAGMENT,
      depthTest: true,
      depthWrite: true,
    })

    this.litMesh = new Mesh(this.geometry, litMaterial)
    this.litMesh.frustumCulled = false
    this.litMesh.layers.set(LAYER_LIT)

    this.glowMesh = new Mesh(this.geometry, glowMaterial)
    this.glowMesh.frustumCulled = false
    this.glowMesh.layers.set(LAYER_EMISSIVE)
  }

  get instanceCount(): number {
    return this.count
  }

  begin(): void {
    this.count = 0
  }

  add(box: BuildingBox): void {
    if (this.count >= MAX_BOXES) throw new Error(`NIGHTSHIFT: building batch overflow at ${MAX_BOXES}`)
    const index = this.count
    this.offsets[index * 3 + 0] = box.x
    this.offsets[index * 3 + 1] = 0
    this.offsets[index * 3 + 2] = box.z
    this.scales[index * 3 + 0] = box.width
    this.scales[index * 3 + 1] = box.height
    this.scales[index * 3 + 2] = box.depth
    this.tints[index * 3 + 0] = box.tint.r
    this.tints[index * 3 + 1] = box.tint.g
    this.tints[index * 3 + 2] = box.tint.b
    this.count += 1
  }

  end(): void {
    this.geometry.instanceCount = this.count
    for (const attribute of this.attributes) attribute.needsUpdate = true
  }
}
