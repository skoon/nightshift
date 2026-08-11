/**
 * Orthographic, fixed 35° pitch / 45° yaw, no player rotation (§5). Sprites are
 * therefore authored for exactly one viewing angle.
 *
 * The follow is smoothed with a dead zone, then the result is SNAPPED to the
 * internal-resolution pixel grid. Without that snap the whole image crawls:
 * at 480×270 a sub-texel camera offset makes every sprite edge shimmer as it
 * resamples, which is the single most common way a pixel-art 3D scene reads as
 * cheap.
 */

import { OrthographicCamera, Vector2, Vector3 } from 'three';

export const PITCH = (35 * Math.PI) / 180;
export const YAW = (45 * Math.PI) / 180;
/** Internal-resolution pixels per world metre. Integer keeps texels aligned. */
export const PIXELS_PER_METRE = 16;
const BOOM = 60;

export class Camera {
  readonly camera: OrthographicCamera;
  readonly target = new Vector3();
  readonly right2D = new Vector2();

  readonly #desired = new Vector3();
  readonly #offset: Vector3;
  readonly #snapped = new Vector3();
  #deadZone = 0.35;

  constructor(width: number, height: number) {
    this.#offset = new Vector3(
      Math.cos(PITCH) * Math.sin(YAW),
      Math.sin(PITCH),
      Math.cos(PITCH) * Math.cos(YAW),
    ).multiplyScalar(BOOM);

    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    this.resize(width, height);
    this.camera.position.copy(this.#offset);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld(true);
    this.#readRight();
  }

  resize(width: number, height: number): void {
    const halfH = height / PIXELS_PER_METRE / 2;
    const halfW = width / PIXELS_PER_METRE / 2;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  /** Jump with no smoothing — use on scene transitions, never per-frame. */
  warpTo(x: number, y: number, z: number): void {
    this.#desired.set(x, y, z);
    this.target.copy(this.#desired);
    this.#apply();
  }

  follow(x: number, y: number, z: number, dt: number): void {
    this.#desired.set(x, y, z);

    const dist = this.target.distanceTo(this.#desired);
    if (dist > this.#deadZone) {
      // Frame-rate independent exponential smoothing.
      const t = 1 - Math.exp(-8 * dt);
      this.target.lerp(this.#desired, t);
    }
    this.#apply();
  }

  #apply(): void {
    // Snap along the camera's own screen axes so the grid is stable under the
    // 45° yaw, then rebuild the world position from the snapped screen coords.
    this.camera.position.copy(this.target).add(this.#offset);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld(true);

    const step = 1 / PIXELS_PER_METRE;
    this.#snapped.copy(this.camera.position);
    const m = this.camera.matrixWorld.elements;
    const rx = new Vector3(m[0]!, m[1]!, m[2]!);
    const ry = new Vector3(m[4]!, m[5]!, m[6]!);

    const dx = this.#snapped.dot(rx);
    const dy = this.#snapped.dot(ry);
    const sx = Math.round(dx / step) * step - dx;
    const sy = Math.round(dy / step) * step - dy;
    this.camera.position.addScaledVector(rx, sx).addScaledVector(ry, sy);
    this.camera.updateMatrixWorld(true);

    this.#readRight();
  }

  #readRight(): void {
    const m = this.camera.matrixWorld.elements;
    this.right2D.set(m[0]!, m[2]!).normalize();
  }
}
