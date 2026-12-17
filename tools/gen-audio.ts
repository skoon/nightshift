// Synthesizes the whole sound set (no recorded or licensed audio) into public/audio/*.wav.
// Runs before `dev` and `build` (npm "predev"/"prebuild"); output is git-ignored and deterministic.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeWav } from './wav.ts';

export const SAMPLE_RATE = 22050;
import { SOUND_NAMES, type SoundName } from '../src/audio/sounds.ts';

export { SOUND_NAMES };

const TAU = Math.PI * 2;

// Node runs this file with type stripping only, which can't load src/core/Rng.ts (it uses a
// parameter property), so the generator keeps its own small seeded PRNG (mulberry32).
class Rng {
  private s: number;
  constructor(seed: string) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    this.s = h >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}
const len = (s: number): number => Math.round(s * SAMPLE_RATE);

/** One-pole low-pass, in place. `hz` is the corner frequency. */
function lowpass(x: Float32Array, hz: number): Float32Array {
  const a = 1 - Math.exp((-TAU * hz) / SAMPLE_RATE);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * ((x[i] as number) - y);
    x[i] = y;
  }
  return x;
}

function highpass(x: Float32Array, hz: number): Float32Array {
  const low = lowpass(Float32Array.from(x), hz);
  for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) - (low[i] as number);
  return x;
}

function noise(rng: Rng, n: number): Float32Array {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = rng.range(-1, 1);
  return x;
}

function normalize(x: Float32Array, peak: number): Float32Array {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  if (m === 0) throw new Error('gen-audio: silent buffer');
  for (let i = 0; i < x.length; i++) x[i] = ((x[i] as number) / m) * peak;
  return x;
}

/** Makes `n` samples loop seamlessly from `n + fade` generated ones by blending the overhang into the head. */
function loopFrom(x: Float32Array, n: number, fade: number): Float32Array {
  const out = x.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] = (x[i] as number) * t + (x[n + i] as number) * (1 - t);
  }
  return out;
}

const env = (i: number, n: number, attack: number, decay: number): number => {
  const t = i / SAMPLE_RATE;
  return Math.min(1, t / Math.max(attack, 1e-4)) * Math.exp(-t / decay) * (1 - i / n);
};

function tone(n: number, f: (t: number) => number, shape: (i: number) => number): Float32Array {
  const x = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += (TAU * f(i / SAMPLE_RATE)) / SAMPLE_RATE;
    x[i] = Math.sin(phase) * shape(i);
  }
  return x;
}

function mix(...parts: [Float32Array, number, number?][]): Float32Array {
  const n = Math.max(...parts.map(([p, , at]) => p.length + (at ?? 0)));
  const out = new Float32Array(n);
  for (const [p, gain, at = 0] of parts) for (let i = 0; i < p.length; i++) out[at + i] = (out[at + i] as number) + (p[i] as number) * gain;
  return out;
}

function rain(rng: Rng): Float32Array {
  const n = len(8);
  const fade = len(0.5);
  const hiss = highpass(lowpass(noise(rng, n + fade), 2600), 300);
  const patter = new Float32Array(n + fade);
  for (let k = 0; k < 900; k++) {
    const at = rng.int(0, n + fade - 400);
    const g = rng.range(0.2, 1);
    const f = rng.range(2500, 5000);
    for (let i = 0; i < 300; i++) patter[at + i] = (patter[at + i] as number) + Math.sin((TAU * f * i) / SAMPLE_RATE) * g * Math.exp(-i / 40);
  }
  lowpass(patter, 4000);
  return normalize(loopFrom(mix([hiss, 1], [patter, 0.25]), n, fade), 0.7);
}

function hum(rng: Rng): Float32Array {
  const n = len(6);
  const fade = len(0.5);
  const rumble = lowpass(lowpass(noise(rng, n + fade), 120), 120);
  const x = new Float32Array(n + fade);
  for (let i = 0; i < n + fade; i++) {
    const t = i / SAMPLE_RATE;
    const swell = 0.85 + 0.15 * Math.sin((TAU * t) / 6);
    x[i] = (Math.sin(TAU * 55 * t) * 0.5 + Math.sin(TAU * 110 * t) * 0.25 + Math.sin(TAU * 165 * t) * 0.08) * swell + (rumble[i] as number) * 6;
  }
  return normalize(loopFrom(x, n, fade), 0.6);
}

function neon(rng: Rng): Float32Array {
  const n = len(3);
  const fade = len(0.3);
  const crackle = lowpass(noise(rng, n + fade), 3000);
  const x = new Float32Array(n + fade);
  let gate = 1;
  for (let i = 0; i < n + fade; i++) {
    const t = i / SAMPLE_RATE;
    if (i % 512 === 0) gate = rng.chance(0.04) ? 0.3 : 1;
    let buzz = 0;
    for (let h = 1; h <= 9; h += 2) buzz += Math.sin(TAU * 120 * h * t) / h;
    x[i] = (buzz * 0.6 + (crackle[i] as number) * 0.3) * gate;
  }
  return normalize(loopFrom(x, n, fade), 0.45);
}

