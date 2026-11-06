/**
 * Time-of-day atmosphere.
 *
 * The district's look is authored as four phases in `atmosphere.json`; the
 * cycle index chooses one and every field is eased toward it over about half a
 * second, so opening a new cycle reads as the night turning rather than a snap.
 * Rain is a uniform in the existing composite pass, which is why weather adds no
 * draw calls.
 */

import { Color } from 'three'
import { asArray, asNumber, asRecord, asString, fail } from '../sim/Validation'
import type { Renderer } from './Renderer'

export interface AtmospherePhase {
  readonly id: string
  readonly label: string
  readonly fog: readonly [number, number, number]
  readonly fogDensity: number
  readonly bloom: number
  readonly grade: readonly [number, number, number]
  readonly lift: number
  readonly rain: number
  readonly clear: readonly [number, number, number]
}

export interface AtmosphereContent {
  readonly phases: readonly AtmospherePhase[]
}

function colour(raw: unknown, path: string, max: number): readonly [number, number, number] {
  const values = asArray(raw, path)
  if (values.length !== 3) fail(`${path} must hold exactly three channels`)
  return [
    asNumber(values[0], `${path}[0]`, { min: 0, max }),
    asNumber(values[1], `${path}[1]`, { min: 0, max }),
    asNumber(values[2], `${path}[2]`, { min: 0, max }),
  ]
}

export function parseAtmosphere(raw: unknown): AtmosphereContent {
  const root = asRecord(raw, 'atmosphere')
  const version = asNumber(root.version, 'atmosphere.version', { integer: true, min: 1 })
  if (version !== 1) fail(`atmosphere.version ${version} is not supported (expected 1)`)

  const phasesRaw = asArray(root.phases, 'atmosphere.phases')
  if (phasesRaw.length < 2 || phasesRaw.length > 8) {
    fail(`atmosphere.phases must hold 2-8 phases, got ${phasesRaw.length}`)
  }

  const ids = new Set<string>()
  const phases = phasesRaw.map((entry, index): AtmospherePhase => {
    const path = `atmosphere.phases[${index}]`
    const phase = asRecord(entry, path)
    const id = asString(phase.id, `${path}.id`)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) fail(`${path}.id "${id}" must be kebab-case`)
    if (ids.has(id)) fail(`${path}.id "${id}" is used twice`)
    ids.add(id)
    return {
      id,
      label: asString(phase.label, `${path}.label`),
      fog: colour(phase.fog, `${path}.fog`, 1),
      fogDensity: asNumber(phase.fogDensity, `${path}.fogDensity`, { min: 0, max: 0.5 }),
      bloom: asNumber(phase.bloom, `${path}.bloom`, { min: 0, max: 3 }),
      grade: colour(phase.grade, `${path}.grade`, 2),
      lift: asNumber(phase.lift, `${path}.lift`, { min: 0, max: 0.1 }),
      rain: asNumber(phase.rain, `${path}.rain`, { min: 0, max: 1 }),
      clear: colour(phase.clear, `${path}.clear`, 1),
    }
  })

  return { phases }
}

/** Seconds for the grade to close ~63% of the distance to a new phase. */
const EASE_SECONDS = 0.55
const SHELTERED_RAIN = 0

export class Atmosphere {
  private readonly phases: readonly AtmospherePhase[]
  private index = 0
  private sheltered = false

  private readonly currentFog = new Color()
  private readonly currentGrade = new Color()
  private readonly currentClear = new Color()
  private readonly targetFog = new Color()
  private readonly targetGrade = new Color()
  private readonly targetClear = new Color()

  private currentDensity = 0
  private currentBloom = 0
  private currentLift = 0
  private currentRain = 0
  private targetDensity = 0
  private targetBloom = 0
  private targetLift = 0
  private targetRain = 0

  constructor(content: AtmosphereContent, private readonly renderer: Renderer) {
    this.phases = content.phases
    const first = this.phases[0]
    if (first === undefined) fail('atmosphere has no phases')
    this.index = 0
    this.targetFog.setRGB(...first.fog)
    this.targetGrade.setRGB(...first.grade)
    this.targetClear.setRGB(...first.clear)
    this.targetDensity = first.fogDensity
    this.targetBloom = first.bloom
    this.targetLift = first.lift
    this.targetRain = first.rain
    this.currentFog.copy(this.targetFog)
    this.currentGrade.copy(this.targetGrade)
    this.currentClear.copy(this.targetClear)
    this.currentDensity = this.targetDensity
    this.currentBloom = this.targetBloom
    this.currentLift = this.targetLift
    this.currentRain = this.targetRain
    this.apply()
  }

  get phaseCount(): number {
    return this.phases.length
  }

  get phaseId(): string {
    return this.phases[this.index]?.id ?? ''
  }

  get rain(): number {
    return this.currentRain
  }

  get isSheltered(): boolean {
    return this.sheltered
  }

  /** Chooses the phase; `update` eases every channel toward it. */
  setPhase(index: number): void {
    const phase = this.phases[index]
    if (phase === undefined) fail(`atmosphere phase ${index} is out of range`)
    this.index = index
    this.targetFog.setRGB(...phase.fog)
    this.targetGrade.setRGB(...phase.grade)
    this.targetClear.setRGB(...phase.clear)
    this.targetDensity = phase.fogDensity
    this.targetBloom = phase.bloom
    this.targetLift = phase.lift
    this.targetRain = phase.rain
  }

  /** Indoors the rain stops; the grade stays where the night put it. */
  setSheltered(sheltered: boolean): void {
    this.sheltered = sheltered
  }

  update(dtSeconds: number): void {
    if (!(dtSeconds > 0)) return
    const t = 1 - Math.exp(-dtSeconds / EASE_SECONDS)
    this.currentFog.lerp(this.targetFog, t)
    this.currentGrade.lerp(this.targetGrade, t)
    this.currentClear.lerp(this.targetClear, t)
    this.currentDensity += (this.targetDensity - this.currentDensity) * t
    this.currentBloom += (this.targetBloom - this.currentBloom) * t
    this.currentLift += (this.targetLift - this.currentLift) * t
    const wantedRain = this.sheltered ? SHELTERED_RAIN : this.targetRain
    this.currentRain += (wantedRain - this.currentRain) * t
    this.apply()
  }

  private apply(): void {
    const settings = this.renderer.post.settings
    settings.fogColor.copy(this.currentFog)
    settings.fogDensity = this.currentDensity
    settings.bloomStrength = this.currentBloom
    settings.grade.copy(this.currentGrade)
    settings.lift = this.currentLift
    settings.rain = this.currentRain
    this.renderer.clearColor.copy(this.currentClear)
  }
}
