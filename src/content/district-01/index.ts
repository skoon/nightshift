// The district's authored data, loaded at build time. Interiors are every JSON in ./interiors.
import type { Balance, ClockDef, DriveDef, LocationDef, SimContent, SlotDef } from '../../sim/types';
import type { InteriorDef } from '../../world/Interior';
import type { PlotRequest } from '../../world/DistrictGen';
import balance from './balance.json';
import barks from './barks.json';
import clocks from './clocks.json';
import drives from './drives.json';
import locations from './locations.json';
import flags from './flags.json';
import slots from './slots.json';
import speakers from './speakers.json';
import type { DialogueGraph } from '../../narrative/DialogueSchema';
import type { Bark } from '../../narrative/barks';
import type { SpeakerDef } from '../../ui/DialogueView';

export const LOCATIONS: readonly LocationDef[] = locations as LocationDef[];

const interiorModules = import.meta.glob<InteriorDef>('./interiors/*.json', { eager: true, import: 'default' });

export const INTERIORS: ReadonlyMap<string, InteriorDef> = new Map(
  Object.values(interiorModules).map((def) => [def.id, def]),
);

export const PLOT_REQUESTS: readonly PlotRequest[] = LOCATIONS.map((l) => ({ id: l.id, kind: l.plot }));

export const BALANCE: Balance = balance as Balance;

export const SIM_CONTENT: SimContent = {
  slots: slots as SlotDef[],
  clocks: clocks as ClockDef[],
  drives: drives as DriveDef[],
  locations: LOCATIONS as LocationDef[],
};

/** Hand-written static barks: the fallback that makes the LLM layer optional (brief §6). */
export const STATIC_BARKS: { archetypes: readonly string[]; barks: readonly Bark[] } = barks;

export const FLAGS: Readonly<Record<string, string>> = flags;
export const SPEAKERS: Readonly<Record<string, SpeakerDef>> = speakers;

const dialogueModules = import.meta.glob<DialogueGraph>('./dialogue/*.json', { eager: true, import: 'default' });
export const DIALOGUE: ReadonlyMap<string, DialogueGraph> = new Map(Object.values(dialogueModules).map((g) => [g.id, g]));
