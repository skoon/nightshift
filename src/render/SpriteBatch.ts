/**
 * Instanced billboard sprites.
 *
 * One `InstancedBufferGeometry` holds every sprite in the district; two meshes
 * share that geometry — a lit one on LAYER_LIT and an emissive-only one on
 * LAYER_EMISSIVE — so the whole cast costs two draw calls including bloom.
 *
 * Billboards rotate on Y only (facing the camera's fixed yaw), and they write
 * depth with alpha-test cutout instead of blending, so they intersect buildings
 * correctly and need no sort.
 *
 * Deliberate deviation from the brief: `InstancedBufferGeometry` rather than
 * `InstancedMesh`, because InstancedMesh carries a 16-float matrix per instance
 * and offers no per-instance UV. The compact attributes here are what make a
 * 2000-sprite district affordable, and buffer sharing between the lit and
 * emissive passes needs direct control of the geometry.
 */

import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
  Vector3,
} from 'three'
import type { Atlas, UvRect } from './Atlas'
import { LAYER_EMISSIVE, LAYER_LIT, PIXELS_PER_METER } from './Screen'

const MAX_SPRITES = 4096

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iUv;
  attribute vec2 iSize;
  attribute vec3 iTint;
  attribute float iEmissive;
  attribute float iFlip;

  uniform vec3 uRight;
  uniform vec3 uUp;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vTint;
  varying float vEmissive;

  void main() {
    float u = iUv.x + iUv.z * (position.x * iFlip + 0.5);
    float v = iUv.y + iUv.w * (1.0 - position.y);
    vUv = vec2(u, v);

    vec3 world = iPos + uRight * (position.x * iSize.x) + uUp * (position.y * iSize.y);
    vWorld = world;
    vTint = iTint;
    vEmissive = iEmissive;

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`

const LIT_FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uAmbient;
  uniform vec3 uBillboardNormal;
  uniform int uLightCount;
  uniform vec3 uLightPos[8];
  uniform vec3 uLightColor[8];
  uniform float uLightRange[8];
  uniform float uEmissiveBoost;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vTint;
  varying float vEmissive;

  void main() {
    vec4 texel = texture2D(uAtlas, vUv);
    if (texel.a < 0.5) discard;

    vec3 light = uAmbient;
    for (int i = 0; i < 8; i++) {
      if (i >= uLightCount) break;
      vec3 delta = uLightPos[i] - vWorld;
      float distance = length(delta);
      float attenuation = clamp(1.0 - distance / uLightRange[i], 0.0, 1.0);
      attenuation *= attenuation;
      float lambert = max(dot(uBillboardNormal, delta / max(distance, 0.001)), 0.0);
      light += uLightColor[i] * attenuation * (0.3 + 0.7 * lambert);
    }

    vec3 color = texel.rgb * vTint * light;
    color += texel.rgb * vTint * vEmissive * uEmissiveBoost;

    gl_FragColor = vec4(color, 1.0);
  }
`

const GLOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform sampler2D uGlowMask;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vEmissive;

  void main() {
    vec4 texel = texture2D(uAtlas, vUv);
    if (texel.a < 0.5) discard;

    float mask = texture2D(uGlowMask, vUv).r;
    gl_FragColor = vec4(texel.rgb * vTint * mask * vEmissive, 1.0);
  }
`

export interface SpriteAddOptions {
  readonly scale?: number
  readonly flip?: boolean
  readonly tint?: Color
  readonly emissive?: number
}

export class SpriteBatch {
  readonly litMesh: Mesh
  readonly glowMesh: Mesh
  private readonly geometry: InstancedBufferGeometry
  private readonly positions = new Float32Array(MAX_SPRITES * 3)
  private readonly uvRects = new Float32Array(MAX_SPRITES * 4)
  private readonly sizes = new Float32Array(MAX_SPRITES * 2)
  private readonly tints = new Float32Array(MAX_SPRITES * 3)
  private readonly emissives = new Float32Array(MAX_SPRITES)
  private readonly flips = new Float32Array(MAX_SPRITES)
  private readonly scales = new Float32Array(MAX_SPRITES)
  private readonly attributes: InstancedBufferAttribute[] = []
  private count = 0

  constructor(
    private readonly atlas: Atlas,
    lightUniforms: {
      uAmbient: { value: Color }
      uLightCount: { value: number }
      uLightPos: { value: Vector3[] }
      uLightColor: { value: Color[] }
      uLightRange: { value: number[] }
    },
    billboardRight: Vector3,
    billboardUp: Vector3,
    billboardNormal: Vector3,
  ) {
    const base = new PlaneGeometry(1, 1, 1, 1)
    base.translate(0, 0.5, 0)

    this.geometry = new InstancedBufferGeometry()
    this.geometry.index = base.index
    this.geometry.setAttribute('position', base.getAttribute('position'))
    this.geometry.setAttribute('uv', base.getAttribute('uv'))
    this.geometry.instanceCount = 0

    const iPos = new InstancedBufferAttribute(this.positions, 3)
    const iUv = new InstancedBufferAttribute(this.uvRects, 4)
    const iSize = new InstancedBufferAttribute(this.sizes, 2)
    const iTint = new InstancedBufferAttribute(this.tints, 3)
    const iEmissive = new InstancedBufferAttribute(this.emissives, 1)
    const iFlip = new InstancedBufferAttribute(this.flips, 1)
    for (const attribute of [iPos, iUv, iSize, iTint, iEmissive, iFlip]) {
      attribute.setUsage(DynamicDrawUsage)
      this.attributes.push(attribute)
    }

    this.geometry.setAttribute('iPos', iPos)
    this.geometry.setAttribute('iUv', iUv)
    this.geometry.setAttribute('iSize', iSize)
    this.geometry.setAttribute('iTint', iTint)
    this.geometry.setAttribute('iEmissive', iEmissive)
    this.geometry.setAttribute('iFlip', iFlip)

    const common = {
      uAtlas: { value: this.atlas.texture as Texture },
      uGlowMask: { value: this.atlas.glowMask as Texture },
      uRight: { value: billboardRight },
      uUp: { value: billboardUp },
      uEmissiveBoost: { value: 1.5 },
      uBillboardNormal: { value: billboardNormal },
      uAmbient: lightUniforms.uAmbient,
      uLightCount: lightUniforms.uLightCount,
      uLightPos: lightUniforms.uLightPos,
      uLightColor: lightUniforms.uLightColor,
      uLightRange: lightUniforms.uLightRange,
    }

    const litMaterial = new ShaderMaterial({
      uniforms: common,
      vertexShader: VERTEX_SHADER,
      fragmentShader: LIT_FRAGMENT,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    })

    const glowMaterial = new ShaderMaterial({
      uniforms: {
        uAtlas: common.uAtlas,
        uGlowMask: common.uGlowMask,
        uRight: common.uRight,
        uUp: common.uUp,
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: GLOW_FRAGMENT,
      transparent: false,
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

  /** Adds one billboard; returns its instance index. */
  add(spriteId: string, x: number, y: number, z: number, options: SpriteAddOptions = {}): number {
    if (this.count >= MAX_SPRITES) {
      throw new Error(`NIGHTSHIFT: sprite batch overflow at ${MAX_SPRITES} instances`)
    }

    const rect: UvRect = this.atlas.get(spriteId)
    const index = this.count
    const scale = options.scale ?? 1
    const tint = options.tint

    this.positions[index * 3 + 0] = x
    this.positions[index * 3 + 1] = y
    this.positions[index * 3 + 2] = z

    this.uvRects[index * 4 + 0] = rect.u0
    this.uvRects[index * 4 + 1] = rect.v0
    this.uvRects[index * 4 + 2] = rect.du
    this.uvRects[index * 4 + 3] = rect.dv

    this.sizes[index * 2 + 0] = (rect.width / PIXELS_PER_METER) * scale
    this.sizes[index * 2 + 1] = (rect.height / PIXELS_PER_METER) * scale

    this.tints[index * 3 + 0] = tint?.r ?? 1
    this.tints[index * 3 + 1] = tint?.g ?? 1
    this.tints[index * 3 + 2] = tint?.b ?? 1

    this.emissives[index] = options.emissive ?? 1
    this.flips[index] = options.flip === true ? -1 : 1
    this.scales[index] = scale

    this.count += 1
    return index
  }

  /**
   * Swaps the atlas frame of an existing instance (animation). Size is recomputed
   * from the stored scale, so frames of different pixel dimensions stay correct.
   */
  setSprite(index: number, spriteId: string, flip?: boolean): void {
    if (index < 0 || index >= this.count) {
      throw new Error(`NIGHTSHIFT: setSprite index ${index} outside 0..${this.count - 1}`)
    }
    const rect: UvRect = this.atlas.get(spriteId)
    const scale = this.scales[index] ?? 1

    this.uvRects[index * 4 + 0] = rect.u0
    this.uvRects[index * 4 + 1] = rect.v0
    this.uvRects[index * 4 + 2] = rect.du
    this.uvRects[index * 4 + 3] = rect.dv
    this.sizes[index * 2 + 0] = (rect.width / PIXELS_PER_METER) * scale
    this.sizes[index * 2 + 1] = (rect.height / PIXELS_PER_METER) * scale
    if (flip !== undefined) this.flips[index] = flip ? -1 : 1
    this.dirty = true
  }

  /** Moves an existing instance (used by the player/NPC controller from M3). */
  setPosition(index: number, x: number, y: number, z: number): void {
    this.positions[index * 3 + 0] = x
    this.positions[index * 3 + 1] = y
    this.positions[index * 3 + 2] = z
    this.dirty = true
  }

  private dirty = false

  end(): void {
    this.dirty = true
    this.commit()
  }

  /** Uploads only when something actually moved or changed frame. */
  commit(): void {
    if (!this.dirty) return
    this.geometry.instanceCount = this.count
    for (const attribute of this.attributes) attribute.needsUpdate = true
    this.dirty = false
  }

  get needsUpload(): boolean {
    return this.dirty
  }

  dispose(): void {
    this.geometry.dispose()
    const lit = this.litMesh.material
    const glow = this.glowMesh.material
    if (lit instanceof ShaderMaterial) lit.dispose()
    if (glow instanceof ShaderMaterial) glow.dispose()
  }
}
