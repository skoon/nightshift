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
| The Vent | power down (energy) | — |
| Kudo's Counter | wash dishes, run bowls | bowl of broth 4¢ → +2 energy |
| Courier Depot | short-haul parcel, no-questions night run | — |
| Doc Ide's Clinic | fetch parts, hold the light | synth-skin patch 7¢ → +6 condition; full service 18¢ → +18 |
| Pump Station 7 | clear an intake, fix the utility log | — |
| Soap & Signal | fold (2 per shift), tune the repeater | — |
| The Golden Lattice | work the floor | — |
| Night-Market Row | haul crates, hawk umbrellas | skewers 2¢ → +1 energy; used charge cell 5¢ → +2 |
| Pylon Shrine | tend the shrine, listen for the beacon | — |
| The Rooftop | watch for drones (heat −1) | — |
| Tenants' Room | chase Kudo's renewal, organise the pump fund | — |
| Staffing Kiosk | platform review queue, take a gig | — |

Word count: `npm run wordcount` (3,939 at M6).
