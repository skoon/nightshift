// Ground: one plane. Each 0.5 m cell looks up its byte in an R8 tile map (low 4 bits type, bit 4
// puddle, bits 5–6 variant) and fetches the matching 2 m tile texel-exactly from the ground sheet.
import { CUTAWAY, LIGHTING } from './common';

export const groundVertex = /* glsl */ `
in vec3 position;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
out vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const groundFragment = /* glsl */ `
uniform sampler2D uTiles;
uniform sampler2D uSheet;
uniform vec2 uTileOrigin;
uniform float uCell;
uniform int uTilesN;
uniform int uOutsideType;
uniform vec3 uViewDir;
uniform float uTileTexels;
uniform float uMetersPerTile;
uniform float uTime;
uniform float uWet;
uniform float uRain;
in vec3 vWorld;
${LIGHTING}
${CUTAWAY}

float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Raindrop rings: one drop per 0.6 m cell, each on its own phase. Returns ring brightness 0..1.
float ripples(vec2 xz) {
  vec2 cellId = floor(xz / 0.6);
  vec2 local = fract(xz / 0.6) - 0.5;
  float sum = 0.0;
  for (int k = 0; k < 2; k++) {
    float seed = hash2(cellId + float(k) * 17.0);
    vec2 center = vec2(hash2(cellId + 3.1 + float(k)), hash2(cellId + 7.7 + float(k))) - 0.5;
    float t = fract(uTime * (0.7 + seed * 0.6) + seed * 13.0);
    float r = length(local - center * 0.6) / 0.42;
    sum += (1.0 - smoothstep(0.0, 0.09, abs(r - t))) * (1.0 - t);
  }
  return sum;
}

void main() {
  vec2 local = vWorld.xz - uTileOrigin;
  ivec2 cell = ivec2(floor(local / uCell));
  int b = uOutsideType;
  if (cell.x >= 0 && cell.y >= 0 && cell.x < uTilesN && cell.y < uTilesN) {
    b = int(texelFetch(uTiles, cell, 0).r * 255.0 + 0.5);
  }
  int type = b & 15;
  bool puddle = (b & 16) != 0;
  int variant = (b >> 5) & 3;
  vec2 f = fract(vWorld.xz / uMetersPerTile);
  ivec2 texel = ivec2(int(f.x * uTileTexels) + type * int(uTileTexels), int(f.y * uTileTexels) + variant * int(uTileTexels));
  vec3 base = texelFetch(uSheet, texel, 0).rgb;
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 col = base * (ambientAt(n) + pointLights(vWorld, n, 0.0));
  // Wet street: a little darker, with a broad low-roughness sheen from every lamp and sign.
  col = col * (1.0 - 0.18 * uWet) + lightSpecular(vWorld, n, uViewDir, 14.0) * 0.28 * uWet;
  if (puddle) {
    // standing water: darker, cooler, with a hard light glint and rain rings
    float ring = ripples(vWorld.xz) * uRain;
    col = col * vec3(0.45, 0.5, 0.65) + lightSpecular(vWorld, n, uViewDir, 40.0) * (0.9 + ring * 1.5) + ring * 0.05 * uSkyAmbient;
  }
  oColor = vec4(col, 1.0);
  oEmissive = vec4(0.0, 0.0, 0.0, 1.0);
}
`;
