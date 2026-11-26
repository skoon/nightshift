/**
 * Authored speaker portraits.
 *
 * Same idiom as every sprite in the project: rows of palette glyphs, as data.
 * A portrait is a 24x30 bust plus a 10x6 face patch composited at a fixed
 * offset, so an expression is six short rows instead of a second bust, and
 * every expression stays in register with the head it sits on.
 *
 * The three values that do the work are the same ones the sprites use: a rim
 * light on one cheek, a dark side on the other, and the collar line. A face
 * here is not a drawing of a head, it is a lit surface at 4x.
 */

import { PALETTE, TRANSPARENT } from './palette'
import { fail } from '../../sim/Validation'

export const PORTRAIT_BASES = ['kudo', 'batten', 'stack', 'signal', 'player'] as const
export type PortraitBase = (typeof PORTRAIT_BASES)[number]

export const PORTRAIT_EXPRESSIONS = ['calm', 'hard', 'soft'] as const
export type PortraitExpression = (typeof PORTRAIT_EXPRESSIONS)[number]

/** `kudo` is the calm face; `kudo-hard` is the same head with a different patch. */
export type PortraitId = PortraitBase | `${PortraitBase}-${PortraitExpression}`

export const PORTRAIT_WIDTH = 24
export const PORTRAIT_HEIGHT = 30

/**
 * The dossier shows the plate at 4x. A finished portrait file is authored at
 * that size, so the drawing lands on the screen without resampling, while the
 * glyph bust is drawn at 1x and scaled by the same whole number.
 */
const PLATE_SCALE = 4
export const PORTRAIT_ART_WIDTH = PORTRAIT_WIDTH * PLATE_SCALE
export const PORTRAIT_ART_HEIGHT = PORTRAIT_HEIGHT * PLATE_SCALE

/** The face patch sits over the eyes, nose and mouth of every bust. */
const PATCH_X = 7
const PATCH_Y = 9
const PATCH_WIDTH = 10
const PATCH_HEIGHT = 6

/** The line under a face on a dialogue dossier: what this person is, and their file number. */
export interface PortraitCard {
  readonly role: string
  readonly asset: string
}

export const PORTRAIT_CARDS: Readonly<Record<PortraitBase, PortraitCard>> = {
  kudo: { role: 'Counter', asset: '03' },
  batten: { role: 'Inspector', asset: '02' },
  stack: { role: 'Clerk', asset: '01' },
  signal: { role: 'Relay', asset: '04' },
  player: { role: 'Unfiled', asset: '00' },
}

interface PortraitDef {
  readonly base: readonly string[]
  readonly faces: Readonly<Record<PortraitExpression, readonly string[]>>
}

