/**
 * Procedural speaker portraits.
 *
 * The interview settled on generated portraits rather than hand-drawn faces:
 * four speakers and a dozen expressions are not worth an art pipeline, and a
 * face built from the same 16-colour palette as the sprites always matches the
 * district. Each portrait is deterministic, drawn at 1x into a canvas the UI
 * scales up with nearest filtering.
 */

import { PALETTE } from './palette'

export const PORTRAIT_IDS = ['kudo', 'batten', 'stack', 'signal', 'player'] as const
export type PortraitId = (typeof PORTRAIT_IDS)[number]

export interface PortraitPalette {
  readonly skin: string
  readonly shadow: string
  readonly cloth: string
  readonly accent: string
  readonly eyes: string
}

const PALETTES: Readonly<Record<PortraitId, PortraitPalette>> = {
  kudo: { skin: PALETTE[13] ?? '#c9976a', shadow: PALETTE[9] ?? '#b85e12', cloth: PALETTE[4] ?? '#3d4f63', accent: PALETTE[10] ?? '#ffb347', eyes: PALETTE[11] ?? '#ffe3a3' },
  batten: { skin: PALETTE[13] ?? '#c9976a', shadow: PALETTE[15] ?? '#8a1f2f', cloth: PALETTE[2] ?? '#1b2430', accent: PALETTE[12] ?? '#c14b7a', eyes: PALETTE[8] ?? '#8df9ff' },
  stack: { skin: PALETTE[5] ?? '#5a6f85', shadow: PALETTE[6] ?? '#0f2f3a', cloth: PALETTE[3] ?? '#2a3746', accent: PALETTE[7] ?? '#2ee6d6', eyes: PALETTE[7] ?? '#2ee6d6' },
  signal: { skin: PALETTE[6] ?? '#0f2f3a', shadow: PALETTE[0] ?? '#05080c', cloth: PALETTE[1] ?? '#0f1620', accent: PALETTE[12] ?? '#c14b7a', eyes: PALETTE[8] ?? '#8df9ff' },
  player: { skin: PALETTE[13] ?? '#c9976a', shadow: PALETTE[2] ?? '#1b2430', cloth: PALETTE[1] ?? '#0f1620', accent: PALETTE[7] ?? '#2ee6d6', eyes: PALETTE[7] ?? '#2ee6d6' },
}

/** Portraits are authored on a 16x16 grid. */
export const PORTRAIT_SIZE = 16

function rect(ctx: CanvasRenderingContext2D, colour: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = colour
  ctx.fillRect(x, y, w, h)
}

/**
 * Draws at 1x; the caller scales the canvas so every pixel lands on a whole
 * number of screen pixels.
 */
export function drawPortrait(ctx: CanvasRenderingContext2D, id: PortraitId): void {
  const palette = PALETTES[id]
  ctx.clearRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE)

  // Shoulders.
  rect(ctx, palette.cloth, 2, 13, 12, 3)
  rect(ctx, palette.shadow, 2, 13, 12, 1)

  if (id === 'signal') {
    // A face that is mostly transmission: scanline bands over a dark field.
    rect(ctx, palette.skin, 3, 2, 10, 11)
    for (let y = 3; y < 12; y += 2) rect(ctx, palette.accent, 4, y, 8, 1)
    rect(ctx, palette.eyes, 4, 6, 8, 2)
    rect(ctx, palette.shadow, 3, 12, 10, 2)
    rect(ctx, palette.accent, 7, 0, 2, 2)
    return
  }

  // Head.
  rect(ctx, palette.shadow, 4, 2, 8, 1)
  rect(ctx, palette.skin, 3, 3, 10, 9)
  rect(ctx, palette.shadow, 3, 11, 10, 1)

  // Eyes (visor for the Stack clerk, plain eyes otherwise).
  if (id === 'stack') {
    rect(ctx, palette.eyes, 4, 6, 8, 2)
  } else {
    rect(ctx, palette.eyes, 5, 6, 2, 2)
    rect(ctx, palette.eyes, 9, 6, 2, 2)
  }

  // Nose and mouth.
  rect(ctx, palette.shadow, 7, 8, 2, 2)
  rect(ctx, palette.shadow, 6, 10, 4, 1)

  // Headgear, one silhouette per speaker.
  if (id === 'kudo') {
    rect(ctx, palette.accent, 3, 1, 10, 2)
    rect(ctx, palette.accent, 2, 2, 2, 2)
    rect(ctx, palette.cloth, 3, 12, 10, 2)
  } else if (id === 'batten') {
    rect(ctx, palette.accent, 2, 1, 12, 1)
    rect(ctx, palette.accent, 6, 0, 4, 1)
    rect(ctx, palette.shadow, 3, 12, 10, 2)
  } else {
    // Player: low visor and hood.
    rect(ctx, palette.cloth, 2, 0, 12, 3)
    rect(ctx, palette.cloth, 1, 3, 2, 8)
    rect(ctx, palette.cloth, 13, 3, 2, 8)
    rect(ctx, palette.accent, 4, 3, 8, 1)
    rect(ctx, palette.shadow, 3, 12, 10, 2)
  }

  // A rim light on the cheek so the face reads against the dark box.
  rect(ctx, palette.accent, 2, 5, 1, 5)
}

export function isPortraitId(value: string): value is PortraitId {
  return (PORTRAIT_IDS as readonly string[]).includes(value)
}
