/**
 * Shared simulation vocabulary. This file is the contract between sim/, ui/,
 * narrative/ and content JSON. Nothing here imports from render/ or ui/.
 */

export type ClockId = string;
export type DriveId = string;
export type SlotId = string;
export type LocationId = string;

export type ResourceKind = 'condition' | 'energy' | 'cred';

export type RiskTier = 'safe' | 'standard' | 'dangerous';

export type OutcomeBand = 'negative' | 'neutral' | 'positive';

/** Deltas a slot outcome or dialogue node applies. All fields optional. */
export interface Effects {
  readonly condition?: number;
  readonly energy?: number;
  readonly cred?: number;
  /** e.g. { "kudo-trust": 1, "heat": -2 } */
  readonly clocks?: Readonly<Record<ClockId, number>>;
  /** Flags set on the run state, readable by `requires`. */
  readonly flags?: readonly string[];
}

export interface Outcome extends Effects {
  readonly text: string;
}

/** Gate on run state. All present fields must hold (AND). */
export interface Requirement {
  readonly clockAtLeast?: Readonly<Record<ClockId, number>>;
  readonly clockAtMost?: Readonly<Record<ClockId, number>>;
  readonly resourceAtLeast?: Partial<Record<ResourceKind, number>>;
  readonly flags?: readonly string[];
  readonly notFlags?: readonly string[];
  readonly driveActive?: DriveId;
}

export interface SlotDef {
  readonly id: SlotId;
  readonly location: LocationId;
  readonly label: string;
  readonly risk: RiskTier;
  readonly unlockIf: Requirement | null;
  /** Slot disappears once used this many times total. 0 = unlimited. */
  readonly uses?: number;
  readonly outcomes: Readonly<Record<OutcomeBand, Outcome>>;
}

export interface ClockDef {
  readonly id: ClockId;
  readonly label: string;
  readonly segments: number;
  readonly hidden?: boolean;
  /** Dialogue graph or event id fired when the clock fills. */
  readonly onFill?: string;
}

export interface DriveDef {
  readonly id: DriveId;
  readonly label: string;
  readonly blurb: string;
  readonly clocks: readonly ClockId[];
  /** Drive completes when every clock in `completeWhen` is full. */
  readonly completeWhen: readonly ClockId[];
}

export interface LocationDef {
  readonly id: LocationId;
  readonly name: string;
  /** District-space position in metres; DistrictGen reserves a plot here. */
  readonly x: number;
  readonly z: number;
  readonly interior?: string;
  readonly dialogue?: string;
  /** Name of a sign in the tileset layout's `locationSigns`, hung over the
   *  location as a landmark. §4.4 gives the player no map, so the neon IS the
   *  wayfinding — you find Kudo's by spotting RAMEN, not by reading a HUD. */
  readonly sign?: string;
}

/** Serialisable snapshot — this is what SaveGame persists. */
export interface RunState {
  readonly version: number;
  cycle: number;
  condition: number;
  energy: number;
  cred: number;
  dice: number[];
  clocks: Record<ClockId, number>;
  flags: string[];
  slotUses: Record<SlotId, number>;
  completedDrives: DriveId[];
  dialogue: Record<string, string>;
  ended: null | 'condition' | 'authored';
}

export const RESOURCE_MAX = { condition: 100, energy: 5, cred: 999 } as const;

/** Die value → band, per risk tier. §4.1 */
export const RISK_BANDS: Readonly<Record<RiskTier, readonly OutcomeBand[]>> = {
  //          d=1         2           3           4           5           6
  safe: ['negative', 'neutral', 'neutral', 'neutral', 'positive', 'positive'],
  standard: ['negative', 'negative', 'neutral', 'neutral', 'positive', 'positive'],
  dangerous: ['negative', 'negative', 'negative', 'neutral', 'neutral', 'positive'],
};