const PORTRAITS: Readonly<Record<PortraitBase, PortraitDef>> = {
  // Cap brim low, coat collar up, amber. The rim light comes from below, like a
  // counter lamp, so the pale edge is on the chin and the shoulder, not the brow.
  kudo: {
    base: [
      '........................',
      '........................',
      '.......2222222222.......',
      '......222222222222......',
      '.....22222222222222.....',
      '....aaaaaaaaaaaaaaaa....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '.....ddddddddddddd9.....',
      '......ddddddddddd9......',
      '.......ddddddddd9.......',
      '.........ddddd9.........',
      '.........ddddd9.........',
      '........11333311........',
      '.......1133333311.......',
      '......113333333311......',
      '.....14333333333341.....',
      '....1433333333333341....',
      '...143333333333333341...',
      '...143333333333333341...',
      '...113333333333333311...',
    ],
    faces: {
      calm: [
        '..22..22..',
        '..11..11..',
        '..........',
        '....99....',
        '...1111...',
        '..........',
      ],
      hard: [
        '...2..2...',
        '..21..12..',
        '..11..11..',
        '....99....',
        '...1111...',
        '..........',
      ],
      soft: [
        '..22..22..',
        '..1b..b1..',
        '..11..11..',
        '....99....',
        '....11....',
        '..........',
      ],
    },
  },

  // Wider jaw, uniform collar, magenta trim. A face that has already decided
  // something about you: no brim, heavy brow, one scar pixel.
  batten: {
    base: [
      '........................',
      '......111111111111......',
      '.....11111111111111.....',
      '....1111111111111111....',
      '....1111111111111111....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '....1dddddddddddddd1....',
      '.....1dddddddddddd1.....',
      '.........ddddd9.........',
      '.........ddddd9.........',
      '......666666666666......',
      '.....66666666666666.....',
      '....6666666666666666....',
      '...c6666666666666666c...',
      '..cc6666666666666666cc..',
      '..66666666666666666666..',
      '..66666666666666666666..',
      '..11111111111111111111..',
    ],
    faces: {
      calm: [
        '..22..22..',
        '..11..11..',
        '..........',
        '....99....',
        '...1111...',
        '........f.',
      ],
      hard: [
        '.22....22.',
        '..11..11..',
        '..1....1..',
        '....99....',
        '...1111...',
        '..........',
      ],
      soft: [
        '..22..22..',
        '..1b..b1..',
        '..........',
        '....99....',
        '....11....',
        '..........',
      ],
    },
  },

  // A visor band instead of eyes, and a face in the concrete ramp: this is the
  // Stack's clerk, and her face is made of the same grid as her screen.
  stack: {
    base: [
      '........................',
      '.......1111111111.......',
      '......111111111111......',
      '.....11111111111111.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.....17777777777771.....',
      '.....17777777777771.....',
      '.....17777777777771.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.....15555555555551.....',
      '.......1555555551.......',
      '........15555551........',
      '.........155551.........',
      '.........155551.........',
      '.........155551.........',
      '........66666666........',
      '.......6666666666.......',
      '......666666666666......',
      '.....46666666666664.....',
      '....4466666666666644....',
      '....6666666666666666....',
      '....6666666666666666....',
      '....1111111111111111....',
    ],
    faces: {
      calm: [
        '..88..88..',
        '..8....8..',
        '..........',
        '..........',
        '..........',
        '..........',
      ],
      hard: [
        '8888888888',
        '8888888888',
        '..........',
        '..........',
        '..........',
        '..........',
      ],
      soft: [
        '..8....8..',
        '..........',
        '..........',
        '..........',
        '..........',
        '..........',
      ],
    },
  },

  // No face at all: a dark field with scanline bands, an eye line, and one
  // two-pixel artefact that does not line up with anything.
  signal: {
    base: [
      '........................',
      '......111111111111......',
      '.....11111111111111.....',
      '....1111111111111111....',
      '....1000000000000001....',
      '....100b000000000001....',
      '....1777777777777771....',
      '....1000000000000001....',
      '....1000000000000001....',
      '....1888888888888881....',
      '....1888888888888881....',
      '....1000000000000001....',
      '....1777777777777771....',
      '....1000000000000001....',
      '....1000000000000001....',
      '....1777777777777771....',
      '....1000000000000001....',
      '....1000000000000001....',
      '.....10000000000001.....',
      '......100000000001......',
      '......100000000001......',
      '.......1000000001.......',
      '........77777777........',
      '.......1777777771.......',
      '......177777777771......',
      '.....11777777777711.....',
      '....1177777777777711....',
      '....1777777777777771....',
      '....1000000000000001....',
      '....1111111111111111....',
    ],
    faces: {
      calm: [
        '..........',
        '..........',
        '..........',
        '..........',
        '..........',
        '..........',
      ],
      hard: [
        'cccccccccc',
        'cccccccccc',
        '..........',
        '..........',
        '..........',
        '..........',
      ],
      soft: [
        'bbbbbbbbbb',
        'bbbbbbbbbb',
        '..........',
        '..........',
        '..........',
        '..........',
      ],
    },
  },

  // Hood, low visor, cyan. Seen from the same angle as everyone else, so the
  // player is a peer in the conversation and not a camera.
  player: {
    base: [
      '........................',
      '......333333333333......',
      '.....33333333333333.....',
      '....3322222222222233....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3227777777777223....',
      '....3227777777777223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '....3222222222222223....',
      '.....32222222222223.....',
      '......322222222223......',
      '.........2dddd2.........',
      '.........2dddd2.........',
      '........11111111........',
      '.......1111111111.......',
      '......111111111111......',
      '.....81111111111118.....',
      '....8811111111111188....',
      '....1111111111111111....',
      '....1111111111111111....',
      '....1111111111111111....',
    ],
    faces: {
      calm: [
        '..........',
        '..........',
        '..88..88..',
        '..........',
        '..........',
        '..........',
      ],
      hard: [
        '..........',
        '..........',
        '8888888888',
        '8888888888',
        '..........',
        '..........',
      ],
      soft: [
        '..........',
        '..........',
        '...8..8...',
        '..........',
        '..........',
        '..........',
      ],
    },
  },
}

