# NIGHTSHIFT: District 01, Lantern Sump

## World bible

**Lantern Sump** is a neighborhood built in a drained dry dock below the tide line. Pumps owned by a private utility, Sump Water Holdings, keep it dry and bill by the liter. It rains every night. The sea is on the other side of the wall and everyone can hear it.

**You** are a synthetic contractor. Your staffing agency, Brightline, went under mid-contract and left you in the Sump with a chassis lease, a firmware subscription and a rating, all still billing. You sleep behind a warm vent on the noodle row. Your inner voice is the **chassis diagnostic**: flat, literal, accidentally funny (`DIAGNOSTIC: … Recommend: …`).

**Register.** Dense and wry. People talk around what matters. Nobody is a hero; everyone is doing maintenance. No exposition dumps: the economy (leases, ratings, platforms, insurance) shows up as things done to specific people.

### Cast

| Speaker | Where | Wants | Voice |
|---|---|---|---|
| **Kudo** | Kudo's Counter, six stools under the monorail pylon | Keep his mother's pot going; get the stall relisted and the license renewed | Dry, gruff, kindness disguised as rent; never says thank you |
| **Doc Ide** | Clinic, alley behind the sign that doesn't light | Keep her ledger of favors; fix arms nobody else will | Clipped, clinical, refuses sentiment ("helping is what people call it when they want the bill to be emotional") |
| **Oye** | Pump Station 7 | Keep the station running against a utility that profits from it failing | Practical, exhausted, gallows-funny; treats pumps like animals |
| **Narrator** | — | — | Italic, present tense, short |

## Drive map

| Drive | Unlock | Clocks | Advanced by | Pushed back by | Complete |
|---|---|---|---|---|---|
| **A Seat at the Counter** (the completable thread) | always | Kudo's trust (7), Stall renewal (4) | `kudo-dishes`, `kudo-deliver` (trust); `renewal-forms`, `kiosk-review` (renewal). All need only `met-kudo`, set by the first line Kudo says. | — | trust 7 and renewal 4 → Kudo's payoff (the back-room key) |
| **Who Holds the Paper** | `met-ide` | Favors owed to Ide (6), Repo beacon (8, threat) | `ide-errand`, `ide-assist` (favors) | `laundry-signal`, `shrine-listen` lower the beacon; bad rolls on `ide-errand`, `laundry-signal`, `shrine-listen` raise it | favors 6 → `beacon-patched` |
| **High Water** | `met-oye` | Intakes cleared (6) | `pump-intake`, `pump-log`, `tenants-meeting` | — | intakes 6 → `station-holds` |
| (hidden) | — | Heat (4) | risky outcomes across the district | `rooftop-watch` | fill → `heat-boils` (−5 cred fine) |

Clock-fill events are dialogue graphs named after the clock's `onFill` (`kudo-back-room`, `stand-relisted`, `beacon-patched`, `repo-arrives`, `station-holds`, `heat-boils`); they play as soon as no panel is open. `intro` plays on a new run.

### Discovery

Kudo tips you to Ide (`heard-of-ide`) and Oye (`heard-of-oye`); both are also findable just by walking into their buildings. `beacon-read` (Ide's first talk) unlocks listening at the pylon shrine; `oye-showed-ledger` unlocks fixing the utility log.

## Locations and slots

| Location | Slots | Shop |
|---|---|---|
| The Vent | power down (energy), Sel's low-power cycle (`vent-lowpower`: safe, once a shift, the power-down's values energy 2 / energy 1 / condition −3, opens on `sel-patched` from the Spines) | — |
| Kudo's Counter | wash dishes, run bowls, carry Marrow's ice (`kudo-ice`: safe, once a shift, cred 4/3/1, opens on `marrow-supplying` from Cold Market) | bowl of broth 4¢ → +2 energy |
| Courier Depot | short-haul parcel, no-questions night run | — |
| Doc Ide's Clinic | fetch parts, hold the light | synth-skin patch 7¢ → +6 condition; full service 18¢ → +18 |
| Pump Station 7 | clear an intake, fix the utility log, fit Tide's parts (`pump-parts`: safe, usable once ever, intakes +2; opens on `tide-shipped` from the Saltworks plus `met-oye`) | — |
| Soap & Signal | fold (2 per shift), tune the repeater | — |
| The Golden Lattice | work the floor | — |
| Night-Market Row | haul crates, hawk umbrellas | skewers 2¢ → +1 energy; used charge cell 5¢ → +2 |
| Pylon Shrine | tend the shrine, listen for the beacon | — |
| The Rooftop | watch for drones (heat −1) | — |
| Tenants' Room | chase Kudo's renewal, organise the pump fund | — |
| Staffing Kiosk | platform review queue, take a gig | — |

# District 02 · Cold Market

A dense refrigerated market packed under Cold Storage 9, a cold-chain tower whose top floors belong to nobody. Blue-white light, frost on the stones, steam off the drains. The Health Office's inspectors are paid by the closure, so a warm reading is worth money to somebody.

### Cast

| Speaker | Where | Wants | Voice |
|---|---|---|---|
| **Marrow** | Marrow's Ice Bank, eleven freezers rented by the shelf | Keep the bank cold enough that the inspectors never get their one warm reading; keep shelf nine (free medicine for the stacks) open | Dry, practical, counts everything; treats freezers like a choir |

