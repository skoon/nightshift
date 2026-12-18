// Merges every district folder into one sim namespace (a clock or drive works wherever you stand)
// while keeping what belongs to each district: layout, look, locations, plot requests and barks.
// Ids are unique across districts; any duplicate throws, listing all of them.
import { parseAtmosphere, type Keyframe } from '../game/TimeOfDay';
import type { DialogueGraph } from '../narrative/DialogueSchema';
import type { Bark } from '../narrative/barks';
import type { ClockDef, DriveDef, LocationDef, SimContent, SlotDef } from '../sim/types';
import type { SpeakerDef } from '../ui/DialogueView';
import type { DistrictParams, PlotRequest } from '../world/DistrictGen';
import type { InteriorDef } from '../world/Interior';

export interface DistrictMeta {
  id: string;
  name: string;
  /** One line describing the place, sent with every bark request. */
  setting: string;
  /** The clock whose fill sets the street mood for barks. */
  moodClock: string;
  sky: { top: string; horizon: string; glow: string };
}

export interface DistrictBarks {
  archetypes: readonly string[];
  barks: readonly Bark[];
}

export interface DistrictFolder {
  meta: DistrictMeta;
  params: DistrictParams;
  atmosphere: unknown;
  locations: LocationDef[];
  slots: SlotDef[];
  clocks: ClockDef[];
  drives: DriveDef[];
  flags: Record<string, string>;
  speakers: Record<string, SpeakerDef>;
  barks: DistrictBarks;
  interiors: InteriorDef[];
  dialogue: DialogueGraph[];
}

export interface DistrictContent {
  meta: DistrictMeta;
  params: DistrictParams;
  keyframes: readonly Keyframe[];
  locations: readonly LocationDef[];
  slots: readonly SlotDef[];
  clocks: readonly ClockDef[];
  drives: readonly DriveDef[];
  plotRequests: readonly PlotRequest[];
  barks: DistrictBarks;
}

export interface MergedContent {
  districts: DistrictContent[];
  simContent: SimContent;
  locations: LocationDef[];
  interiors: Map<string, InteriorDef>;
  dialogue: Map<string, DialogueGraph>;
  flags: Record<string, string>;
  speakers: Record<string, SpeakerDef>;
}

function duplicates(kind: string, ids: readonly string[], errs: string[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) errs.push(`duplicate ${kind} "${id}"`);
    seen.add(id);
  }
}

export function mergeDistricts(folders: readonly DistrictFolder[], shared: { speakers: Record<string, SpeakerDef> }): MergedContent {
  const sorted = [...folders].sort((a, b) => a.meta.id.localeCompare(b.meta.id));
  const all = <T>(pick: (f: DistrictFolder) => readonly T[]): T[] => sorted.flatMap(pick);
  const errs: string[] = [];
  duplicates('district', sorted.map((f) => f.meta.id), errs);
  duplicates('flag', all((f) => Object.keys(f.flags)), errs);
  duplicates('speaker', [...Object.keys(shared.speakers), ...all((f) => Object.keys(f.speakers))], errs);
  duplicates('clock', all((f) => f.clocks.map((c) => c.id)), errs);
  duplicates('drive', all((f) => f.drives.map((d) => d.id)), errs);
  duplicates('slot', all((f) => f.slots.map((s) => s.id)), errs);
  duplicates('location', all((f) => f.locations.map((l) => l.id)), errs);
  duplicates('interior', all((f) => f.interiors.map((i) => i.id)), errs);
  duplicates('dialogue', all((f) => f.dialogue.map((g) => g.id)), errs);
  if (errs.length) throw new Error(`content: ${errs.join('; ')}`);

  const locations = all((f) => f.locations);
  return {
    districts: sorted.map((f) => ({
      meta: f.meta,
      params: f.params,
      keyframes: parseAtmosphere(f.atmosphere),
      locations: f.locations,
      slots: f.slots,
      clocks: f.clocks,
      drives: f.drives,
      plotRequests: f.locations.map((l) => ({ id: l.id, kind: l.plot })),
      barks: f.barks,
    })),
    simContent: { slots: all((f) => f.slots), clocks: all((f) => f.clocks), drives: all((f) => f.drives), locations },
    locations,
    interiors: new Map(all((f) => f.interiors).map((d) => [d.id, d])),
    dialogue: new Map(all((f) => f.dialogue).map((g) => [g.id, g])),
    flags: Object.assign({}, ...sorted.map((f) => f.flags)) as Record<string, string>,
    speakers: Object.assign({ ...shared.speakers }, ...sorted.map((f) => f.speakers)) as Record<string, SpeakerDef>,
  };
}
