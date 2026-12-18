# Districts 02–04: design

## Intent

Today the game is one block: District 01, Lantern Sump. The map lists three more districts as
"not in this build". Scott wants them playable so the city feels bigger than one block, and so
there is somewhere new to go once the Counter thread is done.

This goes past the original brief, whose non-goals include "More than one district". Scott has
decided to do it anyway.

## What the player gets

- **The map's district list becomes travel.**
  - Press M, pick District 02 · Cold Market, 03 · The Spines or 04 · Saltworks. The screen fades
    and you arrive at that district's arrival point.
  - All three are open from the start.
  - The mini-map shows the district you're in, with its own places marked: known places show
    their key, unknown ones show "?".
  - The "places you know" list shows the current district's known places, so the number keys
    travel within it.
- **One body, one night.** Condition, energy, cred, dice and the shift clock carry across
  districts. Travel is free, like walking ("movement is free, action is scarce").
- **Each new district:**
  - has its own seed, street layout and night look;
  - has about **6 places** with jobs built on the existing dice-slot rules;
  - has **1–2 interiors**;
  - has **one named person** with a short story thread of about 1,000 words, tracked as a drive
    on the HUD;
  - has its own street chatter matched to its mood.
- **Payoffs reach back to the Sump.** Each thread ends in something useful at home, so the
  districts feed the main game instead of sitting beside it.
  - Each payoff is a **new job in the Sump**, unlocked by a flag the thread sets.
  - It is built from the existing slot rules, so it needs no new mechanic and its rewards stay
    inside the balance bands.

### The three districts (proposals, for Scott to correct)

| District | Look | Person | Thread (drive) | Payoff |
|---|---|---|---|---|
| **02 · Cold Market** | Dense refrigerated stalls under a cold-storage tower; blue-white light, frost on the ground, steam | **Marrow**, a fishmonger keeping a failing freezer bank alive before an inspection | *Keep It Cold*: a cooler-repair clock, plus an inspection threat clock | Marrow starts supplying Kudo. **Kudo's Counter gains "unload Marrow's ice"**, a safe slot paid in broth (energy) and cred |
| **03 · The Spines** | Tall, narrow towers and deep alleys; green neon; long elevator queues | **Sel**, a lift tech who keeps the tower elevators running for tenants the rating system has locked out | *Going Up*: a lift-access clock | Sel patches your firmware. **The Vent gains "low-power cycle"**, a safe slot that restores more energy than "power down" |
| **04 · Saltworks** | Low industrial sheds and evaporation pans at the sea wall; orange sodium lamps, heavy fog | **Tide**, a shift lead at a desalination plant owned by Sump Water Holdings, the same utility that runs the Sump's pumps | *Brine*: a parts clock | Tide sends parts to Pump Station 7. **The station gains "fit Tide's parts"** (needs `met-oye`): its intakes clock advances by 2, usable once |

## Goals, non-goals, anti-goals

**Goals**
- Three playable districts that each feel like a different place.
- Each new person's thread can be completed in about 3–5 shifts of focused play.
- Old saves keep working.
- The frame budget holds.

**Non-goals**
- No new mechanics: districts use the existing locations, slots, clocks, drives, dialogue,
  interiors and shops.
- No district-specific weather systems (the rain is citywide).
- NPCs don't move between districts, and there are no cross-district schedules.
- No more than about 6 places per district.
- No new dependencies.

**Anti-goals**
- A district that is a reskin with nothing worth doing.
- A payoff that trivialises the Counter thread or the starvation pressure.
- A travel load slow enough to break flow.
- Losing a player's run when the save format changes.

### Rules settled with the builder check

- **Clocks move only through job outcomes and events, as today.** Nothing ticks just because a
  shift passes or because you're in another district.
- **Threat clocks never lose a thread.** A threat clock such as Cold Market's inspection works
  like the Sump's repo beacon: when it fills, a penalty event plays (a fine, a condition hit, a
  lost segment), and the thread carries on.
- **A payoff job unlocks once and stays.**
  - If the clock it feeds is already full, the job still pays its resources and the clock stays
    full.
  - If "fit Tide's parts" fills Oye's intakes, `station-holds` plays as normal. It is gated on
    `met-oye`, so you have met Oye.
  - Kudo and Oye each get one short line acknowledging the new supply. That is the only Sump
    writing that changes.
