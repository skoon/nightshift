// One save slot in localStorage. Loading checks every field's type before the game trusts it, and
// old versions pass through the migrations table; anything else comes back as a readable error.
import type { DialogueMemory, DialogueState } from '../narrative/DialogueGraph';
import type { SimSave } from '../sim/types';

export const SAVE_KEY = 'nightshift.save';
export const SAVE_VERSION = 2;

export interface SaveV2 {
  version: 2;
  /** The district the player is in; player position and returnPlot are in its coordinates. */
  district: string;
  savedAt: string;
  seed: number;
  sim: SimSave;
  scene: 'exterior' | string;
  player: { x: number; z: number; facing: number };
  returnPlot: string | null;
  dialogue: DialogueState | null;
  discovered: string[];
  /** Per-graph memory, so once-nodes stay spent after a reload. */
  memory: Record<string, DialogueMemory>;
}

export type SaveStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type LoadResult = { ok: true; save: SaveV2 } | { ok: false; error: string };

type Json = Record<string, unknown>;
/** version n → n + 1. */
const MIGRATIONS: Readonly<Record<number, (s: Json) => Json>> = {
  // v2 added districts; every v1 save was made in the only district there was.
  1: (s) => ({ ...s, version: 2, district: 'district-01' }),
};

export function saveGame(s: SaveV2, storage: SaveStorage = localStorage): { ok: true } | { ok: false; error: string } {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(s));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `couldn't save: ${(e as Error).message}` };
  }
}

export function clearSave(storage: SaveStorage = localStorage): void {
  storage.removeItem(SAVE_KEY);
}

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isNumRecord = (v: unknown): boolean => isObj(v) && Object.values(v).every(isNum);

function problems(s: Json): string[] {
  const p: string[] = [];
  const need = (ok: boolean, what: string): void => void (ok || p.push(what));
  need(typeof s.district === 'string', 'district');
  need(typeof s.savedAt === 'string', 'savedAt');
  need(isNum(s.seed), 'seed');
  need(typeof s.scene === 'string', 'scene');
  need(s.returnPlot === null || typeof s.returnPlot === 'string', 'returnPlot');
  need(isStrArr(s.discovered), 'discovered');
  need(isObj(s.memory) && Object.values(s.memory).every((m) => isObj(m) && isStrArr(m.visited) && isStrArr(m.taken)), 'memory');
  const pl = s.player;
  need(isObj(pl) && isNum(pl.x) && isNum(pl.z) && isNum(pl.facing), 'player');
  const d = s.dialogue;
  need(d === null || (isObj(d) && typeof d.graph === 'string' && typeof d.node === 'string' && isStrArr(d.visited) && isStrArr(d.taken)), 'dialogue');
  const sim = s.sim;
  if (!isObj(sim)) return [...p, 'sim'];
  need(isNum(sim.cycle), 'sim.cycle');
  need(sim.phase === 'awaitingRoll' || sim.phase === 'shift' || sim.phase === 'ended', 'sim.phase');
  const r = sim.resources;
  need(isObj(r) && isNum(r.condition) && isNum(r.energy) && isNum(r.cred), 'sim.resources');
  need(Array.isArray(sim.dice) && sim.dice.every((x) => isObj(x) && isNum(x.value) && typeof x.spent === 'boolean'), 'sim.dice');
  need(isNumRecord(sim.clocks), 'sim.clocks');
  need(isStrArr(sim.flags), 'sim.flags');
  need(isNumRecord(sim.slotUses), 'sim.slotUses');
  need(sim.runEnded === null || (isObj(sim.runEnded) && sim.runEnded.reason === 'condition'), 'sim.runEnded');
  need(isStrArr(sim.completedDrives), 'sim.completedDrives');
  need(Array.isArray(sim.rng) && sim.rng.length === 4 && sim.rng.every(isNum), 'sim.rng');
  return p;
}

export function loadGame(storage: SaveStorage = localStorage): LoadResult {
  const raw = storage.getItem(SAVE_KEY);
  if (raw === null) return { ok: false, error: 'none' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "the save can't be read (it is damaged or incomplete)" };
  }
  if (!isObj(data) || !isNum(data.version)) return { ok: false, error: "the save can't be read (no version)" };
  let s: Json = data;
  while ((s.version as number) < SAVE_VERSION) {
    const step = MIGRATIONS[s.version as number];
    if (!step) return { ok: false, error: `unsupported save version ${String(s.version)}` };
    s = step(s);
  }
  if (s.version !== SAVE_VERSION) return { ok: false, error: `unsupported save version ${String(s.version)}` };
  const bad = problems(s);
  if (bad.length) return { ok: false, error: `the save can't be read (bad ${bad.join(', ')})` };
  return { ok: true, save: s as unknown as SaveV2 };
}
