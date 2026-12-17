// Shared simulation types. Content JSON is validated into these shapes (src/content/validate.ts).

export type Risk = 'safe' | 'standard' | 'dangerous';
export type Band = 'negative' | 'neutral' | 'positive';
export type ResourceKey = 'condition' | 'energy' | 'cred';

export interface Resources {
  condition: number;
  energy: number;
  cred: number;
}

export type Condition =
  | { clock: string; min?: number; max?: number }
  | { resource: ResourceKey; min?: number; max?: number }
  | { flag: string; set?: boolean }
  | { drive: string; status: 'active' | 'complete' }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

/** Slot outcomes, dialogue onEnter and shop items all apply these. */
export interface Effects {
  cred?: number;
  energy?: number;
  condition?: number;
  /** "kudo-trust:+1" | "heat:-2" (brief §4.3 format). */
  clock?: string;
  flags?: string[];
  clearFlags?: string[];
}

export interface Outcome extends Effects {
  text: string;
}

export interface SlotDef {
  id: string;
  location: string;
  label: string;
  risk: Risk;
  unlockIf: Condition | null;
  usesPerCycle?: number;
  outcomes: Record<Band, Outcome>;
}

export interface ClockDef {
  id: string;
  label: string;
  segments: number;
  hidden?: boolean;
  onFill?: string;
}

export interface DriveDef {
  id: string;
  label: string;
  summary: string;
  clocks: string[];
  unlockIf: Condition | null;
  completeWhen: Condition;
}

export interface ShopItem {
  id: string;
  label: string;
  cost: number;
  effects: Effects;
}

export interface LocationDef {
  id: string;
  name: string;
  blurb: string;
  plot: 'door' | 'stall' | 'kiosk';
  interior: string | null;
  speaker: string | null;
  dialogue: string | null;
  slots: string[];
  shop: ShopItem[];
}

export interface SimContent {
  slots: SlotDef[];
  clocks: ClockDef[];
  drives: DriveDef[];
  locations: LocationDef[];
}

export interface Labels {
  clock(id: string): string;
  drive(id: string): string;
  flag(id: string): string;
}

export interface Balance {
  start: Resources;
  limits: { conditionMax: number; energyMax: number };
  pool: { conditionPerDie: number; min: number; max: number };
  bands: Record<Risk, Record<Band, [number, number]>>;
  upkeep: { energyPerCycle: number; starvingConditionLoss: number };
  clock: { shiftStartHour: number; hoursPerDie: number };
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface DieState {
  value: number;
  spent: boolean;
}

export type DriveStatus = 'locked' | 'active' | 'complete';

export interface ClockState {
  value: number;
  segments: number;
  filled: boolean;
  hidden: boolean;
}

export interface SimSnapshot {
  cycle: number;
  hour: number;
  phase: 'awaitingRoll' | 'shift' | 'ended';
  resources: Resources;
  dice: DieState[];
  clocks: Record<string, ClockState>;
  drives: Record<string, DriveStatus>;
  flags: string[];
  slotUses: Record<string, number>;
  runEnded: null | { reason: 'condition' };
}

export interface SimSave {
  cycle: number;
  phase: SimSnapshot['phase'];
  resources: Resources;
  dice: DieState[];
  clocks: Record<string, number>;
  flags: string[];
  slotUses: Record<string, number>;
  runEnded: SimSnapshot['runEnded'];
  completedDrives: string[];
  rng: [number, number, number, number];
}
