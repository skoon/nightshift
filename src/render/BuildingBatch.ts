/**
 * Instanced low-poly building blocks.
 *
 * Flat-shaded extruded boxes with nearest-filtered pixel textures and world-
 * space UV tiling so window rows keep a constant physical size regardless of a
 * building's footprint. The buildings are the 3D that makes the 2D read as
 * HD-2D, so they stay deliberately crude: hard normals, no smooth shading, and
 * no dynamic lights on facades (window glow comes from the emissive pass). Plain
 * volumes — the insides of rooms — are the exception and take the light pool,
 * because a wall with no falloff is a wall made of paint.
 *
 * Every box also carries a variant: one of four facade styles, a phase for the
 * window grid and a storey scale. They are derived from the box's own position
 * and height, so a district is stable across loads while two neighbours on the
 * same street stop reading as one repeated asset.
 */

import {
  BoxGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  NoColorSpace,
  ShaderMaterial,
  type Texture,
  type Vector3,
} from 'three'
import { LAYER_EMISSIVE, LAYER_LIT } from './Screen'
import { PALETTE } from '../content/art/palette'
import { CUTAWAY_FRAGMENT, CUTAWAY_VARYINGS, CUT_BUILDING_GUARD, createCutaway } from './Cutaway'
import { registerTexture } from './TextureRegistry'

const MAX_BOXES = 512
/** Metres of facade per window-texture tile at variant scale 1. */
const TILE_METRES = 3.2
/** One tile per facade style, stacked in a single texture. */
const FACADE_STYLES = 4
const STYLE_SIZE = 32
const STYLE_STOREY = 16
/**
 * Shopfront variants, appended to the same texture after the window styles.
 * They are sampled from the box's own base rather than from the tiled phase, so
 * a shopfront lands on the pavement instead of wherever the phase put it.
 */
const BAND_FIRST = FACADE_STYLES
const BANDS = FACADE_STYLES + 2

/** One window opening in a style's tile. */
interface PaneSpec {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  /** Set only on panes that light up. Written out, never derived. */
  readonly lit?: true
}

/**
 * Window openings per style, all inside one 32 px tile.
 *
 * Lit panes are marked one at a time on purpose. An earlier pass chose them
 * with a rule over x and y, and since every coordinate here is even, that rule
 * resolved the same way for every pane in a style: all dark or all lit. The
 * first version was all dark, which is why the district had no lit windows and
 * bloom had nothing to work on.
 */
const PANE_LAYOUTS: Readonly<Record<number, readonly PaneSpec[]>> = {
  // Punched: concrete piers, two deep-set panes per storey.
  0: [
    { x: 5, y: 5, w: 8, h: 8, lit: true },
    { x: 21, y: 5, w: 8, h: 8 },
    { x: 5, y: 21, w: 8, h: 8 },
    { x: 21, y: 21, w: 8, h: 8 },
  ],
  // Slits: a prefabricated block, three tall narrow panes per storey.
  1: [
    { x: 5, y: 4, w: 3, h: 10 },
    { x: 14, y: 4, w: 3, h: 10, lit: true },
    { x: 23, y: 4, w: 3, h: 10 },
    { x: 5, y: 20, w: 3, h: 10 },
    { x: 14, y: 20, w: 3, h: 10 },
    { x: 23, y: 20, w: 3, h: 10 },
  ],
  // Small panes: cheap housing, four across and two down per storey.
  3: [
    { x: 3, y: 4, w: 4, h: 4 },
    { x: 11, y: 4, w: 4, h: 4, lit: true },
    { x: 19, y: 4, w: 4, h: 4 },
    { x: 27, y: 4, w: 4, h: 4 },
    { x: 3, y: 20, w: 4, h: 4 },
    { x: 11, y: 20, w: 4, h: 4, lit: true },
    { x: 19, y: 20, w: 4, h: 4 },
    { x: 27, y: 20, w: 4, h: 4 },
  ],
}

/** Vertical pier width per style, in texture pixels; the ribbon style has none. */
const PIER_WIDTHS: Readonly<Record<number, number>> = { 0: 3, 1: 1, 2: 0, 3: 2 }

const RIBBON_STYLE = 2

