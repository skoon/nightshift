// Minimal element builder for the DOM overlay. No framework: views rebuild small subtrees on sim:state.
type Child = Node | string | null | false;

export interface Props {
  class?: string;
  text?: string;
  title?: string;
  data?: Record<string, string>;
  style?: Partial<Record<string, string>>;
  onClick?: (e: MouseEvent) => void;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, children: Child[] = []): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  if (props.title) el.title = props.title;
  for (const [k, v] of Object.entries(props.data ?? {})) el.dataset[k] = v;
  for (const [k, v] of Object.entries(props.style ?? {})) if (v !== undefined) el.style.setProperty(k, v);
  const onClick = props.onClick;
  if (onClick) el.addEventListener('click', (e) => onClick(e as MouseEvent));
  for (const c of children) if (c) el.append(c);
  return el;
}

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** A d6 drawn with pips on a 3×3 grid. */
export function dieEl(value: number, opts: { spent?: boolean; selected?: boolean; index?: number; onClick?: () => void } = {}): HTMLElement {
  const pips = PIPS[value];
  if (!pips) throw new Error(`dieEl: no face for ${value}`);
  const cls = ['die', opts.spent ? 'spent' : '', opts.selected ? 'selected' : ''].filter(Boolean).join(' ');
  const cells = Array.from({ length: 9 }, (_, i) => h('i', { class: pips.includes(i) ? 'pip' : '' }));
  const die = h('button', { class: cls, title: `Die showing ${value}`, onClick: opts.onClick ? () => opts.onClick?.() : undefined }, cells);
  if (opts.index !== undefined) die.append(h('span', { class: 'die-key', text: String(opts.index + 1) }));
  if (!opts.onClick) die.tabIndex = -1;
  return die;
}

export function keyCap(k: string): HTMLElement {
  return h('kbd', { text: k });
}
