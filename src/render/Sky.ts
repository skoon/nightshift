// Sky drawn as the first thing in the world pass, at the far plane. It writes its gradient to the
// color attachment and black to emissive, so the night sky never blooms. With uSkyline on it adds a
// screen-space skyline (two parallax layers of tower silhouettes) — the backdrop for open rooms,
// since an orthographic 35° camera has no horizon for real geometry to sit on.
import * as THREE from 'three';
import { worldMaterial } from './shaders/common';

const vertex = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

const fragment = /* glsl */ `
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyGlow;
uniform float uTime;
uniform vec2 uRes;
uniform float uSkyline;
uniform vec2 uParallax;
in vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

// One layer of tower silhouettes in screen pixels. Returns rgb in .xyz, window glow in .w (-1 = no tower).
vec4 towers(vec2 px, float layer, float baseH, float varH, float width, vec3 body) {
  float x = px.x + uParallax.x * (0.12 + layer * 0.1);
  float id = floor(x / width);
  float h = baseH + hash(vec2(id, layer + 3.0)) * varH;
  if (px.y > h) return vec4(0.0, 0.0, 0.0, -1.0);
  float lx = mod(x, width);
  if (lx < 1.0) return vec4(body * 0.6, 0.0);
  vec3 c = body;
  if (px.y > h - 1.0) c *= 1.6;
  vec2 cell = floor(vec2(lx, px.y) / vec2(3.0, 4.0));
  bool slot = mod(lx, 3.0) > 1.0 && mod(px.y, 4.0) > 1.5 && lx < width - 2.0 && px.y < h - 3.0;
  float lit = hash(cell + vec2(id * 13.0, layer * 7.0));
  if (slot && lit < 0.28) {
    vec3 tint = lit < 0.17 ? vec3(1.0, 0.75, 0.42) : vec3(0.5, 0.85, 1.0);
    return vec4(tint * (0.55 - layer * 0.25), 1.0);
  }
  return vec4(c, 0.0);
}

void main() {
  float t = smoothstep(0.0, 1.0, vUv.y);
  vec3 c = mix(uSkyHorizon, uSkyTop, t);
  // city glow pooled near the bottom of the frame
  c += uSkyGlow * pow(1.0 - vUv.y, 3.0) * 0.6;
  // sparse smog-filtered stars
  vec2 cell = floor(vUv * uRes);
  float s = hash(cell);
  if (s > 0.9975 && vUv.y > 0.45) c += vec3(0.35, 0.38, 0.5) * (0.6 + 0.4 * sin(uTime * 2.0 + s * 90.0));
  vec3 glow = vec3(0.0);
  if (uSkyline > 0.5) {
    vec2 px = floor(vUv * uRes);
    vec4 far = towers(px, 1.0, 120.0, 110.0, 11.0, vec3(0.09, 0.08, 0.15));
    if (far.w >= 0.0) { c = far.xyz; if (far.w > 0.5) glow = far.xyz * 0.4; }
    vec4 near = towers(px, 0.0, 50.0, 80.0, 17.0, vec3(0.045, 0.04, 0.08));
    if (near.w >= 0.0) { c = near.xyz; glow = near.w > 0.5 ? near.xyz * 0.6 : vec3(0.0); }
  }
  oColor = vec4(c, 1.0);
  oEmissive = vec4(glow, 1.0);
}
`;

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uSkyTop: { value: new THREE.Color(0x07070f) },
    uSkyHorizon: { value: new THREE.Color(0x231a35) },
    uSkyGlow: { value: new THREE.Color(0x5a2a55) },
    uSkyline: { value: 0 },
    uParallax: { value: new THREE.Vector2() },
  };

  constructor(skyline = false) {
    this.uniforms.uSkyline.value = skyline ? 1 : 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mat = worldMaterial({ name: 'sky', vertex, fragment, uniforms: this.uniforms, depthWrite: false });
    mat.depthTest = false;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.name = 'sky';
  }
}
