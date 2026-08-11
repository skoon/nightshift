/**
 * GLSL fragments shared by every world material.
 *
 * Two things live here because every surface in the game needs them and
 * three's built-ins do neither:
 *  - exponential HEIGHT fog. §5 calls this out as selling depth more than
 *    anything else. three's fog is distance-only, so we roll it per-material
 *    rather than reconstructing world position from a depth texture in post.
 *    That costs one extra varying and saves a whole render target.
 *  - the ≤8 dynamic point lights (§2). Forward loop, hard-capped.
 *
 * Emissive is NOT a light. It is written to the alpha channel of the scene
 * target as a bloom mask (§5, "neon is emissive texture + bloom, not lights").
 */

export const MAX_LIGHTS = 8;

export const LIGHT_UNIFORMS = /* glsl */ `
  uniform int  uLightCount;
  uniform vec4 uLightPos[${MAX_LIGHTS}];   // xyz = world pos, w = range
  uniform vec3 uLightColor[${MAX_LIGHTS}]; // rgb premultiplied by intensity
`;

export const FOG_UNIFORMS = /* glsl */ `
  uniform vec3  uFogColor;
  uniform float uFogDensity;
  uniform float uFogHeightFalloff;
  uniform float uFogStart;
  uniform vec3  uCamPos;
`;

export const GRADE_UNIFORMS = /* glsl */ `
  uniform float uTime;
  uniform vec3  uAmbientSky;    // light from above
  uniform vec3  uAmbientGround; // bounce from below
  uniform vec3  uSunDir;
  uniform vec3  uSunColor;
`;

/** Hemispheric ambient + one directional key + the dynamic point pool. */
export const LIGHTING_FN = /* glsl */ `
vec3 ns_ambient(vec3 n) {
  return mix(uAmbientGround, uAmbientSky, n.y * 0.5 + 0.5);
}

vec3 ns_points(vec3 worldPos, vec3 n, float wrap) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; ++i) {
    if (i >= uLightCount) break;
    vec3  d    = uLightPos[i].xyz - worldPos;
    float dist = length(d);
    float att  = clamp(1.0 - dist / max(uLightPos[i].w, 0.0001), 0.0, 1.0);
    att *= att;
    // wrap = 1.0 gives flat billboard response, 0.0 gives hard lambert.
    float ndl = mix(max(dot(n, d / max(dist, 0.0001)), 0.0), 1.0, wrap);
    acc += uLightColor[i] * att * ndl;
  }
  return acc;
}

vec3 ns_light(vec3 worldPos, vec3 n, float wrap) {
  float ndl = mix(max(dot(n, uSunDir), 0.0), 1.0, wrap * 0.5);
  // A district nobody can afford to leave still has sodium skyglow bouncing
  // off every surface. Without this floor, a dark ramp colour in deep
  // ambient-occlusion multiplies down to zero and reads as a hole in the
  // scene rather than as unlit material.
  vec3 nightGlow = vec3(0.05, 0.06, 0.09);
  return nightGlow + ns_ambient(n) + uSunColor * ndl + ns_points(worldPos, n, wrap);
}
`;

/**
 * Distance measured from the FOCAL PLANE, not the camera. The orthographic
 * camera sits ~60 m back on its boom, so raw length(worldPos - uCamPos) is
 * ~60 for everything on screen and fogs the entire image to a flat grey.
 * Subtracting uFogStart puts zero fog at whatever the camera is looking at and
 * lets depth actually read.
 */
export const FOG_FN = /* glsl */ `
float ns_fogDist(vec3 worldPos) {
  return max(length(worldPos - uCamPos) - uFogStart, 0.0);
}

vec3 ns_fog(vec3 color, vec3 worldPos) {
  float density = uFogDensity * exp(-uFogHeightFalloff * max(worldPos.y, 0.0));
  float amount  = 1.0 - exp(-ns_fogDist(worldPos) * density);
  return mix(color, uFogColor, clamp(amount, 0.0, 1.0));
}
`;

/**
 * Quantise to a fixed palette depth. HD-2D reads as pixel art partly because
 * the colour count is low; without this the 3D geometry gives itself away with
 * smooth gradients the sprites never have.
 */
export const POSTERIZE_FN = /* glsl */ `
uniform float uPosterize; // steps per channel, 0 disables
vec3 ns_posterize(vec3 c) {
  if (uPosterize < 2.0) return c;
  return floor(c * uPosterize + 0.5) / uPosterize;
}
`;

export const WORLD_FRAG_PRELUDE = [
  FOG_UNIFORMS,
  LIGHT_UNIFORMS,
  GRADE_UNIFORMS,
  POSTERIZE_FN,
  LIGHTING_FN,
  FOG_FN,
].join('\n');
