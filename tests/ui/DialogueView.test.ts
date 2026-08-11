import { describe, expect, it } from 'vitest';
import { TypewriterReveal } from '../../src/ui/DialogueView';

describe('TypewriterReveal', () => {
  it('reveals nothing before any tick', () => {
    const tw = new TypewriterReveal(10);
    tw.reset('hello world');
    expect(tw.visible).toBe('');
    expect(tw.done).toBe(false);
  });

  it('reveals characters proportionally to elapsed time', () => {
    const tw = new TypewriterReveal(10); // 10ms/char
    tw.reset('hello');
    tw.tick(25); // 2.5 chars -> floors to 2
    expect(tw.visible).toBe('he');
    expect(tw.done).toBe(false);
  });

  it('accumulates ticks and completes exactly at full length', () => {
    const tw = new TypewriterReveal(10);
    tw.reset('hi');
    tw.tick(10);
    tw.tick(10);
    expect(tw.visible).toBe('hi');
    expect(tw.done).toBe(true);
  });

  it('never overshoots the text length on a huge tick', () => {
    const tw = new TypewriterReveal(10);
    tw.reset('hi');
    tw.tick(100000);
    expect(tw.visible).toBe('hi');
    expect(tw.done).toBe(true);
  });

  it('skip() jumps straight to the full text', () => {
    const tw = new TypewriterReveal(1000);
    tw.reset('a long line of dialogue');
    tw.skip();
    expect(tw.visible).toBe('a long line of dialogue');
    expect(tw.done).toBe(true);
  });

  it('reset() restarts the reveal for a new node', () => {
    const tw = new TypewriterReveal(10);
    tw.reset('first');
    tw.skip();
    tw.reset('second');
    expect(tw.visible).toBe('');
    expect(tw.done).toBe(false);
  });

  it('treats empty text as immediately done', () => {
    const tw = new TypewriterReveal(10);
    tw.reset('');
    expect(tw.done).toBe(true);
  });
});