/** A resolved id always has a base; a raw string may not, which is what `isPortraitId` checks. */
export function portraitBase(id: PortraitId): PortraitBase
export function portraitBase(id: string): PortraitBase | null
export function portraitBase(id: string): PortraitBase | null {
  const base = id.split('-')[0] ?? ''
  return (PORTRAIT_BASES as readonly string[]).includes(base) ? (base as PortraitBase) : null
}

export function portraitExpression(id: string): PortraitExpression {
  const dash = id.indexOf('-')
  if (dash === -1) return 'calm'
  const expression = id.slice(dash + 1)
  return (PORTRAIT_EXPRESSIONS as readonly string[]).includes(expression)
    ? (expression as PortraitExpression)
    : 'calm'
}

export function isPortraitId(value: string): value is PortraitId {
  if (portraitBase(value) === null) return false
  const dash = value.indexOf('-')
  if (dash === -1) return true
  return (PORTRAIT_EXPRESSIONS as readonly string[]).includes(value.slice(dash + 1))
}

/** All ids a writer can put in `"portrait"`, base ids first. */
export const PORTRAIT_IDS: readonly PortraitId[] = PORTRAIT_BASES.flatMap((base) => [
  base,
  ...PORTRAIT_EXPRESSIONS.map((expression) => `${base}-${expression}` as const),
])

function paintRows(
  ctx: CanvasRenderingContext2D,
  rows: readonly string[],
  originX: number,
  originY: number,
): void {
  for (let y = 0; y < rows.length; y += 1) {
    const row = rows[y]
    if (row === undefined) continue
    for (let x = 0; x < row.length; x += 1) {
      const glyph = row[x]
      if (glyph === undefined || glyph === TRANSPARENT) continue
      const colour = PALETTE[Number.parseInt(glyph, 16)]
      if (colour === undefined) continue
      ctx.fillStyle = colour
      ctx.fillRect(originX + x, originY + y, 1, 1)
    }
  }
}

/**
 * Draws at 1x into a 24x30 canvas; the UI scales it by a whole number so every
 * authored pixel lands on the screen grid.
 */
export function drawPortrait(ctx: CanvasRenderingContext2D, id: PortraitId): void {
  const base = portraitBase(id) ?? 'player'
  const def = PORTRAITS[base]
  ctx.clearRect(0, 0, PORTRAIT_WIDTH, PORTRAIT_HEIGHT)
  paintRows(ctx, def.base, 0, 0)
  paintRows(ctx, def.faces[portraitExpression(id)], PATCH_X, PATCH_Y)
}

/**
 * Paints the dossier plate: the finished drawing when one covers the id, the
 * glyph bust when none does. A file is drawn nearest-neighbour across the whole
 * plate, so authored pixels are never filtered; the procedural path is scaled
 * by a whole number, which keeps its 24x30 art on the screen grid.
 */
export function drawPortraitPlate(
  ctx: CanvasRenderingContext2D,
  id: PortraitId,
  artwork: CanvasImageSource | null = null,
): void {
  const width = ctx.canvas.width
  const height = ctx.canvas.height
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, width, height)

  if (artwork !== null) {
    ctx.drawImage(artwork, 0, 0, width, height)
    return
  }

  const scale = width / PORTRAIT_WIDTH
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  drawPortrait(ctx, id)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

/**
 * Art as data still has to tile. A row that is one glyph short is invisible in
 * review and obvious on screen, so it is rejected at load instead.
 */
function checkRows(rows: readonly string[], height: number, width: number, path: string): void {
  if (rows.length !== height) fail(`${path} has ${rows.length} rows, expected ${height}`)
  rows.forEach((row, index) => {
    if (row.length !== width) fail(`${path} row ${index} is ${row.length} glyphs wide, expected ${width}`)
    if (!/^[0-9a-f.]+$/.test(row)) fail(`${path} row ${index} has a glyph outside 0-f and .`)
  })
}

for (const base of PORTRAIT_BASES) {
  const def = PORTRAITS[base]
  checkRows(def.base, PORTRAIT_HEIGHT, PORTRAIT_WIDTH, `portrait "${base}"`)
  for (const expression of PORTRAIT_EXPRESSIONS) {
    checkRows(def.faces[expression], PATCH_HEIGHT, PATCH_WIDTH, `portrait "${base}-${expression}" face patch`)
  }
}
