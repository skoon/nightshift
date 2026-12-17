// Instanced sprite shader. Modes (params.x): yaw angle = fixed wall-mounted quad; -10 = Y-axis
// billboard facing the camera (height stretched 1/cos(pitch) so a texel is one pixel); -20 = decal
// lying on the ground. Alpha-tested cutout with depth write (brief §5), snapped to the pixel grid.
import { CUTAWAY, LIGHTING } from './common';

export const spriteVertex = /* glsl */ `
in vec3 position;
in vec2 uv;
in mat4 instanceMatrix;
in vec4 iUV;
in vec4 iParams;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform float uCamYaw;
uniform float uBillboardStretch;
uniform vec2 uRes;
out vec2 vUv;
out vec3 vWorld;
out vec3 vNormal;
out float vEmissive;
out float vLit;
uniform float uTime;

float signHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

// Glow multiplier for a sign: steady 1; flicker drops out briefly on its own beat; broken is mostly dark.
float signGlow(float state, vec3 at) {
  if (state < 0.5) return 1.0;
  float h = signHash(at);
  float beat = floor(uTime * mix(5.0, 9.0, h) + h * 50.0);
  float r = signHash(vec3(beat, h, state));
  if (state < 1.5) return r < 0.12 ? 0.15 : 1.0;
  return r < 0.18 ? 0.8 : 0.04;
}

void main() {
  vec3 origin = instanceMatrix[3].xyz;
  float sx = instanceMatrix[0].x;
  float sy = instanceMatrix[1].y;
  float mode = iParams.x;
  float flip = mod(iParams.z, 2.0) > 0.5 ? -1.0 : 1.0;
  vec3 world;
  vec3 normal;
  if (mode < -15.0) {
    vec3 r = vec3(cos(uCamYaw), 0.0, -sin(uCamYaw));
    vec3 f = vec3(-sin(uCamYaw), 0.0, -cos(uCamYaw));
    world = origin + r * position.x * sx + f * (position.y - 0.5) * sy;
    normal = vec3(0.0, 1.0, 0.0);
  } else {
    bool bb = mode < -5.0;
    float yaw = bb ? uCamYaw : mode;
    vec3 r = vec3(cos(yaw), 0.0, -sin(yaw));
    float stretch = bb ? uBillboardStretch : 1.0;
    world = origin + r * position.x * sx + vec3(0.0, position.y * sy * stretch, 0.0);
    normal = normalize(vec3(sin(yaw), bb ? 0.35 : 0.0, cos(yaw)));
  }
  vec4 clip = projectionMatrix * viewMatrix * vec4(world, 1.0);
  vec4 oc = projectionMatrix * viewMatrix * vec4(origin, 1.0);
  vec2 half_ = uRes * 0.5;
  vec2 pix = oc.xy / oc.w * half_;
  clip.xy += (floor(pix + 0.5) - pix) / half_ * clip.w;
  gl_Position = clip;

  float u = flip > 0.0 ? uv.x : 1.0 - uv.x;
  vUv = vec2(mix(iUV.x, iUV.z, u), mix(iUV.w, iUV.y, uv.y));
  vWorld = world;
  vNormal = normal;
  float glow = signGlow(floor(iParams.z / 2.0), origin);
  vEmissive = iParams.y * glow;
  // A sign that is off shows its dark tube glass under the street light instead of fullbright paint.
  vLit = mix(1.0, iParams.w, glow);
}
`;

export const spriteFragment = /* glsl */ `
uniform sampler2D uAtlas;
uniform sampler2D uAtlasEmissive;
in vec2 vUv;
in vec3 vWorld;
in vec3 vNormal;
in float vEmissive;
in float vLit;
${LIGHTING}
${CUTAWAY}

void main() {
  vec4 c = texture(uAtlas, vUv);
  if (c.a < 0.5) discard;
  vec3 e = texture(uAtlasEmissive, vUv).rgb * vEmissive;
  vec3 light = ambientAt(vNormal) + pointLights(vWorld + vec3(0.0, 0.0, 0.0), vNormal, 0.6);
  vec3 lit = mix(c.rgb, c.rgb * light, vLit);
  oColor = vec4(lit + e, 1.0);
  oEmissive = vec4(e, 1.0);
}
`;