- **No gating.** All three districts are open from turn one. Jobs in the new districts pay inside
  the same risk bands as the Sump. Dice are the scarce thing, so more places don't mean more
  income. The balance test gains a policy that also works the new districts' jobs and must keep
  the same bands.
- **Travel:**
  - The map opens anywhere it opens today: on the street or indoors, but never during a
    conversation or a scene change.
  - You always arrive at the district's arrival point. That includes going back to District 01,
    where you arrive at the Vent.
  - Number-key travel stays within the current district.
- **Old saves:**
  - v1 → v2 sets `district: "district-01"`.
  - Clocks, drives and flags from the new districts that a save doesn't mention start at their
    defaults. Saves that name ids the build doesn't know still fail loudly, as today.
- **The content loader becomes a registry.** One index loads every `district-0N` folder plus a
  shared folder (`balance.json`). Tests that import `district-01` directly may be updated.
- **Writing** follows CONTENT.md's register. Scott reviews it in the diff like any other change.

## Constraints

- **Brief rules still hold:**
  - 30 FPS on Iris Xe, 480×270 render;
  - TypeScript strict with no `any`;
  - procedural art and synthesized audio;
  - barks are never load-bearing;
  - at most one batched bark request per district load and 8 per session.
- **Ids are unique across districts.** Clock, drive, flag and location ids live in one sim
  namespace. Validation fails loudly on a duplicate.
- **The Counter balance test must keep its bands** (median completion 7–12, under 5% early deaths).
  The new payoffs are checked against them.
- **District generation stays under 400 ms**, and a travel fade completes in about a second on
  this machine.

## Approaches

**Depth.** Scott chose *smaller real districts* (about 6 places and one short thread each).
- **Full districts like 01** (12 places, three threads, about 4,000 words each) was rejected as
  roughly 12,000 words of writing.
- **Streets only** was rejected as empty.

**How districts load** (builder's recommendation):
1. **One district in memory at a time; regenerate on travel (picked).** Same memory and GPU cost
   as today. Generation is seeded and under 400 ms, and the atlases are shared.
2. **Generate all four at start.** Instant travel, but four times the GPU memory and a slower
   first load.
3. **One connected city.** Doesn't match the fast-travel seam the brief asked for, and would need
   streaming.

## The decided how

- **Content per district** lives in its own folder, `src/content/district-0N/`, with the same
  file shapes as district-01:
  - `district.json` (seed, layout, props, glow);
  - `atmosphere.json` (time-of-day look);
  - `locations.json`, `slots.json`, `clocks.json`, `drives.json`, `flags.json`;
  - `interiors/`, `dialogue/`, `barks.json`, `speakers.json`.
- **One sim, merged content.**
  - All four districts' slots, clocks, drives and locations merge into one `SimContent` at load,
    so a clock or drive works wherever you stand.
  - `balance.json` stays single and global (it's in district-01 today; it moves to a shared
    content folder).
- **The current district is game state.**
  - The save gets a `district` field: save version 2, with a v1 → v2 migration that sets
    `district-01`.
  - Player position and return plot are in that district's coordinates.
  - `discovered` stays one global set, because ids are unique.
- **Travel** goes through the scene manager's fade.
  - The old district view is disposed and the new one generated.
  - The player is placed at the district's arrival plot (its `spawnPlot`).
  - The mini-map image is cached per district.
- **Barks** are pooled per district with that district's mood and archetypes.
  - Each pool is loaded once per session, so revisiting a district makes no new request.
  - The 8-per-session cap still applies.
- **Art**: three new named characters (look and portrait) added to the procedural art. Sign
  texts and colours can vary per district.
- **Writing** follows CONTENT.md's register. CONTENT.md gets a section per district: cast, drive
  map, locations and slots.

## Build order

1. **Engine:** multiple districts, merged content, travel, save v2, per-district mini-map and
   barks. District 02 ships as a placeholder with one place, enough to prove travel.
2. **District 02 · Cold Market**, end to end: layout, look, places, interior, Marrow's thread,
   payoff.
3. **District 03 · The Spines.**
4. **District 04 · Saltworks.**

Each step ends green: the suite, the build, and a browser check.

## Left to the builder

- Exact layout parameters, colours and keyframes per district.
- Slot outcome tables.
- Clock segment counts (within "3–5 shifts").
- Bark text.
- Interior layouts.
- Character looks.
- Where each district's arrival point sits.