function click(rng: Rng): Float32Array {
  const n = len(0.04);
  return normalize(mix([tone(n, () => 1800, (i) => env(i, n, 0.0005, 0.006)), 1], [highpass(noise(rng, n), 2000).map((v, i) => v * env(i, n, 0, 0.003)), 0.4]), 0.6);
}

function clack(rng: Rng, n: number, pitch: number): Float32Array {
  const body = tone(n, () => pitch, (i) => env(i, n, 0.0003, 0.012));
  const snap = highpass(noise(rng, n), 1500).map((v, i) => v * env(i, n, 0, 0.004));
  return mix([body, 0.7], [snap, 0.6]);
}

function diceRoll(rng: Rng): Float32Array {
  const parts: [Float32Array, number, number][] = [];
  let at = 0;
  for (let k = 0; k < 9; k++) {
    parts.push([clack(rng, len(0.06), rng.range(900, 1600)), rng.range(0.5, 1), at]);
    at += len(rng.range(0.035, 0.09) * (1 + k * 0.12));
  }
  return normalize(mix(...parts), 0.8);
}

function diePlace(rng: Rng): Float32Array {
  const n = len(0.18);
  const thunk = tone(n, (t) => 210 - t * 400, (i) => env(i, n, 0.001, 0.04));
  return normalize(mix([thunk, 1], [clack(rng, len(0.05), 1300), 0.5]), 0.8);
}

function chime(n: number, hz: number): Float32Array {
  return mix([tone(n, () => hz, (i) => env(i, n, 0.004, 0.45)), 1], [tone(n, () => hz * 2.01, (i) => env(i, n, 0.004, 0.2)), 0.3]);
}

function shiftEnd(): Float32Array {
  return normalize(mix([chime(len(1.2), 440), 1], [chime(len(1.2), 330), 0.9, len(0.35)]), 0.6);
}

function clockTick(rng: Rng): Float32Array {
  return normalize(clack(rng, len(0.07), 2400), 0.5);
}

function clockFill(): Float32Array {
  return normalize(mix([chime(len(0.5), 523), 1], [chime(len(0.5), 659), 1, len(0.12)], [chime(len(0.6), 784), 1, len(0.24)]), 0.6);
}

function blip(): Float32Array {
  const n = len(0.03);
  return normalize(tone(n, () => 880, (i) => (i < n * 0.8 ? 1 : (n - i) / (n * 0.2))).map((v) => Math.sign(v) * 0.5 + v * 0.5), 0.25);
}

function door(rng: Rng): Float32Array {
  const thud = tone(len(0.35), (t) => 90 - t * 60, (i) => env(i, len(0.35), 0.002, 0.08));
  const n = len(0.4);
  const creak = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    phase += (TAU * (160 + 90 * Math.sin(t * 9) + rng.range(-20, 20))) / SAMPLE_RATE;
    creak[i] = ((phase / TAU) % 1) * 2 - 1;
  }
  lowpass(creak, 1200);
  for (let i = 0; i < n; i++) creak[i] = (creak[i] as number) * Math.sin((Math.PI * i) / n);
  return normalize(mix([creak, 0.5], [thud, 1, len(0.3)]), 0.7);
}

function step(rng: Rng): Float32Array {
  const n = len(0.12);
  const scuff = lowpass(noise(rng, n), 900).map((v, i) => v * env(i, n, 0.002, 0.025));
  const splash = highpass(noise(rng, n), 2500).map((v, i) => v * env(i, n, 0.004, 0.03));
  return normalize(mix([scuff, 1], [splash, 0.35]), 0.5);
}

export function generateAll(): Record<SoundName, Float32Array> {
  const r = (name: SoundName): Rng => new Rng(`audio:${name}`);
  return {
    rain: rain(r('rain')),
    hum: hum(r('hum')),
    neon: neon(r('neon')),
    click: click(r('click')),
    'dice-roll': diceRoll(r('dice-roll')),
    'die-place': diePlace(r('die-place')),
    'shift-end': shiftEnd(),
    'clock-tick': clockTick(r('clock-tick')),
    'clock-fill': clockFill(),
    blip: blip(),
    door: door(r('door')),
    step: step(r('step')),
  };
}

if (import.meta.main) {
  const dir = resolve(import.meta.dirname, '../public/audio');
  mkdirSync(dir, { recursive: true });
  let total = 0;
  for (const [name, samples] of Object.entries(generateAll())) {
    const bytes = encodeWav(samples, SAMPLE_RATE);
    writeFileSync(resolve(dir, `${name}.wav`), bytes);
    total += bytes.byteLength;
  }
  console.log(`gen-audio: ${SOUND_NAMES.length} sounds, ${(total / 1024).toFixed(0)} KiB -> public/audio`);
}
