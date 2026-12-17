// Overhead cables as one LineSegments draw: each cable is a sagging parabola of N segments.
// Lines rasterize at the 480×270 target, so they come out as crisp 1-pixel wires.
import * as THREE from 'three';
import type { Cable } from '../world/Props';
import { LIGHTING } from './shaders/common';
import { worldMaterial } from './shaders/common';

const SEGMENTS = 10;

const vertex = /* glsl */ `
in vec3 position;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
out vec3 vWorld;
void main() {
  vWorld = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const fragment = /* glsl */ `
in vec3 vWorld;
${LIGHTING}
void main() {
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 c = vec3(0.035, 0.035, 0.05) + vec3(0.06) * (ambientAt(n) + pointLights(vWorld, n, 1.0));
  oColor = vec4(c, 1.0);
  oEmissive = vec4(0.0, 0.0, 0.0, 1.0);
}
`;

/** Points along a cable: linear in x/z, y dips by `sag` at the middle. */
export function cablePoints(c: Cable, segments = SEGMENTS): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    pts.push(
      new THREE.Vector3(
        c.ax + (c.bx - c.ax) * t,
        c.ay + (c.by - c.ay) * t - c.sag * 4 * t * (1 - t),
        c.az + (c.bz - c.az) * t,
      ),
    );
  }
  return pts;
}

export function buildCables(cables: readonly Cable[]): THREE.LineSegments {
  const pos: number[] = [];
  for (const c of cables) {
    const pts = cablePoints(c);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i] as THREE.Vector3;
      const b = pts[i + 1] as THREE.Vector3;
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(geo, worldMaterial({ name: 'cables', vertex, fragment, uniforms: {} }));
  lines.frustumCulled = false;
  lines.name = 'cables';
  return lines;
}
