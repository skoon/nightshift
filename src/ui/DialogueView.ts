import type { State } from '../sim/Types.ts';
import type { DialogueGraph } from '../narrative/DialogueGraph.ts';
import { escape } from './HUD.ts';
export class DialogueView {
    readonly element = document.createElement('div');
    private engine: DialogueGraph;
    private timer: ReturnType<typeof setInterval> | null = null;
    private key = '';
    private full = '';
    private shown = 0;
    private choose: (i: number) => void;
    private save: () => void;
    constructor(engine: DialogueGraph, choose: (i: number) => void, save: () => void) { this.engine = engine; this.choose = choose; this.save = save; document.body.append(this.element); this.element.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b)
        return; if (b.dataset.choice !== undefined)
        this.choose(Number(b.dataset.choice)); if (b.dataset.skip !== undefined)
        this.reveal(); if (b.dataset.save !== undefined)
        this.save(); }); }
    update(state: State): void {
        const current = this.engine.current(state);
        if (!current) {
            this.clear();
            this.key = '';
            this.element.innerHTML = '';
            return;
        }
        const key = `${current.graph.id}:${state.dialogue!.node}`;
        if (key === this.key)
            return;
        this.clear();
        this.key = key;
        this.full = current.node.text;
        this.shown = 0;
        this.element.innerHTML = `<div class="dialogue-backdrop"><article class="dialogue"><div class="portrait ${current.node.portrait}" aria-label="Portrait of ${escape(current.node.speaker)}"><div class="pixel-head"></div><div class="pixel-body"></div><span>${escape(current.node.speaker)}</span></div><div class="dialogue-content"><div class="eyebrow">${escape(current.graph.title)}</div><h2>${escape(current.node.speaker)}</h2><div class="prose"></div><button class="skip" data-skip>Reveal text <kbd>Space</kbd></button><div class="choices" hidden>${current.choices.map(({ choice, index }) => `<button data-choice="${index}">${escape(choice.text)} <span>→</span></button>`).join('')}${current.choices.length === 0 ? '<p>No further choices. Return to your saved game from the menu.</p>' : ''}</div><button class="dialogue-save" data-save>Save conversation</button></div></article></div>`;
        this.timer = setInterval(() => { this.shown = Math.min(this.full.length, this.shown + 12); this.paint(); if (this.shown === this.full.length)
            this.reveal(); }, 20);
    }
    reveal(): void { this.clear(); this.shown = this.full.length; this.paint(); const choices = this.element.querySelector<HTMLElement>('.choices'), skip = this.element.querySelector<HTMLElement>('.skip'); if (choices)
        choices.hidden = false; if (skip)
        skip.hidden = true; }
    private paint(): void { const p = this.element.querySelector('.prose'); if (p)
        p.textContent = this.full.slice(0, this.shown); }
    private clear(): void { if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
    } }
}
