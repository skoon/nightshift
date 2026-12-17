// Rain: camera-facing vertical sheets, one instance per depth layer, with procedural falling streaks.
// Depth test on (buildings hide the sheets behind them), depth write off, alpha-blended into color only.
export const rainVertex = /* glsl */ `
in vec3 position;
in float aLayer;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 uFocus;
uniform vec3 uRight;
uniform vec3 uBack;
uniform vec2 uSheetSize;
out vec2 vSheet;
flat out float vLayer;
void main() {
  // Layers sit from 9 m behind the focus to 6 m in front of it, toward the camera.
  float depth = -9.0 + aLayer * 3.0;
  vec3 center = vec3(uFocus.x, 0.0, uFocus.z) + uBack * depth;
  vec3 w = center + uRight * position.x * uSheetSize.x + vec3(0.0, 1.0, 0.0) * (position.y * uSheetSize.y + uSheetSize.y * 0.5 - 6.0);
  // Sheet coordinates in meters, pinned to the world so streaks don't swim as the camera follows.
  vSheet = vec2(dot(w, uRight), w.y);
  vLayer = aLayer;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

export const rainFragment = /* glsl */ `
uniform float uTime;
uniform float uRain;
uniform vec3 uSkyAmbient;
in vec2 vSheet;
flat in float vLayer;

float h1(float n) { return fract(sin(n * 127.1 + vLayer * 311.7) * 43758.5453); }

void main() {
  if (uRain <= 0.0) discard;
  // Near layers: fewer, longer, faster streaks; far layers: dense, short, faint.
  float near = vLayer / 5.0;
  float cols = mix(9.0, 4.0, near);
  float slant = 0.18;
  float u = vSheet.x + vSheet.y * slant;
  float col = floor(u * cols);
  float present = step(1.0 - uRain * mix(0.55, 0.35, near), h1(col));
  float speed = mix(9.0, 15.0, h1(col + 0.5));
  float len = mix(0.25, 0.6, near);
  float v = vSheet.y / 2.5 + uTime * speed / 2.5 + h1(col + 0.25) * 7.0;
  float streak = step(fract(v), len / 2.5) * present;
  float thin = step(abs(fract(u * cols) - 0.5), mix(0.12, 0.2, near));
  float a = streak * thin * mix(0.18, 0.42, near) * (0.5 + 0.5 * uRain);
  if (a <= 0.0) discard;
  vec3 c = mix(vec3(0.55, 0.62, 0.8), uSkyAmbient * 2.2, 0.5);
  oColor = vec4(c, a);
  oEmissive = vec4(0.0);
}
`;
