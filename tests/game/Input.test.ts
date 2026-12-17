import { describe, expect, it } from 'vitest';
import { Input } from '../../src/game/Input';

const key = (type: 'keydown' | 'keyup', k: string, repeat = false): Event => Object.assign(new Event(type), { key: k, repeat });

describe('Input', () => {
  it('maps WASD and arrows to a screen axis, with up positive', () => {
    const t = new EventTarget();
    const input = new Input(t);
    t.dispatchEvent(key('keydown', 'w'));
    t.dispatchEvent(key('keydown', 'ArrowLeft'));
    expect(input.move()).toEqual({ x: -1, y: 1, run: false });
    t.dispatchEvent(key('keydown', 'Shift'));
    t.dispatchEvent(key('keyup', 'w'));
    expect(input.move()).toEqual({ x: -1, y: 0, run: true });
  });

  it('cancels opposite keys', () => {
    const t = new EventTarget();
    const input = new Input(t);
    t.dispatchEvent(key('keydown', 'a'));
    t.dispatchEvent(key('keydown', 'd'));
    expect(input.move().x).toBe(0);
  });

  it('reports an action press once, ignoring auto-repeat', () => {
    const t = new EventTarget();
    const input = new Input(t);
    t.dispatchEvent(key('keydown', 'e'));
    t.dispatchEvent(key('keydown', 'e', true));
    expect(input.consume('interact')).toBe(true);
    expect(input.consume('interact')).toBe(false);
  });

  it('releases every key when the window loses focus', () => {
    const t = new EventTarget();
    const input = new Input(t);
    t.dispatchEvent(key('keydown', 'w'));
    t.dispatchEvent(key('keydown', 'e'));
    t.dispatchEvent(new Event('blur'));
    expect(input.move()).toEqual({ x: 0, y: 0, run: false });
    expect(input.consume('interact')).toBe(false);
  });

  it('maps shift actions and keeps Tab and M apart', () => {
    const t = new EventTarget();
    const input = new Input(t);
    for (const k of ['r', 'n', 'Tab', 'm']) t.dispatchEvent(key('keydown', k));
    expect(input.consume('roll')).toBe(true);
    expect(input.consume('endShift')).toBe(true);
    expect(input.consume('drives')).toBe(true);
    expect(input.consume('map')).toBe(true);
    expect(input.consume('map')).toBe(false);
  });

  it('stops Tab from moving browser focus', () => {
    const t = new EventTarget();
    new Input(t);
    const e = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Tab', repeat: false });
    t.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});
