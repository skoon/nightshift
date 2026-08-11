/**
 * Facade: owns the RunState and wires DicePool/Resources/Clocks/Drives/
 * Slots/Cycle together. This is the only sim/ export ui/render code should
 * touch. snapshot()/restore() are the save/load contract — restore(snapshot())
 * must be a perfect round trip.
 */

import type { EventBus } from '../core/EventBus';
import type { ClockDef, DriveDef, LocationId, RunState, SlotDef, SlotId } from './types';
import { mulberry32 } from './DicePool';
import { startCycle as advanceStart, endCycle as advanceEnd } from './Cycle';
import { availableSlots as slotsAt, spendDie as doSpendDie } from './Slots';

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
  readonly #rng: () => number;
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
