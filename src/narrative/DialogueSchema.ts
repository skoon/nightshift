import type { Requirement, Effect } from '../sim/Types.ts';
export interface Choice {
    text: string;
    to: string | null;
    requires?: Requirement;
}
export interface DialogueNode {
    speaker: string;
    portrait: string;
    text: string;
    once?: boolean;
    effects?: Effect;
    choices: Choice[];
}
export interface Graph {
    id: string;
    location: string;
    title: string;
    requires: Requirement | null;
    nodes: Record<string, DialogueNode>;
}
