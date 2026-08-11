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
    uAmbientSky: { value: new Color(0x7086b8) },
    uAmbientGround: { value: new Color(0x2b3352) },
    uSunDir: { value: new Vector3(0.4, 0.8, 0.45).normalize() },
    uSunColor: { value: new Color(0x5a6d9e) },
    uPosterize: { value: 24 },
    uTime: { value: 0 },
  };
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
