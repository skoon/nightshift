/**
 * Vite's view of `portrait-art/`.
 *
 * Kept apart from `portraitArt.ts` so the naming rules stay testable without an
 * asset graph. `?url` asks for the emitted file rather than a module, and
 * `eager` resolves the folder at build time: dropping a file in is the whole
 * publishing step, in dev and in a build alike. JPEG is listed because a
 * finished render usually arrives as one, and it is opaque, which is fine: the
 * dossier plate is a photo frame, not a cut-out.
 */

import { portraitArtFiles } from './portraitArt'

const MODULES = import.meta.glob<string>('./portrait-art/*.{png,jpg,jpeg,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
})

export const PORTRAIT_FILES: ReadonlyMap<string, string> = portraitArtFiles(MODULES)
