// Post-processing at 480×270 (brief §5): bloom blur passes, a composite (bloom → height fog →
// vignette + edge aberration → grain → grade/tonemap), then the nearest-filtered upscale blit.
import { FOG_GLSL } from '../fog';

export const fullscreenVertex = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const blurFragment = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform vec2 uDir;
in vec2 vUv;
out vec4 oColor;
void main() {
  // 9-tap gaussian using linear-sampled offsets folded into 5 fetches.
  vec3 c = texture(uSrc, vUv).rgb * 0.227027;
  c += texture(uSrc, vUv + uDir * uTexel * 1.384615).rgb * 0.316216;
  c += texture(uSrc, vUv - uDir * uTexel * 1.384615).rgb * 0.316216;
  c += texture(uSrc, vUv + uDir * uTexel * 3.230769).rgb * 0.070270;
  c += texture(uSrc, vUv - uDir * uTexel * 3.230769).rgb * 0.070270;
  oColor = vec4(c, 1.0);
}
`;

export const compositeFragment = /* glsl */ `
uniform sampler2D uColor;
uniform sampler2D uBloom;
uniform sampler2D uBloomWide;
uniform sampler2D uDepth;
uniform mat4 uInvViewProj;
uniform vec3 uCamBack;
uniform float uFocusDepth;
uniform vec2 uRes;
uniform float uTime;
uniform float uBloomStrength;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogHeight;
uniform float uFogFalloff;
uniform float uVignette;
uniform float uAberration;
uniform float uGrain;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform float uSaturation;
uniform float uExposure;
uniform float uFade;
in vec2 vUv;
out vec4 oColor;
${FOG_GLSL}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

vec3 worldAt(vec2 uv, float depth) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 w = uInvViewProj * ndc;
  return w.xyz / w.w;
}

void main() {
  vec2 px = 1.0 / uRes;
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  // Edge chromatic aberration: offsets grow toward the corners only.
  vec2 ab = c * r2 * uAberration * 4.0 * px * uRes.x / 480.0;
  vec3 col;
  col.r = texture(uColor, vUv + ab).r;
  col.g = texture(uColor, vUv).g;
  col.b = texture(uColor, vUv - ab).b;

  // 1. selective bloom (emissive only)
  vec3 bloom = texture(uBloom, vUv).rgb + texture(uBloomWide, vUv).rgb * 0.6;
  col += bloom * uBloomStrength;

  // 2. exponential height fog from the depth buffer
  float depth = texture(uDepth, vUv).r;
  if (depth < 1.0) {
    vec3 wp = worldAt(vUv, depth);
    float dist = dot(-uCamBack, wp) - uFocusDepth + 14.0;
    float f = heightFogAmount(dist, wp.y, uFogDensity, uFogHeight, uFogFalloff);
    col = mix(col, uFogColor, f);
  }

  // 3. vignette
  col *= 1.0 - uVignette * smoothstep(0.12, 0.62, r2 * 1.6);

  // grade: exposure, tonemap, lift/gamma/gain, saturation
  col *= uExposure;
  col = col / (1.0 + col * 0.18);
  col = uGain * (col + uLift * (1.0 - col));
  col = pow(max(col, 0.0), 1.0 / uGamma);
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, uSaturation);

  // 4. animated film grain, per low-res pixel
  vec2 cell = floor(vUv * uRes);
  float g = hash(cell + fract(uTime * 7.31) * 97.0) - 0.5;
  col += g * uGrain;

  col *= uFade;
  oColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export const blitFragment = /* glsl */ `
uniform sampler2D uSrc;
in vec2 vUv;
out vec4 oColor;
void main() {
  oColor = texture(uSrc, vUv);
}
`;
