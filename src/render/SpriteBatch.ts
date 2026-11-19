/**
 * Instanced billboard sprites.
 *
 * One `InstancedBufferGeometry` holds every sprite in the district; two meshes
 * share that geometry — a lit one on LAYER_LIT and an emissive-only one on
 * LAYER_EMISSIVE — so the whole cast costs two draw calls including bloom.
 *
 * Two orientations share the batch: camera-facing billboards (characters,
 * aerials, cables) and wall-mounted panels (signs, screens, vents, ground
 * clutter). A panel carries its wall's basis, so it sits flush instead of
 * hovering off the facade and being sliced by the roofline behind it. Every
 * sprite writes depth with alpha-test cutout instead of blending, so they
 * intersect buildings correctly and need no sort.
 *
 * Sprites also take part in the player cutaway: a sign between the lens and the
 * character dissolves the same way a facade does, instead of covering them.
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
import { CUTAWAY_FRAGMENT, CUTAWAY_VARYINGS, CUT_PROP_GUARD, createCutaway } from './Cutaway'
import { LAYER_EMISSIVE, LAYER_LIT, PIXELS_PER_METER } from './Screen'

const MAX_SPRITES = 4096

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iUv;
  attribute vec2 iSize;
  attribute vec3 iTint;
  attribute float iEmissive;
  attribute float iFlip;
  attribute vec3 iRight;
  attribute vec3 iUp;
  attribute vec3 iNormal;
  attribute float iCutable;

  uniform vec3 uFocus;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vTint;
  varying vec3 vNormal;
  varying float vEmissive;
  varying float vCutable;
  ${CUTAWAY_VARYINGS}

  void main() {
    float u = iUv.x + iUv.z * (position.x * iFlip + 0.5);
    float v = iUv.y + iUv.w * (1.0 - position.y);
    vUv = vec2(u, v);

    // Panels carry their wall's basis; billboards carry the lens's.
    vec3 world = iPos + iRight * (position.x * iSize.x) + iUp * (position.y * iSize.y);
    vWorld = world;
    vTint = iTint;
    vNormal = iNormal;
    vEmissive = iEmissive;
    vCutable = iCutable;

    vec4 viewPosition = viewMatrix * vec4(world, 1.0);
    vec4 clip = projectionMatrix * viewPosition;
    vScreen = clip.xy / clip.w;
    vViewDepth = -viewPosition.z;

    vec4 focusView = viewMatrix * vec4(uFocus, 1.0);
    vec4 focusClip = projectionMatrix * focusView;
    vFocusScreen = focusClip.xy / focusClip.w;
    vFocusDepth = -focusView.z;

    gl_Position = clip;
  }
`

const LIT_FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uAmbient;
  uniform int uLightCount;
  uniform vec3 uLightPos[8];
  uniform vec3 uLightColor[8];
  uniform float uLightRange[8];
  uniform float uEmissiveBoost;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vTint;
  varying vec3 vNormal;
  varying float vEmissive;
  varying float vCutable;
  ${CUTAWAY_FRAGMENT}

  void main() {
    if (vCutable > 0.5) cutOccluder();
    vec4 texel = texture2D(uAtlas, vUv);
    if (texel.a < 0.5) discard;

    vec3 light = uAmbient;
    for (int i = 0; i < 8; i++) {
      if (i >= uLightCount) break;
      vec3 delta = uLightPos[i] - vWorld;
      float distance = length(delta);
      float attenuation = clamp(1.0 - distance / uLightRange[i], 0.0, 1.0);
      attenuation *= attenuation;
      float lambert = max(dot(vNormal, delta / max(distance, 0.001)), 0.0);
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
  varying float vCutable;
  ${CUTAWAY_FRAGMENT}

  void main() {
    if (vCutable > 0.5) cutOccluder();
    vec4 texel = texture2D(uAtlas, vUv);
    if (texel.a < 0.5) discard;

    float mask = texture2D(uGlowMask, vUv).r;
    gl_FragColor = vec4(texel.rgb * vTint * mask * vEmissive, 1.0);
  }
`

interface Axis {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface SpriteAddOptions {
  readonly scale?: number
  readonly flip?: boolean
  readonly tint?: Color
  readonly emissive?: number
  /**
   * Mounts the sprite flat on a wall instead of turning it to face the camera.
   * `nx`/`nz` is the wall's outward normal (pointing into the street); the
   * sprite's own up stays world-up, so a sign cannot lean or float off the
   * facade it advertises.
   */
  readonly panel?: { readonly nx: number; readonly nz: number }
  /**
   * Lays the sprite's width along a world direction instead of the camera's
   * right axis, while still facing the lens. Cables use it: a billboard's width
   * runs 45 degrees off the streets, so a span drawn that way leaves one end in
   * mid-air and pushes the other into a facade.
   */
  readonly span?: { readonly nx: number; readonly nz: number }
  /** Exempts the sprite from the player cutaway. Only the player uses it. */
  readonly cuttable?: boolean
}

