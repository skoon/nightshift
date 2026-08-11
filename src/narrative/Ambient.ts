/**
 * Decides WHEN a bark happens. BarkPool decides what it says.
 *
 * Deliberately knows nothing about the crowd's representation — the caller
 * hands over whoever is currently close enough to the player to be worth
 * hearing. That keeps this out of render/ and out of the sim, and means the
 * crowd can move from an inline array in main.ts to a real system without
 * touching this file.
 */

import type { EventBus } from '../core/EventBus';
import type { BarkPool } from './LLMClient';
import type { NpcArchetype, TimeOfDay } from './barks';

export interface AmbientNpc {
  readonly id: string;
  readonly archetype: NpcArchetype;
}

export interface AmbientOptions {
  /** Seconds between barks. Jittered +/-50% so the district never sounds metronomic. */
  readonly interval?: number;
  /** Cycles of silence enforced per NPC after it speaks, in seconds. */
  readonly cooldown?: number;
}

export class Ambient {
  readonly #lastSpoke = new Map<string, number>();
  readonly #interval: number;
  readonly #cooldown: number;
  /** Monotonic; the cooldown map stores stamps against this, not against #since. */
  #total = 0;
  #since = 0;
  #next: number;

  constructor(
    private readonly bus: EventBus,
    private readonly pool: BarkPool,
    private readonly nearby: () => readonly AmbientNpc[],
    private readonly timeOfDay: () => TimeOfDay,
    private readonly rand: () => number,
    options: AmbientOptions = {},
  ) {
    this.#interval = options.interval ?? 9;
    this.#cooldown = options.cooldown ?? 45;
    this.#next = this.#schedule();
  }

  #schedule(): number {
    return this.#interval * (0.5 + this.rand());
  }

  /** Call once per rendered frame with the frame delta in seconds. */
  update(dt: number): void {
    this.#total += dt;
    this.#since += dt;
    if (this.#since < this.#next) return;
    this.#since = 0;
    this.#next = this.#schedule();

    const candidates = this.nearby().filter(
      (n) => this.#total - (this.#lastSpoke.get(n.id) ?? -Infinity) > this.#cooldown,
    );
    if (candidates.length === 0) return;

    const npc = candidates[Math.floor(this.rand() * candidates.length) % candidates.length]!;
    const text = this.pool.take(npc.archetype, this.timeOfDay(), this.rand);
    this.#lastSpoke.set(npc.id, this.#total);
    this.bus.emit('bark:spoken', { npc: npc.id, text });
  }
}
