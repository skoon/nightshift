// Exponential height fog. The same formula runs in the composite shader (shaders/post.ts);
// this TS twin exists so the curve is unit-tested.

export interface FogParams {
  density: number;
  /** World height (m) below which fog is at full density. */
  height: number;
  /** How quickly density thins per meter above `height`. */
  falloff: number;
}

export function heightFogAmount(distM: number, worldY: number, p: FogParams): number {
  const above = Math.max(worldY - p.height, 0);
  const density = p.density * Math.exp(-above * p.falloff);
  return 1 - Math.exp(-density * Math.max(distM, 0));
}

export const FOG_GLSL = /* glsl */ `
float heightFogAmount(float distM, float worldY, float density, float height, float falloff) {
  float above = max(worldY - height, 0.0);
  float d = density * exp(-above * falloff);
  return 1.0 - exp(-d * max(distM, 0.0));
}
`;
