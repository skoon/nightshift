/**
 * The post chain, all of it at 480x270.
 *
 * Order follows the brief exactly:
 *   1. emissive-only pass -> 2-pass gaussian -> additive selective bloom
 *   2. exponential height fog (reconstructed from the depth buffer)
 *   3. vignette + radial chromatic aberration
 *   4. animated film grain
 *   5. nearest-neighbour upscale blit to the canvas
 *
 * Doing this at 480x270 instead of 1080p is what makes the look affordable: the
 * whole chain shades ~130k pixels per frame.
 */

import {
  Color,
  LinearFilter,
  Mesh,
  NearestFilter,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  DepthTexture,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { RENDER_HEIGHT, RENDER_WIDTH } from './Screen'
import type { CameraRig } from './Camera'

const BLOOM_SCALE = 0.5

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D tSource;
  uniform vec2 uTexel;
  uniform vec2 uDirection;
  varying vec2 vUv;

  void main() {
    vec4 sum = texture2D(tSource, vUv) * 0.2270270270;
    sum += texture2D(tSource, vUv + uTexel * uDirection * 1.3846153846) * 0.3162162162;
    sum += texture2D(tSource, vUv - uTexel * uDirection * 1.3846153846) * 0.3162162162;
    sum += texture2D(tSource, vUv + uTexel * uDirection * 3.2307692308) * 0.0702702703;
    sum += texture2D(tSource, vUv - uTexel * uDirection * 3.2307692308) * 0.0702702703;
    gl_FragColor = sum;
  }
`

const COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform sampler2D tDepth;

  uniform vec3 uCamPos;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform vec3 uCamForward;
  uniform vec2 uHalfExtents;
  uniform vec2 uNearFar;

  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uFogHeightFalloff;
  uniform float uFogBaseHeight;
  uniform float uFogOrigin;

  uniform vec3 uGrade;
  uniform float uLift;
  uniform float uSaturation;
  uniform float uRain;
  uniform float uBloomStrength;
  uniform float uVignette;
  uniform float uAberration;
  uniform float uGrain;
  uniform float uTime;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 uv = vUv;
    vec2 centered = uv - 0.5;
    float radiusSquared = dot(centered, centered);

    // 3. chromatic aberration, radial so the centre stays crisp
    vec2 shift = centered * uAberration * (0.35 + radiusSquared * 2.0);
    vec3 scene;
    scene.r = texture2D(tScene, uv + shift).r;
    scene.g = texture2D(tScene, uv).g;
    scene.b = texture2D(tScene, uv - shift).b;

    // 1. additive selective bloom
    vec3 bloom = texture2D(tBloom, uv).rgb;
    scene += bloom * uBloomStrength;

    // 2. exponential height fog, reconstructed from orthographic depth
    float depth = texture2D(tDepth, uv).x;
    float distance = mix(uNearFar.x, uNearFar.y, depth);
    vec2 ndc = uv * 2.0 - 1.0;
    vec3 world = uCamPos
      + uCamForward * distance
      + uCamRight * (ndc.x * uHalfExtents.x)
      + uCamUp * (ndc.y * uHalfExtents.y);

    // The orthographic camera sits 90 m back, so fog depth is measured from the
    // focus plane rather than from the camera itself.
    float heightFactor = exp(-uFogHeightFalloff * max(0.0, world.y - uFogBaseHeight));
    float fogDistance = max(0.0, distance - uFogOrigin);
    float fogAmount = clamp(1.0 - exp(-uFogDensity * heightFactor * fogDistance), 0.0, 1.0);
    scene = mix(scene, uFogColor, fogAmount);

    // grade: a per-phase multiply and a small lift, so the darkest phase does
    // not crush into the fog floor. A touch of saturation keeps the ad neon
    // from turning to grey through the fog.
    scene = scene * uGrade + vec3(uLift);
    float luma = dot(scene, vec3(0.2126, 0.7152, 0.0722));
    scene = mix(vec3(luma), scene, uSaturation);

    // 2b. rain, three parallax layers of short streaks in screen space
    if (uRain > 0.001) {
      float rain = 0.0;
      for (int i = 0; i < 3; i++) {
        float layer = float(i);
        vec2 grid = vec2(64.0 + layer * 34.0, 9.0 + layer * 5.0);
        vec2 q = uv * grid;
        // Cells must travel toward smaller uv.y to fall down the screen, so the
        // drift adds to q.y. The slant is baked in before the drift, otherwise
        // the streak would shear further every second.
        q.x += q.y * 0.08;
        q.y += uTime * (2.0 + layer * 1.2);
        vec2 cell = floor(q);
        vec2 f = fract(q) - 0.5;
        float rnd = hash(cell + layer * 31.0);
        float drop = step(0.70, rnd);
        float body = smoothstep(0.10, 0.0, abs(f.x)) * smoothstep(0.16, 0.0, abs(f.y));
        rain += drop * body * (0.6 - layer * 0.12);
      }
      scene += vec3(0.26, 0.38, 0.48) * rain * uRain;
    }

    // 3. vignette
    float vignette = 1.0 - smoothstep(0.30, 0.95, length(centered) * 1.35);
    scene *= mix(1.0, vignette, uVignette);

    // 4. animated film grain
    float noise = hash(uv * vec2(1024.0, 576.0) + fract(uTime) * 91.7);
    scene += (noise - 0.5) * uGrain;

    gl_FragColor = vec4(scene, 1.0);
  }
`

const BLIT_FRAGMENT = /* glsl */ `
  uniform sampler2D tSource;
  uniform vec2 uScale;
  varying vec2 vUv;

  void main() {
    vec2 uv = (vUv - 0.5) * uScale + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    gl_FragColor = texture2D(tSource, uv);
  }
`

/** One shader uniform, as the frame probe reads it. */
export interface PostUniform {
  readonly value: unknown
}

export interface PostSettings {
  fogColor: Color
  fogDensity: number
  fogHeightFalloff: number
  fogBaseHeight: number
  fogStart: number
  bloomStrength: number
  vignette: number
  aberration: number
  grain: number
  grade: Color
  lift: number
  saturation: number
  rain: number
}

export const DEFAULT_POST: PostSettings = {
  fogColor: new Color(0.043, 0.086, 0.113),
  fogDensity: 0.055,
  fogHeightFalloff: 0.075,
  fogBaseHeight: 0,
  fogStart: 8,
  bloomStrength: 0.85,
  vignette: 0.55,
  aberration: 0.0012,
  grain: 0.018,
  grade: new Color(1.0, 0.98, 0.95),
  lift: 0.01,
  saturation: 1.12,
  rain: 0,
}

function makeTarget(width: number, height: number, smooth: boolean, withDepth = false): WebGLRenderTarget {
  const filter = smooth ? LinearFilter : NearestFilter
  const target = new WebGLRenderTarget(width, height, {
    minFilter: filter,
    magFilter: filter,
    depthBuffer: true,
    stencilBuffer: false,
    type: UnsignedByteType,
  })
  if (withDepth) {
    const depth = new DepthTexture(width, height, UnsignedIntType)
    depth.minFilter = NearestFilter
    depth.magFilter = NearestFilter
    target.depthTexture = depth
  }
  return target
}

export class PostFX {
  /** Half-res emissive target: bloom's source. */
  readonly emissiveTarget: WebGLRenderTarget
  private readonly bloomA: WebGLRenderTarget
  private readonly bloomB: WebGLRenderTarget
  private readonly compositeTarget: WebGLRenderTarget
  private readonly quadScene = new Scene()
  private readonly quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly quad: Mesh
  private readonly blurMaterial: ShaderMaterial
  private readonly compositeMaterial: ShaderMaterial
  private readonly blitMaterial: ShaderMaterial
  settings: PostSettings = DEFAULT_POST

  constructor(private readonly gl: WebGLRenderer) {
    const bloomWidth = Math.round(RENDER_WIDTH * BLOOM_SCALE)
    const bloomHeight = Math.round(RENDER_HEIGHT * BLOOM_SCALE)

    this.emissiveTarget = makeTarget(bloomWidth, bloomHeight, true)
    this.bloomA = makeTarget(bloomWidth, bloomHeight, true)
    this.bloomB = makeTarget(bloomWidth, bloomHeight, true)
    this.compositeTarget = makeTarget(RENDER_WIDTH, RENDER_HEIGHT, false)
    this.compositeTarget.texture.colorSpace = NoColorSpace

    this.blurMaterial = new ShaderMaterial({
      uniforms: {
        tSource: { value: null as Texture | null },
        uTexel: { value: [1 / bloomWidth, 1 / bloomHeight] },
        uDirection: { value: [1, 0] },
      },
      vertexShader: QUAD_VERTEX,
      fragmentShader: BLUR_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    })

    this.compositeMaterial = new ShaderMaterial({
      uniforms: {
        tScene: { value: null as Texture | null },
        tBloom: { value: null as Texture | null },
        tDepth: { value: null as Texture | null },
        uCamPos: { value: [0, 0, 0] },
        uCamRight: { value: [1, 0, 0] },
        uCamUp: { value: [0, 1, 0] },
        uCamForward: { value: [0, 0, -1] },
        uHalfExtents: { value: [1, 1] },
        uNearFar: { value: [1, 400] },
        uFogColor: { value: this.settings.fogColor },
        uFogDensity: { value: this.settings.fogDensity },
        uFogHeightFalloff: { value: this.settings.fogHeightFalloff },
        uFogBaseHeight: { value: this.settings.fogBaseHeight },
        uFogOrigin: { value: 98 },
        uGrade: { value: this.settings.grade },
        uLift: { value: this.settings.lift },
        uSaturation: { value: this.settings.saturation },
        uRain: { value: this.settings.rain },
        uBloomStrength: { value: this.settings.bloomStrength },
        uVignette: { value: this.settings.vignette },
        uAberration: { value: this.settings.aberration },
        uGrain: { value: this.settings.grain },
        uTime: { value: 0 },
      },
      vertexShader: QUAD_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    })

    this.blitMaterial = new ShaderMaterial({
      uniforms: {
        tSource: { value: this.compositeTarget.texture },
        uScale: { value: [1, 1] },
      },
      vertexShader: QUAD_VERTEX,
      fragmentShader: BLIT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    })

    this.quad = new Mesh(new PlaneGeometry(2, 2), this.blitMaterial)
    this.quad.frustumCulled = false
    this.quadScene.add(this.quad)
  }

  /** Runs blur + composite into the 480x270 composite target. */
  composite(sceneColor: Texture, sceneDepth: Texture, rig: CameraRig, elapsed: number): void {
    const uniforms = this.blurMaterial.uniforms
    uniforms.tSource!.value = this.emissiveTarget.texture
    uniforms.uDirection!.value = [1, 0]
    this.draw(this.bloomA, this.blurMaterial)

    uniforms.tSource!.value = this.bloomA.texture
    uniforms.uDirection!.value = [0, 1]
    this.draw(this.bloomB, this.blurMaterial)

    const composite = this.compositeMaterial.uniforms
    const [halfWidth, halfHeight] = rig.halfExtents
    composite.tScene!.value = sceneColor
    composite.tBloom!.value = this.bloomB.texture
    composite.tDepth!.value = sceneDepth
    composite.uCamPos!.value = rig.position.toArray()
    composite.uCamRight!.value = rig.right.toArray()
    composite.uCamUp!.value = rig.up.toArray()
    composite.uCamForward!.value = rig.forward.toArray()
    composite.uHalfExtents!.value = [halfWidth, halfHeight]
    composite.uNearFar!.value = [rig.near, rig.far]
    composite.uFogColor!.value = this.settings.fogColor
    composite.uFogDensity!.value = this.settings.fogDensity
    composite.uFogHeightFalloff!.value = this.settings.fogHeightFalloff
    composite.uFogBaseHeight!.value = this.settings.fogBaseHeight
    composite.uFogOrigin!.value = rig.cameraDistance + this.settings.fogStart
    composite.uGrade!.value = this.settings.grade
    composite.uLift!.value = this.settings.lift
    composite.uSaturation!.value = this.settings.saturation
    composite.uRain!.value = this.settings.rain
    composite.uBloomStrength!.value = this.settings.bloomStrength
    composite.uVignette!.value = this.settings.vignette
    composite.uAberration!.value = this.settings.aberration
    composite.uGrain!.value = this.settings.grain
    composite.uTime!.value = elapsed

    this.draw(this.compositeTarget, this.compositeMaterial)
  }

  /**
   * Copies the finished 480x270 composite back off the GPU.
   *
   * Only the dev frame probe calls this, so the per-frame path never stalls on
   * a readback; `compositeTarget` stays private because nothing else has any
   * business reading it.
   */
  readComposite(): Uint8Array {
    const pixels = new Uint8Array(RENDER_WIDTH * RENDER_HEIGHT * 4)
    this.gl.readRenderTargetPixels(this.compositeTarget, 0, 0, RENDER_WIDTH, RENDER_HEIGHT, pixels)
    return pixels
  }

  /** The composite's uniforms, read-only, for the probe's finite-value check. */
  get uniforms(): Readonly<Record<string, PostUniform>> {
    return this.compositeMaterial.uniforms as Readonly<Record<string, PostUniform>>
  }

  /** Nearest-neighbour upscale to the canvas, letterboxed to 16:9. */
  present(canvasAspect: number): void {
    const gameAspect = RENDER_WIDTH / RENDER_HEIGHT
    const uniforms = this.blitMaterial.uniforms
    uniforms.tSource!.value = this.compositeTarget.texture
    uniforms.uScale!.value =
      canvasAspect >= gameAspect
        ? [canvasAspect / gameAspect, 1]
        : [1, gameAspect / canvasAspect]

    this.gl.setRenderTarget(null)
    this.gl.clear()
    this.gl.render(this.quadScene, this.quadCamera)
  }

  private draw(target: WebGLRenderTarget, material: ShaderMaterial): void {
    this.quad.material = material
    this.gl.setRenderTarget(target)
    this.gl.clear()
    this.gl.render(this.quadScene, this.quadCamera)
  }

  dispose(): void {
    this.emissiveTarget.dispose()
    this.bloomA.dispose()
    this.bloomB.dispose()
    this.compositeTarget.dispose()
    this.blurMaterial.dispose()
    this.compositeMaterial.dispose()
    this.blitMaterial.dispose()
    this.quad.geometry.dispose()
  }
}
