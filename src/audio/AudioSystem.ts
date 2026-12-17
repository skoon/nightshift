// Sound: three ambient loops (rain, city hum, neon buzz) and one-shots driven by sim and world
// events. Nothing loads until unlock(), which the first key press or click calls (browsers refuse
// audio before a gesture), so audio can never hold up load. Sounds that fire before then are dropped.
import { Howl } from 'howler';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { SOUND_NAMES, type SoundName } from './sounds';

export interface HowlOptions {
  src: string[];
  loop?: boolean;
  volume?: number;
  preload?: boolean;
}

/** The slice of Howl this system uses (tests inject a fake). */
export interface HowlLike {
  play(): number;
  mute(muted: boolean): unknown;
  volume(v: number): unknown;
  rate(r: number): unknown;
}

export type MakeHowl = (o: HowlOptions) => HowlLike;

export const LOOPS = ['rain', 'hum', 'neon'] as const satisfies readonly SoundName[];

const ONE_SHOT_VOLUME: Readonly<Record<SoundName, number>> = {
  rain: 0,
  hum: 0,
  neon: 0,
  click: 0.35,
  'dice-roll': 0.7,
  'die-place': 0.7,
  'shift-end': 0.6,
  'clock-tick': 0.5,
  'clock-fill': 0.6,
  blip: 0.12,
  door: 0.55,
  step: 0.22,
};

export interface Ambience {
  /** Rain intensity 0–1 (Weather.rain). */
  rain: number;
  outdoors: boolean;
}

export class AudioSystem {
  private howls: Map<SoundName, HowlLike> | null = null;
  private isMuted = false;
  private ambience: Ambience = { rain: 0.6, outdoors: true };
  private pitch = 0;

  constructor(
    bus: EventBus<GameEvents>,
    private readonly makeHowl: MakeHowl = (o) => new Howl(o),
    private readonly base = `${import.meta.env.BASE_URL}audio/`,
  ) {
    bus.on('sim:rolled', () => this.play('dice-roll'));
    bus.on('sim:slotResolved', ({ outcome }) => {
      this.play('die-place');
      if (outcome.clock) this.play('clock-tick');
    });
    bus.on('sim:clockFilled', () => this.play('clock-fill'));
    bus.on('sim:upkeep', () => this.play('shift-end'));
    bus.on('world:sceneChanged', () => this.play('door'));
    bus.on('ui:modal', ({ open }) => open && this.play('click'));
    bus.on('sim:bought', () => this.play('click'));
  }

  get muted(): boolean {
    return this.isMuted;
  }

  unlock(): void {
    if (this.howls) return;
    const howls = new Map<SoundName, HowlLike>();
    for (const name of SOUND_NAMES) {
      const loop = (LOOPS as readonly SoundName[]).includes(name);
      howls.set(name, this.makeHowl({ src: [`${this.base}${name}.wav`], loop, volume: ONE_SHOT_VOLUME[name], preload: true }));
    }
    this.howls = howls;
    this.applyMute();
    this.applyAmbience();
    for (const name of LOOPS) howls.get(name)?.play();
  }

  setMuted(m: boolean): void {
    this.isMuted = m;
    this.applyMute();
  }

  setAmbience(a: Ambience): void {
    this.ambience = a;
    this.applyAmbience();
  }

  step(): void {
    this.playVaried('step', 0.12);
  }

  blip(): void {
    this.playVaried('blip', 0.06);
  }

  private play(name: SoundName): void {
    this.howls?.get(name)?.play();
  }

  /** Cycles through a small fixed set of rates so repeats don't sound machine-identical. */
  private playVaried(name: SoundName, spread: number): void {
    const h = this.howls?.get(name);
    if (!h) return;
    const offsets = [0, 0.6, -0.4, 1, -0.9, 0.2, -0.2];
    this.pitch = (this.pitch + 1) % offsets.length;
    h.rate(1 + (offsets[this.pitch] as number) * spread);
    h.play();
  }

  private applyMute(): void {
    if (!this.howls) return;
    for (const h of this.howls.values()) h.mute(this.isMuted);
  }

  private applyAmbience(): void {
    if (!this.howls) return;
    const { rain, outdoors } = this.ambience;
    const room = outdoors ? 1 : 0.35;
    this.howls.get('rain')?.volume((0.15 + 0.35 * rain) * room);
    this.howls.get('hum')?.volume(outdoors ? 0.3 : 0.2);
    this.howls.get('neon')?.volume(outdoors ? 0.08 : 0.02);
  }
}
