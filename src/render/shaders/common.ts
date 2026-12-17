// Shared GLSL for every world material. All world shaders are GLSL3 RawShaderMaterials writing two
// outputs: 0 = lit color, 1 = emissive (feeds bloom). Built-in materials would only write output 0.
import * as THREE from 'three';
import { PITCH_DEG, YAW_DEG } from '../Camera';
import { INTERNAL_H, INTERNAL_W } from '../fitRect';

// The pipeline is display-referred: atlases are painted sRGB values, shaders light them directly
// and the composite writes them out unconverted. three.js must therefore not linearize the hex
// colours we hand it (ambient, lights, fog, grade), or every one of them comes out ~4× too dark.
THREE.ColorManagement.enabled = false;

export const MAX_LIGHTS = 8;

/** One set of uniform objects shared by reference across all world materials. */
export const shared = {
  uTime: { value: 0 },
  uRes: { value: new THREE.Vector2(INTERNAL_W, INTERNAL_H) },
  uCamYaw: { value: THREE.MathUtils.degToRad(YAW_DEG) },
  uBillboardStretch: { value: 1 / Math.cos(THREE.MathUtils.degToRad(PITCH_DEG)) },
  uSkyAmbient: { value: new THREE.Color(0x4a5a8a) },
  uGroundAmbient: { value: new THREE.Color(0x1a1622) },
  uAmbientStrength: { value: 1 },
  uLightPos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()) },
  uLightColor: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
  uLightCount: { value: 0 },
  uCutCenter: { value: new THREE.Vector2(-1000, -1000) },
  uCutRadius: { value: 0 },
  uCutDepth: { value: 0 },
  uWet: { value: 0 },
  uRain: { value: 0 },
};

export type SharedUniforms = typeof shared;

export const HEADER = /* glsl */ `
precision highp float;
precision highp int;
`;

export const FRAG_OUT = /* glsl */ `
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oEmissive;
`;

export const LIGHTING = /* glsl */ `
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform float uAmbientStrength;
uniform vec3 uLightPos[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];
uniform int uLightCount;

vec3 ambientAt(vec3 n) {
  float t = n.y * 0.5 + 0.5;
  return mix(uGroundAmbient, uSkyAmbient, t) * uAmbientStrength;
}

// Point lights with smooth radius falloff. wrap > 0 softens the terminator (sprites use it).
vec3 pointLights(vec3 p, vec3 n, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec3 d = uLightPos[i] - p;
    float dist = length(d);
    float r = uLightColor[i].w;
    float att = clamp(1.0 - dist / r, 0.0, 1.0);
    att *= att;
    float ndl = (dot(n, d / max(dist, 1e-4)) + wrap) / (1.0 + wrap);
    sum += uLightColor[i].rgb * att * max(ndl, 0.0);
  }
  return sum;
}

float lightSpecular(vec3 p, vec3 n, vec3 viewDir, float shininess) {
  float s = 0.0;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec3 d = uLightPos[i] - p;
    float dist = length(d);
    float att = clamp(1.0 - dist / uLightColor[i].w, 0.0, 1.0);
    vec3 h = normalize(d / max(dist, 1e-4) + viewDir);
    s += pow(max(dot(n, h), 0.0), shininess) * att * att * dot(uLightColor[i].rgb, vec3(0.33));
  }
  return s;
}
`;

export const CUTAWAY = /* glsl */ `
uniform vec2 uCutCenter;
uniform float uCutRadius;
uniform float uCutDepth;

float bayer4(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int idx = i.x + i.y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[idx]) + 0.5) / 16.0;
}

// Discards geometry between the camera and the player inside a dithered circle.
void cutaway() {
  if (uCutRadius <= 0.0) return;
  float d = distance(gl_FragCoord.xy, uCutCenter) / uCutRadius;
  if (d < 1.0 && gl_FragCoord.z < uCutDepth) {
    float keep = smoothstep(0.55, 1.0, d);
    if (bayer4(gl_FragCoord.xy) > keep) discard;
  }
}
`;

export function worldMaterial(params: {
  name: string;
  vertex: string;
  fragment: string;
  uniforms: Record<string, THREE.IUniform>;
  side?: THREE.Side;
  transparent?: boolean;
  depthWrite?: boolean;
  blending?: THREE.Blending;
}): THREE.RawShaderMaterial {
  const m = new THREE.RawShaderMaterial({
    name: params.name,
    glslVersion: THREE.GLSL3,
    vertexShader: HEADER + params.vertex,
    fragmentShader: HEADER + FRAG_OUT + params.fragment,
    uniforms: { ...shared, ...params.uniforms },
    side: params.side ?? THREE.FrontSide,
    transparent: params.transparent ?? false,
    depthWrite: params.depthWrite ?? true,
    blending: params.blending ?? THREE.NormalBlending,
  });
  return m;
}
