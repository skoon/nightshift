/**
 * The soft screen-space hole the camera punches around the player.
 *
 * One GLSL snippet, shared by the building batch and the sprite batch, so a
 * billboard in front of the character dissolves exactly the way a facade does.
 * Only geometry closer to the camera than the player is eligible, so a wall
 * behind the character never dissolves. The centre is fully discarded and the
 * rim is a per-pixel stochastic dissolve, which softens the edge without
 * blending or a second pass: no sort order, no transparent material, and
 * depth-write stays on for every surviving fragment.
 *
 * Shape: a disc in screen-half-height units, corrected for the 16:9 target so
 * it stays round on a wide frame.
 */

import { Vector3 } from 'three'
import { RENDER_HEIGHT, RENDER_WIDTH } from './Screen'

/** Radius of the fully cleared disc, in screen-half-height units. */
export const CUT_CORE_RADIUS = 0.29
/** Radius where the feathered rim ends. */
export const CUT_EDGE_RADIUS = 0.315
/** Metres. Buildings: a facade this close in front of the body stays solid. */
export const CUT_BUILDING_GUARD = 0.35
/**
 * Metres. Props: everything at or in front of the player's plane goes. The
 * player itself is exempt from the cut, so there is no body volume to protect,
 * and a sign sitting almost exactly at the player's depth is still something
 * the character has to be seen through.
 */
export const CUT_PROP_GUARD = 0

export interface CutawayUniforms {
  readonly uFocus: { value: Vector3 }
  readonly uFocusActive: { value: number }
  readonly uAspect: { value: number }
  readonly uCutGuard: { value: number }
}

export function createCutaway(guard: number): CutawayUniforms {
  return {
    uFocus: { value: new Vector3(0, -1000, 0) },
    uFocusActive: { value: 0 },
    uAspect: { value: RENDER_WIDTH / RENDER_HEIGHT },
    uCutGuard: { value: guard },
  }
}

/**
 * Screen and depth terms the cut needs. Declared identically in both stages;
 * the projection is orthographic, so these interpolate exactly.
 */
export const CUTAWAY_VARYINGS = /* glsl */ `
  varying vec2 vScreen;
  varying vec2 vFocusScreen;
  varying float vViewDepth;
  varying float vFocusDepth;
`

export const CUTAWAY_FRAGMENT = /* glsl */ `
  uniform float uFocusActive;
  uniform float uAspect;
  uniform float uCutGuard;
  ${CUTAWAY_VARYINGS}

  float cutDither(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  void cutOccluder() {
    if (uFocusActive < 0.5) return;
    if (vViewDepth > vFocusDepth - uCutGuard) return;
    vec2 delta = (vScreen - vFocusScreen) * vec2(uAspect, 1.0);
    float distance = length(delta);
    if (distance < ${CUT_CORE_RADIUS.toFixed(3)}) discard;
    float edge = 1.0 - smoothstep(${CUT_CORE_RADIUS.toFixed(3)}, ${CUT_EDGE_RADIUS.toFixed(3)}, distance);
    if (edge > cutDither(gl_FragCoord.xy)) discard;
  }
`
