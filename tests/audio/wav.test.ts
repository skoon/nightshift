import { describe, expect, it } from 'vitest';
import { encodeWav } from '../../tools/wav';
import { generateAll, SOUND_NAMES, SAMPLE_RATE } from '../../tools/gen-audio';

const ascii = (b: Uint8Array, at: number, n: number): string => String.fromCharCode(...b.slice(at, at + n));

describe('encodeWav', () => {
  it('writes a 16-bit mono PCM RIFF header with correct sizes', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const b = encodeWav(samples, 22050);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    expect(b.byteLength).toBe(44 + samples.length * 2);
    expect(ascii(b, 0, 4)).toBe('RIFF');
    expect(v.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(ascii(b, 8, 4)).toBe('WAVE');
    expect(ascii(b, 12, 4)).toBe('fmt ');
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1); // PCM
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(22050);
    expect(v.getUint32(28, true)).toBe(44100); // byte rate
    expect(v.getUint16(32, true)).toBe(2); // block align
    expect(v.getUint16(34, true)).toBe(16);
    expect(ascii(b, 36, 4)).toBe('data');
    expect(v.getUint32(40, true)).toBe(samples.length * 2);
  });

  it('quantizes and clamps samples to int16', () => {
    const b = encodeWav(new Float32Array([0, 0.5, -0.5, 1, -1, 3, -3]), 22050);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const s = Array.from({ length: 7 }, (_, i) => v.getInt16(44 + i * 2, true));
    expect(s).toEqual([0, 16384, -16384, 32767, -32768, 32767, -32768]);
  });

  it('rejects a non-finite sample instead of writing noise', () => {
    expect(() => encodeWav(new Float32Array([0, Number.NaN]), 22050)).toThrow(/sample 1/);
  });
});

describe('generateAll', () => {
  it('makes every named sound, deterministically', () => {
    const a = generateAll();
    const b = generateAll();
    expect(Object.keys(a).sort()).toEqual([...SOUND_NAMES].sort());
    for (const name of SOUND_NAMES) expect(a[name]).toEqual(b[name]);
  });

  it('stays in range, is never silent and fits the ~1.2 MB budget', () => {
    const all = generateAll();
    let bytes = 0;
    for (const name of SOUND_NAMES) {
      const s = all[name] as Float32Array;
      let peak = 0;
      for (const x of s) peak = Math.max(peak, Math.abs(x));
      expect(peak, name).toBeGreaterThan(0.05);
      expect(peak, name).toBeLessThanOrEqual(1);
      bytes += 44 + s.length * 2;
    }
    expect(SAMPLE_RATE).toBe(22050);
    expect(bytes).toBeGreaterThan(600_000);
    expect(bytes).toBeLessThan(1_400_000);
  });

  it('makes the loops seamless: the last sample leads back into the first', () => {
    const all = generateAll();
    for (const name of ['rain', 'hum', 'neon'] as const) {
      const s = all[name] as Float32Array;
      let maxStep = 0;
      for (let i = 1; i < s.length; i++) maxStep = Math.max(maxStep, Math.abs((s[i] as number) - (s[i - 1] as number)));
      const seam = Math.abs((s[0] as number) - (s[s.length - 1] as number));
      expect(seam, name).toBeLessThanOrEqual(maxStep);
      expect(seam, name).toBeLessThan(0.2);
    }
  });
});
