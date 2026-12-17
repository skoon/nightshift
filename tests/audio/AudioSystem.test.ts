import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { AudioSystem, LOOPS, type HowlLike, type HowlOptions } from '../../src/audio/AudioSystem';
import { SOUND_NAMES } from '../../tools/gen-audio';
import type { Outcome, Resources } from '../../src/sim/types';

class FakeHowl implements HowlLike {
  plays = 0;
  stops = 0;
  muted = false;
  vol: number;
  rates: number[] = [];
  constructor(readonly opts: HowlOptions) {
    this.vol = opts.volume ?? 1;
  }
  play(): number {
    this.plays++;
    return this.plays;
  }
  mute(m: boolean): this {
    this.muted = m;
    return this;
  }
  volume(v: number): this {
    this.vol = v;
    return this;
  }
  rate(r: number): this {
    this.rates.push(r);
    return this;
  }
}

function setup(): { bus: EventBus<GameEvents>; audio: AudioSystem; howls: Map<string, FakeHowl> } {
  const bus = new EventBus<GameEvents>();
  const howls = new Map<string, FakeHowl>();
  const audio = new AudioSystem(bus, (o) => {
    const h = new FakeHowl(o);
    const name = /([^/]+)\.wav$/.exec(o.src[0] ?? '')?.[1];
    if (!name) throw new Error(`bad src ${o.src.join()}`);
    howls.set(name, h);
    return h;
  });
  return { bus, audio, howls };
}

const res: Resources = { cred: 0, energy: 0, condition: 0 };
const outcome = (o: Partial<Outcome>): Outcome => ({ text: 'x', ...o });
const plays = (howls: Map<string, FakeHowl>, name: string): number => howls.get(name)?.plays ?? -1;

describe('AudioSystem', () => {
  it('loads nothing before unlock, and events before then are silently dropped', () => {
    const { bus, howls } = setup();
    bus.emit('sim:rolled', { values: [1, 2] });
    bus.emit('sim:upkeep', { cycle: 2, energyLost: 0, conditionLost: 0, before: res, after: res });
    expect(howls.size).toBe(0);
  });

  it('unlock loads every generated sound once and starts the ambient loops', () => {
    const { audio, howls } = setup();
    audio.unlock();
    audio.unlock();
    expect([...howls.keys()].sort()).toEqual([...SOUND_NAMES].sort());
    for (const [name, h] of howls) {
      expect(h.opts.src).toEqual([`/audio/${name}.wav`]);
      const isLoop = (LOOPS as readonly string[]).includes(name);
      expect(h.opts.loop ?? false, name).toBe(isLoop);
      expect(h.plays, name).toBe(isLoop ? 1 : 0);
    }
  });

  it('maps sim events to sounds', () => {
    const { bus, audio, howls } = setup();
    audio.unlock();
    bus.emit('sim:rolled', { values: [3] });
    bus.emit('sim:slotResolved', { slot: 's', die: 0, value: 4, band: 'neutral', outcome: outcome({}) });
    bus.emit('sim:slotResolved', { slot: 's', die: 1, value: 6, band: 'positive', outcome: outcome({ clock: 'kudo-trust:+1' }) });
    bus.emit('sim:clockFilled', { clock: 'kudo-trust', event: null });
    bus.emit('sim:upkeep', { cycle: 2, energyLost: 0, conditionLost: 0, before: res, after: res });
    bus.emit('world:sceneChanged', { scene: 'kudo-stand' });
    bus.emit('ui:modal', { open: true });
    bus.emit('ui:modal', { open: false });
    bus.emit('sim:bought', { location: 'l', item: 'i', cost: 2 });
    expect(plays(howls, 'dice-roll')).toBe(1);
    expect(plays(howls, 'die-place')).toBe(2);
    expect(plays(howls, 'clock-tick')).toBe(1);
    expect(plays(howls, 'clock-fill')).toBe(1);
    expect(plays(howls, 'shift-end')).toBe(1);
    expect(plays(howls, 'door')).toBe(1);
    expect(plays(howls, 'click')).toBe(2);
  });

  it('mutes every sound, including a mute set before unlock', () => {
    const { audio, howls } = setup();
    audio.setMuted(true);
    audio.unlock();
    expect([...howls.values()].every((h) => h.muted)).toBe(true);
    audio.setMuted(false);
    expect([...howls.values()].every((h) => !h.muted)).toBe(true);
    expect(audio.muted).toBe(false);
  });

  it('sets the rain and street beds from the weather, ducked indoors', () => {
    const { audio, howls } = setup();
    audio.setAmbience({ rain: 1, outdoors: true });
    audio.unlock();
    const outRain = howls.get('rain')?.vol ?? 0;
    const outNeon = howls.get('neon')?.vol ?? 0;
    audio.setAmbience({ rain: 0.3, outdoors: true });
    expect(howls.get('rain')?.vol ?? 1).toBeLessThan(outRain);
    audio.setAmbience({ rain: 1, outdoors: false });
    expect(howls.get('rain')?.vol ?? 1).toBeLessThan(outRain);
    expect(howls.get('rain')?.vol ?? 0).toBeGreaterThan(0);
    expect(howls.get('neon')?.vol ?? 1).toBeLessThan(outNeon);
  });

  it('plays footsteps and typewriter blips with a little pitch variation', () => {
    const { audio, howls } = setup();
    audio.unlock();
    audio.step();
    audio.step();
    audio.blip();
    expect(plays(howls, 'step')).toBe(2);
    expect(plays(howls, 'blip')).toBe(1);
    const rates = howls.get('step')?.rates ?? [];
    expect(rates).toHaveLength(2);
    for (const r of rates) {
      expect(r).toBeGreaterThan(0.85);
      expect(r).toBeLessThan(1.15);
    }
  });
});
