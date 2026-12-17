// The rain layer: six camera-facing sheets around the camera focus, drawn as one instanced mesh.
import * as THREE from 'three';
import type { IsoCamera } from './Camera.ts';
import { VIEW_W_M } from './Camera.ts';
import { rainFragment, rainVertex } from './shaders/rain.ts';
import { worldMaterial } from './shaders/common.ts';

export const RAIN_LAYERS = 6;

export class Rain {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: { uFocus: { value: THREE.Vector3 }; uRight: { value: THREE.Vector3 }; uBack: { value: THREE.Vector3 } };

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: RAIN_LAYERS }, (_, i) => i)), 1));
    geo.instanceCount = RAIN_LAYERS;
    this.uniforms = { uFocus: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uBack: { value: new THREE.Vector3(0, 0, 1) } };
    const mat = worldMaterial({
      name: 'rain',
      vertex: rainVertex,
      fragment: rainFragment,
      uniforms: { ...this.uniforms, uSheetSize: { value: new THREE.Vector2(VIEW_W_M * 1.6, 40) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'rain';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50;
  }

  /** Re-centre the sheets on the camera; the horizontal right and back axes keep them facing it. */
  follow(cam: IsoCamera): void {
    this.uniforms.uFocus.value.copy(cam.focus);
    const r = cam.rightAxis();
    this.uniforms.uRight.value.set(r.x, 0, r.z).normalize();
    const b = cam.backAxis();
    this.uniforms.uBack.value.set(b.x, 0, b.z).normalize();
  }
}
