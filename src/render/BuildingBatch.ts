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
  Vector3,
} from 'three'
import { LAYER_EMISSIVE, LAYER_LIT, RENDER_HEIGHT, RENDER_WIDTH } from './Screen'
import { PALETTE } from '../content/art/palette'
import { registerTexture } from './TextureRegistry'

const MAX_BOXES = 512
/** Metres of facade per window-texture tile. */
const TILE_METRES = 3.2

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 iOffset;
  attribute vec3 iScale;
  attribute vec3 iTint;
  attribute vec3 iGlow;

  uniform float uUvScale;
  uniform vec3 uFocus;

  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vGlow;
  varying float vUpness;
  varying vec2 vScreen;
  varying vec2 vFocusScreen;
  varying float vViewDepth;
  varying float vFocusDepth;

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
    vGlow = iGlow;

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

/**
 * A soft screen-space cutaway around the player.
 *
 * Only geometry closer to the camera than the player is eligible, so a wall
 * behind the character never dissolves. The centre is fully discarded and the
 * rim is a per-pixel stochastic dissolve, which softens the edge without
 * blending or a second pass: no sort order, no transparent material, and
 * depth-write stays on for every surviving fragment. The radius is in
 * screen-half-height units and is corrected for the 16:9 target.
 */
const OCCLUSION_FRAGMENT = /* glsl */ `
  uniform float uFocusActive;
  uniform float uAspect;

  varying vec2 vScreen;
  varying vec2 vFocusScreen;
  varying float vViewDepth;
  varying float vFocusDepth;

  float dither(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  void cutOccluder() {
    if (uFocusActive < 0.5) return;
    if (vViewDepth > vFocusDepth - 0.35) return;
    vec2 delta = (vScreen - vFocusScreen) * vec2(uAspect, 1.0);
    float distance = length(delta);
    if (distance < 0.29) discard;
    float edge = 1.0 - smoothstep(0.29, 0.315, distance);
    if (edge > dither(gl_FragCoord.xy)) discard;
  }
`

const ALBEDO_FRAGMENT = /* glsl */ `
  uniform sampler2D uAlbedo;
  uniform vec3 uAmbient;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vUpness;
  ${OCCLUSION_FRAGMENT}

  void main() {
    cutOccluder();
    vec3 texel = texture2D(uAlbedo, vUv).rgb;
    vec3 base = texel * vTint;
    if (vUpness > 0.5) {
      // Roofs are solid concrete with panel seams, not another wall of windows.
      // The repeated facade texture is what made the whole district read as one
      // continuous grid from above.
      float seam = max(step(0.94, fract(vUv.x)), step(0.94, fract(vUv.y)));
      base = vTint * (0.16 + seam * 0.05);
    }
    vec3 color = base * (uAmbient + mix(vec3(0.16), vec3(0.36), vUpness));
    gl_FragColor = vec4(color, 1.0);
  }
`

const GLOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uGlow;

  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vGlow;
  varying float vUpness;
  ${OCCLUSION_FRAGMENT}

  void main() {
    cutOccluder();
    float mask = texture2D(uGlow, vUv).r;
    if (vUpness > 0.5) mask *= 0.0;
    vec3 facade = mix(vec3(1.0), vTint, 0.2);
    gl_FragColor = vec4(vGlow * facade * mask * 1.9, 1.0);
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

  // One storey per 16 px: a floor slab, two concrete piers, and two larger
  // windows. The previous four-window grid repeated at every 0.8 m and read as
  // chainmail from the isometric camera; fewer windows leave room for the
  // facade's structure and the ad dressing.
  albedoCtx.fillStyle = PALETTE[3] ?? '#2a3746'
  for (let y = 0; y < size; y += 16) albedoCtx.fillRect(0, y, size, 2)
  for (let x = 0; x < size; x += 16) albedoCtx.fillRect(x, 0, 3, size)

  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      const x = 5 + column * 16
      const y = 5 + row * 15
      albedoCtx.fillStyle = PALETTE[1] ?? '#0f1620'
      albedoCtx.fillRect(x - 1, y - 1, 10, 10)
      albedoCtx.fillStyle = PALETTE[0] ?? '#05080c'
      albedoCtx.fillRect(x, y, 8, 8)
      albedoCtx.fillStyle = PALETTE[6] ?? '#0f2f3a'
      albedoCtx.fillRect(x + 1, y + 1, 6, 6)

      if ((row + column) % 3 !== 0) {
        glowCtx.fillStyle = '#ffffff'
        glowCtx.fillRect(x + 1, y + 1, 6, 6)
      }
    }
  }

  return { albedo: makeTexture(albedo), glow: makeTexture(glow) }
}

const DEFAULT_GLOW = new Color(1.0, 0.72, 0.36)

export interface BuildingBox {
  readonly x: number
  readonly z: number
  readonly width: number
  readonly depth: number
  readonly height: number
  readonly tint: Color
  /** Window-light colour; defaults to sodium amber. */
  readonly glow?: Color
}

export class BuildingBatch {
  readonly litMesh: Mesh
  readonly glowMesh: Mesh
  private readonly geometry: InstancedBufferGeometry
  private readonly offsets = new Float32Array(MAX_BOXES * 3)
  private readonly scales = new Float32Array(MAX_BOXES * 3)
  private readonly tints = new Float32Array(MAX_BOXES * 3)
  private readonly glows = new Float32Array(MAX_BOXES * 3)
  private readonly attributes: InstancedBufferAttribute[] = []
  private readonly focus = new Vector3(0, -1000, 0)
  private readonly focusActive = { value: 0 }
  private readonly aspect = { value: RENDER_WIDTH / RENDER_HEIGHT }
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
    const iGlow = new InstancedBufferAttribute(this.glows, 3)
    for (const attribute of [iOffset, iScale, iTint, iGlow]) {
      attribute.setUsage(DynamicDrawUsage)
      this.attributes.push(attribute)
    }
    this.geometry.setAttribute('iOffset', iOffset)
    this.geometry.setAttribute('iScale', iScale)
    this.geometry.setAttribute('iTint', iTint)
    this.geometry.setAttribute('iGlow', iGlow)

    const occlusion = {
      uFocus: { value: this.focus },
      uFocusActive: this.focusActive,
      uAspect: this.aspect,
    }

    const litMaterial = new ShaderMaterial({
      uniforms: {
        ...occlusion,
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
        ...occlusion,
        uGlow: { value: glow as Texture },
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

  /** Points the cutaway at the player's torso. Coordinates are world space. */
  setFocus(x: number, y: number, z: number): void {
    this.focus.set(x, y, z)
    this.focusActive.value = 1
  }

  clearFocus(): void {
    this.focusActive.value = 0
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
    const glow = box.glow ?? DEFAULT_GLOW
    this.glows[index * 3 + 0] = glow.r
    this.glows[index * 3 + 1] = glow.g
    this.glows[index * 3 + 2] = glow.b
    this.count += 1
  }

  end(): void {
    this.geometry.instanceCount = this.count
    for (const attribute of this.attributes) attribute.needsUpdate = true
  }
}