/** Ribbon rows: the band's y offset and which of its four cells are lit. */
const RIBBON_ROWS: readonly { readonly y: number; readonly lit: readonly number[] }[] = [
  { y: 4, lit: [1] },
  { y: 20, lit: [0, 3] },
]

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 iOffset;
  attribute vec3 iScale;
  attribute vec3 iTint;
  attribute vec3 iGlow;
  attribute vec4 iVariant;

  uniform float uUvScale;
  uniform vec3 uFocus;

  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vGlow;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vUpness;
  varying float vStyle;
  varying float vGround;
  varying float vBand;
  ${CUTAWAY_VARYINGS}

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

    // iVariant: (style, u phase, v phase, storey scale). The phases are what
    // stop every window row in the district lining up at the same height.
    vUv = faceUv * (uUvScale * iVariant.w) + iVariant.yz;
    vStyle = iVariant.x;
    // The shopfront band's own coordinate: height above this box's base, in
    // tiles of this box's storey grid, so the band is one storey of every
    // building rather than a world-space slab that floats off the low ones.
    vGround = (world.y - iOffset.y) * uUvScale * iVariant.w;
    // Shopfront variant, taken from the same stable hash as the phases, so two
    // neighbours never open the same frontage.
    vBand = step(0.5, iVariant.y);
    vTint = iTint;
    vGlow = iGlow;
    vWorld = world;
    vNormal = n;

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
 * Resolves a surface to one style's band in the atlas.
 *
 * Below one storey the wall samples a shopfront band, anchored to the building's
 * base, and above it the window grid tiles exactly as it always has. The band is
 * one tile tall, so the first window row starts where the shopfront ends; the
 * window grid's phase can leave a half row just above the fascia, which reads as
 * a mezzanine rather than as a mistake.
 */
const FACADE_SAMPLE = /* glsl */ `
  float groundBand = vGround;
  float shopfront = step(groundBand, 1.0) * step(vUpness, 0.5);
  vec2 tiledLocal = clamp(fract(vUv), vec2(0.0), vec2(0.999));
  vec2 bandLocal = vec2(clamp(fract(vUv.x), 0.0, 0.999), clamp(groundBand, 0.0, 0.999));
  vec2 local = mix(tiledLocal, bandLocal, shopfront);
  float style = mix(vStyle, ${BAND_FIRST.toFixed(1)} + vBand, shopfront);
  vec2 atlasUv = vec2(local.x, (style + local.y) * ${(1 / BANDS).toFixed(3)});
`

/**
 * Light bouncing around inside a room, as a fraction of a lamp at its hottest.
 * Warm but colourless: the lamps carry the colour, this only keeps geometry
 * legible between them.
 */
const INDOOR_BOUNCE = 0.34

const ALBEDO_FRAGMENT = /* glsl */ `
  uniform sampler2D uAlbedo;
  uniform vec3 uAmbient;
  uniform int uLightCount;
  uniform vec3 uLightPos[8];
  uniform vec3 uLightColor[8];
  uniform float uLightRange[8];

  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vUpness;
  varying float vStyle;
  varying float vGround;
  varying float vBand;
  ${CUTAWAY_FRAGMENT}

  /**
   * The room's lamps on plain volumes.
   *
   * Same law as the sprite shader — a window that closes at the light's range,
   * squared, with a wrapped lambert — so a wall and a person standing against it
   * dim together instead of the people floating on a flat backdrop.
   *
   * INDOOR_BOUNCE is not an ambient term in the facade sense: it is the little
   * light a lamp throws off the room's own surfaces, and it is deliberately much
   * lower than the old flat 0.64 ambient. Zero made the first pass unreadable —
   * a 0.2 floor albedo times a 0.05 pool is paint, not a floor, and every wall
   * away from a bulb went to black. Kept low enough that the pools still own the
   * frame: a counter sits around six times its far corner, not level with it.
   * 0.34 is where the eye stops calling a dark-albedo floor a hole and still sees
   * which side of the room the lamp is on.
   */
  vec3 plainLighting() {
    vec3 surfaceNormal = normalize(vNormal);
    vec3 light = vec3(${INDOOR_BOUNCE.toFixed(2)});
    for (int i = 0; i < 8; i++) {
      if (i >= uLightCount) break;
      vec3 delta = uLightPos[i] - vWorld;
      float distance = length(delta);
      float attenuation = clamp(1.0 - distance / uLightRange[i], 0.0, 1.0);
      attenuation *= attenuation;
      float lambert = max(dot(surfaceNormal, delta / max(distance, 0.001)), 0.0);
      light += uLightColor[i] * attenuation * (0.3 + 0.7 * lambert);
    }
    return light;
  }

  void main() {
    // Interiors are plain volumes, and a room is never cut away. The disc is
    // sized for facades (0.29 NDC is ~6.5 m across this view), so indoors it
    // punched through the floor the player stands on and through the near wall,
    // showing the void the room is built in. Plain is the only interior style,
    // so the style index is the flag.
    if (vStyle >= 0.0) cutOccluder();
    vec3 base;
    vec3 light;
    if (vStyle < 0.0) {
      // Plain volumes: interior walls, floors and furniture. Tint only, because a
      // room built out of the facade texture is a room with windows on the
      // inside, and its sill strips light up along every wall. The tint is the
      // albedo now: the up-facing bias comes from the lamp overhead, so a worktop
      // is brighter than its own front face because it faces the bulb rather than
      // because a constant says tops are brighter.
      base = vTint;
      light = plainLighting();
    } else {
      ${FACADE_SAMPLE}
      vec3 texel = texture2D(uAlbedo, atlasUv).rgb;
      base = texel * vTint;
      if (vUpness > 0.5) {
        // Roofs are plain membrane, not another wall of windows. The seam grid the
        // first pass drew read as graph paper from the isometric camera.
        base = vTint * (0.17 + vStyle * 0.01);
      }
      light = uAmbient + mix(vec3(0.16), vec3(0.36), vUpness);
    }
    gl_FragColor = vec4(base * light, 1.0);
  }
`

const GLOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uGlow;

  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vGlow;
  varying float vUpness;
  varying float vStyle;
  varying float vGround;
  varying float vBand;
  ${CUTAWAY_FRAGMENT}

  void main() {
    // Plain volumes never cut; the albedo pass carries the reasoning.
    if (vStyle >= 0.0) cutOccluder();
    if (vStyle < 0.0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    ${FACADE_SAMPLE}
    float mask = texture2D(uGlow, atlasUv).r;
    if (vUpness > 0.5) mask = 0.0;
    vec3 facade = mix(vec3(1.0), vTint, 0.2);
    gl_FragColor = vec4(vGlow * facade * mask * 1.6, 1.0);
  }
`

function makeTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas)
  texture.magFilter = NearestFilter
  texture.minFilter = NearestFilter
  texture.generateMipmaps = false
  // v has to run down the canvas, not up it: the shopfront band is anchored to
  // the foot of the building, and with the default flip the atlas hands the
  // band a different slice than the one it was painted into.
  texture.flipY = false
  // The shader tiles with fract(), so the sampler itself must not repeat: a
  // repeating sampler would bleed from one style's band into the next.
  texture.wrapS = ClampToEdgeWrapping
  texture.wrapT = ClampToEdgeWrapping
  texture.colorSpace = NoColorSpace
  texture.needsUpdate = true
  registerTexture(texture, canvas.width, canvas.height)
  return texture
}

/**
 * Four facade styles stacked into one 32 x 128 texture, plus their lit-window
 * mask. One texture and one draw call holds the whole district's variety; a
 * style per texture would cost two more draw calls per style.
 */
function buildFacadeTextures(): { albedo: CanvasTexture; glow: CanvasTexture } {
  const width = STYLE_SIZE
  const height = STYLE_SIZE * BANDS
  const albedo = document.createElement('canvas')
  const glow = document.createElement('canvas')
  albedo.width = width
  albedo.height = height
  glow.width = width
  glow.height = height

  const albedoCtx = albedo.getContext('2d')
  const glowCtx = glow.getContext('2d')
  if (albedoCtx === null || glowCtx === null) throw new Error('NIGHTSHIFT: facade texture bake failed')

  albedoCtx.fillStyle = PALETTE[2] ?? '#1b2430'
  albedoCtx.fillRect(0, 0, width, height)
  glowCtx.fillStyle = '#000000'
  glowCtx.fillRect(0, 0, width, height)

  // Deterministic mottling so facades are not flat slabs.
  let seed = 1337
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  for (let index = 0; index < 60 * FACADE_STYLES; index += 1) {
    const x = Math.floor(random() * width)
    const y = Math.floor(random() * height)
    const shade = random() > 0.5 ? PALETTE[1] : PALETTE[3]
    albedoCtx.fillStyle = shade ?? '#2a3746'
    albedoCtx.fillRect(x, y, 2, 1)
  }

  /** A recessed pane: frame, reveal, glass, and the mask that lights it. */
  const pane = (x: number, y: number, w: number, h: number, lit: boolean): void => {
    const innerW = Math.max(1, w - 2)
    const innerH = Math.max(1, h - 2)
    if (w >= 4 && h >= 4) {
      albedoCtx.fillStyle = PALETTE[1] ?? '#0f1620'
      albedoCtx.fillRect(x - 1, y - 1, w + 2, h + 2)
    }
    albedoCtx.fillStyle = PALETTE[0] ?? '#05080c'
    albedoCtx.fillRect(x, y, w, h)
    albedoCtx.fillStyle = PALETTE[6] ?? '#0f2f3a'
    albedoCtx.fillRect(x + 1, y + 1, innerW, innerH)
    if (!lit) return
    glowCtx.fillStyle = '#ff0000'
    glowCtx.fillRect(x + 1, y + 1, innerW, innerH)
  }

  for (let style = 0; style < FACADE_STYLES; style += 1) {
    const top = style * STYLE_SIZE
    // Every style keeps the same floor slab, so the district still reads as one
    // street of buildings rather than four unrelated sets of blocks.
    albedoCtx.fillStyle = PALETTE[3] ?? '#33264a'
    for (let y = 0; y < STYLE_SIZE; y += STYLE_STOREY) albedoCtx.fillRect(0, top + y, width, 2)

    // Some styles carry a lit sill on the floor line. It shares the window
    // mask, so the strip takes the building's window colour for free; a
    // separate neon channel and per-instance colour changed 6% of the frame
    // but arrived washed out, which did not pay for the extra state.
    if (style === 0 || style === 2) {
      glowCtx.fillStyle = '#ff0000'
      glowCtx.fillRect(1, top + 2, width - 2, 2)
    }

    const pier = PIER_WIDTHS[style] ?? 0
    if (pier > 0) {
      for (let x = 0; x < width; x += STYLE_STOREY) albedoCtx.fillRect(x, top, pier, STYLE_SIZE)
    }

    if (style === RIBBON_STYLE) {
      // Ribbon: a glazed band running the length of the facade, with a mullion
      // every eight pixels. This is the style that reads as offices.
      for (const row of RIBBON_ROWS) {
        albedoCtx.fillStyle = PALETTE[0] ?? '#05080c'
        albedoCtx.fillRect(0, top + row.y + 5, width, 7)
        albedoCtx.fillStyle = PALETTE[6] ?? '#0f2f3a'
        albedoCtx.fillRect(0, top + row.y + 6, width, 5)
        albedoCtx.fillStyle = PALETTE[3] ?? '#2a3746'
        for (let x = 0; x < width; x += 8) albedoCtx.fillRect(x, top + row.y + 5, 1, 7)
        glowCtx.fillStyle = '#ff0000'
        for (const cell of row.lit) glowCtx.fillRect(cell * 8 + 1, top + row.y + 6, 5, 5)
      }
      continue
    }

    for (const opening of PANE_LAYOUTS[style] ?? []) {
      pane(opening.x, top + opening.y, opening.w, opening.h, opening.lit === true)
    }
  }

  /**
   * The ground floor. One band per shopfront variant, three metres of street
   * frontage: a plinth, glazing or a closed shutter, a fascia with a lit sign,
   * and a spandrel the first window row sits on.
   *
   * Heights are passed in metres above the pavement and map straight to canvas
   * rows, because the band's v=0 is the foot of the building.
   */
  const shopfront = (top: number, variant: number): void => {
    const ink = PALETTE[1] ?? '#120e1e'
    const shadow = PALETTE[2] ?? '#201834'
    const concrete = PALETTE[3] ?? '#33264a'
    const litStone = PALETTE[4] ?? '#4a3a63'
    const edge = PALETTE[5] ?? '#655278'
    const glass = PALETTE[6] ?? '#101a33'
    const voidInk = PALETTE[0] ?? '#05040c'
    const amberDeep = PALETTE[9] ?? '#b85e12'
    const amber = PALETTE[10] ?? '#ffb347'
    const paleAmber = PALETTE[11] ?? '#ffe3a3'
    const bone = PALETTE[14] ?? '#e8f1f5'

    // Written in metres above the pavement, which is the band's own v axis.
    const rect = (x: number, h: number, w: number, tall: number, color: string, glow = 0): void => {
      const y = top + h
      albedoCtx.fillStyle = color
      albedoCtx.fillRect(x, y, w, tall)
      if (glow <= 0) return
      glowCtx.fillStyle = `rgb(${Math.round(glow * 255)}, 0, 0)`
      glowCtx.fillRect(x, y, w, tall)
    }

    // A street-level frontage has to survive at 12 px per metre, so the lit
    // zones are wide and tall rather than retail-scale detail: a shutter, a
    // glazed bay with people-shaped light behind it, and a fascia sign.
    if (variant === 0) {
      rect(0, 0, STYLE_SIZE, 2, concrete)
      rect(0, 2, STYLE_SIZE, 1, edge)
      rect(0, 3, 2, 18, litStone)
      rect(14, 3, 2, 18, litStone)
      rect(28, 3, 2, 18, litStone)
      rect(0, 3, 1, 18, edge)
      rect(14, 3, 1, 18, edge)
      // Closed bay: roller shutter, corrugation read as one-pixel grooves.
      rect(2, 3, 12, 18, shadow)
      for (let h = 4; h < 20; h += 3) rect(2, h, 12, 1, concrete)
      // Lit bay: a wide window with a warm interior filling most of it.
      rect(16, 3, 5, 18, voidInk)
      rect(21, 3, 7, 18, glass)
      rect(21, 3, 7, 1, ink)
      rect(22, 5, 5, 14, paleAmber, 0.55)
      rect(23, 8, 3, 8, bone, 0.85)
      rect(0, 21, STYLE_SIZE, 1, ink)
      rect(0, 22, STYLE_SIZE, 5, shadow)
      rect(2, 23, 12, 3, amberDeep)
      rect(3, 24, 10, 1, paleAmber, 0.95)
      rect(18, 24, 8, 1, amber, 0.5)
      rect(0, 27, STYLE_SIZE, 5, shadow)
      rect(0, 31, STYLE_SIZE, 1, litStone)
      return
    }

    // Open frontage: three glazed bays under an awning, door at one end.
    rect(0, 0, STYLE_SIZE, 2, concrete)
    rect(0, 2, STYLE_SIZE, 1, edge)
    for (const x of [0, 8, 16, 24, 30]) rect(x, 3, 2, 18, litStone)
    rect(2, 3, 6, 18, glass)
    rect(10, 3, 6, 18, glass)
    rect(18, 3, 6, 18, glass)
    rect(2, 5, 6, 14, paleAmber, 0.42)
    rect(10, 6, 6, 12, amber, 0.55)
    rect(18, 5, 6, 13, paleAmber, 0.5)
    rect(11, 9, 4, 7, bone, 0.8)
    rect(0, 21, STYLE_SIZE, 1, ink)
    rect(0, 22, STYLE_SIZE, 1, amberDeep, 0.45)
    rect(0, 23, STYLE_SIZE, 3, concrete)
    rect(0, 26, STYLE_SIZE, 5, shadow)
    rect(4, 23, 9, 2, amberDeep)
    rect(5, 23, 7, 1, paleAmber, 0.9)
    rect(0, 31, STYLE_SIZE, 1, litStone)
  }

  for (let variant = 0; variant < BANDS - FACADE_STYLES; variant += 1) {
    shopfront(STYLE_SIZE * (BAND_FIRST + variant), variant)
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
  /** Window-light colour. */
  readonly glow?: Color
  /** Bottom of the box in metres. Buildings sit on the ground at 0. */
  readonly baseY?: number
  /**
   * A solid volume with no facade: interior walls, floors and furniture. It
   * samples no window texture and lights nothing, so a counter is a counter.
   */
  readonly plain?: boolean
}

const NO_GLOW = new Color(1.0, 0.72, 0.36)

/** Stable per-box hash: style, phase and storey scale come out of this. */
function variantHash(box: BuildingBox): number {
  const x = Math.round(box.x * 8)
  const z = Math.round(box.z * 8)
  const height = Math.round(box.height * 8)
  return (Math.imul(x ^ Math.imul(z, 31) ^ Math.imul(height, 101), 2654435761) >>> 0)
}

export class BuildingBatch {
  readonly litMesh: Mesh
  readonly glowMesh: Mesh
  private readonly geometry: InstancedBufferGeometry
  private readonly offsets = new Float32Array(MAX_BOXES * 3)
  private readonly scales = new Float32Array(MAX_BOXES * 3)
  private readonly tints = new Float32Array(MAX_BOXES * 3)
  private readonly glows = new Float32Array(MAX_BOXES * 3)
  private readonly variants = new Float32Array(MAX_BOXES * 4)
  private readonly attributes: InstancedBufferAttribute[] = []
  private readonly cutaway = createCutaway(CUT_BUILDING_GUARD)
  private count = 0

  /**
   * The light pool is shared, not copied: `Lighting.apply` writes these arrays
   * once a frame and both batches read the same objects, so a lamp cannot be a
   * different lamp to a wall than it is to the person standing beside it.
   */
  constructor(
    lightUniforms: {
      uAmbient: { value: Color }
      uLightCount: { value: number }
      uLightPos: { value: Vector3[] }
      uLightColor: { value: Color[] }
      uLightRange: { value: number[] }
    },
  ) {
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
    const iVariant = new InstancedBufferAttribute(this.variants, 4)
    for (const attribute of [iOffset, iScale, iTint, iGlow, iVariant]) {
      attribute.setUsage(DynamicDrawUsage)
      this.attributes.push(attribute)
    }
    this.geometry.setAttribute('iOffset', iOffset)
    this.geometry.setAttribute('iScale', iScale)
    this.geometry.setAttribute('iTint', iTint)
    this.geometry.setAttribute('iGlow', iGlow)
    this.geometry.setAttribute('iVariant', iVariant)

    const litMaterial = new ShaderMaterial({
      uniforms: {
        ...this.cutaway,
        uAlbedo: { value: albedo as Texture },
        uAmbient: lightUniforms.uAmbient,
        uLightCount: lightUniforms.uLightCount,
        uLightPos: lightUniforms.uLightPos,
        uLightColor: lightUniforms.uLightColor,
        uLightRange: lightUniforms.uLightRange,
        uUvScale: { value: 1 / TILE_METRES },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: ALBEDO_FRAGMENT,
      depthTest: true,
      depthWrite: true,
    })

    const glowMaterial = new ShaderMaterial({
      uniforms: {
        ...this.cutaway,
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
    this.cutaway.uFocus.value.set(x, y, z)
    this.cutaway.uFocusActive.value = 1
  }

  clearFocus(): void {
    this.cutaway.uFocusActive.value = 0
  }

  begin(): void {
    this.count = 0
  }

  add(box: BuildingBox): void {
    if (this.count >= MAX_BOXES) throw new Error(`NIGHTSHIFT: building batch overflow at ${MAX_BOXES}`)
    const index = this.count
    this.offsets[index * 3 + 0] = box.x
    this.offsets[index * 3 + 1] = box.baseY ?? 0
    this.offsets[index * 3 + 2] = box.z
    this.scales[index * 3 + 0] = box.width
    this.scales[index * 3 + 1] = box.height
    this.scales[index * 3 + 2] = box.depth
    this.tints[index * 3 + 0] = box.tint.r
    this.tints[index * 3 + 1] = box.tint.g
    this.tints[index * 3 + 2] = box.tint.b
    const glow = box.glow ?? NO_GLOW
    this.glows[index * 3 + 0] = glow.r
    this.glows[index * 3 + 1] = glow.g
    this.glows[index * 3 + 2] = glow.b

    const hash = variantHash(box)
    this.variants[index * 4 + 0] = box.plain === true ? -1 : hash % FACADE_STYLES
    this.variants[index * 4 + 1] = ((hash >>> 4) % 101) / 101
    this.variants[index * 4 + 2] = ((hash >>> 11) % 97) / 97
    this.variants[index * 4 + 3] = 0.85 + (((hash >>> 18) % 64) / 64) * 0.3

    this.count += 1
  }

  end(): void {
    this.geometry.instanceCount = this.count
    for (const attribute of this.attributes) attribute.needsUpdate = true
  }
}
