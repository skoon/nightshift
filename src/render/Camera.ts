/**
 * Fixed-angle orthographic camera rig.
 *
 * 50 degrees of pitch and 45 of yaw, never rotated by the player, so sprites
 * only ever need authoring for one viewing angle. The extra pitch compared to
 * a street-level camera exposes the ground between blocks; without it the
 * 20-36 m facades fill the frame and the street reads as an unbroken wall.
 * The camera follows a focus point with a small dead zone and exponential
 * smoothing, which keeps the district readable without making the player feel
 * seasick.
 */

import { MathUtils, OrthographicCamera, Vector3 } from 'three'
import { VIEW_HEIGHT_METERS } from './Screen'

export const CAMERA_PITCH_DEGREES = 50
export const CAMERA_YAW_DEGREES = 45

const CAMERA_DISTANCE = 90
const NEAR = 1
const FAR = 400
const DEAD_ZONE_METRES = 0.9
const FOLLOW_SMOOTHING = 7

export class CameraRig {
  /** Distance from the focus plane back to the camera. Fog is measured from it. */
  readonly cameraDistance = CAMERA_DISTANCE
  readonly camera: OrthographicCamera
  /** Camera basis, also used by the fog reconstruction in PostFX. */
  readonly forward = new Vector3()
  readonly right = new Vector3()
  readonly up = new Vector3()
  readonly position = new Vector3()

  private readonly offset = new Vector3()
  private readonly focus = new Vector3()
  private readonly target = new Vector3()
  private halfWidth = VIEW_HEIGHT_METERS / 2
  private halfHeight = VIEW_HEIGHT_METERS / 2

  constructor() {
    const pitch = MathUtils.degToRad(CAMERA_PITCH_DEGREES)
    const yaw = MathUtils.degToRad(CAMERA_YAW_DEGREES)

    this.offset
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(CAMERA_DISTANCE)

    this.forward.copy(this.offset).multiplyScalar(-1).normalize()
    this.right.set(this.forward.z * -1, 0, this.forward.x).normalize()
    this.up.copy(this.right).cross(this.forward).normalize()

    this.camera = new OrthographicCamera(-1, 1, 1, -1, NEAR, FAR)
    this.applyTransform()
  }

  get near(): number {
    return NEAR
  }

  get far(): number {
    return FAR
  }

  get halfExtents(): readonly [number, number] {
    return [this.halfWidth, this.halfHeight]
  }

  /** World-space point the camera frames (normally the player). */
  setTarget(x: number, y: number, z: number): void {
    this.target.set(x, y, z)
  }

  /** Snap the dead zone to the target, e.g. after a teleport. */
  snap(): void {
    this.focus.copy(this.target)
    this.applyTransform()
  }

  update(dtSeconds: number): void {
    const dx = this.target.x - this.focus.x
    const dz = this.target.z - this.focus.z
    const distance = Math.hypot(dx, dz)

    if (distance > DEAD_ZONE_METRES) {
      const goalX = this.target.x - (dx / distance) * DEAD_ZONE_METRES
      const goalZ = this.target.z - (dz / distance) * DEAD_ZONE_METRES
      const smoothing = 1 - Math.exp(-FOLLOW_SMOOTHING * dtSeconds)
      this.focus.x += (goalX - this.focus.x) * smoothing
      this.focus.z += (goalZ - this.focus.z) * smoothing
    }

    this.focus.y += (this.target.y - this.focus.y) * (1 - Math.exp(-FOLLOW_SMOOTHING * dtSeconds))
    this.applyTransform()
  }

  resize(aspect: number): void {
    this.halfHeight = VIEW_HEIGHT_METERS / 2
    this.halfWidth = this.halfHeight * aspect
    this.updateProjection()
  }

  private applyTransform(): void {
    this.position.copy(this.focus).add(this.offset)
    this.camera.position.copy(this.position)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(this.focus)
    this.camera.updateMatrixWorld()
  }

  private updateProjection(): void {
    this.camera.left = -this.halfWidth
    this.camera.right = this.halfWidth
    this.camera.top = this.halfHeight
    this.camera.bottom = -this.halfHeight
    this.camera.updateProjectionMatrix()
  }
}
