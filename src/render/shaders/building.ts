// Facade shader for instanced boxes. Walls tile one bay (2 m × 3 m = 32×48 texels) of the chosen
// facade style; the bottom 3 m uses the style's street-level row. Windows are marked in the emissive
// sheet; each window lights by hash(floor, bay, seed) < lit. Flat per-face normals, nearest texels.
import { CUTAWAY, LIGHTING } from './common';

export const FACADE = {
  sheetW: 256,
  sheetH: 128,
  tileW: 32,
  tileH: 48,
  styles: 8,
  roofY: 96,
  roofSize: 32,
  roofs: 4,
  texelsPerM: 16,
} as const;

export const buildingVertex = /* glsl */ `
in vec3 position;
in vec3 normal;
in mat4 instanceMatrix;
in vec4 iStyle;
in float iMode;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vSize;
flat out vec3 vNormal;
flat out vec4 vStyle;
flat out float vMode;

void main() {
  vec4 world = instanceMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vLocal = position;
  vSize = vec3(instanceMatrix[0].x, instanceMatrix[1].y, instanceMatrix[2].z);
  vNormal = normal;
  vStyle = iStyle;
  vMode = iMode;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const buildingFragment = /* glsl */ `
uniform sampler2D uFacade;
uniform sampler2D uFacadeEmissive;
uniform float uTime;
uniform float uWet;
in vec3 vWorld;
in vec3 vLocal;
in vec3 vSize;
flat in vec3 vNormal;
flat in vec4 vStyle;
flat in float vMode;
${LIGHTING}
${CUTAWAY}

const vec2 SHEET = vec2(${FACADE.sheetW}.0, ${FACADE.sheetH}.0);
const vec2 TILE = vec2(${FACADE.tileW}.0, ${FACADE.tileH}.0);
const float TPM = ${FACADE.texelsPerM}.0;

float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec4 fetch(sampler2D s, vec2 texel) {
  return texture(s, (floor(texel) + 0.5) / SHEET);
}

void main() {
  bool interior = vMode > 0.5;
  if (interior) {
    if (gl_FrontFacing || vNormal.y > 0.5) discard;
  } else {
    cutaway();
  }
  vec3 n = interior ? -vNormal : vNormal;
  vec3 base;
  vec3 emissive = vec3(0.0);

  if (vNormal.y > 0.5) {
    // Roof: tile the roof texture in world XZ, parapet ring at the edges.
    vec2 t = floor(vWorld.xz * TPM);
    float roofIdx = vStyle.y;
    vec2 local = mod(t, ${FACADE.roofSize}.0);
    base = fetch(uFacade, vec2(roofIdx * ${FACADE.roofSize}.0, ${FACADE.roofY}.0) + local).rgb;
    vec2 edge = (0.5 - abs(vLocal.xz)) * vSize.xz * TPM;
    float e = min(edge.x, edge.y);
    if (e < 3.0) base = mix(base, vec3(0.42, 0.42, 0.47), e < 1.0 ? 0.65 : 0.25);
  } else {
    // Wall: horizontal face coordinate runs left-to-right as seen from the camera.
    bool xFace = abs(vNormal.x) > 0.5;
    float along = xFace ? -vLocal.z * sign(vNormal.x) : vLocal.x * sign(vNormal.z);
    float width = xFace ? vSize.z : vSize.x;
    float sM = (along + 0.5) * width;
    float yM = vWorld.y;
    float yLocalM = vLocal.y * vSize.y;
    vec2 texel = floor(vec2(sM, yM) * TPM);
    float style = vStyle.x;
    bool street = yM < 3.0;
    float rowY = street ? TILE.y : 0.0;
    vec2 inTile = vec2(mod(texel.x, TILE.x), TILE.y - 1.0 - mod(texel.y, TILE.y));
    vec2 sheetTexel = vec2(style * TILE.x, rowY) + inTile;
    vec4 c = fetch(uFacade, sheetTexel);
    vec4 em = fetch(uFacadeEmissive, sheetTexel);
    base = c.rgb;

    float bay = floor(texel.x / TILE.x);
    float floorIdx = floor(texel.y / TILE.y);
    float faceId = xFace ? 1.0 : 2.0;
    float h = hash3(vec3(bay, floorIdx, vStyle.z + faceId * 17.0));
    if (em.a > 0.5 && em.r + em.g + em.b > 0.1) {
      // window (or shop sign pixel) region
      bool isWindow = em.r > 0.5 && em.g > 0.5 && em.b > 0.5;
      float lit = vStyle.w;
      if (isWindow) {
        if (interior) {
          base = mix(base, vec3(0.05, 0.06, 0.1), 0.6);
        } else if (h < lit) {
          float hue = hash3(vec3(bay * 3.1, floorIdx * 7.7, vStyle.z));
          vec3 warm = vec3(1.0, 0.72, 0.38);
          vec3 cool = vec3(0.45, 0.85, 1.0);
          vec3 pink = vec3(1.0, 0.35, 0.65);
          vec3 tint = hue < 0.6 ? warm : (hue < 0.88 ? cool : pink);
          float flick = hash3(vec3(bay, floorIdx, 9.0)) < 0.03 ? step(0.35, fract(sin(uTime * 3.0 + bay) * 43758.5)) : 1.0;
          float blinds = 0.65 + 0.35 * dot(c.rgb, vec3(0.6));
          emissive = tint * blinds * flick * 0.9;
          base = tint * 0.35;
        } else {
          base = mix(base, vec3(0.03, 0.04, 0.07), 0.5);
        }
      } else if (!interior) {
        // pre-colored street-level signage: lit by default
        emissive = em.rgb * 1.2;
      }
    }

    // Edge highlights: one texel at the top edge and the left corner of each face.
    float topEdge = (vSize.y - yLocalM) * TPM;
    if (!interior && topEdge < 1.0) base = mix(base, vec3(0.62, 0.62, 0.7), 0.55);
    if (!interior && sM * TPM < 1.0) base *= 1.25;
    // Grime toward the street.
    base *= mix(0.72, 1.0, clamp(yM / 3.5, 0.0, 1.0));
    // Rain streaks when wet.
    float streak = step(0.92, hash3(vec3(texel.x, floor(texel.y / 6.0 - uTime * 2.0), 3.0)));
    base *= 1.0 - uWet * 0.12 * streak;
  }

  vec3 light = ambientAt(n) + pointLights(vWorld + n * 0.05, n, 0.0);
  vec3 color = base * light + emissive;
  oColor = vec4(color, 1.0);
  oEmissive = vec4(emissive, 1.0);
}
`;
