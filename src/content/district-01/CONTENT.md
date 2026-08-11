# District 01 — Content Map

The Ninth Tier. One residential-and-market stack, one broke synthetic contractor,
three people worth talking to. 12 locations, 18 slots, 4 clocks, 3 drives, 3
dialogue threads (37 nodes, ~4,025 words of authored text).

## The three threads

| Thread | File | Speaker | Internal voice | Location(s) |
|---|---|---|---|---|
| Kudo | `dialogue/kudo.json` (id `kudo-thread`) | Kudo, ex-fishing-co-op cook | Appetite | `kudo-noodle` |
| Voss | `dialogue/voss.json` (id `voss-thread`) | Voss, building collections agent | The Ledger | `voss-office` |
| Signal | `dialogue/signal.json` (id `signal-thread`) | Ora Chen, data broker | Static | `signal-booth`, `rooftop` |

Each thread is one hub graph (`start`) with gated deep-dive branches that
unlock as the relevant clock rises — a returning-visitor pattern rather than
a linear script, matching how the player will revisit these three locations
across many cycles.

**Narrative spine:** the three threads interlock. Kudo's boat-story reveals
Halcyon Trust financed the automated fishing fleet that displaced his co-op.
Voss collects rent on behalf of Baumgard Holdings, a property trust he
himself can't get past six layers of holding companies to reach. Ora's
`reveal` node (gated on `leverage:6`) ties both off: Baumgard quietly bought
the servicing rights on the player's own Halcyon sleeve-lease eighteen months
ago — the landlord and the body-lease holder are the same spreadsheet. That's
the "economic, not ballistic" cyberpunk beat the brief asks for: no reveal
requires a gun, just a paper trail.

## Drives → clocks → gates

| Drive | id | Clocks | Completes when | Gates |
|---|---|---|---|---|
| Square the Ledger | `square-the-ledger` | `rent-debt` (6) | `rent-debt` full | Nothing downstream — this is the fast, self-contained one |
| A Seat at the Counter | `kudo-bond` | `kudo-trust` (8) | `kudo-trust` full | `kudo-late-shift` slot (trust≥3), `boat-story` dialogue (trust≥4), `steady-offer` dialogue (trust≥7) |
| Whose Paper This Is | `whose-paper` | `leverage` (8), `heat` (5, hidden) | `leverage` full (heat is a side risk, not required) | `signal-dig` slot (leverage≥1), `rooftop-intercept` slot (leverage≥2), `reveal` dialogue (leverage≥6), `heat-warning` dialogue (heat≥3), `vents-laylow` slot (heat≥1, reduces heat) |

Every clock is advanced by at least one slot outcome; `rent-debt`, `kudo-trust`,
and `leverage` are also advanced by specific dialogue node effects, so no
clock depends on dialogue alone. `heat` only moves via `signal-scrub` /
`signal-dig` / `rooftop-intercept` (up) and `vents-laylow` (down) — it never
gates the drive's completion, it just makes the investigation slots
progressively riskier flavor-wise (no hard game-over is tied to it; only
Condition hitting 0 ends a run, per the sim spec).

## The completable drive: Square the Ledger

This is the one built to finish in ~30 minutes of play.

- Clock `rent-debt`, 6 segments.
- One slot, `voss-oddjobs` (location `voss-office`, risk `safe`), unlocked
  immediately by picking "Put me to work" in the very first Voss
  conversation (no prior trust or cred required — zero friction to start).
- Outcome bands under `safe` risk: 1/6 negative (no progress), 3/6 neutral
  (`rent-debt +1`), 2/6 positive (`rent-debt +2`).
- Expected progress per die spent: `(1/6)(0) + (3/6)(1) + (2/6)(2) ≈ 1.17`
  segments per use. Filling 6 segments takes ~5 uses on average.
- Budget: even spending only **one** of the player's 1–5 dice per cycle on
  this slot, it fills in roughly 5–7 cycles, comfortably inside the 8–12
  cycle / ~30-minute window, leaving the remaining dice free for the other
  two threads, income, food, and rest.
- It costs no cred and needs no other resource, so it can't be blocked by a
  bad run on other slots — the one thing in the slice guaranteed completable
  regardless of how the rest of the playthrough goes.
- Filling it fires `onFill: "voss-rent-cleared"` and unlocks the `rent-cleared`
  dialogue node back at Voss's window (gated `clockAtLeast rent-debt:6`), a
  short warm beat plus an optional `voss-personal` deep-cut.

## Cross-check performed

A throwaway script (`/tmp/.../scratchpad/verify.js`, not committed) parses
all seven JSON files and asserts:
- every slot's `location` exists in `locations.json`
- every clock referenced by a slot outcome, slot `unlockIf`, drive, or
  dialogue node/requirement exists in `clocks.json`
- every drive's `completeWhen` clock is actually advanced by at least one
  slot or dialogue effect (no softlocks)
- every dialogue `to` edge resolves to a node in the same file (no dangling
  edges)
- every node is terminal (`end: true`), has `choices`, or has a `to`
- every node is reachable from `start` via BFS
- `requires`/`effects` objects only use fields defined on `Requirement` /
  `Effects` in `src/sim/types.ts`

Result: 0 errors. Total dialogue+choice word count: **4,025**.
