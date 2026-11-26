/**
 * Pre-rendered portrait art.
 *
 * A portrait is finished in whatever tool is best and dropped into
 * `portrait-art/` under the id it stands for. Nothing else names it: the folder
 * is the manifest, so a file appears in the game on the next reload and
 * deleting it puts the glyph bust back.
 *
 * Two rules make a half-finished folder usable:
 *
 *  - `kudo.png` covers every expression of Kudo; `kudo-hard.png` covers only the
 *    hard face. The exact id wins, the base fills in the rest, so the first
 *    drawing of a speaker is immediately usable and expressions can follow one
 *    at a time.
 *  - A file that does not decode is the same as no file. The conversation still
 *    opens on the procedural bust, because a missing drawing must never become
 *    a missing scene.
 *
 * The URLs come from `portraitFiles.ts`, the one module that knows about Vite's
 * asset graph; everything here is plain data so the suite can test it without a
 * browser.
 */

import { fail } from '../../sim/Validation'
import { isPortraitId, portraitBase, type PortraitId } from './portraits'

/** How a file becomes an image. Injectable so the suite can settle it by hand. */
export type PortraitLoader = (url: string, settle: (image: CanvasImageSource | null) => void) => void

/**
 * The id a file stands for: its name without the extension. An unknown name is
 * a typo in the one place a typo is otherwise silent, so it fails at load with
 * the file named.
 */
export function portraitArtStem(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const stem = name.replace(/\.[^.]+$/, '')
  if (!isPortraitId(stem)) {
    fail(`portrait art "${name}" is not a portrait id (see content/art/portraits.ts)`)
  }
  return stem
}

/**
 * Folder contents as a stem-to-URL map, from the glob's path-to-asset pairs. Two
 * files for one id are ambiguous, and the file system order would decide
 * silently, so that is a load error instead.
 */
export function portraitArtFiles(paths: Readonly<Record<string, string>>): ReadonlyMap<string, string> {
  const files = new Map<string, string>()
  const sources = new Map<string, string>()
  for (const [path, url] of Object.entries(paths)) {
    const id = portraitArtStem(path)
    const previous = sources.get(id)
    if (previous !== undefined) fail(`portrait art has two files for "${id}": ${previous} and ${path}`)
    sources.set(id, path)
    files.set(id, url)
  }
  return files
}

/** Exact id first, then the speaker's base. Null means the glyph bust draws. */
export function portraitArtUrl(id: string, files: ReadonlyMap<string, string>): string | null {
  const exact = files.get(id)
  if (exact !== undefined) return exact
  const base = portraitBase(id)
  return base === null ? null : (files.get(base) ?? null)
}

/**
 * The browser edge. `settle` runs after decode, so a file that arrives late is
 * drawn on the next repaint and never onto a blank plate.
 */
function loadPortraitImage(url: string, settle: (image: CanvasImageSource | null) => void): void {
  const image = new Image()
  image.addEventListener('load', () => settle(image))
  image.addEventListener('error', () => settle(null))
  image.src = url
}

export class PortraitArt {
  private readonly files: ReadonlyMap<string, string>
  private readonly images = new Map<string, CanvasImageSource>()
  private readonly listeners = new Set<() => void>()

  constructor(files: ReadonlyMap<string, string>, load: PortraitLoader = loadPortraitImage) {
    this.files = files
    // One request per file, not per id: a base file answers for its expressions.
    for (const url of new Set(files.values())) {
      load(url, (image) => {
        if (image === null) return
        this.images.set(url, image)
        for (const listener of this.listeners) listener()
      })
    }
  }

  /** The file this id resolves to, before it has decoded. */
  urlFor(id: string): string | null {
    return portraitArtUrl(id, this.files)
  }

  /** The drawing for this id, once it has decoded; null means procedural. */
  imageFor(id: PortraitId): CanvasImageSource | null {
    const url = this.urlFor(id)
    return url === null ? null : (this.images.get(url) ?? null)
  }

  /** Covers the gap between opening a dossier and the file finishing decode. */
  onReady(listener: () => void): void {
    this.listeners.add(listener)
  }
}
