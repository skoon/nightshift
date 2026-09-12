export type Band = 'negative' | 'neutral' | 'positive';
export type Risk = 'safe' | 'standard' | 'dangerous';
export interface Resources {
    condition: number;
    energy: number;
    cred: number;
}
export interface Requirement {
    clock?: string;
    min?: number;
    cred?: number;
    energy?: number;
    condition?: number;
    drive?: string;
    flag?: string;
}
export interface Effect {
    cred?: number;
    energy?: number;
    condition?: number;
    clock?: string;
    text?: string;
    flag?: string;
    ending?: boolean;
}
export interface Slot {
    id: string;
    location: string;
    label: string;
    risk: Risk;
    unlockIf: Requirement | null;
    cost?: Partial<Resources>;
    outcomes: Record<Band, Effect>;
}
export interface DialoguePosition {
    graph: string;
    node: string;
}
export interface State {
    version: 1;
    seed: number;
    rng: number;
    cycle: number;
    resources: Resources;
    dice: {
        id: number;
        value: number;
        spent: boolean;
    }[];
    clocks: Record<string, number>;
    completedClocks: string[];
    flags: string[];
    visitedNodes: string[];
    dialogue: DialoguePosition | null;
    status: 'playing' | 'dead' | 'won';
    log: string[];
    lastOutcome: string;
    actions: number;
}
export interface Balance {
    initial: Resources;
    limits: {
        condition: number;
        energy: number;
    };
    pool: {
        divisor: number;
        min: number;
        max: number;
    };
    bands: Record<Risk, Band[]>;
    upkeep: {
        energy: number;
        starvation: number;
    };
    clocks: {
        id: string;
        label: string;
        size: number;
        drive: string;
    }[];
    drives: {
        id: string;
        title: string;
        description: string;
        clocks: string[];
    }[];
}
export type Command = {
    type: 'new';
    seed: number;
} | {
    type: 'advance';
} | {
    type: 'assign';
    slot: string;
    die: number;
} | {
    type: 'effect';
    effect: Effect;
} | {
    type: 'restore';
    state: State;
} | {
    type: 'dialogue';
    position: DialoguePosition | null;
    entry?: {
        key: string;
        once: boolean;
        effect?: Effect;
    };
};