export class SpriteBatch {
  readonly litMesh: Mesh
  readonly glowMesh: Mesh
  private readonly geometry: InstancedBufferGeometry
  private readonly positions = new Float32Array(MAX_SPRITES * 3)
  private readonly uvRects = new Float32Array(MAX_SPRITES * 4)
  private readonly sizes = new Float32Array(MAX_SPRITES * 2)
  private readonly tints = new Float32Array(MAX_SPRITES * 3)
  private readonly rights = new Float32Array(MAX_SPRITES * 3)
  private readonly ups = new Float32Array(MAX_SPRITES * 3)
  private readonly normals = new Float32Array(MAX_SPRITES * 3)
  private readonly cutables = new Float32Array(MAX_SPRITES)
  private readonly emissives = new Float32Array(MAX_SPRITES)
  private readonly flips = new Float32Array(MAX_SPRITES)
  private readonly scales = new Float32Array(MAX_SPRITES)
  private readonly attributes: InstancedBufferAttribute[] = []
  private readonly cutaway = createCutaway(CUT_PROP_GUARD)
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
    private readonly billboardRight: Vector3,
    private readonly billboardUp: Vector3,
    private readonly billboardNormal: Vector3,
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
    const iRight = new InstancedBufferAttribute(this.rights, 3)
    const iUp = new InstancedBufferAttribute(this.ups, 3)
    const iNormal = new InstancedBufferAttribute(this.normals, 3)
    const iCutable = new InstancedBufferAttribute(this.cutables, 1)
    for (const attribute of [iPos, iUv, iSize, iTint, iEmissive, iFlip, iRight, iUp, iNormal, iCutable]) {
      attribute.setUsage(DynamicDrawUsage)
      this.attributes.push(attribute)
    }

    this.geometry.setAttribute('iPos', iPos)
    this.geometry.setAttribute('iUv', iUv)
    this.geometry.setAttribute('iSize', iSize)
    this.geometry.setAttribute('iTint', iTint)
    this.geometry.setAttribute('iEmissive', iEmissive)
    this.geometry.setAttribute('iFlip', iFlip)
    this.geometry.setAttribute('iRight', iRight)
    this.geometry.setAttribute('iUp', iUp)
    this.geometry.setAttribute('iNormal', iNormal)
    this.geometry.setAttribute('iCutable', iCutable)

    const common = {
      ...this.cutaway,
      uAtlas: { value: this.atlas.texture as Texture },
      uGlowMask: { value: this.atlas.glowMask as Texture },
      uEmissiveBoost: { value: 1.5 },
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
        ...this.cutaway,
        uAtlas: common.uAtlas,
        uGlowMask: common.uGlowMask,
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

    const panel = options.panel
    if (panel === undefined && options.span === undefined) {
      this.writeBasis(index, this.billboardRight, this.billboardUp, this.billboardNormal)
    } else if (panel === undefined && options.span !== undefined) {
      // Street-aligned width, world up, camera-facing: a span that lands exactly
      // on the two facades it crosses.
      this.writeBasis(
        index,
        { x: options.span.nx, y: 0, z: options.span.nz },
        { x: 0, y: 1, z: 0 },
        this.billboardNormal,
      )
    } else if (panel !== undefined) {
      // Tangent across the wall, world up, and the wall's outward normal.
      this.writeBasis(
        index,
        { x: -panel.nz, y: 0, z: panel.nx },
        { x: 0, y: 1, z: 0 },
        { x: panel.nx, y: 0, z: panel.nz },
      )
    }
    this.cutables[index] = options.cuttable === false ? 0 : 1

    this.count += 1
    return index
  }

  private writeBasis(index: number, right: Axis, up: Axis, normal: Axis): void {
    this.rights[index * 3 + 0] = right.x
    this.rights[index * 3 + 1] = right.y
    this.rights[index * 3 + 2] = right.z
    this.ups[index * 3 + 0] = up.x
    this.ups[index * 3 + 1] = up.y
    this.ups[index * 3 + 2] = up.z
    this.normals[index * 3 + 0] = normal.x
    this.normals[index * 3 + 1] = normal.y
    this.normals[index * 3 + 2] = normal.z
  }

  /** The cutaway disc follows the player's torso; sprites in front dissolve. */
  setFocus(x: number, y: number, z: number): void {
    this.cutaway.uFocus.value.set(x, y, z)
    this.cutaway.uFocusActive.value = 1
  }

  clearFocus(): void {
    this.cutaway.uFocusActive.value = 0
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

  /** Recolours an instance; tint multiplies both the lit and the glow pass. */
  setTint(index: number, tint: Color): void {
    this.tints[index * 3 + 0] = tint.r
    this.tints[index * 3 + 1] = tint.g
    this.tints[index * 3 + 2] = tint.b
    this.dirty = true
  }

  /** Restates how much of an instance feeds bloom, without changing its frame. */
  setEmissive(index: number, value: number): void {
    this.emissives[index] = value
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
