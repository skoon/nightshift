import tuning from '../content/district-01/district.json' with { type: 'json' };
export interface Block {
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    tint: number;
}
export interface Place {
    id: string;
    name: string;
    subtitle: string;
    x: number;
    z: number;
    interior: boolean;
    color: string;
}
export interface District {
    seed: number;
    blocks: Block[];
    places: Place[];
    props: {
        x: number;
        z: number;
        kind: number;
    }[];
}
export function random(seed: number): () => number { let s = seed >>> 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function generate(seed: number): District {
    const rng = random(seed), blocks: Block[] = [], places: Place[] = [], props: District['props'] = [];
    for (let i = 0; i < tuning.locations.length; i++) {
        const x = (i % tuning.columns) * tuning.spacingX + tuning.originX, z = Math.floor(i / tuning.columns) * tuning.spacingZ + tuning.originZ;
        const w = tuning.blockSize + rng() * tuning.blockVariation, d = tuning.blockSize + rng() * tuning.blockVariation;
        blocks.push({ x, z, width: w, depth: d, height: tuning.minimumHeight + rng() * tuning.heightVariation, tint: Math.floor(rng() * 4) });
        places.push({ id: tuning.locations[i]!.id, name: tuning.locations[i]!.name, subtitle: tuning.locations[i]!.subtitle, x: x + 1, z: z + d / 2 + 1.4, interior: tuning.locations[i]!.interior, color: tuning.colors[i % tuning.colors.length]! });
        for (let p = 0; p < tuning.propsPerBlock; p++)
            props.push({ x: x - w / 2 + .5 + p * tuning.propSpacing, z: z - d / 2 - .3, kind: Math.floor(rng() * 8) });
    }
    return { seed, blocks, places, props };
}
