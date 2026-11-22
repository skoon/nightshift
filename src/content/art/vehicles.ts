/**
 * Street traffic, drawn three-quarter from above.
 *
 * A car in this renderer is a camera-facing billboard whose width is laid along
 * the street (`span`), so one view serves both directions of travel: the sprite
 * is mirrored for the other lane rather than authored twice. A plain side view
 * laid on that span reads as a decal pinned to the road, though, because the
 * lens looks down at 50 degrees and a flat car shows none of its roof. So the
 * sprite is authored the way the camera sees a real car: the top surface (boot,
 * rear glass, roof, windscreen, bonnet) sits above the near flank, and that
 * surface tapers as it rises — narrow at the far rim, widest at the beltline —
 * which is what tells the eye it is looking down on a car and not at one. The
 * beltline carries the lit shoulder, the wheels are cut into arches under the
 * doors, and the mirror flips the nose with the direction of travel.
 *
 * Bodies are drawn in the light end of the ramp so a tint reads as paint — a
 * concrete-toned car multiplied by red is a dark red smear, a bone-toned one is
 * a red car — while glass is deep navy and the underside and tyres stay in the
 * darks so the shape keeps an edge. Glass highlights and lamps use the neon
 * indices: the atlas already turns those into bloom, so a windscreen glows and
 * a headlight pools without a light slot. That matters: the district spends all
 * eight dynamic lights on its street lamps.
 */

import type { SpriteDef } from './sprites'

export const VEHICLE_SPRITE_IDS = ['car-sedan', 'car-van'] as const
export type VehicleSpriteId = (typeof VEHICLE_SPRITE_IDS)[number]

export const VEHICLE_SPRITES: readonly SpriteDef[] = [
  {
    // 44x24: 3.7 m long, of which the roof plane makes up the height above the
    // beltline. Nose to the right; the other lane mirrors it.
    id: 'car-sedan',
    rows: [
      '........1111111111111111111111111111........',
      '......15555555555555555555555555555551......',
      '......155556666665eeeeeeee5666666551........',
      '.....1eeeee7777775eeeeeeee5888888eee1.......',
      '....15555556666665eeeeeeee566666655551......',
      '....15555556666665eeeeeeee566666655551......',
      '....155555556666665eeeeeeee5666666eeeee1....',
      '...11111111111111111111111111111111111111...',
      '...15555555577777755777777777777555555551...',
      '...15555555566666655666666666666555555551...',
      '...15555555566666655666666666666555555551...',
      '...15555555522222255222222222222555555551...',
      '...1ff55555555555554452255555445555555bb1...',
      '...15555555555555555552255555555555555551...',
      '...14411111111555555555555551111111144441...',
      '...14411111111555555555555551111111144441...',
      '...14411155111555555555555551115511144441...',
      '...14411155111555555555555551115511144441...',
      '...14411111111555555555555551111111144441...',
      '....144444444444444444444444444444444441....',
      '....133333333333333333333333333333333331....',
      '....111111111111111111111111111111111111....',
      '......11111111111111111111111111111111......',
      '........2222222222222222222222222222........',
    ],
  },
  {
    // 48x25: 4 m long, tall box body with roof rails. The cargo flank has one
    // sliding-door seam and no rear side glass, which is what separates it from
    // the sedan at a glance across the street.
    id: 'car-van',
    rows: [
      '.........111111111111111111111111111111.........',
      '......155555555555555555555555555555555551......',
      '........1eeeeeeeeeeeeeeeeeeeeeeeee666661........',
      '.......1eeeeeeeeeeeeeeeeeeeeeeeeee8888851.......',
      '......15eeeeeeeeeeeeeeeeeeeeeeeeee56666651......',
      '......1eeeeeeeeeeeeeeeeeeeeeeeeeeee66666515.....',
      '......15eeeeeeeeeeeeeeeeeeeeeeeeee566666515.....',
      '....1111111111111111111111111111111111111111....',
      '....1555555555555555555555555555777777755551....',
      '....1555555555555555555555555555666666655551....',
      '....1555555555555555555555555555666666655551....',
      '....1555555555555555555555555555222222255551....',
      '....1ff5555555555555225555555555555555555bb1....',
      '....1555555555555555225555555555555555555551....',
      '....1555555555555555225555555555555555555551....',
      '....1444111111115555555555555511111111444441....',
      '....1444111111115555555555555511111111444441....',
      '....1444111551115555555555555511155111444441....',
      '....1444111551115555555555555511155111444441....',
      '....1444111111115555555555555511111111444441....',
      '.....14444444444444444444444444444444444441.....',
      '.....13333333333333333333333333333333333331.....',
      '.....11111111111111111111111111111111111111.....',
      '.......1111111111111111111111111111111111.......',
      '.........222222222222222222222222222222.........',
    ],
  },
]
