// The title screen, shown before the game is built. Continue appears only for a save that loads;
// an unreadable save is explained rather than hidden. It has its own key handling (no game yet).
import { h, keyCap } from './dom';
import type { TitleModel } from './screens';

export interface TitleChoice {
  fresh: boolean;
  muted: boolean;
}

export class TitleView {
  private muted = false;
  private readonly root: HTMLElement;
  private readonly soundEl = h('span');
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'enter' || k === ' ') this.choose(!this.model.canContinue);
    else if (k === 'c' && this.model.canContinue) this.choose(false);
    else if (k === 'n') this.choose(true);
    else if (k === 'v') this.toggleSound();
  };

  constructor(
    private readonly parent: HTMLElement,
    private readonly model: TitleModel,
    private readonly onChoose: (c: TitleChoice) => void,
  ) {
    const actions: HTMLElement[] = [];
    if (model.continueLabel) actions.push(h('button', { class: 'act emph', onClick: () => this.choose(false) }, [keyCap('Enter'), model.continueLabel]));
    actions.push(h('button', { class: `act${model.canContinue ? '' : ' emph'}`, onClick: () => this.choose(true) }, [keyCap(model.canContinue ? 'N' : 'Enter'), model.newLabel]));
    actions.push(h('button', { class: 'act', onClick: () => this.toggleSound() }, [keyCap('V'), this.soundEl]));
    this.paintSound();
    this.root = h('div', { class: 'title-screen' }, [
      h('div', { class: 'title-card' }, [
        h('h1', { text: 'NIGHTSHIFT' }),
        h('div', { class: 'sub', text: 'District 01 · Lantern Sump' }),
        model.note !== null && h('div', { class: 'note', text: model.note }),
        h('div', { class: 'actions' }, actions),
        h('div', { class: 'controls', text: 'WASD move · Shift run · E interact · R roll · N end shift · Tab drives · M map · V sound' }),
      ]),
    ]);
    parent.append(this.root);
    window.addEventListener('keydown', this.onKey);
  }

  private toggleSound(): void {
    this.muted = !this.muted;
    this.paintSound();
  }

  private paintSound(): void {
    this.soundEl.textContent = this.muted ? 'Sound: off' : 'Sound: on';
  }

  private choose(fresh: boolean): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.onChoose({ fresh, muted: this.muted });
  }
}
