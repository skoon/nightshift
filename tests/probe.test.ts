/**
 * The frame probe turns a picture into numbers, so its two measurements have to
 * be right: a probe that rounds the wrong way is worse than no probe.
 */

import { nonFiniteNames, summariseFrame } from '../src/debug/FrameProbe'
import { assert, assertEqual, test } from './harness'

function pixels(...rgba: number[]): Uint8Array {
  return new Uint8Array(rgba)
}

test('a black frame reads as zero luminance and wholly crushed', () => {
  const summary = summariseFrame(pixels(0, 0, 0, 255, 0, 0, 0, 255))
  assertEqual(summary.meanLuminance, 0, 'black mean')
  assertEqual(summary.crushedBlackPct, 100, 'black share')
})

test('mid grey reads back as itself, with nothing crushed', () => {
  const summary = summariseFrame(pixels(128, 128, 128, 255))
  assertEqual(summary.meanLuminance, 128, 'grey mean')
  assertEqual(summary.crushedBlackPct, 0, 'grey is not crushed')
})

test('the crush threshold counts the darkest pixels and nothing else', () => {
  const summary = summariseFrame(pixels(0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255))
  assertEqual(summary.meanLuminance, 63.75, 'three black pixels and one white')
  assertEqual(summary.crushedBlackPct, 75, 'three of four are crushed')
})

test('non-finite values are named, and samplers are left alone', () => {
  const finite = nonFiniteNames([
    ['camera.position', { toArray: () => [1, 2, 3] }],
    ['uniform.uRain', 0.45],
    ['uniform.tScene', { uuid: 'a texture, not a number' }],
  ])
  assertEqual(finite.length, 0, 'a healthy frame has no names')

  const broken = nonFiniteNames([
    ['camera.position', { toArray: () => [1, Number.NaN, 3] }],
    ['uniform.uRain', Number.POSITIVE_INFINITY],
    ['uniform.uGrade', [1, 1, 1]],
  ])
  assertEqual(broken.join(','), 'camera.position,uniform.uRain', 'the bad values are named')
  assert(broken.length === 2, 'exactly the two broken entries')
})
