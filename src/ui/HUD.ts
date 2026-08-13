/**
 * §4.2: resources, dice, clocks, drives — always legible. The player must
 * always be able to answer "what am I working toward and how close am I?"
 *
 * Plain DOM overlay (§2: no React), subscribed to EventBus only — never
 * reaches into Sim internals, only calls the public `snapshot()` to read
 * state after a bus event says something changed.
 */

import type { EventBus } from '../core/EventBus';
import type { Sim } from '../sim/Sim';
import type { ClockDef, DriveDef } from '../sim/types';
import { ACCENT, BAD, GOOD, TEXT_DIM, WARN, hexAlpha, makeButton, panelCss, segmentBar } from './theme';

const CONDITION_MAX = 100;
const ENERGY_MAX = 5;

export class HUD {
  readonly #sim: Sim;
  readonly #clocks: readonly ClockDef[];
  readonly #drives: readonly DriveDef[];

  readonly #resourcesEl: HTMLDivElement;
  readonly #drivesEl: HTMLDivElement;
  readonly #promptEl: HTMLDivElement;
  readonly #toastEl: HTMLDivElement;
  readonly #endEl: HTMLDivElement;
  readonly #endTextEl: HTMLDivElement;
  readonly #barkEl: HTMLDivElement;
  #toastTimer: ReturnType<typeof setTimeout> | undefined;
  #barkTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    bus: EventBus,
    sim: Sim,
    clocks: readonly ClockDef[],
    drives: readonly DriveDef[],
    parent: HTMLElement = document.body,
    // Reloading is what returns to the title: main.ts builds the whole run
    // from the save at boot, and TitleView owns the fresh-start path from
    // there. Injected so a test can watch it without navigating.
    onReturnToTitle: () => void = () => location.reload(),
  ) {
    this.#sim = sim;
    this.#clocks = clocks;
    this.#drives = drives;

    this.#resourcesEl = document.createElement('div');
    this.#resourcesEl.style.cssText = panelCss('top:8px;right:8px;padding:8px 12px;white-space:pre;');
    parent.append(this.#resourcesEl);

    this.#drivesEl = document.createElement('div');
    // top:120px, not 8px: debug/PerfHUD.ts docks a permanent debug readout at
    // top:8px;left:8px (six lines, ~100px tall) and this file can't touch
    // debug/ to move it, so the drives panel gives it clearance instead.
    this.#drivesEl.style.cssText = panelCss(
      'top:120px;left:8px;padding:8px 12px;white-space:pre;max-width:340px;',
    );
    parent.append(this.#drivesEl);

    this.#promptEl = document.createElement('div');
    this.#promptEl.style.cssText = panelCss(
      `bottom:64px;left:50%;transform:translateX(-50%);padding:5px 14px;display:none;color:${ACCENT};`,
    );
    parent.append(this.#promptEl);

    this.#toastEl = document.createElement('div');
    this.#toastEl.style.cssText = panelCss(
      'top:8px;left:50%;transform:translateX(-50%);padding:6px 14px;display:none;',
    );
    parent.append(this.#toastEl);

    // Ambient barks (§6): overheard, not addressed to the player, so they get
    // their own quiet line low-left rather than the toast the player's own
    // actions use. Projecting a bubble onto the speaking sprite would need the
    // crowd's screen position every frame for a cosmetic flourish.
    this.#barkEl = document.createElement('div');
    this.#barkEl.style.cssText = panelCss(
      `bottom:64px;left:8px;padding:5px 12px;display:none;max-width:420px;` +
        `color:${TEXT_DIM};font-style:italic;`,
    );
    parent.append(this.#barkEl);

    this.#endEl = document.createElement('div');
    this.#endEl.style.cssText = [
      'position:fixed',
      'inset:0',
      'display:none',
      'align-items:center',
      'justify-content:center',
      'flex-direction:column',
      'gap:8px',
      'background:rgba(2,3,6,.86)',
      `font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace`,
      `color:${BAD}`,
      'z-index:50',
      'letter-spacing:.05em',
      'text-transform:uppercase',
    ].join(';');
    this.#endTextEl = document.createElement('div');
    this.#endTextEl.style.cssText = 'text-align:center;';
    // Without this the end card is a dead end — the run is over, every other
    // control is behind a full-screen overlay, and the only way out is the
    // browser's reload button.
    const titleBtn = makeButton('Return to title');
    titleBtn.style.marginTop = '10px';
    titleBtn.addEventListener('click', onReturnToTitle);
    this.#endEl.append(this.#endTextEl, titleBtn);
    parent.append(this.#endEl);

    for (const ev of [
      'resource:changed',
      'clock:changed',
      'clock:filled',
      'drive:completed',
      'cycle:started',
      'cycle:ended',
      'upkeep:resolved',
    ] as const) {
      bus.on(ev, () => this.refresh());
    }
    bus.on('toast', ({ text }) => this.#showToast(text));
    bus.on('bark:spoken', ({ text }) => this.#showBark(text));
    // Both endings arrive the same way: Drives.checkDrives sets ended
    // 'authored' when the last drive lands, Resources does it for Condition 0.
    bus.on('run:ended', ({ reason }) => this.#showEnded(reason));

    this.refresh();
  }

  /** Re-reads Sim's public snapshot and redraws. Called on every relevant
   *  bus event; cheap enough to just always redo the strings. */
  refresh(): void {
    const s = this.#sim.snapshot();

    const cond = segmentBar(Math.round((s.condition / CONDITION_MAX) * 20), 20);
    const condColor = s.condition <= 25 ? BAD : s.condition <= 55 ? WARN : GOOD;
    const energy = segmentBar(s.energy, ENERGY_MAX);

    this.#resourcesEl.innerHTML =
      `CYCLE ${s.cycle}\n` +
      `CONDITION <span style="color:${condColor}">${cond}</span> ${s.condition}/${CONDITION_MAX}\n` +
      `ENERGY    <span style="color:${ACCENT}">${energy}</span> ${s.energy}/${ENERGY_MAX}\n` +
      `CRED      ${s.cred}`;

    const lines: string[] = ['DRIVES'];
    for (const d of this.#drives) {
      const done = s.completedDrives.includes(d.id);
      lines.push('');
      lines.push(`${done ? '✓ ' : '· '}${d.label}`);
      for (const cid of d.clocks) {
        const def = this.#clocks.find((c) => c.id === cid);
        if (!def || def.hidden) continue;
        const cur = s.clocks[cid] ?? 0;
        const barLen = Math.min(def.segments, 12);
        const bar = segmentBar(Math.round((cur / def.segments) * barLen), barLen);
        lines.push(`  ${def.label.padEnd(20, ' ')} ${bar} ${cur}/${def.segments}`);
      }
    }
    this.#drivesEl.innerHTML = `<span style="color:${TEXT_DIM}">${lines.join('\n')}</span>`;
  }

  setPrompt(text: string | null): void {
    if (text === null) {
      this.#promptEl.style.display = 'none';
      return;
    }
    this.#promptEl.textContent = text;
    this.#promptEl.style.display = 'block';
  }

  #showToast(text: string): void {
    this.#toastEl.textContent = text;
    this.#toastEl.style.display = 'block';
    if (this.#toastTimer) clearTimeout(this.#toastTimer);
    this.#toastTimer = setTimeout(() => {
      this.#toastEl.style.display = 'none';
    }, 3600);
  }

  #showBark(text: string): void {
    this.#barkEl.textContent = `“${text}”`;
    this.#barkEl.style.display = 'block';
    if (this.#barkTimer) clearTimeout(this.#barkTimer);
    this.#barkTimer = setTimeout(() => {
      this.#barkEl.style.display = 'none';
    }, 6000);
  }

  #showEnded(reason: 'condition' | 'authored'): void {
    this.#endTextEl.innerHTML =
      reason === 'condition'
        ? `RUN ENDED<br><span style="font-size:11px;color:${hexAlpha(BAD, 0.75)};text-transform:none;letter-spacing:0">The lease ran out before you did enough with it.</span>`
        : `RUN COMPLETE<br><span style="font-size:11px;color:${hexAlpha(GOOD, 0.75)};text-transform:none;letter-spacing:0">Three drives, one district, one body still walking. Whatever this was, it's over now.</span>`;
    this.#endEl.style.color = reason === 'condition' ? BAD : GOOD;
    this.#endEl.style.display = 'flex';
  }
}
