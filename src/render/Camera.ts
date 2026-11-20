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
import { RENDER_HEIGHT, RENDER_WIDTH, VIEW_HEIGHT_METERS } from './Screen'

export const CAMERA_PITCH_DEGREES = 50
export const CAMERA_YAW_DEGREES = 45

/**
 * How much of the frame an interior should cover.
 *
 * The lens frames 40 x 22.5 m because that is what a street of facades needs; a
 * 12-16 m room inside that frame sat in the middle of it with most of the screen
 * showing the void the room is built in. Magnifying by a constant does not fix
 * that for all three rooms, because they are not the same shape: at a flat 1.4x
 * the Kudo stand covered 29.5% of the frame, the Clinic 23.4% and the Stack
 * 27.5%, so the clinic read as a smaller room on a larger table. A room's
 * projected area is linear in its footprint, so one share of the frame is one
 * zoom per room: 28% measures 1.36x, 1.53x and 1.41x for those three rooms.
 */
export const INTERIOR_COVERAGE = 0.28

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
  private aspect = RENDER_WIDTH / RENDER_HEIGHT
  private zoom = 1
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

  /**
   * Magnifies the fixed lens. 1 is the street framing; interiors call this
   * because a room is not a block. Projection only: camera distance, fog and the
   * cutaway (which is measured in screen space) are unaffected, so nothing has to
   * be re-tuned for the new scale.
   */
  setZoom(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return
    this.zoom = factor
    this.updateProjection()
  }

  /**
   * Share of the frame a `width` x `depth` x `height` room covers at `zoom`.
   *
   * Under parallel projection a closed box projects to exactly its silhouette,
   * and the sum of |face normal . view| * face area over the six faces is twice
   * that silhouette — so the room's screen area is a closed form in its three
   * dimensions, not something that needs a render to measure.
   */
  roomCoverage(width: number, depth: number, height: number, zoom = this.zoom): number {
    const area =
      Math.abs(this.forward.y) * width * depth +
      Math.abs(this.forward.x) * depth * height +
      Math.abs(this.forward.z) * width * height
    return (area * zoom * zoom) / (VIEW_HEIGHT_METERS * VIEW_HEIGHT_METERS * this.aspect)
  }

  /**
   * The zoom that gives a room the same share of the frame as every other room.
   *
   * `eye` is the focus height above the floor. The frame is symmetric about the
   * focus, so a room's ceiling, not its floor, decides how tall the frame has to
   * be; if the requested share would push a wall or the roofline out of shot the
   * frame is pulled back until the whole room is inside it. That guard has not
   * fired for the three authored rooms — it is there so a future long, narrow
   * room cannot be cropped by the lens alone.
   */
  fitZoom(width: number, depth: number, height: number, eye: number, coverage: number): number {
    const framed = Math.sqrt(coverage / this.roomCoverage(width, depth, height, 1))
    const halfWidth =
      (Math.abs(this.right.x) * width + Math.abs(this.right.z) * depth) / 2
    const spread = (Math.abs(this.up.x) * width + Math.abs(this.up.z) * depth) / 2
    const halfHeight = spread + this.up.y * Math.max(height - eye, eye)
    const fits = Math.min(
      ((VIEW_HEIGHT_METERS / 2) * this.aspect) / halfWidth,
      (VIEW_HEIGHT_METERS / 2) / halfHeight,
    )
    return Math.min(framed, fits)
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
    this.aspect = aspect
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
    this.halfHeight = VIEW_HEIGHT_METERS / (2 * this.zoom)
    this.halfWidth = this.halfHeight * this.aspect
    this.camera.left = -this.halfWidth
    this.camera.right = this.halfWidth
    this.camera.top = this.halfHeight
    this.camera.bottom = -this.halfHeight
    this.camera.updateProjectionMatrix()
  }
}
