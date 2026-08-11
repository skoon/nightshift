/**
 * Shared UI look. Reuses the world's own palette (render/art/palette.ts) so
 * the DOM overlay reads as part of the same game instead of a bolted-on
 * debug panel — same idiom as debug/PerfHUD.ts (plain cssText, no framework,
 * §2 forbids React).
 */

import { NEON, NEON_NAMES, type NeonName } from '../render/art/palette';
import type { RiskTier } from '../sim/types';

export const FONT = '12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace';
export const FONT_SM = '11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace';

export function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export const PANEL_BG = 'rgba(6,9,15,.9)';
export const PANEL_BORDER = hexAlpha(NEON.cyan, 0.28);
export const TEXT = '#cfe9ee';
export const TEXT_DIM = hexAlpha('#cfe9ee', 0.58);
export const ACCENT = NEON.cyan;
export const WARN = NEON.amber;
export const BAD = NEON.blood;
export const GOOD = NEON.lime;

/** Base look for any floating overlay panel — border, background, shadow. */
export function panelCss(extra = ''): string {
  return [
    'position:fixed',
    `font:${FONT}`,
    `color:${TEXT}`,
    `background:${PANEL_BG}`,
    `border:1px solid ${PANEL_BORDER}`,
    'box-shadow:0 8px 24px rgba(0,0,0,.55)',
    'pointer-events:auto',
    'letter-spacing:.02em',
    extra,
  ].join(';');
}

export function bandColor(band: 'negative' | 'neutral' | 'positive'): string {
  return band === 'positive' ? GOOD : band === 'negative' ? BAD : WARN;
}

/** Risk tier color: safe reads as go-ahead, dangerous as a warning klaxon. */
export function riskColor(risk: RiskTier): string {
  return risk === 'dangerous' ? BAD : risk === 'standard' ? WARN : GOOD;
}

export function makeButton(label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.style.cssText = [
    `font:${FONT_SM}`,
    `color:${TEXT}`,
    `background:${hexAlpha(NEON.cyan, 0.08)}`,
    `border:1px solid ${PANEL_BORDER}`,
    'padding:6px 12px',
    'cursor:pointer',
    'letter-spacing:.05em',
    'text-transform:uppercase',
  ].join(';');
  b.addEventListener('mouseenter', () => {
    if (!b.disabled) b.style.background = hexAlpha(NEON.cyan, 0.2);
  });
  b.addEventListener('mouseleave', () => {
    b.style.background = b.disabled ? 'transparent' : hexAlpha(NEON.cyan, 0.08);
  });
  return b;
}

export function setButtonEnabled(b: HTMLButtonElement, enabled: boolean): void {
  b.disabled = !enabled;
  b.style.opacity = enabled ? '1' : '.35';
  b.style.cursor = enabled ? 'pointer' : 'default';
  b.style.background = enabled ? hexAlpha(NEON.cyan, 0.08) : 'transparent';
}

/** Fixed-width segmented progress bar text, e.g. "▮▮▮▯▯▯". Used for clocks
 *  and drives — a bar the player can read at a glance (§4.2). */
export function segmentBar(current: number, max: number): string {
  const c = Math.max(0, Math.min(max, Math.round(current)));
  return '▮'.repeat(c) + '▯'.repeat(Math.max(0, max - c));
}

/** Deterministic "portrait": a two-letter monogram + a stable neon colour
 *  picked by hashing the id. No portrait art exists in this slice (render/
 *  is off-limits and owns all sprite art), so this is the honest stand-in —
 *  legible, in-palette, and free. */
export function portraitFor(id: string): { glyph: string; color: string } {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  const name = NEON_NAMES[Math.abs(h) % NEON_NAMES.length] as NeonName;
  const letters = id.replace(/[^a-z]/gi, '');
  const glyph = (letters.slice(0, 2) || id.slice(0, 2)).toUpperCase();
  return { glyph, color: NEON[name] };
}
