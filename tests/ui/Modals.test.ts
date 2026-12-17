import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Modals } from '../../src/ui/Modals';

const key = (k: string, repeat = false): Event => Object.assign(new Event('keydown'), { key: k, repeat });

function setup(): { t: EventTarget; m: Modals; log: boolean[] } {
  const t = new EventTarget();
  const bus = new EventBus<GameEvents>();
  const log: boolean[] = [];
  bus.on('ui:modal', (p) => log.push(p.open));
  return { t, m: new Modals(t, bus), log };
}

describe('Modals', () => {
  it('sends keys only to the topmost modal', () => {
    const { t, m } = setup();
    const a: string[] = [];
    const b: string[] = [];
    m.open('a', (k) => void a.push(k));
    m.open('b', (k) => void b.push(k));
    t.dispatchEvent(key('1'));
    m.close('b');
    t.dispatchEvent(key('Escape'));
    expect(b).toEqual(['1']);
    expect(a).toEqual(['escape']);
  });

  it('ignores keys and auto-repeat when nothing is open', () => {
    const { t, m } = setup();
    const a: string[] = [];
    t.dispatchEvent(key('1'));
    m.open('a', (k) => void a.push(k));
    t.dispatchEvent(key('enter', true));
    expect(a).toEqual([]);
    expect(m.active).toBe(true);
  });

  it('announces ui:modal only when the stack becomes non-empty or empty', () => {
    const { m, log } = setup();
    m.open('a', () => undefined);
    m.open('b', () => undefined);
    m.close('a');
    m.close('b');
    expect(log).toEqual([true, false]);
    expect(m.active).toBe(false);
  });

  it('re-opening an id moves it to the top instead of stacking it twice', () => {
    const { t, m } = setup();
    const a: string[] = [];
    m.open('a', (k) => void a.push(k));
    m.open('b', () => undefined);
    m.open('a', (k) => void a.push(`again:${k}`));
    t.dispatchEvent(key('x'));
    expect(a).toEqual(['again:x']);
    expect(m.isOpen('b')).toBe(true);
  });

  it('closing an id that is not open is a no-op', () => {
    const { m, log } = setup();
    m.close('nope');
    expect(log).toEqual([]);
  });
});
