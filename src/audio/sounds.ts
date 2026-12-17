// The generated sound set (tools/gen-audio.ts writes public/audio/<name>.wav for each).
export const SOUND_NAMES = ['rain', 'hum', 'neon', 'click', 'dice-roll', 'die-place', 'shift-end', 'clock-tick', 'clock-fill', 'blip', 'door', 'step'] as const;
export type SoundName = (typeof SOUND_NAMES)[number];
