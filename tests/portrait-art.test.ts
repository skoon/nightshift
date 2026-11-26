import {
  drawPortraitPlate,
  PORTRAIT_ART_HEIGHT,
  PORTRAIT_ART_WIDTH,
  PORTRAIT_HEIGHT,
  PORTRAIT_WIDTH,
} from '../src/content/art/portraits'
import { portraitArtFiles, portraitArtUrl, PortraitArt } from '../src/content/art/portraitArt'
import { assert, assertEqual, assertThrows, test } from './harness'

const KUDO = './portrait-art/kudo.png'
const KUDO_HARD = './portrait-art/kudo-hard.png'

/**
 * A canvas stub, the same trick the portrait suite uses: the plate is pure
 * `fillRect`/`drawImage`, so this is the whole surface without a DOM.
 */
function surface(): {
  readonly calls: string[]
  readonly context: CanvasRenderingContext2D
  readonly smoothing: () => boolean
} {
  const calls: string[] = []
  const raw = {
    canvas: { width: PORTRAIT_ART_WIDTH, height: PORTRAIT_ART_HEIGHT },
    fillStyle: '',
    imageSmoothingEnabled: true,
    setTransform(): void {},
    clearRect(): void {
      calls.push('clear')
    },
    fillRect(): void {
      calls.push('rect')
    },
    drawImage(): void {
      calls.push('image')
    },
  }
  return {
    calls,
    context: raw as unknown as CanvasRenderingContext2D,
    smoothing: () => raw.imageSmoothingEnabled,
  }
}

test('a portrait file is named for the id it replaces', () => {
  const files = portraitArtFiles({ [KUDO]: '/art/kudo.png', [KUDO_HARD]: '/art/kudo-hard.png' })
  assertEqual(files.size, 2, 'both files are kept')
  assertEqual(files.get('kudo-hard'), '/art/kudo-hard.png', 'the folder and extension are dropped')
  assertEqual(
    portraitArtFiles({ './portrait-art/kudo-soft.jpg': '/art/kudo-soft.jpg' }).get('kudo-soft'),
    '/art/kudo-soft.jpg',
    'a JPEG export is a portrait too',
  )
  assertThrows(
    () => portraitArtFiles({ './portrait-art/kudo-harding.png': '/art/typo.png' }),
    'kudo-harding.png',
    'a misspelled file names itself at load',
  )
  assertThrows(
    () => portraitArtFiles({ [KUDO]: '/art/kudo.png', './portrait-art/kudo.jpg': '/art/kudo.jpg' }),
    'two files for "kudo"',
    'two files for one id are refused instead of ordered by the file system',
  )
})

test('an exact id wins, and the base covers the expressions without a file', () => {
  const files = portraitArtFiles({ [KUDO]: '/art/kudo.png', [KUDO_HARD]: '/art/kudo-hard.png' })
  assertEqual(portraitArtUrl('kudo-hard', files), '/art/kudo-hard.png', 'the exact face wins')
  assertEqual(portraitArtUrl('kudo-soft', files), '/art/kudo.png', 'the base covers its faces')
  assertEqual(portraitArtUrl('kudo', files), '/art/kudo.png', 'the bare id uses the base file')
  assertEqual(portraitArtUrl('batten', files), null, 'a speaker with no file draws procedurally')
})

test('a file is drawn once it decodes, and a late one asks for a repaint', () => {
  const files = portraitArtFiles({ [KUDO]: '/art/kudo.png' })
  const pending = new Map<string, (image: CanvasImageSource | null) => void>()
  const art = new PortraitArt(files, (url, settle) => pending.set(url, settle))

  assertEqual(art.imageFor('kudo'), null, 'nothing to draw before the file decodes')

  let repaints = 0
  art.onReady(() => {
    repaints += 1
  })
  const image = { width: 96, height: 120 } as unknown as CanvasImageSource
  pending.get('/art/kudo.png')?.(image)

  assertEqual(art.imageFor('kudo-soft'), image, 'a base file covers every expression')
  assertEqual(repaints, 1, 'the dossier is told to repaint once the file arrives')
})

test('a file that fails to decode is the same as no file', () => {
  const files = portraitArtFiles({ [KUDO]: '/art/kudo.png' })
  const pending = new Map<string, (image: CanvasImageSource | null) => void>()
  const art = new PortraitArt(files, (url, settle) => pending.set(url, settle))

  let repaints = 0
  art.onReady(() => {
    repaints += 1
  })
  pending.get('/art/kudo.png')?.(null)

  assertEqual(art.imageFor('kudo'), null, 'the glyph bust stays when the drawing will not load')
  assertEqual(repaints, 0, 'there is nothing to repaint')
})

test('the plate draws the finished file, or the glyph bust when there is none', () => {
  assertEqual(PORTRAIT_ART_WIDTH, PORTRAIT_WIDTH * 4, 'the plate is the bust at a whole 4x')
  assertEqual(PORTRAIT_ART_HEIGHT, PORTRAIT_HEIGHT * 4, 'and keeps the 4:5 the dossier shows')

  const procedural = surface()
  drawPortraitPlate(procedural.context, 'kudo', null)
  assert(procedural.calls.includes('rect'), 'the glyph bust paints its cells')
  assert(!procedural.calls.includes('image'), 'no file, no drawing')

  const finished = surface()
  drawPortraitPlate(finished.context, 'kudo', { width: 96, height: 120 } as unknown as CanvasImageSource)
  assertEqual(
    finished.calls.filter((call) => call === 'image').length,
    1,
    'the file is drawn once, into the whole plate',
  )
  assert(!finished.calls.includes('rect'), 'the file replaces the bust instead of stacking on it')
  assertEqual(finished.smoothing(), false, 'authored pixels are drawn nearest-neighbour')
})
