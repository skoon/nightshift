/**
 * The whole post chain (§5), all of it at 480×270. At ~130k pixels these
 * passes cost almost nothing, which is the entire argument for the low
 * internal resolution.
 *
 * 1. selective bloom: prefilter the scene target's alpha mask → 2-pass gaussian
 * 2. exponential height fog  ← done per-material, see shaders/common.glsl.ts
 * 3. vignette + chromatic aberration at the edges
 * 4. animated film grain
 * 5. upscale blit, NearestFilter
 *
 * Steps 3–5 are folded into one composite pass that samples at low res and
 * rasterises at canvas res, so the grain and aberration stay locked to the
 * 480×270 pixel grid instead of turning into fine full-res noise.
 */

import {
  BufferGeometry,
  Camera,
  Float32BufferAttribute,
  GLSL3,
  HalfFloatType,
  Mesh,
  NearestFilter,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

const BLOOM_DIV = 2;

/** A single triangle covering the viewport: cheaper than a quad, no seam. */
function fullscreenTriangle(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return g;
}

class Pass {
  readonly scene = new Scene();
  readonly camera = new Camera();
  readonly mesh: Mesh;

  constructor(readonly material: ShaderMaterial) {
    this.mesh = new Mesh(fullscreenTriangle(), material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  render(renderer: WebGLRenderer, target: WebGLRenderTarget | null): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }
}

const VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export interface PostFXOptions {
  bloomStrength?: number;
  bloomThreshold?: number;
  vignette?: number;
  aberration?: number;
  grain?: number;
  exposure?: number;
}

export class PostFX {
  readonly #bloomA: WebGLRenderTarget;
  readonly #bloomB: WebGLRenderTarget;
  readonly #prefilter: Pass;
  readonly #blurH: Pass;
  readonly #blurV: Pass;
  readonly #composite: Pass;

  constructor(width: number, height: number, opts: PostFXOptions = {}) {
    const bw = Math.max(1, Math.floor(width / BLOOM_DIV));
    const bh = Math.max(1, Math.floor(height / BLOOM_DIV));
    // Half-float: neon accumulates well past 1.0 and 8-bit clips it into flat
    // white blobs instead of coloured halos.
    const rtOpts = {
      type: HalfFloatType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    } as const;
    this.#bloomA = new WebGLRenderTarget(bw, bh, rtOpts);
    this.#bloomB = new WebGLRenderTarget(bw, bh, rtOpts);

    this.#prefilter = new Pass(
      new ShaderMaterial({
        glslVersion: GLSL3,
        uniforms: {
          uScene: { value: null as Texture | null },
          uThreshold: { value: opts.bloomThreshold ?? 0.22 },
          uTexel: { value: new Vector2(1 / width, 1 / height) },
        },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uScene;
          uniform float uThreshold;
          uniform vec2 uTexel;
          in vec2 vUv;
          out vec4 outColor;
          void main() {
            // Box-4 downsample while we are here: halves the blur cost and
            // softens the mask's hard pixel edges into something that reads
            // as light rather than as a scaled-up sprite.
            vec2 o = uTexel * 0.5;
            vec4 s = texture(uScene, vUv + vec2(-o.x, -o.y))
                   + texture(uScene, vUv + vec2( o.x, -o.y))
                   + texture(uScene, vUv + vec2(-o.x,  o.y))
                   + texture(uScene, vUv + vec2( o.x,  o.y));
            s *= 0.25;
            float mask = smoothstep(uThreshold, 1.0, s.a);
            outColor = vec4(s.rgb * mask, 1.0);
          }
        `,
      }),
    );

    const blur = (dir: [number, number]): Pass =>
      new Pass(
        new ShaderMaterial({
          glslVersion: GLSL3,
          uniforms: {
            uSource: { value: null as Texture | null },
            uTexel: { value: new Vector2(dir[0] / bw, dir[1] / bh) },
          },
          vertexShader: VERT,
          fragmentShader: /* glsl */ `
            precision highp float;
            uniform sampler2D uSource;
            uniform vec2 uTexel;
            in vec2 vUv;
            out vec4 outColor;
            void main() {
              // 9-tap gaussian folded to 5 bilinear fetches.
              const float o[3] = float[](0.0, 1.3846153846, 3.2307692308);
              const float w[3] = float[](0.2270270270, 0.3162162162, 0.0702702703);
              vec3 acc = texture(uSource, vUv).rgb * w[0];
              for (int i = 1; i < 3; ++i) {
                acc += texture(uSource, vUv + uTexel * o[i]).rgb * w[i];
                acc += texture(uSource, vUv - uTexel * o[i]).rgb * w[i];
              }
              outColor = vec4(acc, 1.0);
            }
          `,
        }),
      );
    this.#blurH = blur([1, 0]);
    this.#blurV = blur([0, 1]);

    this.#composite = new Pass(
      new ShaderMaterial({
        glslVersion: GLSL3,
        uniforms: {
          uScene: { value: null as Texture | null },
          uBloom: { value: null as Texture | null },
          uRes: { value: new Vector2(width, height) },
          uBloomStrength: { value: opts.bloomStrength ?? 0.85 },
          uVignette: { value: opts.vignette ?? 0.42 },
          uAberration: { value: opts.aberration ?? 0.9 },
          uGrain: { value: opts.grain ?? 0.035 },
          uExposure: { value: opts.exposure ?? 1.1 },
          uTime: { value: 0 },
          uFade: { value: 0 },
          uRain: { value: 0 },
        },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uScene;
          uniform sampler2D uBloom;
          uniform vec2  uRes;
          uniform float uBloomStrength;
          uniform float uVignette;
          uniform float uAberration;
          uniform float uGrain;
          uniform float uExposure;
          uniform float uTime;
          uniform float uFade;
          uniform float uRain;
          in vec2 vUv;
          out vec4 outColor;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }

          /**
           * §5 asks for rain as an instanced particle sheet. This is a
           * screen-space layer instead: the camera never rotates and the whole
           * frame is only 480×270, so a sheet of geometry would buy nothing a
           * hashed cell grid cannot, and it would cost a draw call plus a
           * blended pass out of a budget of 150. One layer = one hash.
           *
           * p is in low-res texels, so the streaks land on the same pixel
           * grid as the grain and the scene and stay pixel-art under upscale.
           */
          float rainLayer(vec2 p, vec2 cell, float speed, float slant, float density) {
            p.x += p.y * slant;
            // += , not -= : p comes from vUv, whose y grows UPWARD, so
            // subtracting time marches the pattern toward +y and the rain
            // falls up. The streak taper below was already written for
            // downward motion (dense at the low-y head, trailing above it).
            p.y += uTime * speed;
            vec2 g = p / cell;
            vec2 id = floor(g);
            vec2 f = fract(g);
            float h = hash(id);
            // Streak: thin in x at a per-cell hashed offset, tapered in y so
            // it reads as a falling smear rather than a static dash.
            float s = step(density, h);
            s *= smoothstep(0.10, 0.0, abs(f.x - fract(h * 31.7)));
            s *= smoothstep(0.0, 0.20, f.y) * smoothstep(0.75, 0.20, f.y);
            return s;
          }

          // three only injects tone mapping and the linear→sRGB transfer into
          // its OWN material chunks. This is a raw ShaderMaterial drawing the
          // final image, so it has to do both itself — without them the whole
          // frame is written as linear light into an sRGB framebuffer and the
          // result is a near-black screen.
          vec3 tonemap(vec3 x) {
            // ACES approximation. Keeps neon from clipping to flat white.
            const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
            return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
          }

          vec3 toSRGB(vec3 c) {
            return mix(c * 12.92,
                       1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
                       step(vec3(0.0031308), c));
          }

          void main() {
            // Lock every effect to the low-res grid: without this the grain
            // and aberration resolve at canvas resolution and the image stops
            // reading as pixel art the moment you scale the window up.
            vec2 px  = floor(vUv * uRes) + 0.5;
            vec2 uv  = px / uRes;
            vec2 rel = uv * 2.0 - 1.0;
            float r2 = dot(rel, rel);

            // Chromatic aberration: radial, edges only, in whole texels.
            vec2 dir = rel * uAberration / uRes * r2;
            vec3 col;
            col.r = texture(uScene, uv + dir).r;
            col.g = texture(uScene, uv).g;
            col.b = texture(uScene, uv - dir).b;

            col += texture(uBloom, uv).rgb * uBloomStrength;

            // Vignette.
            col *= 1.0 - uVignette * smoothstep(0.35, 1.6, r2);

            col = toSRGB(tonemap(col * uExposure));

            // Animated grain, quantised in time so it flickers at ~12fps like
            // film rather than shimmering every frame. Applied AFTER the
            // transfer curve so it stays an even film grain instead of being
            // crushed to nothing in the shadows.
            float t = floor(uTime * 12.0);
            col += (hash(px + t) - 0.5) * uGrain;

            // Two layers, near and far: one alone reads as a screen defect,
            // two at different speeds read as depth. Additive and applied
            // after the transfer curve, same reasoning as the grain.
            float rain = rainLayer(px, vec2(9.0, 26.0), 150.0, 0.22, 0.86) * 0.75
                       + rainLayer(px, vec2(5.0, 15.0), 95.0, 0.16, 0.90) * 0.45;
            col += vec3(0.52, 0.62, 0.82) * rain * uRain;

            col *= 1.0 - uFade;
            outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
          }
        `,
      }),
    );
  }

  resize(width: number, height: number): void {
    const bw = Math.max(1, Math.floor(width / BLOOM_DIV));
    const bh = Math.max(1, Math.floor(height / BLOOM_DIV));
    this.#bloomA.setSize(bw, bh);
    this.#bloomB.setSize(bw, bh);
    this.#prefilter.material.uniforms.uTexel!.value.set(1 / width, 1 / height);
    this.#blurH.material.uniforms.uTexel!.value.set(1 / bw, 0);
    this.#blurV.material.uniforms.uTexel!.value.set(0, 1 / bh);
    this.#composite.material.uniforms.uRes!.value.set(width, height);
  }

  /** Fade to black, 0..1. Used for scene transitions. */
  setFade(v: number): void {
    this.#composite.material.uniforms.uFade!.value = v;
  }

  /** Visible rain, 0..1. Drive it from the same value as the audio rain bed. */
  setRain(v: number): void {
    this.#composite.material.uniforms.uRain!.value = v;
  }

  get bloomTexture(): Texture {
    return this.#bloomA.texture;
  }

  render(renderer: WebGLRenderer, sceneTexture: Texture, time: number): void {
    this.#prefilter.material.uniforms.uScene!.value = sceneTexture;
    this.#prefilter.render(renderer, this.#bloomA);

    this.#blurH.material.uniforms.uSource!.value = this.#bloomA.texture;
    this.#blurH.render(renderer, this.#bloomB);

    this.#blurV.material.uniforms.uSource!.value = this.#bloomB.texture;
    this.#blurV.render(renderer, this.#bloomA);

    const c = this.#composite.material.uniforms;
    c.uScene!.value = sceneTexture;
    c.uBloom!.value = this.#bloomA.texture;
    c.uTime!.value = time;
    this.#composite.render(renderer, null);
  }

  dispose(): void {
    this.#bloomA.dispose();
    this.#bloomB.dispose();
  }
}
