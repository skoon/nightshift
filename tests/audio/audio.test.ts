import { afterEach, describe, expect, it } from 'vitest';
import { Audio } from '../../src/audio/Audio';
import { EventBus } from '../../src/core/EventBus';

/**
 * Just enough Web Audio to let Audio build its graph. We only assert on the
 * oscillators it creates — everything else exists so the constructor chain
 * does not throw.
 */
function stubContext() {
  const oscillators: { type: string; freq: number }[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  const node = () => {
    const n: Record<string, unknown> = { connect: (dst: unknown) => dst, disconnect() {} };
    return n;
  };
  const ctx = {
    state: 'running',
    currentTime: 0,
    sampleRate: 8000,
    destination: node(),
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), type: '', frequency: param(), Q: param() }),
    createBuffer: (_ch: number, frames: number) => ({
      getChannelData: () => new Float32Array(frames),
    }),
    createBufferSource: () => ({ ...node(), buffer: null, loop: false, start() {} }),
    createOscillator: () => {
      const rec = { type: 'sine', freq: 0 };
      oscillators.push(rec);
      return {
        ...node(),
        set type(v: string) {
          rec.type = v;
        },
        frequency: {
          ...param(),
          set value(v: number) {
            rec.freq = v;
          },
          setValueAtTime: (v: number) => void (rec.freq = v),
        },
        start() {},
        stop() {},
      };
    },
    resume: async () => {},
    close: async () => {},
  };
  return { ctx, oscillators };
}

const realCtor = globalThis.AudioContext;
afterEach(() => {
  if (realCtor) globalThis.AudioContext = realCtor;
  else Reflect.deleteProperty(globalThis, 'AudioContext');
});

describe('Audio', () => {
  it('is a no-op without Web Audio rather than throwing', async () => {
    Reflect.deleteProperty(globalThis, 'AudioContext');
    const bus = new EventBus();
    const audio = new Audio(bus);
    await audio.start();
    expect(audio.running).toBe(false);
    // Events must still be safe to emit with no graph behind them.
    bus.emit('die:spent', { slot: 's', value: 6, band: 'positive' });
    audio.setRain(1);
    audio.setNight(1);
  });

  it('pitches the die blip by outcome band', async () => {
    const { ctx, oscillators } = stubContext();
    globalThis.AudioContext = function () {
      return ctx;
    } as unknown as typeof AudioContext;

    const bus = new EventBus();
    const audio = new Audio(bus);
    await audio.start();
    expect(audio.running).toBe(true);

    const beforeUi = oscillators.length; // the hum built three
    bus.emit('die:spent', { slot: 's', value: 6, band: 'positive' });
    bus.emit('die:spent', { slot: 's', value: 3, band: 'neutral' });
    bus.emit('die:spent', { slot: 's', value: 1, band: 'negative' });

    expect(oscillators.slice(beforeUi).map((o) => o.freq)).toEqual([880, 660, 392]);
  });

  it('stops responding to events after dispose', async () => {
    const { ctx, oscillators } = stubContext();
    globalThis.AudioContext = function () {
      return ctx;
    } as unknown as typeof AudioContext;

    const bus = new EventBus();
    const audio = new Audio(bus);
    await audio.start();
    audio.dispose();
    const before = oscillators.length;
    bus.emit('toast', { text: 'x' });
    expect(oscillators.length).toBe(before);
  });
});
