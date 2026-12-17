// What the player can act on with E: an NPC, a location's counter or a door. Pure, so the reach and
// tie-break rules are testable; Game turns the winner into a ui:* event or a scene change.
import type { LocationDef, Vec2 } from '../sim/types';
import type { Plot } from '../world/DistrictGen';
import type { InteriorDef } from '../world/Interior';

export type Interactable =
  | { kind: 'npc'; speaker: string; location: string | null; x: number; z: number }
  | { kind: 'location'; location: string; x: number; z: number }
  | { kind: 'door'; target: string; x: number; z: number; plot: Plot | null };

export const REACH_M = 1.5;
/** Candidates this close in distance count as tied, so the NPC behind a counter beats the counter's door. */
export const TIE_M = 0.25;
const RANK: Record<Interactable['kind'], number> = { npc: 0, location: 1, door: 2 };

export function nearestInteractable(pos: Vec2, candidates: readonly Interactable[], maxM = REACH_M): Interactable | null {
  const inReach = candidates
    .map((c) => ({ c, d: Math.hypot(c.x - pos.x, c.z - pos.z) }))
    .filter(({ d }) => d <= maxM);
  if (inReach.length === 0) return null;
  const nearest = Math.min(...inReach.map(({ d }) => d));
  const tied = inReach.filter(({ d }) => d - nearest <= TIE_M);
  tied.sort((a, b) => RANK[a.c.kind] - RANK[b.c.kind] || a.d - b.d);
  return (tied[0] as { c: Interactable }).c;
}

export function exteriorInteractables(plots: readonly Plot[], locations: readonly LocationDef[]): Interactable[] {
  return plots.map((plot) => {
    const loc = locations.find((l) => l.id === plot.id);
    if (!loc) throw new Error(`Interaction: plot "${plot.id}" has no location`);
    const { x, z } = plot.doorCell;
    return loc.interior ? { kind: 'door', target: loc.interior, x, z, plot } : { kind: 'location', location: loc.id, x, z };
  });
}

export function interiorInteractables(def: InteriorDef, locations: readonly LocationDef[]): Interactable[] {
  return [
    ...def.npcs.map((n): Interactable => ({
      kind: 'npc',
      speaker: n.speaker,
      location: locations.find((l) => l.speaker === n.speaker)?.id ?? null,
      x: n.x,
      z: n.z,
    })),
    ...def.anchors.map((a): Interactable => ({ kind: 'location', location: a.location, x: a.x, z: a.z })),
    { kind: 'door', target: 'exterior', x: def.exit.x, z: def.exit.z, plot: null },
  ];
}
