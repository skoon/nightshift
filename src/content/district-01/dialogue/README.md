# Dialogue content

One JSON file per thread. `speaker`, `text`, `choices`, `requires` and `effects`
are described in `src/narrative/DialogueSchema.ts`; this note covers the one
field that points outside the file.

## `portrait`

A graph sets `portrait` once and every node inherits it. A node may override it,
which is how an expression is picked:

```json
"start": { "portrait": "kudo-hard", "text": "You're late." }
```

The id is `<base>` or `<base>-<expression>`. A bare base means `calm`.

| base | who | role |
|---|---|---|
| `kudo` | Kudo, noodle counter | Counter |
| `batten` | Inspector Batten | Inspector |
| `stack` | the Sleep Stack clerk | Clerk |
| `signal` | the relay | Relay |
| `player` | the player | Unfiled |

Expressions: `calm`, `hard`, `soft` — so `kudo`, `kudo-calm`, `kudo-hard`,
`kudo-soft`.

The art lives in `src/content/art/portraits.ts`: a 24x30 glyph bust per base
plus a 10x6 face patch per expression. The parser rejects an id that is not in
that table at load, with the failing JSON path, so a typo is a startup error and
not a portrait of somebody else.

## Pre-rendered portraits

Finished art goes in `src/content/art/portrait-art/`, named for the id it
replaces: `kudo.png` covers every Kudo expression, `kudo-hard.png` covers only
the hard face and wins over the base file. The folder is globbed at build time,
so a PNG is the whole publishing step, and anything without a file keeps drawing
the glyph bust. Sizes and rules are in that folder's README.
