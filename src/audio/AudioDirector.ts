/**
 * Sound, without blocking the first frame.
 *
 * Howler is created only after the first key press, because browsers require a
 * gesture before audio may start. The WAV data itself is generated on a short
 * timer after load, so neither decoding nor synthesis sits on the critical path
 * between the page and the first rendered frame.
 */

import { Howl, Howler } from 'howler'
import { parseAudioContent, type AudioLevels } from './AudioContent'
import { confirmSound, denySound, humLoop, rainLoop, tickSound, wavDataUri } from './synth'

export type UiSound = 'tick' | 'confirm' | 'deny'

export interface AudioStats {
  readonly ready: boolean
  readonly started: boolean
  readonly muted: boolean
  readonly sheltered: boolean
}

interface AudioData {
  readonly rain: string
  readonly hum: string
  readonly tick: string
  readonly confirm: string
  readonly deny: string
}

const BUILD_DELAY_MS = 250
const SHELTERED_RAIN = 0.02

export class AudioDirector {
  private readonly levels: AudioLevels
  private data: AudioData | null = null
  private rain: Howl | null = null
  private hum: Howl | null = null
  private readonly sounds = new Map<UiSound, Howl>()
  private timer = 0
  private started = false
  private muted = false
  private sheltered = false
  private disposed = false

  constructor(raw: unknown) {
    this.levels = parseAudioContent(raw)
    Howler.volume(this.levels.master)
    this.timer = window.setTimeout(() => this.prepare(), BUILD_DELAY_MS)
  }

  get stats(): AudioStats {
    return {
      ready: this.rain !== null,
      started: this.started,
      muted: this.muted,
      sheltered: this.sheltered,
    }
  }

  /** Call on every keydown; only the first call does anything. */
  unlock(): void {
    if (this.started || this.disposed) return
    this.started = true
    if (this.data === null) this.prepare()
    this.build()
    this.startBeds()
  }

  setSheltered(sheltered: boolean): void {
    this.sheltered = sheltered
    if (this.rain === null || !this.started) return
    const level = sheltered ? SHELTERED_RAIN : this.levels.rain
    this.rain.fade(this.rain.volume(), level, 500)
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    Howler.mute(this.muted)
    return this.muted
  }

  ui(kind: UiSound): void {
    if (!this.started || this.disposed) return
    this.build()
    this.sounds.get(kind)?.play()
  }

  dispose(): void {
    this.disposed = true
    window.clearTimeout(this.timer)
    this.rain?.unload()
    this.hum?.unload()
    for (const sound of this.sounds.values()) sound.unload()
    this.sounds.clear()
    this.rain = null
    this.hum = null
  }

  private prepare(): void {
    if (this.data !== null || this.disposed) return
    this.data = {
      rain: wavDataUri(rainLoop()),
      hum: wavDataUri(humLoop()),
      tick: wavDataUri(tickSound()),
      confirm: wavDataUri(confirmSound()),
      deny: wavDataUri(denySound()),
    }
    if (this.started) this.build()
    if (this.started) this.startBeds()
  }

  private build(): void {
    if (this.data === null || this.rain !== null || this.disposed) return
    const data = this.data
    this.rain = this.sound(data.rain, true, 0)
    this.hum = this.sound(data.hum, true, 0)
    this.sounds.set('tick', this.sound(data.tick, false, this.levels.tick))
    this.sounds.set('confirm', this.sound(data.confirm, false, this.levels.confirm))
    this.sounds.set('deny', this.sound(data.deny, false, this.levels.deny))
  }

  private sound(uri: string, loop: boolean, volume: number): Howl {
    return new Howl({ src: [uri], format: ['wav'], loop, volume, preload: true })
  }

  private startBeds(): void {
    if (this.rain === null || this.hum === null) return
    const rainLevel = this.sheltered ? SHELTERED_RAIN : this.levels.rain
    if (!this.rain.playing()) {
      this.rain.play()
      this.rain.fade(0, rainLevel, 900)
    }
    if (!this.hum.playing()) {
      this.hum.play()
      this.hum.fade(0, this.levels.hum, 1200)
    }
  }
}
