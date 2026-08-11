/**
 * Every world material writes the same two things:
 *   rgb = lit, fogged, posterised colour
 *   a   = selective-bloom mask (§5). Not opacity — the scene target is opaque
 *         and sprites cut out with alpha-test, so alpha is free to carry the
 *         neon mask into PostFX. This is what buys selective bloom without a
 *         second scene pass or MRT.
 */

import { DoubleSide, GLSL3, ShaderMaterial, Texture, Vector2 } from 'three';
import type { SharedUniforms } from './Lighting';
import { WORLD_FRAG_PRELUDE } from './shaders/common.glsl';

/** Flat-shaded, nearest-filtered, snapped-UV building box (§5). */
export function createBuildingMaterial(shared: SharedUniforms, map: Texture): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { ...shared, uMap: { value: map } },
    vertexShader: /* glsl */ `
      out vec3 vWorld;
      out vec3 vNormal;
      out vec2 vUv;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld  = world.xyz;
        // Flat normals: the geometry ships face normals, no smoothing.
        vNormal = normalize(mat3(modelMatrix) * normal);
        vUv     = uv;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      ${WORLD_FRAG_PRELUDE}
      uniform sampler2D uMap;
      in vec3 vWorld;
      in vec3 vNormal;
      in vec2 vUv;
      out vec4 outColor;

      void main() {
        vec4 texel = texture(uMap, vUv);
        vec3 albedo = texel.rgb;
        float emissive = texel.a;

        vec3 lit = albedo * ns_light(vWorld, normalize(vNormal), 0.0);
        // Emissive windows ignore lighting entirely and self-illuminate.
        lit = mix(lit, albedo * 1.1, emissive);
        lit = ns_fog(lit, vWorld);
        // Fog washes distant neon out of the bloom pass too, or the skyline
        // turns into an undifferentiated white smear.
        float fogged = 1.0 - clamp(ns_fogDist(vWorld) * uFogDensity * 0.6, 0.0, 1.0);
        outColor = vec4(ns_posterize(lit), emissive * fogged);
      }
    `,
  });
}

/**
 * Wet street. Reflection is a cheap vertical mirror of the emissive mask
 * rather than a planar reflection pass — at 480×270 nobody can tell, and it
 * is the single strongest "rain-slick cyberpunk" cue available for ~10 ALU.
 */
export function createGroundMaterial(
  shared: SharedUniforms,
  map: Texture,
  reflection: Texture,
): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: {
      ...shared,
      uMap: { value: map },
      uReflection: { value: reflection },
      uWetness: { value: 0.65 },
      uReflTexel: { value: new Vector2(1 / 480, 1 / 270) },
    },
    vertexShader: /* glsl */ `
      out vec3 vWorld;
      out vec2 vUv;
      out vec4 vClip;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vUv    = uv;
        vClip  = projectionMatrix * viewMatrix * world;
        gl_Position = vClip;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      ${WORLD_FRAG_PRELUDE}
      uniform sampler2D uMap;
      uniform sampler2D uReflection;
      uniform float uWetness;
      in vec3 vWorld;
      in vec2 vUv;
      in vec4 vClip;
      out vec4 outColor;

      void main() {
        vec4 texel  = texture(uMap, vUv);
        vec3 albedo = texel.rgb;
        vec3 n      = vec3(0.0, 1.0, 0.0);
        vec3 lit    = albedo * ns_light(vWorld, n, 0.0);

        // Screen-space smear of what is above this pixel, wobbled by time so
        // the puddles breathe.
        vec2 screen = vClip.xy / vClip.w * 0.5 + 0.5;
        float wob   = sin(vWorld.x * 3.1 + uTime * 0.8) * 0.004
                    + sin(vWorld.z * 2.7 - uTime * 0.6) * 0.004;
        vec2 rUv    = vec2(screen.x + wob, screen.y + 0.10);
        vec3 refl   = texture(uReflection, clamp(rUv, 0.0, 1.0)).rgb;

        // Tight threshold: this only wants to catch actual puddle cores, not
        // the general "slightly damp" halo — a low threshold here paints
        // broad, uniformly-tinted panels that repeat every tile and read as
        // a checkerboard floor instead of scattered wet asphalt.
        float puddle = smoothstep(0.55, 0.95, texel.a) * uWetness;
        // Neon smear where there happens to be a sign overhead, PLUS a faint
        // sky-glow glint everywhere else — a puddle with no sign above it is
        // still wet and still catches the skyline, it just does not bloom.
        lit += refl * puddle * 1.1 + uAmbientSky * puddle * 0.05;

        lit = ns_fog(lit, vWorld);
        outColor = vec4(ns_posterize(lit), 0.0);
      }
    `,
  });
}

/**
 * Instanced billboard sprites (§5). Y-rotation only, alpha-test cutout so they
 * write depth and sort for free against building geometry.
 */
export function createSpriteMaterial(
  shared: SharedUniforms,
  atlas: Texture,
  emissiveAtlas: Texture,
): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    side: DoubleSide,
    uniforms: {
      ...shared,
      uAtlas: { value: atlas },
      uEmissiveAtlas: { value: emissiveAtlas },
      uCamRight: { value: new Vector2(1, 0) },
    },
    vertexShader: /* glsl */ `
      // Per-instance: xy = atlas offset, zw = atlas scale
      in vec4 aUvRect;
      // x = world width, y = world height, z = emissive gain, w = tint index
      in vec4 aParams;
      in vec3 aOffset;
      in vec4 aTint;

      uniform vec2 uCamRight;

      out vec2 vUv;
      out vec3 vWorld;
      out float vEmissive;
      out vec4 vTint;

      void main() {
        // position is a unit quad: x in [-0.5,0.5], y in [0,1] (feet at origin)
        vec3 right = vec3(uCamRight.x, 0.0, uCamRight.y);
        vec3 up    = vec3(0.0, 1.0, 0.0);
        vec3 world = aOffset
                   + right * (position.x * aParams.x)
                   + up    * (position.y * aParams.y);

        vWorld    = world;
        vUv       = aUvRect.xy + uv * aUvRect.zw;
        vEmissive = aParams.z;
        vTint     = aTint;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      ${WORLD_FRAG_PRELUDE}
      uniform sampler2D uAtlas;
      uniform sampler2D uEmissiveAtlas;
      in vec2 vUv;
      in vec3 vWorld;
      in float vEmissive;
      in vec4 vTint;
      out vec4 outColor;

      void main() {
        vec4 texel = texture(uAtlas, vUv);
        // Cutout, not blend (§5). Everything stays opaque and depth-sorted.
        if (texel.a < 0.5) discard;

        vec3 albedo = texel.rgb * vTint.rgb;
        // wrap = 1.0: billboards have no meaningful normal, so light them flat
        // and let the sprite art carry the form.
        vec3 lit = albedo * ns_light(vWorld, vec3(0.0, 1.0, 0.0), 1.0);

        float mask = texture(uEmissiveAtlas, vUv).r * vEmissive;
        lit = mix(lit, albedo * 1.25, mask);
        lit = ns_fog(lit, vWorld);

        float fogged = 1.0 - clamp(ns_fogDist(vWorld) * uFogDensity * 0.6, 0.0, 1.0);
        outColor = vec4(ns_posterize(lit), mask * fogged);
      }
    `,
  });
}
