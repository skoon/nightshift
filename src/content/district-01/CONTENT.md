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
| Square the Ledger | `square-the-ledger` | `rent-debt` (10) | `rent-debt` full | Nothing downstream — this is the fast, self-contained one |
| A Seat at the Counter | `kudo-bond` | `kudo-trust` (8) | `kudo-trust` full | `kudo-late-shift` slot (trust≥3), `boat-story` dialogue (trust≥4), `steady-offer` dialogue (trust≥7) |
| Whose Paper This Is | `whose-paper` | `leverage` (8), `heat` (5, hidden) | `leverage` full (heat is a side risk, not required) | `signal-dig` slot (leverage≥1), `rooftop-intercept` slot (leverage≥2), all three Signal slots close at heat 5, `reveal` dialogue (leverage≥6), `heat-warning` dialogue (heat≥3), `vents-laylow` slot (heat≥1, reduces heat) |

Every clock is advanced by at least one slot outcome; `kudo-trust` is also
advanced by dialogue node effects, so no clock depends on dialogue alone.
`heat` only moves via `signal-scrub` / `signal-dig` / `rooftop-intercept` (up)
and `vents-laylow` (down). It is not part of any drive's `completeWhen`, but at
maximum (5) it closes all three Signal slots via `clockAtMost` — Ora stops
being willing to be seen with you — so the only way to resume the
investigation is to spend cycles laying low. That is the whole risk/reward of
the third drive: digging with a middling die buys leverage with heat, and heat
is paid back in dice. No game-over is tied to it; only Condition hitting 0 ends
a run, per the sim spec.

## The completable drive: Square the Ledger

This is the one built to finish in ~30 minutes of play.

- Clock `rent-debt`, 10 segments.
- One slot, `voss-oddjobs` (location `voss-office`, risk `safe`), unlocked
  immediately by picking "Put me to work" in the very first Voss
  conversation (no prior trust or cred required — zero friction to start).
- Outcome bands under `safe` risk: 1/6 negative (`rent-debt -1` — a missed
  inspection gets billed back to you), 3/6 neutral (`rent-debt +1`), 2/6
  positive (`rent-debt +2`).
- Expected progress per die spent: `(1/6)(-1) + (3/6)(1) + (2/6)(2) ≈ 1.0`
  segments per use. Filling 10 segments takes ~10 uses on average.
- Budget: spending two of the player's 1–5 dice per cycle on this slot fills
  it in roughly 5 cycles, inside the ~30-minute window and leaving the
  remaining dice for the other two threads, income, food, and rest. A player
  who dumps a whole pool into it two cycles running can finish it faster, but
  pays for those ten dice everywhere else.
- It costs no cred and needs no other resource, so it can't be blocked by a
  bad run on other slots — the one thing in the slice guaranteed completable
  regardless of how the rest of the playthrough goes.
- Filling it fires `onFill: "voss-rent-cleared"` and unlocks the `rent-cleared`
  dialogue node back at Voss's window (gated `clockAtLeast rent-debt:10`), a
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

## M9 balance pass

`tests/sim/Balance.test.ts` now plays this content through the real `Sim` with
an autoplayer on 40 seeds and asserts the arc, so the numbers below are
checked on every run of the suite rather than argued about in prose. Measured
medians for competent play: square-the-ledger cycle 2, whose-paper cycle 5,
kudo-bond cycle 9, all three by cycle 9 (p90 12).

Four numbers changed, each because the harness showed the old one wasn't
doing its job:

- **`rent-debt` 6 → 10 segments**, and `voss-oddjobs`' negative band now
  *regresses* it by 1 instead of costing energy. At 6 segments and 1.17
  expected progress per die, a player who dumped one full pool into it
  finished the entire drive on cycle 1, before meeting anyone. The Voss
  dialogue's three status gates moved with it (≤3 / 4–9 / ≥10).
- **`vents-rest` no longer restores Condition** (neutral gave +1, free). §4.1
  says Condition comes back only from rare expensive maintenance; with a free
  renewable source it was never a constraint. Its negative band now costs 1
  Condition, so parking a 1 in the vent stack is a gamble rather than a
  no-op.
- **`heat` gates the three Signal slots at 5** (`clockAtMost`). It previously
  had no mechanical effect at all, which made `vents-laylow` dead content and
  the third drive's "side risk" purely decorative.
