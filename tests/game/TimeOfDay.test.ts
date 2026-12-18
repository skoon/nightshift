import { describe, expect, it } from 'vitest';
import atmosphere from '../../src/content/district-01/atmosphere.json';
import { ambientForHour, copyGrade, gradeForHour, parseAtmosphere, shiftT } from '../../src/game/TimeOfDay';
import { defaultGrade, type GradeParams } from '../../src/render/PostFX';

const KEYFRAMES = parseAtmosphere(atmosphere);

const NUM_KEYS = ['fogDensity', 'fogHeight', 'fogFalloff', 'bloomStrength', 'vignette', 'aberration', 'grain', 'saturation', 'exposure'] as const;
const COLOR_KEYS = ['fogColor', 'lift', 'gamma', 'gain'] as const;

describe('shiftT', () => {
  it('measures hours since the 20:00 shift start, wrapping past midnight', () => {
    expect([20, 23, 24, 26, 28, 30, 44].map(shiftT)).toEqual([0, 3, 4, 6, 8, 10, 0]);
    expect(shiftT(2)).toBe(6);
    expect(shiftT(19)).toBe(23);
  });
});

describe('gradeForHour', () => {
  it('has keyframes at 20, 23, 2, 4 and 6 o\'clock', () => {
    expect(KEYFRAMES.map((k) => k.hour)).toEqual([20, 23, 2, 4, 6]);
  });

  it('returns each keyframe exactly at its hour', () => {
    for (const k of KEYFRAMES) {
      const g = gradeForHour(k.hour, KEYFRAMES);
      for (const key of NUM_KEYS) expect(g[key], `${k.hour}h ${key}`).toBeCloseTo(k.grade[key], 10);
      for (const key of COLOR_KEYS) expect(g[key].equals(k.grade[key]), `${k.hour}h ${key}`).toBe(true);
    }
  });

  it('interpolates linearly between keyframes', () => {
    const a = gradeForHour(20, KEYFRAMES);
    const b = gradeForHour(23, KEYFRAMES);
    const mid = gradeForHour(21.5, KEYFRAMES);
    for (const key of NUM_KEYS) expect(mid[key]).toBeCloseTo((a[key] + b[key]) / 2, 10);
    for (const key of COLOR_KEYS) expect(mid[key].r).toBeCloseTo((a[key].r + b[key].r) / 2, 10);
  });

  it('reads the shift clock past midnight: hour 30 is 06:00 and hour 26 is 02:00', () => {
    expect(gradeForHour(30, KEYFRAMES)).toEqual(gradeForHour(6, KEYFRAMES));
    expect(gradeForHour(26, KEYFRAMES)).toEqual(gradeForHour(2, KEYFRAMES));
  });

  it('blends back from dawn to dusk through the day so the curve has no seam', () => {
    const justBefore = gradeForHour(19.999, KEYFRAMES);
    const dusk = gradeForHour(20, KEYFRAMES);
    for (const key of NUM_KEYS) expect(justBefore[key]).toBeCloseTo(dusk[key], 2);
  });

  it('stays finite and in range at every quarter hour', () => {
    for (let h = 0; h < 48; h += 0.25) {
      const g = gradeForHour(h, KEYFRAMES);
      for (const key of NUM_KEYS) expect(Number.isFinite(g[key]), `${h} ${key}`).toBe(true);
      expect(g.fogDensity).toBeGreaterThan(0);
      expect(g.fogDensity).toBeLessThan(0.2);
      expect(g.exposure).toBeGreaterThan(0.5);
      expect(g.exposure).toBeLessThan(2);
      expect(g.saturation).toBeGreaterThanOrEqual(0);
      expect(g.saturation).toBeLessThanOrEqual(2);
      for (const key of COLOR_KEYS) for (const c of [g[key].r, g[key].g, g[key].b]) expect(c).toBeGreaterThanOrEqual(0);
      for (const c of [g.fogColor.r, g.fogColor.g, g.fogColor.b, g.lift.r, g.lift.g, g.lift.b]) expect(c).toBeLessThanOrEqual(1);
    }
  });

  it('returns fresh objects, so callers can never mutate a keyframe', () => {
    const g = gradeForHour(23, KEYFRAMES);
    g.fogColor.setRGB(1, 1, 1);
    g.exposure = 9;
    expect(gradeForHour(23, KEYFRAMES).exposure).not.toBe(9);
    expect(gradeForHour(23, KEYFRAMES).fogColor.r).not.toBe(1);
  });
});

