import {
  drawPortrait,
  isPortraitId,
  portraitBase,
  portraitExpression,
  PORTRAIT_BASES,
  PORTRAIT_CARDS,
  PORTRAIT_EXPRESSIONS,
  PORTRAIT_HEIGHT,
  PORTRAIT_IDS,
  PORTRAIT_WIDTH,
  type PortraitId,
} from '../src/content/art/portraits'
import { assert, assertEqual, test } from './harness'

/** The face patch, as authored in `portraits.ts`. Everything else is the bust. */
const PATCH = { x0: 7, x1: 17, y0: 9, y1: 15 }

interface PaintedPixel {
  readonly x: number
  readonly y: number
  readonly colour: string
}

/**
 * A context stub. A portrait is pure `fillRect`, so this is the whole canvas
 * surface without a DOM, which the suite deliberately does not have.
 */
function paint(id: PortraitId): PaintedPixel[] {
  const pixels: PaintedPixel[] = []
  const context = {
    fillStyle: '',
    fillRect(x: number, y: number, width: number, height: number): void {
      for (let dy = 0; dy < height; dy += 1) {
        for (let dx = 0; dx < width; dx += 1) {
          pixels.push({ x: x + dx, y: y + dy, colour: String(this.fillStyle) })
        }
      }
    },
    clearRect(): void {},
  }
  drawPortrait(context as unknown as CanvasRenderingContext2D, id)
  return pixels
}

/** The final colour of every coordinate, which is what the player sees. */
function colours(id: PortraitId): Map<string, string> {
  const result = new Map<string, string>()
  for (const pixel of paint(id)) result.set(`${pixel.x},${pixel.y}`, pixel.colour)
  return result
}

function insidePatch(key: string): boolean {
  const [x, y] = key.split(',').map((part) => Number.parseInt(part, 10))
  if (x === undefined || y === undefined) return false
  return x >= PATCH.x0 && x < PATCH.x1 && y >= PATCH.y0 && y < PATCH.y1
}

test('every portrait draws a bust inside its 24x30 plate', () => {
  for (const id of PORTRAIT_IDS) {
    const pixels = paint(id)
    assert(pixels.length > 200, `${id} paints a bust, not a smudge (${pixels.length} pixels)`)
    const stray = pixels.find(
      (pixel) => pixel.x < 0 || pixel.y < 0 || pixel.x >= PORTRAIT_WIDTH || pixel.y >= PORTRAIT_HEIGHT,
    )
    assert(
      stray === undefined,
      `${id} stays inside the plate (stray pixel at ${stray?.x ?? '?'},${stray?.y ?? '?'})`,
    )
  }
})

test('an expression changes the face patch and nothing else', () => {
  for (const base of PORTRAIT_BASES) {
    const calm = colours(base)
    for (const expression of PORTRAIT_EXPRESSIONS) {
      if (expression === 'calm') continue
      const other = colours(`${base}-${expression}`)
      const keys = new Set([...calm.keys(), ...other.keys()])
      const changed = [...keys].filter((key) => calm.get(key) !== other.get(key))
      assert(changed.length > 0, `${base}-${expression} has a different face`)
      const outside = changed.find((key) => !insidePatch(key))
      assert(
        outside === undefined,
        `${base}-${expression} changed ${outside ?? ''} outside the 10x6 patch, so the bust is not shared`,
      )
    }
  }
})

test('the bases are different people, not one head recoloured', () => {
  const kudo = colours('kudo')
  const stack = colours('stack')
  const keys = new Set([...kudo.keys(), ...stack.keys()])
  const differing = [...keys].filter((key) => kudo.get(key) !== stack.get(key))
  const outsideBust = differing.filter((key) => !insidePatch(key))
  assert(outsideBust.length > 100, `Kudo and the clerk differ in the bust itself (${outsideBust.length} pixels)`)
})

test('portrait ids resolve to a base and an expression', () => {
  assert(isPortraitId('kudo'), 'a bare base is an id')
  assert(isPortraitId('kudo-hard'), 'a base and expression is an id')
  assertEqual(portraitBase('kudo-hard'), 'kudo', 'the base is the part before the dash')
  assertEqual(portraitExpression('kudo-hard'), 'hard', 'the expression is the part after it')
  assertEqual(portraitExpression('kudo'), 'calm', 'a bare id is the calm face')
  assert(!isPortraitId('kudo-harding'), 'an unknown expression is not an id')
  assert(!isPortraitId('nobody'), 'an unknown base is not an id')
  assert(!isPortraitId('kudo-'), 'a trailing dash is not an id')
  assert(!isPortraitId(''), 'an empty id is not an id')
})

test('every base has a card, and the id list covers every face', () => {
  assertEqual(
    PORTRAIT_IDS.length,
    PORTRAIT_BASES.length * (PORTRAIT_EXPRESSIONS.length + 1),
    'each base is listed bare and once per expression',
  )
  for (const base of PORTRAIT_BASES) {
    const card = PORTRAIT_CARDS[base]
    assert(card.role.length > 0, `${base} has a role stamp`)
    assert(/^[0-9]{2}$/.test(card.asset), `${base} has a two-digit file number`)
  }
  for (const id of PORTRAIT_IDS) {
    assert(isPortraitId(id), `${id} is accepted by the validator it is listed in`)
  }
})
