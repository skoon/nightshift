// District 03's authored data, loaded at build time. The registry (../index.ts) merges it with the
// other districts. Interiors and dialogue are every JSON in their folders.
import type { DialogueGraph } from '../../narrative/DialogueSchema';
import type { ClockDef, DriveDef, LocationDef, SlotDef } from '../../sim/types';
import type { DistrictParams } from '../../world/DistrictGen';
import type { InteriorDef } from '../../world/Interior';
import type { DistrictFolder, DistrictMeta } from '../merge';
import atmosphere from './atmosphere.json';
import barks from './barks.json';
import clocks from './clocks.json';
import params from './district.json';
import drives from './drives.json';
import flags from './flags.json';
import locations from './locations.json';
import meta from './meta.json';
import slots from './slots.json';
import speakers from './speakers.json';

const interiors = import.meta.glob<InteriorDef>('./interiors/*.json', { eager: true, import: 'default' });
const dialogue = import.meta.glob<DialogueGraph>('./dialogue/*.json', { eager: true, import: 'default' });

export const FOLDER: DistrictFolder = {
  meta: meta as DistrictMeta,
  params: params as DistrictParams,
  atmosphere,
  locations: locations as LocationDef[],
  slots: slots as SlotDef[],
  clocks: clocks as ClockDef[],
  drives: drives as DriveDef[],
  flags,
  speakers,
  barks,
  interiors: Object.values(interiors),
  dialogue: Object.values(dialogue),
};
