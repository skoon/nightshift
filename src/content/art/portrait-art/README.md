# Portrait art drop folder

One image per portrait, named for the id in `src/content/art/portraits.ts`. PNG,
JPEG and WebP all work, and the folder is the manifest: the game globs it at
build time, so there is nothing to register, and replacing or deleting a file is
the whole update.

| file | replaces |
|---|---|
| `kudo.png` | `kudo`, `kudo-calm`, `kudo-hard`, `kudo-soft` |
| `kudo-hard.png` | `kudo-hard` only, and it wins over `kudo.png` |
| `signal.png` | every `signal` expression |

- Author at **96x120** (4:5, the size the dossier shows) or a whole fraction of
  it — 48x60, 24x30 — so every pixel lands on the screen grid. Any other shape
  is stretched to the plate.
- A PNG may keep the background transparent where the bust is; a JPEG is opaque
  and fills the plate, which reads as a framed photo rather than a cut-out.
- One file per id. Two extensions for the same id (`kudo.png` and `kudo.jpg`) is
  a load error, because picking one silently would be a coin toss.
- Art is composited nearest-neighbour, so painted pixel edges stay hard. Don't
  pre-sharpen for the screen.
- An id with no file, or a file that fails to decode, draws the procedural bust
  from `portraits.ts`. That is the fallback, not an error.
- A file whose name is not a portrait id fails at load with the file named,
  which is cheaper than finding the typo inside a conversation.
- Press **P** in dev for the contact sheet: every id, drawn through the dossier's
  plate, marked `file` or `glyph`. It is how a finished drawing is checked
  without walking to the speaker who uses it.
