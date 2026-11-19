/**
 * The <=8 dynamic light pool.
 *
 * Neon is emissive texture + bloom (see PostFX), not lights. These slots are
 * reserved for the few sources that must actually fall on a sprite: a doorway,
 * a passing drone, a stall lamp. Adding a ninth light evicts the oldest, so the
 * budget can never be exceeded by accident.
 */

import { Color, Vector3 } from 'three'

export const MAX_LIGHTS = 8

export interface LightSpec {
  readonly position: Vector3
  readonly color: Color
  /** Peak multiplier; the light is additive over ambient. */
  intensity: number
  /** Metres at which the light is fully attenuated. */
  range: number
  /** 0 = steady, otherwise the light pulses at this rate (Hz). */
  flicker?: number
}

export class Lighting {
  readonly uniforms = {
    uLightCount: { value: 0 },
    uLightPos: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector3()) },
    uLightColor: { value: Array.from({ length: MAX_LIGHTS }, () => new Color(0, 0, 0)) },
    uLightRange: { value: new Array<number>(MAX_LIGHTS).fill(1) },
    uAmbient: { value: new Color(0.64, 0.64, 0.86) },
  }

  private readonly lights: LightSpec[] = []

  constructor() {
    this.apply(0)
  }

  add(spec: LightSpec): LightSpec {
    if (this.lights.length >= MAX_LIGHTS) this.lights.shift()
    this.lights.push(spec)
    this.apply(0)
    return spec
  }

  clear(): void {
    this.lights.length = 0
    this.apply(0)
  }

  get count(): number {
    return this.lights.length
  }

  /** Packs the pool into shader uniforms. Called once per frame. */
  apply(elapsedSeconds: number): void {
    const positions = this.uniforms.uLightPos.value
    const colors = this.uniforms.uLightColor.value
    const ranges = this.uniforms.uLightRange.value

    for (let index = 0; index < MAX_LIGHTS; index += 1) {
      const light = this.lights[index]
      const position = positions[index]
      const color = colors[index]
      if (light === undefined || position === undefined || color === undefined) {
        ranges[index] = 1
        color?.setRGB(0, 0, 0)
        continue
      }

      const pulse =
        light.flicker === undefined
          ? 1
          : 0.82 + 0.18 * Math.sin(elapsedSeconds * light.flicker * Math.PI * 2)

      position.copy(light.position)
      color.copy(light.color).multiplyScalar(light.intensity * pulse)
      ranges[index] = light.range
    }

    this.uniforms.uLightCount.value = this.lights.length
  }
}
