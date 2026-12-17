// Orthographic HD-2D camera (brief §5): fixed 35° pitch, 45° yaw, no player rotation.
// It sits at +X+Z of its focus, so only +X and +Z faces of anything are visible.
import * as THREE from 'three';
import { INTERNAL_H, INTERNAL_W } from './fitRect';

export const PITCH_DEG = 35;
export const YAW_DEG = 45;
export const PPM = 16;
export const VIEW_W_M = INTERNAL_W / PPM;
export const VIEW_H_M = INTERNAL_H / PPM;
const DEAD_ZONE_M = 0.75;
const HALF_LIFE_S = 0.12;
const DISTANCE_M = 80;

const pitch = THREE.MathUtils.degToRad(PITCH_DEG);
const yaw = THREE.MathUtils.degToRad(YAW_DEG);
const BACK = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const RIGHT = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
const UP = new THREE.Vector3().crossVectors(BACK, RIGHT).normalize();
const GROUND_FORWARD = { x: -Math.sin(yaw), z: -Math.cos(yaw) };

export class IsoCamera {
  readonly camera: THREE.OrthographicCamera;
  /** Smoothed, unsnapped point the camera looks at. */
  readonly focus = new THREE.Vector3();

  constructor() {
    this.camera = new THREE.OrthographicCamera(-VIEW_W_M / 2, VIEW_W_M / 2, VIEW_H_M / 2, -VIEW_H_M / 2, 1, 260);
    this.camera.up.copy(UP);
    this.apply();
  }

  rightAxis(): THREE.Vector3 {
    return RIGHT.clone();
  }

  upAxis(): THREE.Vector3 {
    return UP.clone();
  }

  backAxis(): THREE.Vector3 {
    return BACK.clone();
  }

  /** Screen-relative WASD → ground direction. (0,1) is screen-up, (1,0) is screen-right. */
  groundDirFromInput(x: number, y: number): { x: number; z: number } {
    return { x: RIGHT.x * x + GROUND_FORWARD.x * y, z: RIGHT.z * x + GROUND_FORWARD.z * y };
  }

  snapToTexel(p: THREE.Vector3): THREE.Vector3 {
    const a = p.dot(RIGHT);
    const b = p.dot(UP);
    const da = Math.round(a * PPM) / PPM - a;
    const db = Math.round(b * PPM) / PPM - b;
    return p.clone().addScaledVector(RIGHT, da).addScaledVector(UP, db);
  }

  facesCamera(normal: THREE.Vector3): boolean {
    return normal.dot(BACK) > 1e-6;
  }

  jumpTo(p: THREE.Vector3): void {
    this.focus.copy(p);
    this.apply();
  }

  follow(target: THREE.Vector3, dtS: number): void {
    const dx = target.x - this.focus.x;
    const dz = target.z - this.focus.z;
    const dist = Math.hypot(dx, dz);
    if (dist > DEAD_ZONE_M) {
      const k = 1 - Math.pow(2, -dtS / HALF_LIFE_S);
      const reach = (dist - DEAD_ZONE_M) / dist;
      this.focus.x += dx * reach * k;
      this.focus.z += dz * reach * k;
    }
    this.focus.y += (target.y - this.focus.y) * (1 - Math.pow(2, -dtS / HALF_LIFE_S));
    this.apply();
  }

  /** Low-res pixel coordinates (0..480, 0..270, y down) of a world point. */
  worldToScreen(p: THREE.Vector3): { x: number; y: number; depth: number } {
    const v = p.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * INTERNAL_W, y: (0.5 - v.y * 0.5) * INTERNAL_H, depth: v.z };
  }

  private apply(): void {
    const snapped = this.snapToTexel(this.focus);
    this.camera.position.copy(snapped).addScaledVector(BACK, DISTANCE_M);
    this.camera.lookAt(snapped);
    this.camera.updateMatrixWorld(true);
  }
}
