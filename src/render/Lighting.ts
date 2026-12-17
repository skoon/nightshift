// Pool of at most 8 real dynamic lights (brief §2). Callers request lights every frame; commit()
// keeps the best by priority then distance to the focus. Lights already active get a 1 m hysteresis
// bonus and keep their uniform slot, so lights near the cut-off don't flicker or reshuffle.
// Anything not requested this frame is evicted.
import * as THREE from 'three';
import { MAX_LIGHTS, shared } from './shaders/common';

export interface PointLight {
  x: number;
  y: number;
  z: number;
  color: number;
  radius: number;
  intensity: number;
  priority: number;
}

const HYSTERESIS_M = 1;

export class LightPool {
  private requests = new Map<string, PointLight>();
  private slots: (string | null)[];
  readonly uniforms = shared;
  private readonly tmp = new THREE.Color();

  constructor(readonly capacity = MAX_LIGHTS) {
    if (capacity > MAX_LIGHTS) throw new Error(`LightPool: capacity ${capacity} > ${MAX_LIGHTS}`);
    this.slots = Array.from({ length: capacity }, () => null);
  }

  request(key: string, l: PointLight): void {
    this.requests.set(key, l);
  }

  /** Picks the active set for this frame, writes uniforms, clears requests. Returns active keys. */
  commit(focus: { x: number; y: number; z: number }, _frame: number): string[] {
    const active = new Set(this.slots.filter((s): s is string => s !== null));
    const ranked = [...this.requests.entries()]
      .map(([key, l]) => {
        const d = Math.hypot(l.x - focus.x, l.y - focus.y, l.z - focus.z) - (active.has(key) ? HYSTERESIS_M : 0);
        return { key, l, d, wasActive: active.has(key) };
      })
      .sort((a, b) => b.l.priority - a.l.priority || a.d - b.d || Number(b.wasActive) - Number(a.wasActive) || (a.key < b.key ? -1 : 1));
    const chosen = new Set(ranked.slice(0, this.capacity).map((r) => r.key));

    this.slots = this.slots.map((k) => (k !== null && chosen.has(k) ? k : null));
    for (const k of chosen) {
      if (this.slots.includes(k)) continue;
      const free = this.slots.indexOf(null);
      this.slots[free] = k;
    }

    // Pack active slots contiguously into the uniform arrays, preserving slot order.
    let n = 0;
    for (const key of this.slots) {
      if (key === null) continue;
      const l = this.requests.get(key) as PointLight;
      const pos = this.uniforms.uLightPos.value[n] as THREE.Vector3;
      const col = this.uniforms.uLightColor.value[n] as THREE.Vector4;
      pos.set(l.x, l.y, l.z);
      this.tmp.setHex(l.color, THREE.NoColorSpace);
      col.set(this.tmp.r * l.intensity, this.tmp.g * l.intensity, this.tmp.b * l.intensity, l.radius);
      n++;
    }
    this.uniforms.uLightCount.value = n;
    this.requests = new Map();
    return this.slots.filter((s): s is string => s !== null);
  }

  slotsSnapshot(): (string | null)[] {
    return [...this.slots];
  }

  get activeCount(): number {
    return this.uniforms.uLightCount.value;
  }
}
