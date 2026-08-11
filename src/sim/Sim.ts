/**
 * Facade: owns the RunState and wires DicePool/Resources/Clocks/Drives/
 * Slots/Cycle together. This is the only sim/ export ui/render code should
 * touch. snapshot()/restore() are the save/load contract — restore(snapshot())
 * must be a perfect round trip.
 */

import type { EventBus } from '../core/EventBus';
import type { ClockDef, DriveDef, Effects, LocationId, Requirement, RunState, SlotDef, SlotId } from './types';
import { mulberry32 } from './DicePool';
import { startCycle as advanceStart, endCycle as advanceEnd } from './Cycle';
import { availableSlots as slotsAt, meetsRequirement, spendDie as doSpendDie } from './Slots';
import { applyResourceDelta } from './Resources';
import { applyClockDelta } from './Clocks';
import { checkDrives } from './Drives';

/** Content defs, constructor-injected — authored JSON is loaded elsewhere. */
export interface SimContent {
  readonly slots: readonly SlotDef[];
  readonly clocks: readonly ClockDef[];
  readonly drives: readonly DriveDef[];
}

const RUN_STATE_VERSION = 1;

function initialRunState(): RunState {
  return {
    version: RUN_STATE_VERSION,
    cycle: 0,
    condition: 100,
    energy: 5,
    cred: 0,
    dice: [],
    clocks: {},
    flags: [],
    slotUses: {},
    completedDrives: [],
    dialogue: {},
    ended: null,
  };
}

export class Sim {
  readonly #bus: EventBus;
  readonly #content: SimContent;
  #rng: () => number;
  #state: RunState;

  constructor(bus: EventBus, content: SimContent, seed: number, initial?: RunState) {
    this.#bus = bus;
    this.#content = content;
    this.#rng = mulberry32(seed);
    this.#state = initial ? structuredClone(initial) : initialRunState();
  }

  startCycle(): void {
    advanceStart(this.#state, this.#bus, this.#rng);
  }

  spendDie(slotId: SlotId, dieIndex: number): void {
    doSpendDie(this.#state, this.#bus, this.#content.slots, this.#content.clocks, this.#content.drives, slotId, dieIndex);
  }

  endCycle(): void {
    advanceEnd(this.#state, this.#bus);
  }

  availableSlots(location: LocationId): SlotDef[] {
    return slotsAt(this.#state, this.#content.slots, this.#content.drives, location);
  }

  /** Read-only requirement test against the live run state. This is the
   *  `DialogueRunAccess.test` hook — narrative/ gates conditional choices
   *  through it rather than reading RunState fields itself. */
  testRequirement(req: Requirement): boolean {
    return meetsRequirement(this.#state, req, this.#content.drives);
  }

  /** Applies an arbitrary effects bag (dialogue node/choice effects) through
   *  the same mutators `Slots.spendDie` uses for outcome effects, so
   *  dialogue-driven changes emit the identical events (resource:changed,
   *  clock:changed, clock:filled, run:ended, drive:completed) a slot outcome
   *  would. This is the `DialogueRunAccess.apply` hook — the only path
   *  narrative/ has for mutating a run, per §3 ("all mutation flows through
   *  the sim's own API"). */
  applyEffects(fx: Effects): void {
    if (fx.condition) applyResourceDelta(this.#state, this.#bus, 'condition', fx.condition);
    if (fx.energy) applyResourceDelta(this.#state, this.#bus, 'energy', fx.energy);
    if (fx.cred) applyResourceDelta(this.#state, this.#bus, 'cred', fx.cred);
    if (fx.clocks) {
      for (const [id, delta] of Object.entries(fx.clocks)) {
        applyClockDelta(this.#state, this.#bus, this.#content.clocks, id, delta);
      }
    }
    for (const f of fx.flags ?? []) {
      if (!this.#state.flags.includes(f)) this.#state.flags.push(f);
    }
    checkDrives(this.#state, this.#bus, this.#content.drives, this.#content.clocks);
  }

  /** Re-seeds the RNG stream in place. Used by SaveGame's Load path so
   *  resuming a save mid-session draws dice from the saved run's own seed
   *  rather than whatever position this session's stream happens to be at. */
  reseed(seed: number): void {
    this.#rng = mulberry32(seed);
  }

  get running(): boolean {
    return this.#state.ended === null;
  }

  snapshot(): RunState {
    return structuredClone(this.#state);
  }

  restore(s: RunState): void {
    this.#state = structuredClone(s);
  }
}