describe('parseAtmosphere', () => {
  const base = atmosphere.base;
  const doc = (keyframes: unknown[]): unknown => ({ base, keyframes });

  it('builds the shipped keyframes from atmosphere.json: base grade plus each keyframe\'s overrides', () => {
    const json = atmosphere.keyframes;
    expect(KEYFRAMES.map((k) => k.hour)).toEqual(json.map((k) => k.hour));
    const two = KEYFRAMES.find((k) => k.hour === 2) as (typeof KEYFRAMES)[number];
    expect(two.grade.bloomStrength).toBe(1.3);
    expect(two.grade.aberration).toBe(base.aberration);
    expect(two.sky.getHexString()).toBe('34406e');
    const eleven = KEYFRAMES.find((k) => k.hour === 23) as (typeof KEYFRAMES)[number];
    expect(eleven.grade.bloomStrength).toBe(base.bloomStrength);
    expect(eleven.grade.lift.toArray()).toEqual(base.lift);
  });

  it('reads a designer\'s edit: a new bloom value comes through', () => {
    const k = parseAtmosphere(doc([{ hour: 20, sky: '#000000', ground: '#000000', grade: { bloomStrength: 2.5, fogColor: '#ff0000' } }]));
    expect(k[0]?.grade.bloomStrength).toBe(2.5);
    expect(k[0]?.grade.fogColor.getHexString()).toBe('ff0000');
  });

  it('fails loudly on a misspelt grade field, a bad color or a missing keyframe field', () => {
    expect(() => parseAtmosphere(doc([{ hour: 20, sky: '#000000', ground: '#000000', grade: { bloomStrenght: 1 } }]))).toThrow(/keyframes\[0\]\.grade: unknown field "bloomStrenght"/);
    expect(() => parseAtmosphere(doc([{ hour: 20, sky: 'purple', ground: '#000000', grade: {} }]))).toThrow(/keyframes\[0\]\.sky: expected a "#rrggbb" color/);
    expect(() => parseAtmosphere(doc([{ hour: 20, sky: '#000000', ground: '#000000', grade: { lift: [1, 2] } }]))).toThrow(/keyframes\[0\]\.grade\.lift: expected \[r, g, b\]/);
    expect(() => parseAtmosphere(doc([{ sky: '#000000', ground: '#000000', grade: {} }]))).toThrow(/keyframes\[0\]\.hour: expected a number/);
    expect(() => parseAtmosphere({ base: { ...base, exposure: undefined }, keyframes: [] })).toThrow(/base\.exposure: expected a number/);
  });

  it('requires keyframes in shift order starting at 20:00', () => {
    const k = (hour: number): unknown => ({ hour, sky: '#000000', ground: '#000000', grade: {} });
    expect(() => parseAtmosphere(doc([k(23), k(20)]))).toThrow(/keyframes must start at 20:00 and run in shift order/);
    expect(() => parseAtmosphere(doc([k(20), k(2), k(23)]))).toThrow(/keyframes must start at 20:00 and run in shift order/);
    expect(() => parseAtmosphere(doc([]))).toThrow(/keyframes must start at 20:00/);
  });
});

describe('per-district keyframes', () => {
  it('takes its keyframes from the district passed in', () => {
    const doc = JSON.parse(JSON.stringify(atmosphere)) as { keyframes: { hour: number; grade?: Record<string, unknown> }[] };
    const first = doc.keyframes[0] as { grade?: Record<string, unknown> };
    first.grade = { ...(first.grade ?? {}), exposure: 2.5 };
    const other = parseAtmosphere(doc);
    expect(gradeForHour(20, other).exposure).toBe(2.5);
    expect(gradeForHour(20, KEYFRAMES).exposure).not.toBe(2.5);
  });
});

describe('ambientForHour', () => {
  it('follows the same keyframes and stays dim', () => {
    for (const k of KEYFRAMES) {
      const a = ambientForHour(k.hour, KEYFRAMES);
      expect(a.sky.equals(k.sky)).toBe(true);
      expect(a.ground.equals(k.ground)).toBe(true);
    }
    for (let h = 0; h < 24; h += 0.5) {
      const a = ambientForHour(h, KEYFRAMES);
      for (const c of [a.sky.r, a.sky.g, a.sky.b, a.ground.r, a.ground.g, a.ground.b]) expect(c).toBeLessThan(0.6);
    }
  });
});

describe('copyGrade', () => {
  it('copies every field into an existing grade without sharing colors', () => {
    const out: GradeParams = defaultGrade();
    const src = gradeForHour(2, KEYFRAMES);
    copyGrade(src, out);
    expect(out).toEqual(src);
    expect(out.fogColor).not.toBe(src.fogColor);
  });
});
