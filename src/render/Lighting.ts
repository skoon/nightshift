/**
 * Dynamic light pool with LRU eviction (§3, §2: ≤8 active).
 *
 * The district has hundreds of glowing signs; almost none are lights (§5).
 * Real lights are reserved for things that must cast onto the player sprite.
 * Callers request a light each frame; the pool keeps the 8 nearest-and-most-
 * recently-touched and silently drops the rest, so an over-request is a
 * quality loss, never a budget violation.
 */

import { Color, Vector3, Vector4 } from 'three';
import { MAX_LIGHTS } from './shaders/common.glsl';

export interface LightRequest {
  readonly id: string;
  readonly position: Vector3;
  readonly color: Color;
  readonly intensity: number;
  readonly range: number;
  /** Higher wins when more than 8 compete. The player rig should be high. */
  readonly priority?: number;
}

/** One uniform object graph, shared by reference across every world material. */
export interface SharedUniforms {
  uLightCount: { value: number };
  uLightPos: { value: Vector4[] };
  uLightColor: { value: Color[] };
  uFogColor: { value: Color };
  uFogDensity: { value: number };
  uFogHeightFalloff: { value: number };
  uFogStart: { value: number };
  uCamPos: { value: Vector3 };
  uAmbientSky: { value: Color };
  uAmbientGround: { value: Color };
  uSunDir: { value: Vector3 };
  uSunColor: { value: Color };
  uPosterize: { value: number };
  uTime: { value: number };
}

export function createSharedUniforms(): SharedUniforms {
  return {
    uLightCount: { value: 0 },
    uLightPos: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) },
    uLightColor: { value: Array.from({ length: MAX_LIGHTS }, () => new Color()) },
    uFogColor: { value: new Color(0x111a30) },
    uFogDensity: { value: 0.026 },
    uFogHeightFalloff: { value: 0.035 },
    // The camera boom is 60 m; fog starts just in front of the focal plane.
    uFogStart: { value: 48 },
    uCamPos: { value: new Vector3() },
    // Sodium skyglow bouncing off low cloud, not a sky dome lighting the
    // scene like daylight — an earlier pass cranked this to 0xa8bbe8 and
    // posterised the whole street into one flat lavender field. Up-facing
    // surfaces (ground, roofs, billboard sprites) take 100% of this.
    uAmbientSky: { value: new Color(0x54628c) },
    // Bounce off the street, so it must be DIMMER than the sky term. It was
    // briefly set brighter (0x606e94) to rescue walls that were rendering
    // black, but the real cause of that was destroyed albedo in the atlas
    // (see createBuildingMaterial); with the albedo back, a brighter ground
    // term just flattened the hemisphere and left roofs darker than the walls
    // they sit on. Only vertical walls (n.y=0) see a 50/50 blend of the two,
    // which is what now puts a wall a stop under the roof above it.
    uAmbientGround: { value: new Color(0x2b3350) },
    // Strongly to one side, not overhead. BuildingMesh only ever emits the +X
    // and +Z walls (the camera never rotates), and the old (0.4, 0.8, 0.45)
    // direction gave those two faces N·L of 0.40 and 0.45 — visually identical,
    // so a box had no readable corner and every building was one flat value.
    // Skewed hard onto +X: the two visible faces now land ~0.81 vs ~0.12 and
    // the roof, the only n.y=1 surface, sits between them and separates.
    // Y stays above 0.5 because the ground is the largest n.y=1 surface in
    // frame — dropping it to a low sun for wall contrast alone took the whole
    // street down with it.
    uSunDir: { value: new Vector3(0.80, 0.55, 0.12).normalize() },
    uSunColor: { value: new Color(0x92a8d8) },
    uPosterize: { value: 24 },
    uTime: { value: 0 },
  };
}

/**
 * Structurally identical to narrative/barks.ts's TimeOfDay, declared again
 * here rather than imported: render/ does not depend on narrative/ (§3), and
 * the two unions are checked against each other at the one call site that
 * passes a value across (main.ts's applyWeather).
 */
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

/**
 * The §7 M8 colour grade. Four uniforms is the entire thing — nothing else in
 * the frame needs to know what time it is, because every world material reads
 * its light and its fog from exactly these.
 *
 * Values are all cold and all low: this is a district under permanent low
 * cloud, so "day" is overcast noon and "night" is sodium glow, not a sunny
 * afternoon and a black screen. The spread between them is deliberately small
 * enough that the district stays readable in all four — the grade is mood, and
 * legibility is not allowed to be a function of the cycle counter.
 */
const GRADES: Readonly<Record<TimeOfDay, readonly [number, number, number, number]>> = {
  // [ambient sky, ambient ground, sun, fog ]
  dawn: [0x5f6d95, 0x33395a, 0xb0a2c0, 0x1b2340],
  day: [0x6e7c9e, 0x3a4160, 0xb8c2dc, 0x24304a],
  dusk: [0x5c5f8c, 0x342f4e, 0xc09a94, 0x1e1c38],
  night: [0x54628c, 0x2b3350, 0x92a8d8, 0x111a30],
};

/** Write one time-of-day grade into the shared uniforms. */
export function applyTimeOfDay(u: SharedUniforms, time: TimeOfDay): void {
  const [sky, ground, sun, fog] = GRADES[time];
  u.uAmbientSky.value.setHex(sky);
  u.uAmbientGround.value.setHex(ground);
  u.uSunColor.value.setHex(sun);
  u.uFogColor.value.setHex(fog);
}

interface PoolEntry extends LightRequest {
  lastSeen: number;
}

export class Lighting {
  readonly #entries = new Map<string, PoolEntry>();
  #frame = 0;
  #active = 0;

  constructor(private readonly uniforms: SharedUniforms) {}

  /** Active light count last commit — feed this to PerfHUD. */
  get activeCount(): number {
    return this.#active;
  }

  request(light: LightRequest): void {
    const existing = this.#entries.get(light.id);
    if (existing) {
      Object.assign(existing, light, { lastSeen: this.#frame });
      return;
    }
    this.#entries.set(light.id, { ...light, lastSeen: this.#frame });
  }

  release(id: string): void {
    this.#entries.delete(id);
  }

  clear(): void {
    this.#entries.clear();
    this.#active = 0;
    this.uniforms.uLightCount.value = 0;
  }

  /** Pick the winners and write the shared uniforms. Call once per frame. */
  commit(cameraTarget: Vector3): void {
    this.#frame++;

    // Drop anything not requested for a full second of frames.
    for (const [id, e] of this.#entries) {
      if (this.#frame - e.lastSeen > 60) this.#entries.delete(id);
    }

    const ranked = [...this.#entries.values()].sort((a, b) => {
      const pa = a.priority ?? 0;
      const pb = b.priority ?? 0;
      if (pa !== pb) return pb - pa;
      if (a.lastSeen !== b.lastSeen) return b.lastSeen - a.lastSeen;
      return a.position.distanceToSquared(cameraTarget) - b.position.distanceToSquared(cameraTarget);
    });

    const n = Math.min(ranked.length, MAX_LIGHTS);
    for (let i = 0; i < n; i++) {
      const l = ranked[i]!;
      this.uniforms.uLightPos.value[i]!.set(l.position.x, l.position.y, l.position.z, l.range);
      this.uniforms.uLightColor.value[i]!.copy(l.color).multiplyScalar(l.intensity);
    }
    this.uniforms.uLightCount.value = n;
    this.#active = n;
  }
}
