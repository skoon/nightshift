// Bark bubbles over nearby pedestrians. BarkDirector decides who speaks and when (pure, tested);
// BarkLayer draws the bubbles as DOM nodes with textContent, so model text can never become markup.
import type { Rng } from '../core/Rng.ts';
import type { Bark } from '../narrative/barks.ts';
import type { Vec2 } from '../sim/types.ts';

export interface Speaker {
  id: number;
  archetype: string;
}

export interface SpeakerSource {
  nearest(at: Vec2, maxM: number, skip: (id: number) => boolean): Speaker | null;
}

export interface BarkSupply {
  take(archetype: string): Bark;
}

export interface Bubble {
  speaker: number;
  text: string;
  alpha: number;
}

export interface BarkTiming {
  minS: number;
  maxS: number;
  lifeS: number;
  rangeM: number;
}

const DEFAULTS: BarkTiming = { minS: 6, maxS: 12, lifeS: 4.5, rangeM: 9 };
const MAX_BUBBLES = 2;
const FADE_S = 0.6;

export class BarkDirector {
  private readonly t: BarkTiming;
  private untilNextS: number;
  private bubbles: { speaker: number; text: string; ageS: number }[] = [];

  constructor(
    private readonly supply: BarkSupply,
    private readonly rng: Rng,
    timing: Partial<BarkTiming> = {},
  ) {
    this.t = { ...DEFAULTS, ...timing };
    if (this.t.minS > this.t.maxS) throw new Error(`BarkDirector: minS ${this.t.minS} > maxS ${this.t.maxS}`);
    this.untilNextS = this.interval();
  }

  get active(): readonly Bubble[] {
    return this.bubbles.map((b) => ({
      speaker: b.speaker,
      text: b.text,
      alpha: Math.max(0, Math.min(1, (this.t.lifeS - b.ageS) / FADE_S)),
    }));
  }

  update(dtS: number, player: Vec2, crowd: SpeakerSource, paused: boolean): void {
    if (paused) {
      this.bubbles = [];
      return;
    }
    for (const b of this.bubbles) b.ageS += dtS;
    this.bubbles = this.bubbles.filter((b) => b.ageS < this.t.lifeS);
    this.untilNextS -= dtS;
    if (this.untilNextS > 0) return;
    this.untilNextS = this.interval();
    if (this.bubbles.length >= MAX_BUBBLES) return;
    const who = crowd.nearest(player, this.t.rangeM, (id) => this.bubbles.some((b) => b.speaker === id));
    if (!who) return;
    this.bubbles.push({ speaker: who.id, text: this.supply.take(who.archetype).text, ageS: 0 });
  }

  private interval(): number {
    return this.rng.range(this.t.minS, this.t.maxS);
  }
}

/** Positions one DOM bubble per active bark; `place` returns CSS pixels above the speaker's head, or null off screen. */
export class BarkLayer {
  private readonly root: HTMLElement;
  private readonly nodes = new Map<number, HTMLElement>();

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'barks';
    parent.append(this.root);
  }

  sync(bubbles: readonly Bubble[], place: (speaker: number) => { x: number; y: number } | null): void {
    const live = new Set<number>();
    for (const b of bubbles) {
      const at = place(b.speaker);
      if (!at) continue;
      live.add(b.speaker);
      let el = this.nodes.get(b.speaker);
      if (!el) {
        el = document.createElement('div');
        el.className = 'bark';
        this.root.append(el);
        this.nodes.set(b.speaker, el);
      }
      if (el.textContent !== b.text) el.textContent = b.text;
      el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`;
      el.style.opacity = b.alpha.toFixed(2);
    }
    for (const [id, el] of this.nodes) {
      if (live.has(id)) continue;
      el.remove();
      this.nodes.delete(id);
    }
  }
}
