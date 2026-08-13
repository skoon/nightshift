/**
 * Every world material writes the same two things:
 *   rgb = lit, fogged, posterised colour
 *   a   = selective-bloom mask (§5). Not opacity — the scene target is opaque
 *         and sprites cut out with alpha-test, so alpha is free to carry the
 *         neon mask into PostFX. This is what buys selective bloom without a
 *         second scene pass or MRT.
 */

import { DoubleSide, GLSL3, ShaderMaterial, Texture, Vector2 } from 'three';
import { PIXELS_PER_METRE } from './Camera';
import type { SharedUniforms } from './Lighting';
import { FACADE_TILE } from './art/generate';
import { WORLD_FRAG_PRELUDE } from './shaders/common.glsl';

/** World metres spanned by one ground tile texture (§7 M2's 96 px tile at
 *  16 px/m = 6 m). Matches main.ts's GROUND_TILE_M without needing to import
 *  it — see createGroundMaterial for why this has to be computed here. */
const GROUND_TILE_WORLD_M = (FACADE_TILE * 2) / PIXELS_PER_METRE;

/**
 * Flat-shaded, nearest-filtered, snapped-UV building box (§5).
 *
 * The bloom mask comes from a SECOND texture, the same emissive atlas the
 * sprites read, rather than from the albedo's alpha channel. It used to be
 * baked into albedo alpha, and that is what made every building render as a
 * black slab: a 2D canvas stores its pixels premultiplied, so writing alpha=0
 * to a non-emissive pixel permanently destroys its RGB. Every facade and roof
 * pixel that was not a lit window came out of the atlas as literal (0,0,0) —
 * no amount of ambient or key light can recover colour from a zero albedo,
 * which is why the last two "make it brighter" passes did nothing for walls.
 */
