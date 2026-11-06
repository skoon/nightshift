/**
 * Audio levels are authored JSON, like every other tunable in the slice. The
 * parser names the failing field, so a bad mix is a startup error rather than a
 * silent change nobody notices until the final playtest.
 */

import { asNumber, asRecord, fail } from '../sim/Validation'

export interface AudioLevels {
  readonly master: number
  readonly rain: number
  readonly hum: number
  readonly tick: number
  readonly confirm: number
  readonly deny: number
}

export function parseAudioContent(raw: unknown): AudioLevels {
  const root = asRecord(raw, 'audio')
  const version = asNumber(root.version, 'audio.version', { integer: true, min: 1 })
  if (version !== 1) fail(`audio.version ${version} is not supported (expected 1)`)

  const level = (key: keyof Omit<AudioLevels, 'master'>): number =>
    asNumber(root[key], `audio.${key}`, { min: 0, max: 1 })

  return {
    master: asNumber(root.master, 'audio.master', { min: 0, max: 1 }),
    rain: level('rain'),
    hum: level('hum'),
    tick: level('tick'),
    confirm: level('confirm'),
    deny: level('deny'),
  }
}
