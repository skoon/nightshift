/**
 * Bakes the code-authored sprite data into two GPU atlases.
 *
 * `texture` is the colour atlas. `glowMask` carries the neon set only, so the
 * emissive pass gets per-pixel selective bloom without a single extra authored
 * asset: a character's visor glows, their jacket does not.
 *
 * Both are nearest-filtered, mip-less and shelf-packed with 1 px of transparent
 * padding so bilinear-ish bleeding can never pull a neighbour into a sprite.
 */

import { CanvasTexture, NearestFilter, NoColorSpace } from 'three'
import { NEON_INDICES, PALETTE, TRANSPARENT } from '../content/art/palette'
import type { SpriteDef } from '../content/art/sprites'
import { registerTexture } from './TextureRegistry'

const ATLAS_WIDTH = 512
const PADDING = 1

export interface UvRect {
  readonly u0: number
  readonly v0: number
  readonly du: number
  readonly dv: number
  readonly width: number
  readonly height: number
}

interface Placement {
  readonly def: SpriteDef
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

function nextPowerOfTwo(value: number): number {
  let size = 1
  while (size < value) size *= 2
  return size
}

/** Shelf packing: tallest first, wrap at ATLAS_WIDTH. */
function pack(defs: readonly SpriteDef[]): { placements: Placement[]; height: number } {
  const sorted = [...defs].sort((a, b) => b.rows.length - a.rows.length)
  const placements: Placement[] = []
  let cursorX = 0
  let cursorY = 0
  let shelfHeight = 0

  for (const def of sorted) {
    const width = Math.max(...def.rows.map((row) => row.length))
    const height = def.rows.length

    if (cursorX + width + PADDING > ATLAS_WIDTH) {
      cursorY += shelfHeight + PADDING
      cursorX = 0
      shelfHeight = 0
    }

    placements.push({ def, x: cursorX, y: cursorY, width, height })
    cursorX += width + PADDING
    shelfHeight = Math.max(shelfHeight, height)
  }

  return { placements, height: cursorY + shelfHeight }
}

function createCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('NIGHTSHIFT: 2D canvas context unavailable for atlas bake')
  ctx.imageSmoothingEnabled = false
  return { canvas, ctx }
}

function makeTexture(canvas: HTMLCanvasElement, height: number): CanvasTexture {
  const texture = new CanvasTexture(canvas)
  texture.magFilter = NearestFilter
  texture.minFilter = NearestFilter
  texture.generateMipmaps = false
  texture.flipY = false
  texture.colorSpace = NoColorSpace
  texture.needsUpdate = true
  registerTexture(texture, ATLAS_WIDTH, height)
  return texture
}

export class Atlas {
  readonly texture: CanvasTexture
  readonly glowMask: CanvasTexture
  readonly width: number
  readonly height: number
  private readonly rects = new Map<string, UvRect>()

  constructor(defs: readonly SpriteDef[]) {
    this.width = ATLAS_WIDTH

    for (const def of defs) {
      const widths = new Set(def.rows.map((row) => row.length))
      if (widths.size > 1) {
        throw new Error(`NIGHTSHIFT: sprite "${def.id}" has ragged rows: widths ${[...widths].join(', ')}`)
      }
    }

    const { placements, height } = pack(defs)
    this.height = nextPowerOfTwo(Math.max(32, height))

    const color = createCanvas(ATLAS_WIDTH, this.height)
    const glow = createCanvas(ATLAS_WIDTH, this.height)
    glow.ctx.fillStyle = '#000000'
    glow.ctx.fillRect(0, 0, ATLAS_WIDTH, this.height)

    for (const placement of placements) {
      const { def, x, y, width, height: spriteHeight } = placement
      for (let row = 0; row < spriteHeight; row += 1) {
        const pixels = def.rows[row] ?? ''
        for (let column = 0; column < width; column += 1) {
          const index = pixels[column] ?? TRANSPARENT
          if (index === TRANSPARENT) continue

          const paletteIndex = Number.parseInt(index, 16)
          if (Number.isNaN(paletteIndex)) {
            throw new Error(
              `NIGHTSHIFT: sprite "${def.id}" row ${row} has unknown glyph "${index}" (use '.' for transparent)`,
            )
          }
          const colorValue = PALETTE[paletteIndex] ?? '#ff00ff'
          color.ctx.fillStyle = colorValue
          color.ctx.fillRect(x + column, y + row, 1, 1)

          if (NEON_INDICES.has(index)) {
            // Glow strength follows how bright the neon index is, so pale cyan
            // blooms harder than deep amber.
            glow.ctx.fillStyle = index === '8' || index === 'b' ? '#ffffff' : '#c8c8c8'
            glow.ctx.fillRect(x + column, y + row, 1, 1)
          }
        }
      }

      this.rects.set(def.id, {
        u0: x / ATLAS_WIDTH,
        v0: y / this.height,
        du: width / ATLAS_WIDTH,
        dv: spriteHeight / this.height,
        width,
        height: spriteHeight,
      })
    }

    this.texture = makeTexture(color.canvas, this.height)
    this.glowMask = makeTexture(glow.canvas, this.height)
  }

  get(id: string): UvRect {
    const rect = this.rects.get(id)
    if (rect === undefined) throw new Error(`NIGHTSHIFT: unknown sprite "${id}"`)
    return rect
  }

  has(id: string): boolean {
    return this.rects.has(id)
  }
}