## Drive map

| Drive | Unlock | Clocks | Advanced by | Pushed back by | Complete |
|---|---|---|---|---|---|
| **Keep It Cold** | `met-marrow` (Marrow's first line) | Cooler bank repaired (8), Inspection (6, threat) | `marrow-ice`, `marrow-coils`, `tower-salvage` (cooler) | `auction-stamps`, `kiosk-appeal` lower the inspection; bad rolls on `marrow-coils`, `tower-salvage`, `auction-stamps` raise it | cooler 8 → `marrow-stocked` (sets `marrow-supplying`: Marrow's ice goes to Kudo) |

`inspection-arrives` plays when the inspection fills, wherever you are: −6 cred, −1 cooler segment, sets `inspected`. The thread carries on. The district's street chatter takes its mood from the inspection clock.

**Payoff in the Sump:** `kudo-ice` at Kudo's Counter (cred 4 / 3 / 1: payoffs pay cred, not energy), and one line from Kudo (`marrow-ice`), offered once.

## Locations and slots

| Location | Slots | Shop |
|---|---|---|
| Marrow's Ice Bank | cut and carry ice, re-gas the dead coils | — |
| Cold Storage 9 (interior) | strip coils from the dead floors (dangerous) | — |
| The Dawn Auction (arrival) | run crates, lose the bank's paperwork | — |
| Steam Row Baths | work a shift (2 per shift) | — |
| The Frost Shrine | recarve the frost saint | — |
| Health Office Kiosk | appeal Marrow's violations (dangerous) | — |

# District 03 · The Spines

Tall, narrow residential towers packed over deep alleys, green neon and laundry lines between balconies. The lifts read your tenancy rating and only stop for three stars and up; everyone else takes the stairs.

### Cast

| Speaker | Where | Wants | Voice |
|---|---|---|---|
| **Sel** | Tower 4 Lift Hall (interior) | Every lift in the tower back in service for everyone; their mother down from floor sixty-one | Wry, technical, talks to machines more kindly than to management |

## Drive map

| Drive | Unlock | Clocks | Advanced by | Pushed back by | Complete |
|---|---|---|---|---|---|
| **Going Up** | `met-sel` (Sel's first line) | Lifts back in service (8) | `sel-relay`, `lift-shaft`, `rating-appeal` | — | lifts 8 → `lifts-running` (sets `sel-patched`: Sel switches on your low-power cycle) |

The district's street chatter takes its mood from the shared Heat clock.

**Payoff in the Sump:** `vent-lowpower` at the Vent, a second place to power down with the same values (energy 2 / energy 1 / condition −3).

## Locations and slots

| Location | Slots | Shop |
|---|---|---|
| Tower 4 Lift Hall (interior, Sel) | rewire a rating relay, climb the shaft (dangerous) | — |
| Tenancy Rating Office | appeal tenants' ratings | — |
| The Noodle Stack | rinse cups | cup noodles 3¢ → +1 energy |
| Stairwell Couriers (arrival) | carry a parcel up the stairs | — |
| The Hanging Garden (open interior) | tend the tomatoes | — |
| Antenna Bar | fix the antenna splice (dangerous) | — |

# District 04 · Saltworks

Low industrial sheds and evaporation pans along the sea wall, all owned by Sump Water Holdings, the utility that bills the Sump's pumps. Orange sodium lamps and heavy fog. Behind Desalination Plant 2 is a yard of pump parts for Station 7, every requisition stamped DEFERRED.

### Cast

| Speaker | Where | Wants | Voice |
|---|---|---|---|
| **Tide** | Desalination Plant 2 (interior), shift lead on the utility's payroll | Get the deferred parts to Oye at Station 7; keep his sister's street on Fourth dry | Brusque, procedural, guilty about the coat; hides theft in paperwork |

## Drive map

| Drive | Unlock | Clocks | Advanced by | Pushed back by | Complete |
|---|---|---|---|---|---|
| **Brine** | `met-tide` (Tide's first line) | Parts set aside (6) | `plant-shift`, `plant-skim`, `yard-lift` | bad rolls on `plant-skim`, `yard-lift` (−1 parts) | parts 6 → `parts-shipped` (sets `tide-shipped`) |

The district's street chatter takes its mood from the shared Heat clock.

**Payoff in the Sump:** `pump-parts` at Pump Station 7: every band gives intakes +2 and sets `parts-fitted`, so it works once, ever. Oye gets one line (`tide-parts`), offered once.

## Locations and slots

| Location | Slots | Shop |
|---|---|---|
| Desalination Plant 2 (interior, Tide) | work a shift on the floor, skim the brine outfall (dangerous) | — |
| The Pans | rake salt | — |
| Canteen at Gate 3 | ladle soup (2 per shift) | brine soup 4¢ → +2 energy |
| The Sea Wall (arrival) | walk the wall for cracks | — |
| Sump Water Holdings Yard | lift parts over the fence (dangerous) | — |
| Fog Chapel | ring the fog bell | — |

Word count: `npm run wordcount` counts District 01 (3,939 at M6; 4,069 with the Cold Market and Saltworks payoff lines). The new districts' dialogue, as `tests/content/districts.test.ts` reports it: Cold Market 1,165, The Spines 1,051, Saltworks 967. Total: 7,252.
