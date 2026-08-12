export type NpcArchetype = 'vendor' | 'courier' | 'addict' | 'enforcer' | 'drifter' | 'fixer';
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

export interface Bark {
  readonly archetype: NpcArchetype;
  readonly time: readonly TimeOfDay[];
  readonly text: string;
}

export const STATIC_BARKS: readonly Bark[] = [
  // VENDOR barks
  { archetype: 'vendor', time: ['dawn'], text: 'Still here. Still alive. That counts as a business model these days.' },
  { archetype: 'vendor', time: ['day'], text: 'Prices went up again. Everything\'s scarcer now.' },
  { archetype: 'vendor', time: ['day'], text: 'Stock depletes faster than I can reorder. The margins are gone.' },
  { archetype: 'vendor', time: ['dusk'], text: 'End of another day. Money in, money out. Landlord gets his percentage either way.' },
  { archetype: 'vendor', time: ['night'], text: 'You learn not to ask questions about supply chains. Easier to sleep.' },
  { archetype: 'vendor', time: ['night'], text: 'Night crowd\'s different. Quieter about what they\'re buying.' },

  // COURIER barks
  { archetype: 'courier', time: ['dawn'], text: 'Early run today. Packages don\'t care about sleep.' },
  { archetype: 'courier', time: ['day'], text: 'Knees are reminding me I\'ve logged fifty kilometers this cycle.' },
  { archetype: 'courier', time: ['day'], text: 'Same route, different cargo. At this point I don\'t even look at addresses.' },
  { archetype: 'courier', time: ['dusk'], text: 'Feet are pulp. Calf muscle on the left side twitches if I slow down too much.' },
  { archetype: 'courier', time: ['night'], text: 'Night deliveries pay better. Nobody asks why at night.' },
  { archetype: 'courier', time: ['night'], text: 'Shoulders and spine are not talking to each other anymore. They\'re past negotiation.' },

  // ADDICT barks
  { archetype: 'addict', time: ['dawn'], text: 'Morning shake isn\'t a medical thing. It\'s just how I wake up now.' },
  { archetype: 'addict', time: ['dawn'], text: 'Used to think it was controlled. Now it\'s more like collaboration with my own body.' },
  { archetype: 'addict', time: ['day'], text: 'The itch is different each time. Started in my spine, now it\'s... everywhere.' },
  { archetype: 'addict', time: ['dusk'], text: 'Evening\'s the worst hour. Thoughts start connecting to things they shouldn\'t.' },
  { archetype: 'addict', time: ['night'], text: 'Night doesn\'t fix anything. Just makes the dark look darker inside your head.' },
  { archetype: 'addict', time: ['night'], text: 'There\'s a moment, right before sleep, where I remember I used to have plans.' },

  // ENFORCER barks
  { archetype: 'enforcer', time: ['dawn'], text: 'Older guys call these "dawn patrols." I call them "same job, worse coffee."' },
  { archetype: 'enforcer', time: ['day'], text: 'Most people don\'t understand what it costs, holding ground. They just see the muscle.' },
  { archetype: 'enforcer', time: ['day'], text: 'Scar on my shoulder\'s three years old. Still aches if the pressure drops.' },
  { archetype: 'enforcer', time: ['dusk'], text: 'Dusk shift is when people get stupid. Means less thinking, more routine.' },
  { archetype: 'enforcer', time: ['night'], text: 'Watch dogs are wound tighter at night. So am I.' },
  { archetype: 'enforcer', time: ['night'], text: 'You don\'t break a lot of bones in this line. Turns out most people fold with a conversation and a hand on the shoulder.' },

  // DRIFTER barks
  { archetype: 'drifter', time: ['dawn'], text: 'Spent the night in the vents. Heat never quite reaches there, but neither does the wind.' },
  { archetype: 'drifter', time: ['dawn'], text: 'Morning\'s when the street empties. That\'s when I move.' },
  { archetype: 'drifter', time: ['day'], text: 'Trying to stay unnoticed is its own job. Harder than actual work.' },
  { archetype: 'drifter', time: ['dusk'], text: 'Dusk\'s neutral ground. Guards change, regular folks blur together, the city forgets you.' },
  { archetype: 'drifter', time: ['night'], text: 'Night\'s when the street\'s really awake. That\'s not always good.' },
  { archetype: 'drifter', time: ['night'], text: 'No address means the city owns you, not the other way around.' },

  // FIXER barks
  { archetype: 'fixer', time: ['dawn'], text: 'Morning intel\'s the best. Night moves get processed into gossip by breakfast.' },
  { archetype: 'fixer', time: ['day'], text: 'Three deals on the table. Two are traps. The money looks the same either way.' },
  { archetype: 'fixer', time: ['day'], text: 'Information\'s currency. Unlike Cred, I can\'t carry too much without it showing.' },
  { archetype: 'fixer', time: ['dusk'], text: 'Evening\'s when people get talkative. Anxiety mixed with alcohol is my best translator.' },
  { archetype: 'fixer', time: ['night'], text: 'Night moves are where the real business happens. Or the real funerals.' },
  { archetype: 'fixer', time: ['night'], text: 'Every person in this district has a debt or a secret. Sometimes they\'re the same thing.' },
];

/** The sim has no clock — a cycle IS the unit of time (§4.1), so the four
 *  phases just rotate with the cycle counter. Cycle 0 (pre-roll) reads as
 *  night, which is where the slice opens. Shared with the render grade so
 *  what an NPC says and what the sky looks like never disagree. */
export function timeOfDayForCycle(cycle: number): TimeOfDay {
  const phases: readonly TimeOfDay[] = ['night', 'dawn', 'day', 'dusk'];
  return phases[((cycle % 4) + 4) % 4]!;
}

export function pickBark(archetype: NpcArchetype, time: TimeOfDay, rand: () => number): string {
  // Filter by archetype and time
  const matching = STATIC_BARKS.filter(
    bark => bark.archetype === archetype && bark.time.includes(time)
  );

  // If we have matches for this archetype+time, pick one
  if (matching.length > 0) {
    return matching[Math.floor(rand() * matching.length)].text;
  }

  // Fallback 1: any bark of this archetype (ignore time)
  const archetypeMatches = STATIC_BARKS.filter(bark => bark.archetype === archetype);
  if (archetypeMatches.length > 0) {
    return archetypeMatches[Math.floor(rand() * archetypeMatches.length)].text;
  }

  // Fallback 2: any bark at all
  return STATIC_BARKS[Math.floor(rand() * STATIC_BARKS.length)].text;
}
