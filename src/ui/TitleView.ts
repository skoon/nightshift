/**
 * §7 M9: the title screen. Covers the canvas on load with NEW RUN / CONTINUE.
 *
 * Both buttons resolve to a page load rather than resetting state in place:
 * main.ts already builds a fresh world, sim, dialogue graph and UI from
 * whatever `SaveGame.load` returns at boot, so "start a new run" is exactly
 * "boot with no save" and "continue" is exactly "boot with one". Rebuilding
 * that by hand from here would mean re-deriving RunState, dialogue position,
 * bark pool and audio state in a second place, and the two would drift.
 *
 * ponytail: a reload costs the ~1s district generation the player already
 * paid on first load. If that ever becomes the wrong tradeoff, the upgrade is
 * a `resetRun()` on main.ts's side that this file calls instead — the button
 * wiring doesn't change.
 */

import * as SaveGame from '../core/SaveGame';
import { ACCENT, FONT_SM, hexAlpha, makeButton, setButtonEnabled, TEXT, TEXT_DIM } from './theme';

export interface SavedRun {
  readonly cycle: number;
  readonly condition: number;
  readonly drivesDone: number;
}

/** What CONTINUE offers, or null if there is nothing to continue.
 *
 *  A finished run is deliberately not resumable: main.ts restores it happily,
 *  but the sim refuses to roll or advance once `ended` is set, so the player
 *  would land in a run with no legal moves and no end card (that only fires on
 *  the live 'run:ended' event). Refusing it here is what keeps that softlock
 *  off the board. */
export function resumableRun(store: SaveGame.KeyValueStore): SavedRun | null {
  const payload = SaveGame.load(store);
  if (!payload || payload.run.ended !== null) return null;
  return {
    cycle: payload.run.cycle,
    condition: payload.run.condition,
    drivesDone: payload.run.completedDrives.length,
  };
}

export class TitleView {
  readonly #root: HTMLDivElement;
  readonly #store: SaveGame.KeyValueStore;
  readonly #reload: () => void;
  readonly #newBtn: HTMLButtonElement;
  /** NEW RUN over a live save is a destructive click, so it arms first. */
  #armed = false;

  constructor(
    store: SaveGame.KeyValueStore,
    parent: HTMLElement = document.body,
    reload: () => void = () => location.reload(),
  ) {
    this.#store = store;
    this.#reload = reload;

    const saved = resumableRun(store);

    this.#root = document.createElement('div');
    this.#root.style.cssText = [
      'position:fixed',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'gap:10px',
      // Sits above every other overlay: CycleView is z-index 10, SlotView 15,
      // DialogueView 20, HUD's end card 50.
      'z-index:100',
      'background:radial-gradient(120% 90% at 50% 40%, rgba(8,14,24,.965), rgba(2,3,6,.995))',
      `font:${FONT_SM}`,
      `color:${TEXT}`,
      'letter-spacing:.05em',
    ].join(';');

    const title = document.createElement('div');
    title.textContent = 'NIGHTSHIFT';
    title.style.cssText = [
      'font:700 44px/1 ui-monospace,SFMono-Regular,Menlo,monospace',
      `color:${ACCENT}`,
      'letter-spacing:.22em',
      `text-shadow:0 0 18px ${hexAlpha(ACCENT, 0.55)}`,
      'margin-right:-.22em', // letter-spacing pads the right edge; keep it optically centred
    ].join(';');

    const tagline = document.createElement('div');
    tagline.textContent = 'The Ninth Tier · one district · a body on a lease';
    tagline.style.cssText = `color:${TEXT_DIM};margin-bottom:18px;`;

    this.#newBtn = makeButton('New Run');
    this.#newBtn.style.minWidth = '200px';
    this.#newBtn.addEventListener('click', () => this.#startNew(saved !== null));

    const continueBtn = makeButton('Continue');
    continueBtn.style.minWidth = '200px';
    continueBtn.addEventListener('click', () => this.#hide());
    setButtonEnabled(continueBtn, saved !== null);

    const status = document.createElement('div');
    status.style.cssText = `color:${TEXT_DIM};margin-top:14px;max-width:420px;text-align:center;line-height:1.7;`;
    status.textContent = saved
      ? `Saved run — cycle ${saved.cycle}, condition ${saved.condition}, ${saved.drivesDone} of 3 drives done.`
      : 'No saved run. WASD to walk, E to talk, F to work a location.';

    this.#root.append(title, tagline, this.#newBtn, continueBtn, status);
    parent.append(this.#root);

    // The world is already live behind this screen and main.ts listens for
    // keys on window, so without this a player leaning on WASD/E/F at the
    // title walks off and opens dialogue they can't see. Capture on window
    // runs ahead of every bubble-phase listener there, whatever the order
    // they were registered in.
    addEventListener('keydown', this.#swallowKeys, true);
  }

  readonly #swallowKeys = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation();
  };

  #hide(): void {
    removeEventListener('keydown', this.#swallowKeys, true);
    this.#root.remove();
  }

  #startNew(hasSave: boolean): void {
    // No save means main.ts already booted a fresh run behind this screen, so
    // New Run is just a dismiss. Reloading here instead would land back on the
    // title with — still — no save, which is a first-play softlock: the button
    // that starts the game would be the button that can never start it.
    if (!hasSave) {
      this.#hide();
      return;
    }
    if (!this.#armed) {
      this.#armed = true;
      this.#newBtn.textContent = 'Erase saved run?';
      return;
    }
    // A save exists, so the live run was restored from it at boot — only a
    // reload with the save gone produces a genuinely fresh one.
    SaveGame.clearSave(this.#store);
    this.#reload();
  }
}
