/**
 * Typed pub/sub. All state mutation in the sim announces itself here; UI and
 * render subscribe. Nothing outside sim/ may reach into a sim object directly.
 */

import type { ClockId, DriveId, OutcomeBand, ResourceKind, SlotId } from '../sim/types';

export interface GameEvents {
  'cycle:started': { cycle: number; dice: readonly number[] };
  'cycle:ended': { cycle: number };
  'upkeep:resolved': { energyLost: number; conditionLost: number };
  'die:spent': { slot: SlotId; value: number; band: OutcomeBand };
  'resource:changed': { kind: ResourceKind; from: number; to: number };
  'clock:changed': { id: ClockId; from: number; to: number; segments: number };
  'clock:filled': { id: ClockId };
  'drive:completed': { id: DriveId };
  'run:ended': { reason: 'condition' | 'authored' };
  'dialogue:opened': { graph: string; node: string };
  'dialogue:node': { graph: string; node: string };
  'dialogue:closed': { graph: string };
  'bark:spoken': { npc: string; text: string };
  'toast': { text: string };
}

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

export class EventBus {
  readonly #handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(event: K, fn: Handler<K>): () => void {
    let set = this.#handlers.get(event);
    if (!set) {
      set = new Set();
      this.#handlers.set(event, set);
    }
    set.add(fn as Handler<never>);
    return () => {
      set!.delete(fn as Handler<never>);
    };
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.#handlers.get(event);
    if (!set) return;
    // Copy: a handler may unsubscribe during dispatch.
    for (const fn of [...set]) (fn as Handler<K>)(payload);
  }

  clear(): void {
    this.#handlers.clear();
  }
}
