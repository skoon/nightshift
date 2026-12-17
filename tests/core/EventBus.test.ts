import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';

interface TestEvents {
  ping: { n: number };
  pong: Record<string, never>;
}

describe('EventBus', () => {
  it('calls handlers in subscription order with the payload', () => {
    const bus = new EventBus<TestEvents>();
    const seen: string[] = [];
    bus.on('ping', (p) => seen.push(`a${p.n}`));
    bus.on('ping', (p) => seen.push(`b${p.n}`));
    bus.emit('ping', { n: 1 });
    expect(seen).toEqual(['a1', 'b1']);
  });

  it('stops calling a handler after unsubscribe', () => {
    const bus = new EventBus<TestEvents>();
    let count = 0;
    const off = bus.on('pong', () => count++);
    bus.emit('pong', {});
    off();
    bus.emit('pong', {});
    expect(count).toBe(1);
  });

  it('lets a handler error propagate instead of swallowing it', () => {
    const bus = new EventBus<TestEvents>();
    bus.on('pong', () => {
      throw new Error('boom');
    });
    expect(() => bus.emit('pong', {})).toThrow('boom');
  });

  it('tolerates a handler unsubscribing during emit', () => {
    const bus = new EventBus<TestEvents>();
    const seen: number[] = [];
    const off = bus.on('ping', () => {
      seen.push(1);
      off();
    });
    bus.on('ping', () => seen.push(2));
    bus.emit('ping', { n: 0 });
    bus.emit('ping', { n: 0 });
    expect(seen).toEqual([1, 2, 2]);
  });
});
