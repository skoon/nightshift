// The one typed event map. Commands (cmd:*) come from UI, dialogue or game layer;
// notifications (sim:*, world:*, ui:*) report what happened. Sim objects are never touched directly.
import type { Band, Effects, Outcome, Resources, SimSnapshot } from '../sim/types';

export type Empty = Record<string, never>;

export interface GameEvents {
  'cmd:rollDice': Empty;
  'cmd:assignDie': { die: number; slot: string };
  'cmd:buy': { location: string; item: string };
  'cmd:endCycle': Empty;
  'cmd:applyEffects': { effects: Effects; source: string };

  'sim:state': SimSnapshot;
  'sim:rolled': { values: number[] };
  'sim:slotResolved': { slot: string; die: number; value: number; band: Band; outcome: Outcome };
  'sim:bought': { location: string; item: string; cost: number };
  'sim:upkeep': { cycle: number; energyLost: number; conditionLost: number; before: Resources; after: Resources };
  'sim:clockFilled': { clock: string; event: string | null };
  'sim:driveCompleted': { drive: string };
  'sim:rejected': { command: string; reason: string };
  'sim:runEnded': { reason: 'condition' };

  'world:sceneChanged': { scene: string };
  'world:enteredLocation': { location: string };
  'ui:openLocation': { location: string };
  'ui:talk': { speaker: string; location: string | null };
  'ui:dialogueNode': { graph: string; node: string };
  'ui:modal': { open: boolean };
}
