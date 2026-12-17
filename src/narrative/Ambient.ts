// The bark pool: a stock of model-written barks topped up rarely, in front of hand-written statics.
// take() never waits on the network; with no live bark of the right kind it answers from the statics.
import type { Rng } from '../core/Rng.ts';
import type { Bark, BarkRequest, Mood } from './barks.ts';

export interface BarkSource {
  requestBarks(req: BarkRequest): Promise<Bark[]>;
}

export const POOL_REQUEST = 40;
export const REFILL_BELOW = 10;
export const REFILL_EVERY_CYCLES = 5;

export class AmbientPool {
  private live: Bark[] = [];
  private pending = false;
  private loaded = false;
  private mood: Mood = 'quiet';
  private cycle = 0;
  private lastRequestCycle = -Infinity;
  private readonly lastStatic = new Map<string, string>();

  constructor(
    private readonly source: BarkSource,
    private readonly statics: readonly Bark[],
    private readonly rng: Rng,
    private readonly archetypes: readonly string[],
  ) {
    if (statics.length === 0) throw new Error('AmbientPool: needs at least one static bark to fall back on');
  }

  get liveCount(): number {
    return this.live.length;
  }

  loadDistrict(mood: Mood, hour: number): void {
    this.mood = mood;
    this.loaded = true;
    this.request(hour);
  }

  onCycle(cycle: number, hour: number): void {
    this.cycle = cycle;
    if (!this.loaded || this.pending || this.live.length >= REFILL_BELOW) return;
    if (cycle - this.lastRequestCycle < REFILL_EVERY_CYCLES) return;
    this.request(hour);
  }

  take(archetype: string): Bark {
    const i = this.live.findIndex((b) => b.archetype === archetype);
    if (i >= 0) return this.live.splice(i, 1)[0] as Bark;
    const own = this.statics.filter((b) => b.archetype === archetype);
    const from = own.length > 0 ? own : this.statics;
    let pick = from[this.rng.int(0, from.length - 1)] as Bark;
    if (from.length > 1 && pick.text === this.lastStatic.get(archetype)) pick = from[this.rng.int(0, from.length - 1)] as Bark;
    this.lastStatic.set(archetype, pick.text);
    return pick;
  }

  private request(hour: number): void {
    this.pending = true;
    this.lastRequestCycle = this.cycle;
    void this.source
      // The shift clock runs past midnight (20 → 30); the model and the proxy want a clock hour.
      .requestBarks({ mood: this.mood, hour: ((hour % 24) + 24) % 24, archetypes: [...this.archetypes], count: POOL_REQUEST })
      .then((barks) => {
        this.live.push(...barks);
        this.pending = false;
      });
  }
}

/** Street mood for the bark request, from the hidden heat clock's value. */
export function moodForHeat(heat: number): Mood {
  return heat <= 0 ? 'quiet' : heat === 1 ? 'restless' : heat === 2 ? 'tense' : 'grim';
}
