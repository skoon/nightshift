/**
 * The audio is generated, not loaded, so the testable parts are the mix parser
 * and the WAV container. Howler playback is browser-only and checked there.
 */

import audioJson from '../src/content/audio.json'
import { parseAudioContent } from '../src/audio/AudioContent'
import { encodeWavBytes, humLoop, rainLoop, tickSound, SAMPLE_RATE } from '../src/audio/synth'
import { assert, assertEqual, assertThrows, test } from './harness'

test('the shipped audio mix parses into usable levels', () => {
  const levels = parseAudioContent(audioJson)
  assert(levels.master > 0 && levels.master <= 1, 'master level')
  assert(levels.rain > 0 && levels.rain <= 1, 'rain level')
  assert(levels.hum > 0 && levels.hum <= 1, 'hum level')
  assert(levels.tick > 0, 'tick level')
})

test('the audio mix rejects a missing or out-of-range channel by path', () => {
  assertThrows(
    () => parseAudioContent({ ...audioJson, tick: 2 }),
    'audio.tick',
    'out-of-range level',
  )
  const incomplete: Record<string, unknown> = { ...audioJson }
  delete incomplete.deny
  assertThrows(() => parseAudioContent(incomplete), 'audio.deny', 'missing channel')
})

test('the WAV container is mono 16-bit PCM with the right sizes', () => {
  const samples = new Float32Array(100)
  samples[0] = -1
  samples[1] = 1
  const bytes = encodeWavBytes(samples)
  const view = new DataView(bytes.buffer)
  const ascii = (offset: number, length: number): string =>
    String.fromCharCode(...bytes.subarray(offset, offset + length))

  assertEqual(bytes.length, 44 + samples.length * 2, 'header plus samples')
  assertEqual(ascii(0, 4), 'RIFF', 'RIFF tag')
  assertEqual(ascii(8, 4), 'WAVE', 'WAVE tag')
  assertEqual(ascii(12, 4), 'fmt ', 'fmt tag')
  assertEqual(view.getUint16(20, true), 1, 'PCM format')
  assertEqual(view.getUint16(22, true), 1, 'mono')
  assertEqual(view.getUint32(24, true), SAMPLE_RATE, 'sample rate')
  assertEqual(view.getUint16(34, true), 16, 'bit depth')
  assertEqual(view.getUint32(40, true), samples.length * 2, 'data chunk size')
  assertEqual(view.getInt16(44, true), -0x8000, 'negative peak clamps')
  assertEqual(view.getInt16(46, true), 0x7fff, 'positive peak clamps')
})

test('generated beds have the expected lengths and finite samples', () => {
  const rain = rainLoop(1000)
  const hum = humLoop(1000)
  const tick = tickSound(1000)
  assertEqual(rain.length, 2600, '2.6 s rain loop')
  assertEqual(hum.length, 4000, '4 s hum loop')
  assertEqual(tick.length, 60, '60 ms tick')

  for (const [name, buffer] of [
    ['rain', rain],
    ['hum', hum],
    ['tick', tick],
  ] as const) {
    for (let index = 0; index < buffer.length; index += 37) {
      const sample = buffer[index] ?? Number.NaN
      assert(Number.isFinite(sample), `${name} sample ${index} is finite`)
      assert(Math.abs(sample) <= 1, `${name} sample ${index} stays in range`)
    }
  }
})
