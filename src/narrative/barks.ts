// Shared between the game client and the bark proxy (proxy/barks.ts), so both validate the same vocabulary.
export const MOODS = ['quiet', 'restless', 'tense', 'grim'] as const;
export type Mood = (typeof MOODS)[number];

export const ARCHETYPES = ['vendor', 'courier', 'dockworker', 'gambler', 'tenant', 'pilgrim', 'kid', 'synth'] as const;
export type Archetype = (typeof ARCHETYPES)[number];

export const MAX_BARKS_PER_REQUEST = 40;

export interface Bark {
  archetype: string;
  text: string;
}

export interface BarkRequest {
  mood: Mood;
  hour: number;
  archetypes: string[];
  count: number;
  /** Where the barks are said: the district's one-line description. */
  setting: string;
}

export const MAX_SETTING_CHARS = 300;
