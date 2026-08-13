/**
 * §7 M5: the slot board. Shows every slot at one location — label, risk
 * tier, dice cost, and the outcome band table — and lets the player spend a
 * currently-selected die (owned by CycleView, read through `getSelectedDie`)
 * on an unlocked one. A locked slot stays visible with its reason spelled
 * out rather than just greying out into a mystery box (per the milestone
 * brief: "unmet requirements are visibly gated with the reason shown, not
 * just disabled").
 *
 * Pure DOM overlay (§2: no React). All state comes from `Sim.snapshot()`,
 * refreshed on the bus events that could plausibly change gating or the
 * dice pool; the only sim mutation is the single `sim.spendDie` call.
 */

import type { EventBus } from '../core/EventBus';
import type { Sim } from '../sim/Sim';
import { meetsRequirement } from '../sim/Slots';
import {
  RISK_BANDS,
  type ClockDef,
  type DriveDef,
  type Effects,
  type LocationId,
  type OutcomeBand,
  type RunState,
  type SlotDef,
} from '../sim/types';
import { ACCENT, BAD, bandColor, hexAlpha, makeButton, panelCss, riskColor, TEXT_DIM } from './theme';

const PANEL_BORDER_LOCAL = hexAlpha('#39f2f2', 0.28);

/** null = unlocked and usable. Otherwise a short, specific reason a content
 *  author or player can act on — never just "locked". */
export function slotGateReason(
  state: RunState,
  def: SlotDef,
  driveDefs: readonly DriveDef[],
  clockDefs: readonly ClockDef[],
): string | null {
  const cap = def.uses ?? 0;
  if (cap > 0 && (state.slotUses[def.id] ?? 0) >= cap) {
    return 'Used up — no uses left.';
  }

  const req = def.unlockIf;
  if (!req) return null;
  if (meetsRequirement(state, req, driveDefs)) return null;

  if (req.clockAtLeast) {
    for (const [id, min] of Object.entries(req.clockAtLeast)) {
      const have = state.clocks[id] ?? 0;
      if (have < min) {
        const label = clockDefs.find((c) => c.id === id)?.label ?? id;
        return `Needs ${label} ${have}/${min}`;
      }
    }
  }
  if (req.clockAtMost) {
    for (const [id, max] of Object.entries(req.clockAtMost)) {
      const have = state.clocks[id] ?? 0;
      if (have > max) {
        const label = clockDefs.find((c) => c.id === id)?.label ?? id;
        return `${label} too high — ${have}, need ${max} or under`;
      }
    }
  }
  if (req.resourceAtLeast) {
    for (const k of ['condition', 'energy', 'cred'] as const) {
      const min = req.resourceAtLeast[k];
      if (min === undefined) continue;
      const have = k === 'condition' ? state.condition : k === 'energy' ? state.energy : state.cred;
      if (have < min) return `Needs ${k} ${have}/${min}`;
    }
  }
  if (req.flags) {
    for (const f of req.flags) {
      if (!state.flags.includes(f)) return 'Locked — talk to someone first.';
    }
  }
  if (req.notFlags) {
    for (const f of req.notFlags) {
      if (state.flags.includes(f)) return 'No longer available.';
    }
  }
  if (req.driveActive) return 'Requires an active drive.';
  return 'Locked.';
}

/** Legality pre-check mirroring the guard clauses in `Slots.spendDie` — sim
 *  stays authoritative (it throws on a bad call), this just lets the UI
 *  disable/toast before making one. */
export function canSpendDieOnSlot(
  state: RunState,
  def: SlotDef,
  driveDefs: readonly DriveDef[],
  dieIndex: number,
): boolean {
  if (dieIndex < 0 || dieIndex >= state.dice.length) return false;
  const cap = def.uses ?? 0;
  if (cap > 0 && (state.slotUses[def.id] ?? 0) >= cap) return false;
  return meetsRequirement(state, def.unlockIf, driveDefs);
}

