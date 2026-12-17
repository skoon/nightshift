// Builds every texture the world draws from: one sprite atlas (props, signs, characters), the facade
// sheet and the ground sheet. Portraits get their own atlas in M6.
import type * as THREE from 'three';
import { Atlas } from '../render/Atlas';
import { drawCharacters } from './characters';
import { buildFacadeTextures } from './facades';
import { buildGroundTexture } from './ground';
import { drawProps } from './props';
import { drawSigns } from './signs';

export interface Atlases {
  sprites: Atlas;
  sprite: { color: THREE.CanvasTexture; emissive: THREE.CanvasTexture };
  facades: { color: THREE.CanvasTexture; emissive: THREE.CanvasTexture };
  ground: THREE.CanvasTexture;
}

export type AtlasContributor = (sprites: Atlas) => void;

export function buildAtlases(contributors: readonly AtlasContributor[] = []): Atlases {
  const sprites = new Atlas('sprites', 1024, 1024);
  drawProps(sprites);
  drawSigns(sprites);
  drawCharacters(sprites);
  for (const add of contributors) add(sprites);
  return {
    sprites,
    sprite: sprites.build(),
    facades: buildFacadeTextures(),
    ground: buildGroundTexture(),
  };
}
