/**
 * Ambient bed and UI sounds (§7 M8).
 *
 * DEVIATION FROM THE BRIEF, stated deliberately: the brief lists howler as an
 * allowed dependency. Howler is a sample-playback library, and this project
 * ships zero asset files — the art is drawn procedurally into a canvas at boot
 * for the same reason. Every sound here is synthesised by Web Audio, so howler
 * would add a dependency and a bundle cost to play files that do not exist.
 * If real recorded audio ever lands, howler goes back on the table.
 *
 * Nothing here blocks load. The AudioContext is not even constructed until the
 * first user gesture, because browsers refuse to start one before that anyway.
 */

import type { EventBus } from '../core/EventBus';
import { mulberry32 } from '../sim/DicePool';

/** Seconds of noise. Long enough that the loop point is not audible as a pulse. */
const NOISE_SECONDS = 3;

export interface AudioOptions {
  readonly master?: number;
  readonly seed?: number;
}

export class Audio {
  #ctx: AudioContext | null = null;
  #master: GainNode | null = null;
  #rainGain: GainNode | null = null;
  #humGain: GainNode | null = null;
  #unsubscribe: (() => void)[] = [];
  #rainTarget = 0;
  readonly #masterLevel: number;
  readonly #seed: number;

  constructor(
    private readonly bus: EventBus,
    options: AudioOptions = {},
  ) {
    this.#masterLevel = options.master ?? 0.5;
    this.#seed = options.seed ?? 0x5eed;
  }

  get running(): boolean {
    return this.#ctx?.state === 'running';
  }

  /**
   * Call from a click/keydown handler. Safe to call repeatedly — a resumed
   * context is left alone and a suspended one is nudged.
   */
  async start(): Promise<void> {
    if (this.#ctx) {
      if (this.#ctx.state === 'suspended') await this.#ctx.resume();
      return;
    }
    const Ctor = globalThis.AudioContext;
    if (!Ctor) return; // no Web Audio (old browser, or a test environment)
    const ctx = new Ctor();
    this.#ctx = ctx;

    this.#master = ctx.createGain();
    this.#master.gain.value = this.#masterLevel;
    this.#master.connect(ctx.destination);

    this.#buildRain(ctx, this.#master);
    this.#buildHum(ctx, this.#master);
    this.#wireEvents();

    if (ctx.state === 'suspended') await ctx.resume();
    this.setRain(this.#rainTarget);
  }

  /** 0 = dry, 1 = the downpour the district is named for. Ramped, never stepped. */
  setRain(amount: number): void {
    this.#rainTarget = Math.max(0, Math.min(1, amount));
    const ctx = this.#ctx;
    if (!ctx || !this.#rainGain) return;
    this.#rainGain.gain.linearRampToValueAtTime(this.#rainTarget * 0.22, ctx.currentTime + 2);
  }

  /** Night pulls the city hum down and lets the rain sit forward. */
  setNight(amount: number): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#humGain) return;
    const level = 0.09 * (1 - 0.5 * Math.max(0, Math.min(1, amount)));
    this.#humGain.gain.linearRampToValueAtTime(level, ctx.currentTime + 3);
  }

  dispose(): void {
    for (const off of this.#unsubscribe) off();
    this.#unsubscribe = [];
    void this.#ctx?.close();
    this.#ctx = null;
  }

  /** Filtered white noise. Two bands: the hiss and the low roar underneath it. */
  #buildRain(ctx: AudioContext, out: GainNode): void {
    const rand = mulberry32(this.#seed);
    const frames = ctx.sampleRate * NOISE_SECONDS;
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = rand() * 2 - 1;

    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(out);
    this.#rainGain = gain;

    const hiss = ctx.createBiquadFilter();
    hiss.type = 'bandpass';
    hiss.frequency.value = 4200;
    hiss.Q.value = 0.4;
    hiss.connect(gain);

    const roar = ctx.createBiquadFilter();
    roar.type = 'lowpass';
    roar.frequency.value = 600;
    const roarGain = ctx.createGain();
    roarGain.gain.value = 0.6;
    roar.connect(roarGain).connect(gain);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(hiss);
    src.connect(roar);
    src.start();
  }

  /** Two detuned saws under a steep lowpass: HVAC, traffic, transformers. */
  #buildHum(ctx: AudioContext, out: GainNode): void {
    const gain = ctx.createGain();
    gain.gain.value = 0.09;
    gain.connect(out);
    this.#humGain = gain;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    lp.Q.value = 0.7;
    lp.connect(gain);

    for (const freq of [55, 55.7, 82.5]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = 0.33;
      osc.connect(g).connect(lp);
      osc.start();
    }
  }

  /**
   * One envelope generator for every UI sound. Short, dry, and quiet — these
   * play dozens of times per cycle and anything with a tail becomes torture.
   */
  #blip(freq: number, duration: number, type: OscillatorType = 'square', level = 0.12): void {
    const ctx = this.#ctx;
    const out = this.#master;
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  #wireEvents(): void {
    this.#unsubscribe.push(
      this.bus.on('die:spent', (p) => {
        // Pitch carries the outcome band, so the result is audible before it is read.
        const freq = p.band === 'positive' ? 880 : p.band === 'neutral' ? 660 : 392;
        this.#blip(freq, 0.09);
      }),
      this.bus.on('cycle:started', () => this.#blip(523, 0.16, 'triangle', 0.16)),
      this.bus.on('clock:filled', () => {
        this.#blip(196, 0.5, 'sawtooth', 0.14);
        this.#blip(294, 0.5, 'sawtooth', 0.1);
      }),
      this.bus.on('drive:completed', () => {
        this.#blip(523, 0.25, 'triangle', 0.16);
        this.#blip(784, 0.35, 'triangle', 0.13);
      }),
      this.bus.on('run:ended', () => this.#blip(110, 1.2, 'sawtooth', 0.18)),
      this.bus.on('dialogue:node', () => this.#blip(1320, 0.03, 'square', 0.05)),
      this.bus.on('toast', () => this.#blip(740, 0.07, 'triangle', 0.09)),
    );
  }
}