export function formatEffects(fx: Effects, clockDefs: readonly ClockDef[]): string {
  const parts: string[] = [];
  if (fx.condition) parts.push(`${fx.condition > 0 ? '+' : ''}${fx.condition} cond`);
  if (fx.energy) parts.push(`${fx.energy > 0 ? '+' : ''}${fx.energy} energy`);
  if (fx.cred) parts.push(`${fx.cred > 0 ? '+' : ''}${fx.cred} cred`);
  if (fx.clocks) {
    for (const [id, delta] of Object.entries(fx.clocks)) {
      const label = clockDefs.find((c) => c.id === id)?.label ?? id;
      parts.push(`${delta > 0 ? '+' : ''}${delta} ${label}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'nothing';
}

const BAND_GLYPH: Record<OutcomeBand, string> = { negative: '▼', neutral: '●', positive: '▲' };

export class SlotView {
  readonly #bus: EventBus;
  readonly #sim: Sim;
  readonly #slots: readonly SlotDef[];
  readonly #clocks: readonly ClockDef[];
  readonly #drives: readonly DriveDef[];
  readonly #getSelectedDie: () => number | null;

  readonly #root: HTMLDivElement;
  readonly #titleEl: HTMLDivElement;
  readonly #listEl: HTMLDivElement;
  readonly #outcomeEl: HTMLDivElement;

  #locationId: LocationId | null = null;

  constructor(
    bus: EventBus,
    sim: Sim,
    slots: readonly SlotDef[],
    clocks: readonly ClockDef[],
    drives: readonly DriveDef[],
    getSelectedDie: () => number | null,
    parent: HTMLElement = document.body,
  ) {
    this.#bus = bus;
    this.#sim = sim;
    this.#slots = slots;
    this.#clocks = clocks;
    this.#drives = drives;
    this.#getSelectedDie = getSelectedDie;

    this.#root = document.createElement('div');
    this.#root.style.cssText = panelCss(
      [
        'top:88px',
        'right:8px',
        'width:380px',
        'max-height:calc(100vh - 240px)',
        'overflow-y:auto',
        'display:none',
        'flex-direction:column',
        'padding:0',
        'z-index:15',
      ].join(';'),
    );
    parent.append(this.#root);

    const header = document.createElement('div');
    header.style.cssText = `display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-bottom:1px solid ${PANEL_BORDER_LOCAL};position:sticky;top:0;background:${hexAlpha('#06090f', 0.96)};`;
    this.#titleEl = document.createElement('div');
    this.#titleEl.style.cssText = `color:${ACCENT};text-transform:uppercase;letter-spacing:.08em;font-weight:600;`;
    const closeBtn = makeButton('×');
    closeBtn.style.padding = '2px 10px';
    closeBtn.addEventListener('click', () => this.close());
    header.append(this.#titleEl, closeBtn);
    this.#root.append(header);

    // Where the authored outcome prose lands. Every slot ships ~300 words
    // across its three bands and the 'die:spent' event carries only the band,
    // so without this the writing that the outcome *is* never reaches the
    // player — they just watch the numbers move.
    this.#outcomeEl = document.createElement('div');
    this.#outcomeEl.style.cssText = 'display:none;padding:10px;font-size:11px;line-height:1.65;';
    this.#root.append(this.#outcomeEl);

    this.#listEl = document.createElement('div');
    this.#listEl.style.cssText = 'display:flex;flex-direction:column;gap:1px;';
    this.#root.append(this.#listEl);

    for (const ev of [
      'resource:changed',
      'clock:changed',
      'clock:filled',
      'die:spent',
      'cycle:started',
      'cycle:ended',
      'dialogue:closed',
      'dialogue:node',
    ] as const) {
      bus.on(ev, () => this.refresh());
    }
    bus.on('die:spent', ({ slot, band }) => this.#showOutcome(slot, band));
    bus.on('cycle:started', () => this.#clearOutcome());
    bus.on('run:ended', () => this.close());
    // A conversation opening (whether by the E key or auto-triggered on
    // walking through an interior door) takes over the modal focus — leaving
    // a stale slot board open behind it would show gating for wherever the
    // player was standing before, not where the dialogue is happening.
    bus.on('dialogue:opened', () => this.close());
  }

  get isOpen(): boolean {
    return this.#locationId !== null;
  }

  get locationId(): LocationId | null {
    return this.#locationId;
  }

  open(locationId: LocationId, locationName: string): void {
    this.#locationId = locationId;
    this.#titleEl.textContent = locationName;
    this.#root.style.display = 'flex';
    this.refresh();
  }

  close(): void {
    this.#locationId = null;
    this.#root.style.display = 'none';
    this.#clearOutcome();
  }

  #showOutcome(slotId: string, band: OutcomeBand): void {
    const def = this.#slots.find((s) => s.id === slotId);
    if (!def) return;
    const head = document.createElement('div');
    head.style.cssText = `color:${bandColor(band)};font-size:10px;letter-spacing:.1em;margin-bottom:5px;`;
    head.textContent = `${BAND_GLYPH[band]} ${def.label.toUpperCase()} — ${formatEffects(def.outcomes[band], this.#clocks)}`;
    const body = document.createElement('div');
    body.style.cssText = `color:${TEXT_DIM};`;
    body.textContent = def.outcomes[band].text;
    this.#outcomeEl.replaceChildren(head, body);
    this.#outcomeEl.style.display = 'block';
    this.#root.scrollTop = 0;
  }

  #clearOutcome(): void {
    this.#outcomeEl.style.display = 'none';
    this.#outcomeEl.innerHTML = '';
  }

  toggle(locationId: LocationId, locationName: string): void {
    if (this.#locationId === locationId) this.close();
    else this.open(locationId, locationName);
  }

  refresh(): void {
    if (!this.#locationId || !this.#sim.running) return;
    const state = this.#sim.snapshot();
    const defs = this.#slots.filter((s) => s.location === this.#locationId);
    const selected = this.#getSelectedDie();

    this.#listEl.innerHTML = '';
    for (const def of defs) this.#listEl.append(this.#renderRow(state, def, selected));
  }

  #renderRow(state: RunState, def: SlotDef, selectedDie: number | null): HTMLElement {
    const reason = slotGateReason(state, def, this.#drives, this.#clocks);
    const locked = reason !== null;
    const selectedValue = selectedDie !== null ? state.dice[selectedDie] : undefined;
    const predictedBand = selectedValue !== undefined ? RISK_BANDS[def.risk][selectedValue - 1] : undefined;

    const row = document.createElement('div');
    row.style.cssText = [
      'padding:9px 10px',
      `border-bottom:1px solid ${hexAlpha('#39f2f2', 0.12)}`,
      locked ? 'opacity:.5' : 'cursor:pointer',
      'transition:background .1s',
    ].join(';');
    if (!locked) {
      row.addEventListener('mouseenter', () => (row.style.background = hexAlpha(ACCENT, 0.08)));
      row.addEventListener('mouseleave', () => (row.style.background = 'transparent'));
    }

    const top = document.createElement('div');
    top.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:8px;';
    const label = document.createElement('span');
    label.textContent = def.label;
    label.style.cssText = 'font-weight:600;';
    const risk = document.createElement('span');
    risk.textContent = def.risk.toUpperCase();
    risk.style.cssText = `color:${riskColor(def.risk)};font-size:10px;letter-spacing:.08em;white-space:nowrap;`;
    top.append(label, risk);
    row.append(top);

    if (locked) {
      const reasonEl = document.createElement('div');
      reasonEl.style.cssText = `color:${BAD};font-size:11px;margin-top:3px;`;
      reasonEl.textContent = reason;
      row.append(reasonEl);
    } else {
      const bands = document.createElement('div');
      bands.style.cssText = `display:flex;gap:10px;margin-top:4px;font-size:11px;color:${TEXT_DIM};`;
      for (const band of ['negative', 'neutral', 'positive'] as const) {
        const seg = document.createElement('span');
        const isPredicted = band === predictedBand;
        seg.style.cssText = `color:${bandColor(band)};${isPredicted ? 'text-decoration:underline;font-weight:700;' : ''}`;
        seg.textContent = `${BAND_GLYPH[band]} ${formatEffects(def.outcomes[band], this.#clocks)}`;
        bands.append(seg);
      }
      row.append(bands);

      if (predictedBand) {
        const hint = document.createElement('div');
        hint.style.cssText = `color:${ACCENT};font-size:10px;margin-top:3px;`;
        hint.textContent = `DIE ${selectedValue} → ${predictedBand.toUpperCase()}. Click to spend it here.`;
        row.append(hint);
      } else {
        const hint = document.createElement('div');
        hint.style.cssText = `color:${TEXT_DIM};font-size:10px;margin-top:3px;`;
        hint.textContent = 'Select a die below, then click this slot.';
        row.append(hint);
      }

      row.addEventListener('click', () => {
        const dieIndex = this.#getSelectedDie();
        if (dieIndex === null) {
          this.#bus.emit('toast', { text: 'Select a die from the pool first.' });
          return;
        }
        const fresh = this.#sim.snapshot();
        if (!canSpendDieOnSlot(fresh, def, this.#drives, dieIndex)) {
          this.#bus.emit('toast', { text: "Can't use that die here." });
          return;
        }
        try {
          this.#sim.spendDie(def.id, dieIndex);
        } catch (err) {
          this.#bus.emit('toast', { text: err instanceof Error ? err.message : String(err) });
        }
      });
    }

    return row;
  }
}
