/**
 * The crowd's walk cycle.
 *
 * The lens never turns, and the streets are axis-aligned, so under the fixed
 * 45/50 camera a pedestrian walking a street only ever faces two screen
 * directions: down-right and up-right, each mirrored for the other two. That is
 * why the crowd costs four sprites where the player costs ten — the player can
 * walk anywhere, a pavement cannot.
 *
 * The silhouette is deliberately not the player's: a long coat and a scarf read
 * as "someone passing" at 12 px/m rather than as a second protagonist, and the
 * coat is authored in the concrete ramp so a tint can recolour a whole person
 * without turning their hands into neon. The body is built like the player's —
 * head, neck, shoulders, seamed arms, hands, split legs — because a crowd of
 * blobs reads as scenery, and a crowd of people reads as a city.
 */

import type { SpriteDef } from './sprites'

export const PEDESTRIAN_VIEWS = ['se', 'ne'] as const
export type PedestrianView = (typeof PEDESTRIAN_VIEWS)[number]
export type PedestrianPose = 'idle' | 'walk'

/** Maps a view + pose onto an atlas id. */
export function pedestrianSpriteId(view: PedestrianView, pose: PedestrianPose): string {
  return `ped-${view}-${pose}`
}

export const PEDESTRIAN_SPRITE_IDS = [
  'ped-se-idle',
  'ped-se-walk',
  'ped-ne-idle',
  'ped-ne-walk',
] as const

export type PedestrianSpriteId = (typeof PEDESTRIAN_SPRITE_IDS)[number]

export const PEDESTRIAN_SPRITES: readonly SpriteDef[] = [
  {
    id: 'ped-se-idle',
    rows: [
      '.......11.....',
      '.....133331...',
      '.....132231...',
      '.....1d22d1...',
      '.....1dddd1...',
      '......1dd1....',
      '.....1ffff1...',
      '.144444444441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.14d233332d41.',
      '.122233332221.',
      '..1444444441..',
      '..1444444441..',
      '..1444224441..',
      '...144414441..',
      '...144414441..',
      '...144414441..',
      '...1222.2221..',
      '...1111.1111..',
    ],
  },
  {
    id: 'ped-se-walk',
    rows: [
      '.......11.....',
      '.....133331...',
      '.....132231...',
      '.....1d22d1...',
      '.....1dddd1...',
      '......1dd1....',
      '.....1ffff1...',
      '.144444444441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.14d233332d41.',
      '.122233332221.',
      '..1444444441..',
      '..1444444441..',
      '..1444224441..',
      '..14441.4441..',
      '..14441.4441..',
      '..14441.1221..',
      '..12221.......',
      '..11111.......',
    ],
  },
  {
    id: 'ped-ne-idle',
    rows: [
      '.......11.....',
      '.....133331...',
      '.....133331...',
      '.....133331...',
      '.....133331...',
      '......1dd1....',
      '.....1ffff1...',
      '.144444444441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.14d233332d41.',
      '.122233332221.',
      '..1444444441..',
      '..1444444441..',
      '..1444224441..',
      '...144414441..',
      '...144414441..',
      '...144414441..',
      '...1222.2221..',
      '...1111.1111..',
    ],
  },
  {
    id: 'ped-ne-walk',
    rows: [
      '.......11.....',
      '.....133331...',
      '.....133331...',
      '.....133331...',
      '.....133331...',
      '......1dd1....',
      '.....1ffff1...',
      '.144444444441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.144233332441.',
      '.14d233332d41.',
      '.122233332221.',
      '..1444444441..',
      '..1444444441..',
      '..1444224441..',
      '..14441.4441..',
      '..14441.4441..',
      '..14441.1221..',
      '..12221.......',
      '..11111.......',
    ],
  },
]