export function createBuildingMaterial(
  shared: SharedUniforms,
  map: Texture,
  emissiveMap: Texture,
): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { ...shared, uMap: { value: map }, uEmissiveMap: { value: emissiveMap } },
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
      uniform sampler2D uEmissiveMap;
      in vec3 vWorld;
      in vec3 vNormal;
      in vec2 vUv;
      out vec4 outColor;

      void main() {
        vec3 albedo = texture(uMap, vUv).rgb;
        float emissive = texture(uEmissiveMap, vUv).r;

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

/** Street-grid geometry, so the ground shader can paint carriageway, kerb and
 *  block interior without any extra geometry or draw calls. Metres. Interior
 *  floors pass null — they are one small room, not a piece of the district. */
export interface GroundGrid {
  readonly pitch: number;
  readonly block: number;
}

/**
 * Wet street. Reflection is a cheap vertical mirror of the emissive mask
 * rather than a planar reflection pass — at 480×270 nobody can tell, and it
 * is the single strongest "rain-slick cyberpunk" cue available for ~10 ALU.
 *
 * It also paints the street grid itself. One tiling asphalt texture over the
 * whole district gave the player no way to tell carriageway from block
 * interior — the ground read as one uniform noise field, so "where can I
 * walk" was unanswerable. The grid is already a pure function of world
 * position (DistrictGen lays blocks out on a fixed pitch), so a kerb line and
 * a value break belong here as four lines of shader, not as a second mesh.
 */
export function createGroundMaterial(
  shared: SharedUniforms,
  map: Texture,
  reflection: Texture,
  grid: GroundGrid | null,
  /** World metres one tile of `map` spans. Defaults to the procedural 96 px
   *  tile; a tileset whose ground cell is a different pixel size passes its
   *  own, so the tiling frequency follows the art instead of resampling it. */
  tileWorldM: number = GROUND_TILE_WORLD_M,
): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: {
      ...shared,
      uMap: { value: map },
      uReflection: { value: reflection },
      uWetness: { value: 0.65 },
      uTileWorldM: { value: tileWorldM },
      uStreets: { value: grid ? 1 : 0 },
      uPitch: { value: grid?.pitch ?? 1 },
      uBlockHalf: { value: (grid?.block ?? 0) / 2 },
    },
    vertexShader: /* glsl */ `
      uniform float uTileWorldM;
      out vec3 vWorld;
      out vec2 vUv;
      out vec4 vClip;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        // UV from WORLD POSITION, not the geometry's own [0,1] UV attribute.
        // A plain ShaderMaterial never applies Texture.repeat for us (that
        // machinery lives in three's built-in map_pars_vertex chunk, which
        // this shader doesn't include), so vUv = uv used to sample the
        // whole plane through [0,1] exactly once — the 96px tile stretched
        // across the entire street instead of repeating, which read as giant
        // flat colour diamonds. Deriving UV from world space instead of a
        // baked repeat factor fixes that AND makes tiling correct regardless
        // of a given plane's size, which matters here: main.ts reuses this
        // one material for the large street plane and every small interior
        // floor patch, and a single repeat factor sized for the street was
        // sampling a near-uniform sliver of the tile on the small patches.
        vUv = world.xz / uTileWorldM;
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
      uniform float uStreets;
      uniform float uPitch;
      uniform float uBlockHalf;
      in vec3 vWorld;
      in vec2 vUv;
      in vec4 vClip;
      out vec4 outColor;

      float ghash(vec2 p) {
        return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453123);
      }
      // Value noise. Puddles come from this rather than from the tile texture:
      // the texture repeats every 6 m, so anything painted into it at puddle
      // scale stamps a visible grid across the street.
      float gnoise(vec2 p) {
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(ghash(p), ghash(p + vec2(1.0, 0.0)), f.x),
                   mix(ghash(p + vec2(0.0, 1.0)), ghash(p + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec3 albedo = texture(uMap, vUv).rgb;
        vec3 n      = vec3(0.0, 1.0, 0.0);

        // Distance from the nearest block CENTRE on each axis. Inside the
        // block on both axes = block interior; outside on either = street.
        vec2 g = abs(mod(vWorld.xz + uPitch * 0.5, uPitch) - uPitch * 0.5);
        float street = max(smoothstep(uBlockHalf - 0.25, uBlockHalf + 0.25, g.x),
                           smoothstep(uBlockHalf - 0.25, uBlockHalf + 0.25, g.y));
        street = mix(1.0, street, uStreets);
        // Kerb: a bright edge exactly on the block boundary. This single line
        // is what makes the carriageway read as a shape rather than as a
        // brightness difference the posterise step can quantise away.
        vec2 kb = abs(g - vec2(uBlockHalf));
        float kerb = max(smoothstep(0.35, 0.12, kb.x), smoothstep(0.35, 0.12, kb.y)) * uStreets;
        // Dashed centre line down each carriageway.
        vec2 cl = abs(g - vec2(uPitch * 0.5));
        float lane = max(smoothstep(0.16, 0.04, cl.x) * step(0.55, fract(vWorld.z * 0.25)),
                         smoothstep(0.16, 0.04, cl.y) * step(0.55, fract(vWorld.x * 0.25)))
                   * street * uStreets;

        // Block interiors are unlit back-lot: same asphalt, one stop down.
        // Not darker than this — NavGrid only blocks building footprints, so
        // the player really can walk in here, and a near-black interior reads
        // as a hole in the world rather than as ground they are allowed on.
        albedo *= mix(0.62, 1.0, street);
        albedo  = mix(albedo, albedo * 2.2, kerb);
        albedo  = mix(albedo, vec3(0.42, 0.40, 0.31), lane);

        vec3 lit = albedo * ns_light(vWorld, n, 0.0);

        // Screen-space smear of what is above this pixel, wobbled by time so
        // the puddles breathe.
        vec2 screen = vClip.xy / vClip.w * 0.5 + 0.5;
        float wob   = sin(vWorld.x * 3.1 + uTime * 0.8) * 0.004
                    + sin(vWorld.z * 2.7 - uTime * 0.6) * 0.004;
        vec2 rUv    = vec2(screen.x + wob, screen.y + 0.10);
        vec3 refl   = texture(uReflection, clamp(rUv, 0.0, 1.0)).rgb;

        // Tight threshold: this only wants to catch actual puddle cores, not
        // the general "slightly damp" halo. Standing water collects on the
        // carriageway, so it is masked by the street mask — which usefully makes
        // the reflective areas trace the walkable route.
        float puddle = smoothstep(0.58, 0.86, gnoise(vWorld.xz * 0.55)) * uWetness * street;
        // Neon smear where there happens to be a sign overhead, PLUS a faint
        // sky-glow glint everywhere else — a puddle with no sign above it is
        // still wet and still catches the skyline, it just does not bloom.
        lit += refl * puddle * 1.1 + uAmbientSky * puddle * 0.12;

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
