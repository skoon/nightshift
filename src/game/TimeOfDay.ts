// The night's color arc. Each shift runs from 20:00 toward dawn and every die spent moves the clock 2 h
// (DECISIONS.md, "Time of day"), so the grade, fog and ambient light follow the hour through five
// keyframes; between dawn and the next dusk (never seen in play) they blend back so the curve has no seam.
// The keyframe values live in content/district-01/atmosphere.json so they can be tuned without code.
import * as THREE from 'three';
import atmosphere from '../content/district-01/atmosphere.json';
import type { GradeParams } from '../render/PostFX.ts';

export interface Keyframe {
  hour: number;
  grade: GradeParams;
  sky: THREE.Color;
  ground: THREE.Color;
}

const SHIFT_START = 20;
const NUM_FIELDS = ['fogDensity', 'fogHeight', 'fogFalloff', 'bloomStrength', 'vignette', 'aberration', 'grain', 'saturation', 'exposure'] as const;
const TRIPLE_FIELDS = ['lift', 'gamma', 'gain'] as const;
const GRADE_FIELDS: readonly string[] = [...NUM_FIELDS, ...TRIPLE_FIELDS, 'fogColor'];

function record(v: unknown, at: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(`atmosphere.json ${at}: expected an object`);
  return v as Record<string, unknown>;
}

function num(v: unknown, at: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`atmosphere.json ${at}: expected a number`);
  return v;
}

function hexColor(v: unknown, at: string): THREE.Color {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new Error(`atmosphere.json ${at}: expected a "#rrggbb" color`);
  return new THREE.Color(v);
}

function triple(v: unknown, at: string): THREE.Color {
  if (!Array.isArray(v) || v.length !== 3) throw new Error(`atmosphere.json ${at}: expected [r, g, b]`);
  return new THREE.Color(num(v[0], `${at}[0]`), num(v[1], `${at}[1]`), num(v[2], `${at}[2]`));
}

/** Applies the fields present in `src` over `into`; with `complete`, every field must be present. */
function readGrade(src: unknown, into: GradeParams, at: string, complete: boolean): GradeParams {
  const o = record(src, at);
  for (const k of Object.keys(o)) if (!GRADE_FIELDS.includes(k)) throw new Error(`atmosphere.json ${at}: unknown field "${k}"`);
  const out: GradeParams = { ...into, fogColor: into.fogColor.clone(), lift: into.lift.clone(), gamma: into.gamma.clone(), gain: into.gain.clone() };
  const has = (k: string): boolean => complete || k in o;
  for (const k of NUM_FIELDS) if (has(k)) out[k] = num(o[k], `${at}.${k}`);
  for (const k of TRIPLE_FIELDS) if (has(k)) out[k] = triple(o[k], `${at}.${k}`);
  if (has('fogColor')) out.fogColor = hexColor(o.fogColor, `${at}.fogColor`);
  return out;
}

/**
 * Builds the keyframes from the atmosphere document: a complete `base` grade, and keyframes in
 * shift order from 20:00, each overriding only the grade fields it names. Throws on anything malformed.
 */
export function parseAtmosphere(doc: unknown): Keyframe[] {
  const root = record(doc, 'root');
  const blank: GradeParams = {
    fogColor: new THREE.Color(), lift: new THREE.Color(), gamma: new THREE.Color(), gain: new THREE.Color(),
    fogDensity: 0, fogHeight: 0, fogFalloff: 0, bloomStrength: 0, vignette: 0, aberration: 0, grain: 0, saturation: 0, exposure: 0,
  };
  const base = readGrade(root.base, blank, 'base', true);
  if (!Array.isArray(root.keyframes)) throw new Error('atmosphere.json keyframes: expected an array');
  const keys = root.keyframes.map((raw: unknown, i: number): Keyframe => {
    const at = `keyframes[${i}]`;
    const k = record(raw, at);
    return {
      hour: num(k.hour, `${at}.hour`),
      sky: hexColor(k.sky, `${at}.sky`),
      ground: hexColor(k.ground, `${at}.ground`),
      grade: readGrade(k.grade, base, `${at}.grade`, false),
    };
  });
  const ts = keys.map((k) => shiftT(k.hour));
  if (ts[0] !== 0 || ts.some((t, i) => i > 0 && t <= (ts[i - 1] as number))) {
    throw new Error('atmosphere.json: keyframes must start at 20:00 and run in shift order');
  }
  return keys;
}

/** Hours since the 20:00 shift start, in [0, 24). */
export function shiftT(hour: number): number {
  return (((hour - SHIFT_START) % 24) + 24) % 24;
}

export const KEYFRAMES: readonly Keyframe[] = parseAtmosphere(atmosphere);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpColor = (a: THREE.Color, b: THREE.Color, t: number): THREE.Color => a.clone().lerp(b, t);

function bracket(hour: number): { a: Keyframe; b: Keyframe; t: number } {
  const t = shiftT(hour);
  const ts = KEYFRAMES.map((k) => shiftT(k.hour));
  for (let i = 0; i < KEYFRAMES.length; i++) {
    const t0 = ts[i] as number;
    const t1 = i + 1 < ts.length ? (ts[i + 1] as number) : 24;
    if (t >= t0 && t < t1) {
      const a = KEYFRAMES[i] as Keyframe;
      const b = (KEYFRAMES[i + 1] ?? KEYFRAMES[0]) as Keyframe;
      return { a, b, t: (t - t0) / (t1 - t0) };
    }
  }
  throw new Error(`TimeOfDay: no keyframe bracket for hour ${hour}`);
}

export function gradeForHour(hour: number): GradeParams {
  const { a, b, t } = bracket(hour);
  const x = a.grade;
  const y = b.grade;
  return {
    fogColor: lerpColor(x.fogColor, y.fogColor, t),
    fogDensity: lerp(x.fogDensity, y.fogDensity, t),
    fogHeight: lerp(x.fogHeight, y.fogHeight, t),
    fogFalloff: lerp(x.fogFalloff, y.fogFalloff, t),
    bloomStrength: lerp(x.bloomStrength, y.bloomStrength, t),
    vignette: lerp(x.vignette, y.vignette, t),
    aberration: lerp(x.aberration, y.aberration, t),
    grain: lerp(x.grain, y.grain, t),
    lift: lerpColor(x.lift, y.lift, t),
    gamma: lerpColor(x.gamma, y.gamma, t),
    gain: lerpColor(x.gain, y.gain, t),
    saturation: lerp(x.saturation, y.saturation, t),
    exposure: lerp(x.exposure, y.exposure, t),
  };
}

export function ambientForHour(hour: number): { sky: THREE.Color; ground: THREE.Color } {
  const { a, b, t } = bracket(hour);
  return { sky: lerpColor(a.sky, b.sky, t), ground: lerpColor(a.ground, b.ground, t) };
}

/** Writes `src` into `out` field by field (the renderer holds on to `out`). */
export function copyGrade(src: GradeParams, out: GradeParams): void {
  out.fogColor.copy(src.fogColor);
  out.lift.copy(src.lift);
  out.gamma.copy(src.gamma);
  out.gain.copy(src.gain);
  out.fogDensity = src.fogDensity;
  out.fogHeight = src.fogHeight;
  out.fogFalloff = src.fogFalloff;
  out.bloomStrength = src.bloomStrength;
  out.vignette = src.vignette;
  out.aberration = src.aberration;
  out.grain = src.grain;
  out.saturation = src.saturation;
  out.exposure = src.exposure;
}
