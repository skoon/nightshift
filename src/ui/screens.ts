// View models for the title screen and the district map (pure, tested in tests/ui/screens.test.ts).
import type { LoadResult } from '../core/SaveGame';
import type { LocationDef } from '../sim/types';

export interface TitleModel {
  canContinue: boolean;
  continueLabel: string | null;
  /** Shown when a save exists but can't be loaded. */
  note: string | null;
  newLabel: string;
}

export function titleModel(load: LoadResult): TitleModel {
  if (load.ok && load.save.sim.runEnded) {
    return { canContinue: false, continueLabel: null, note: `Your last run ended at cycle ${load.save.sim.cycle} (Condition 0). Start a new shift.`, newLabel: 'New shift' };
  }
  if (load.ok) {
    return { canContinue: true, continueLabel: `Continue: cycle ${load.save.sim.cycle}`, note: null, newLabel: 'New shift (replaces your saved run)' };
  }
  if (load.error === 'none') return { canContinue: false, continueLabel: null, note: null, newLabel: 'New shift' };
  return { canContinue: false, continueLabel: null, note: `Your last run couldn't be loaded: ${load.error}. A new shift will replace it.`, newLabel: 'New shift' };
}

/** A save that passed the shape check but threw while the game was being rebuilt from it. */
export function restoreFailedModel(error: string): TitleModel {
  return { canContinue: false, continueLabel: null, note: `Your saved run couldn't be restored (${error}). It may be from an older build. A new shift will replace it.`, newLabel: 'New shift' };
}

export interface MapModel {
  districts: { id: string; name: string; current: boolean }[];
  places: { id: string; name: string; key: string | null; here: boolean }[];
}

/**
 * The map for the district you're in. `locations` is that district's; `allLocationIds` is every
 * district's, so a place discovered elsewhere is skipped while an id no district has still throws.
 */
export function mapModel(
  districts: readonly { id: string; name: string }[],
  current: string,
  locations: readonly LocationDef[],
  discovered: ReadonlySet<string>,
  here: string | null,
  allLocationIds: ReadonlySet<string>,
): MapModel {
  for (const id of discovered) if (!allLocationIds.has(id)) throw new Error(`mapModel: discovered "${id}" has no location`);
  const places = locations
    .filter((l) => discovered.has(l.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((l, i) => ({ id: l.id, name: l.name, key: i < 9 ? String(i + 1) : null, here: l.id === here }));
  return { districts: districts.map((d) => ({ id: d.id, name: d.name, current: d.id === current })), places };
}
