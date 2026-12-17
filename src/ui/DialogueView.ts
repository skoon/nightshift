// Bottom-of-screen conversation panel: portrait (64×64 at 3×), speaker name and a 45 cps typewriter.
// Space/Enter/click finishes the line, then continues; 1–9 pick a choice; Esc walks away.
import { portraitCanvas } from '../art/portraits';
import type { DialogueRunner, ViewNode } from '../narrative/DialogueGraph';
import { h, keyCap } from './dom';
import type { Modals } from './Modals';

export interface SpeakerDef {
  name: string;
  portrait?: string;
  italic?: boolean;
}

const ID = 'dialogue';
const CPS = 45;

export class DialogueView {
  private readonly veil = h('div', { class: 'dialogue-veil' });
  private runner: DialogueRunner | null = null;
  private onClose: (() => void) | null = null;
  private view: ViewNode | null = null;
  private shown = 0;
  private timer: number | null = null;
  private textEl: HTMLElement | null = null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly modals: Modals,
    private readonly speakers: Readonly<Record<string, SpeakerDef>>,
    /** Called as the typewriter reveals text, about every third letter (the audio blip). */
    private readonly onType: () => void = () => {},
  ) {
    this.veil.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.choice')) return;
      this.proceed();
    });
  }

  get isOpen(): boolean {
    return this.runner !== null;
  }

  /** Shows the runner's current node. onClose runs once, when the conversation ends or is left. */
  show(runner: DialogueRunner, onClose: () => void): void {
    this.runner = runner;
    this.onClose = onClose;
    this.modals.open(ID, (k) => this.key(k));
    this.parent.append(this.veil);
    this.render();
  }

  close(): void {
    if (!this.runner) return;
    this.stopTyping();
    this.runner = null;
    this.veil.remove();
    this.modals.close(ID);
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }

  private key(k: string): void {
    if (k === 'escape') return this.close();
    if (k === ' ' || k === 'enter' || k === 'e') return this.proceed();
    if (/^[1-9]$/.test(k)) this.pick(Number(k) - 1);
  }

  private get typing(): boolean {
    return this.view !== null && this.shown < this.view.text.length;
  }

  private proceed(): void {
    const r = this.runner;
    if (!r || !this.view) return;
    if (this.typing) return this.finishLine();
    if (this.view.choices.some((c) => c.enabled) && !this.view.continues) return;
    r.advance();
    if (r.finished) return this.close();
    this.render();
  }

  private pick(i: number): void {
    const r = this.runner;
    const c = this.view?.choices[i];
    if (!r || !c) return;
    if (this.typing) this.finishLine();
    if (!c.enabled) return;
    r.choose(i);
    this.render();
  }

  private stopTyping(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  private finishLine(): void {
    if (!this.view) return;
    this.shown = this.view.text.length;
    this.stopTyping();
    this.paintText();
    this.paintChoices();
  }

  private paintText(): void {
    if (this.textEl && this.view) this.textEl.textContent = this.view.text.slice(0, this.shown);
  }

  private choicesEl = h('div', { class: 'choices' });

  private paintChoices(): void {
    const v = this.view;
    if (!v) return;
    if (this.typing) return void this.choicesEl.replaceChildren();
    const items: HTMLElement[] = v.choices.map((c, i) =>
      h('button', { class: `choice${c.enabled ? '' : ' locked'}`, onClick: () => this.pick(i) }, [keyCap(String(i + 1)), c.text, c.lockedReason !== null && h('span', { class: 'why', text: ` — ${c.lockedReason}` })]),
    );
    if (v.continues || v.end || !v.choices.some((c) => c.enabled)) items.push(h('div', { class: 'more' }, [keyCap('Space'), v.end ? 'end' : 'continue']));
    this.choicesEl.replaceChildren(...items);
  }

  private render(): void {
    const r = this.runner;
    if (!r) return;
    this.stopTyping();
    const v = r.node();
    this.view = v;
    this.shown = 0;
    const sp = this.speakers[v.speaker];
    if (!sp) throw new Error(`DialogueView: unknown speaker "${v.speaker}"`);
    const portraitId = v.portrait ?? sp.portrait;
    this.textEl = h('div', { class: `line${sp.italic ? ' italic' : ''}` });
    this.choicesEl = h('div', { class: 'choices' });
    const portrait = portraitId ? h('div', { class: 'portrait' }, [portraitCanvas(portraitId)]) : null;
    this.veil.replaceChildren(
      h('div', { class: `dialogue${portrait ? '' : ' no-portrait'}` }, [
        portrait,
        h('div', { class: 'body' }, [sp.name ? h('div', { class: 'speaker', text: sp.name }) : null, this.textEl, this.choicesEl, h('div', { class: 'leave' }, [keyCap('Esc'), 'walk away'])]),
      ]),
    );
    const started = performance.now();
    this.timer = window.setInterval(() => {
      const before = this.shown;
      this.shown = Math.min(v.text.length, Math.floor(((performance.now() - started) / 1000) * CPS));
      for (let i = before; i < this.shown; i++) if (i % 3 === 0 && v.text[i] !== ' ') this.onType();
      this.paintText();
      if (!this.typing) this.finishLine();
    }, 1000 / 60);
    this.paintText();
  }
}
