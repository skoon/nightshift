/**
 * Street traffic, drawn three-quarter from above.
 *
 * A car in this renderer is a camera-facing billboard whose width is laid along
 * the street (`span`), so one view serves both directions of travel: the sprite
 * is mirrored for the other lane rather than authored twice. A plain side view
 * laid on that span reads as a decal pinned to the road, though, because the
 * lens looks down at 50 degrees and a flat car shows none of its roof. So the
 * sprite is authored the way the camera sees a real car: the top surface (boot,
 * rear glass, roof, windscreen, bonnet) sits above the near flank and tapers
 * from the beltline up to a narrower far rim, which is what tells the eye it is
 * looking down on a car and not at one.
 *
 * Two things carry that read, and both are about *tone*, not outline. The deck
 * is paint end to end — boot, roof and bonnet all in the body ramp — with only
 * the two glass slabs in deep navy, so the roof is a lit panel between a dark
 * windscreen and a dark rear screen and its own far edge falls into shade. An
 * earlier version filled the whole deck with bone, and since a vehicle's
 * emissive term is multiplied straight into every texel, that clipped to a
 * white-yellow stripe: roof, bonnet and boot all fused into one blowout.
 *
 * The wheels are the same lesson, twice over. They started as blocks of the
 * ink index on a shadow-toned road, with no arch and no hub: a hole, not a
 * wheel. The second pass toned them to the shadow index and gave them a small
 * hub, which was worse — the tyre and the contact shadow under the car are the
 * same value, so the two fused into one vague dark patch. What is here now is
 * built to survive the frame: a sprite pixel lands on roughly four fifths of a
 * screen pixel at street zoom, so the wheel is sized like a real one (a 0.65 m
 * tyre is eight rows at 12 px/m) and carries three tones across it — a lit arch
 * lip over the black tyre, and a bright hub at its centre. Arch, mass, hub:
 * three features, each wide enough that minification cannot drop it.
 *
 * Bodies are drawn in the mid and light end of the ramp so a tint reads as paint
 * — a dark-toned car multiplied by red is a dark red smear, a mid-toned one is a
 * red car — while glass is deep navy and the underside and tyres stay in the
 * darks so the shape keeps an edge. Windscreen glints use the neon indices: the
 * atlas already turns those into bloom, so a windscreen catches a lamp and a
 * headlight pools without a light slot. That matters: the district spends all
 * eight dynamic lights on its street lamps, and a single glint pixel per pane
 * is all the neon a moving body can spend before it reads as a light source.
 */

import type { SpriteDef } from './sprites'

export const VEHICLE_SPRITE_IDS = ['car-sedan', 'car-van'] as const
export type VehicleSpriteId = (typeof VEHICLE_SPRITE_IDS)[number]

export const VEHICLE_SPRITES: readonly SpriteDef[] = [
  {
    // 44x24: 3.7 m long. Rows 0-7 are the deck seen from above, tapering up to
    // the far rim; row 7 is the beltline seam; 8-21 are the flank and its two
    // wheels; 22-23 tuck under to the contact shadow. Nose to the right, so the
    // right-hand wheel is the front; the other lane mirrors the whole car.
    id: 'car-sedan',
    rows: [
      '..........111111111111111111111111..........',
      '........1444444444444444444444444441........',
      '......14455566666444444444446666655441......',
      '.....1455555686665555555555567666555541.....',
      '....145555556666655555555555666665555541....',
      '....155555554444455555555555444445555551....',
      '...15555555555555555555555555555555555551...',
      '...11111111111111111111111111111111111111...',
      '...15555555555555555555555555555555555551...',
      '...15444444444444444442244444444444444441...',
      '...15411444444444444442244444444444444441...',
      '...1ff44444444444444442244444444444444bb1...',
      '...14333333333333333332233333333333333341...',
      '...15555555555333333333333333355555555551...',
      '...15555555555333333333333333355555555551...',
      '...11111111111333333333333333311111111111...',
      '...11222222221333333333333333312222222211...',
      '...11225555221333333333333333312255552211...',
      '...11225555221333333333333333312255552211...',
      '...11225555221333333333333333312255552211...',
      '...11222222221444444444444444412222222211...',
      '...12111111112333333333333333321111111121...',
      '...11111111111111111111111111111111111111...',
      '.........22222222222222222222222222.........',
    ],
  },
  {
    // 48x25: 4 m long, tall box body with roof rails. The cargo flank has one
    // sliding-door seam and no rear side glass, which is what separates it from
    // the sedan at a glance across the street.
    id: 'car-van',
    rows: [
      '............111111111111111111111111............',
      '..........1444444444444444444444444441..........',
      '........14444444444444444444444445555541........',
      '......145545555555555555555555554666665541......',
      '.....14555455555555555555555555546866655541.....',
      '....1455555555555555555555555555566666555541....',
      '....1555555555555555555555555555555555555551....',
      '....1111111111111111111111111111111111111111....',
      '....1555555555555555555555555555555555555551....',
      '....1544444444444444442244444444444444444451....',
      '....1541144444444444442244444444444444444451....',
      '....1544444444444444442244444444444444444451....',
      '....1433333333333333332233333333333333333341....',
      '....1555555555533333333333333333355555555551....',
      '....1555555555533333333333333333355555555551....',
      '....1111111111133333333333333333311111111111....',
      '....1122222222133333333333333333312222222211....',
      '....1122555522133333333333333333312255552211....',
      '....1122555522133333333333333333312255552211....',
      '....1122555522133333333333333333312255552211....',
      '....1122222222144444444444444444412222222211....',
      '....1211111111233333333333333333321111111121....',
      '....1111111111111111111111111111111111111111....',
      '.......1111111111111111111111111111111111.......',
      '.........222222222222222222222222222222.........',
    ],
  },
]
