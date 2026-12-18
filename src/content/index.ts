// The content registry: every src/content/district-* folder plus shared/, merged into one sim
// namespace at build time. Adding a district is adding a folder.
import type { DialogueGraph } from '../narrative/DialogueSchema';
import type { Balance, LocationDef, SimContent } from '../sim/types';
import type { SpeakerDef } from '../ui/DialogueView';
import type { InteriorDef } from '../world/Interior';
import { mergeDistricts, type DistrictContent, type DistrictFolder } from './merge';
import balance from './shared/balance.json';
import sharedSpeakers from './shared/speakers.json';

export type { DistrictContent, DistrictMeta } from './merge';

const folders = import.meta.glob<DistrictFolder>('./district-*/index.ts', { eager: true, import: 'FOLDER' });
const merged = mergeDistricts(Object.values(folders), { speakers: sharedSpeakers });

export const HOME_DISTRICT = 'district-01';
export const BALANCE: Balance = balance as Balance;
export const DISTRICTS: readonly DistrictContent[] = merged.districts;
export const SIM_CONTENT: SimContent = merged.simContent;
export const LOCATIONS: readonly LocationDef[] = merged.locations;
export const INTERIORS: ReadonlyMap<string, InteriorDef> = merged.interiors;
export const DIALOGUE: ReadonlyMap<string, DialogueGraph> = merged.dialogue;
export const FLAGS: Readonly<Record<string, string>> = merged.flags;
export const SPEAKERS: Readonly<Record<string, SpeakerDef>> = merged.speakers;

export function districtById(id: string): DistrictContent {
  const d = DISTRICTS.find((x) => x.meta.id === id);
  if (!d) throw new Error(`content: unknown district "${id}"`);
  return d;
}

export function districtOfLocation(locationId: string): DistrictContent {
  const d = DISTRICTS.find((x) => x.locations.some((l) => l.id === locationId));
  if (!d) throw new Error(`content: no district has location "${locationId}"`);
  return d;
}
