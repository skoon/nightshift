/**
 * §6 / §7 M5-M6: dialogue presentation. Typewriter reveal with skip-to-full
 * on input; choice list; choices are already filtered by the graph's own
 * gating (`DialogueGraph.current()` — see narrative/DialogueGraph.ts), this
 * view just renders whatever the graph hands back and calls `choose`/
 * `advance` in response to input. It never reads or mutates run state
 * itself.
 */

import type { EventBus } from '../core/EventBus';
import type { DialogueGraph } from '../narrative/DialogueGraph';
import type { DialogueNode } from '../narrative/DialogueSchema';
import { ACCENT, makeButton, panelCss, portraitFor, TEXT_DIM } from './theme';

/** Pure, DOM-free reveal timer — the "typewriter" in typewriter reveal.
 *  Exported so its timing logic is unit-testable without a document. */
export class TypewriterReveal {
  #text = '';
  #shownChars = 0;
  readonly #msPerChar: number;

  constructor(msPerChar = 16) {
    this.#msPerChar = msPerChar;
  }

  reset(text: string): void {
    this.#text = text;
    this.#shownChars = 0;
  }

  tick(dtMs: number): void {
    if (dtMs <= 0 || this.#shownChars >= this.#text.length) return;
    this.#shownChars = Math.min(this.#text.length, this.#shownChars + dtMs / this.#msPerChar);
  }

  skip(): void {
    this.#shownChars = this.#text.length;
  }

  get visible(): string {
    return this.#text.slice(0, Math.floor(this.#shownChars));
  }

  get done(): boolean {
    return this.#shownChars >= this.#text.length;
  }
}

export class DialogueView {
  readonly #graph: DialogueGraph;
  readonly #typewriter = new TypewriterReveal();

  readonly #root: HTMLDivElement;
  readonly #portraitEl: HTMLDivElement;
  readonly #speakerEl: HTMLDivElement;
  readonly #textEl: HTMLDivElement;
  readonly #choicesEl: HTMLDivElement;

  #open = false;

  constructor(_bus: EventBus, graph: DialogueGraph, parent: HTMLElement = document.body) {
    this.#graph = graph;

    this.#root = document.createElement('div');
    this.#root.style.cssText = panelCss(
      [
        'left:8px',
        'right:8px',
        'bottom:64px',
        'max-width:900px',
        'margin:0 auto',
        'display:none',
        'z-index:25',
        'cursor:pointer',
        'padding:14px 16px',
      ].join(';'),
    );
    parent.append(this.#root);

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:8px;';
    this.#portraitEl = document.createElement('div');
    this.#portraitEl.style.cssText = [
      'width:34px',
      'height:34px',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'font-weight:800',
      'font-size:13px',
      'border:1px solid currentColor',
      'flex:none',
    ].join(';');
    this.#speakerEl = document.createElement('div');
    this.#speakerEl.style.cssText = 'text-transform:uppercase;letter-spacing:.1em;font-weight:700;';
    head.append(this.#portraitEl, this.#speakerEl);
    this.#root.append(head);

    this.#textEl = document.createElement('div');
    this.#textEl.style.cssText = 'white-space:pre-wrap;min-height:3.6em;';
    this.#root.append(this.#textEl);

    const skipHint = document.createElement('div');
    skipHint.textContent = 'click / space to continue';
    skipHint.style.cssText = `color:${TEXT_DIM};font-size:10px;letter-spacing:.08em;text-align:right;margin-top:2px;`;
    this.#root.append(skipHint);

    this.#choicesEl = document.createElement('div');
    this.#choicesEl.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin-top:10px;cursor:default;';
    this.#root.append(this.#choicesEl);

    // Choice buttons call stopPropagation(), so any click that reaches here
    // landed on the panel chrome (portrait, text, padding) — advance/skip.
    this.#root.addEventListener('click', () => this.#advanceOrSkip());

    for (const ev of ['dialogue:opened', 'dialogue:node'] as const) {
      _bus.on(ev, () => this.#sync());
    }
    _bus.on('dialogue:closed', () => this.#hide());
  }

  get isOpen(): boolean {
    return this.#open;
  }

  /** Advances the typewriter. Call every sim step while a conversation is
   *  open (cheap no-op otherwise) — this view has no timer of its own. */
  tick(dtMs: number): void {
    if (!this.#open) return;
    this.#typewriter.tick(dtMs);
    this.#renderText();
  }

  handleSkipKey(): void {
    if (this.#open) this.#advanceOrSkip();
  }

  /** Re-syncs from the graph directly, bypassing bus events. Needed once
   *  after `DialogueGraph.restore()` (SaveGame load) — restore() replays no
   *  events, so nothing else would tell this view a conversation reopened
   *  mid-run. */
  refresh(): void {
    if (this.#graph.isOpen()) this.#sync();
    else this.#hide();
  }

  #advanceOrSkip(): void {
    if (!this.#typewriter.done) {
      this.#typewriter.skip();
      this.#renderText();
      return;
    }
    const node = this.#graph.current();
    if (!node.choices || node.choices.length === 0) this.#graph.advance();
  }

  #sync(): void {
    this.#open = true;
    this.#root.style.display = 'block';
    const node = this.#graph.current();
    this.#typewriter.reset(node.text);

    const p = portraitFor(node.portrait ?? node.speaker);
    this.#portraitEl.textContent = p.glyph;
    this.#portraitEl.style.color = p.color;
    this.#speakerEl.textContent = node.speaker;
    this.#speakerEl.style.color = p.color;

    this.#renderText();
    this.#renderChoices(node);
  }

  #renderChoices(node: DialogueNode): void {
    this.#choicesEl.innerHTML = '';
    if (node.choices && node.choices.length > 0) {
      node.choices.forEach((choice, i) => {
        const b = makeButton(choice.text);
        b.style.cssText += 'display:block;width:100%;text-align:left;';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!this.#typewriter.done) {
            this.#typewriter.skip();
            this.#renderText();
            return;
          }
          this.#graph.choose(i);
        });
        this.#choicesEl.append(b);
      });
    } else {
      const hint = document.createElement('div');
      hint.textContent = node.end ? '— end —' : '▾';
      hint.style.cssText = `color:${ACCENT};font-size:11px;`;
      this.#choicesEl.append(hint);
    }
  }

  #renderText(): void {
    this.#textEl.textContent = this.#typewriter.visible;
    const done = this.#typewriter.done;
    this.#choicesEl.style.opacity = done ? '1' : '.2';
    this.#choicesEl.style.pointerEvents = done ? 'auto' : 'none';
  }

  #hide(): void {
    this.#open = false;
    this.#root.style.display = 'none';
  }
}
