/**
 * Dev-only frame probe.
 *
 * Visual work here is otherwise checked by reading instance attributes and draw
 * calls, which cannot tell a lit room from a black screen. This renders one
 * frame with a fixed step, reads the finished 480x270 composite back, and
 * reports what a reviewer would look at: how bright the frame is, how much of it
 * is crushed to black, and whether the camera or a composite uniform has gone
 * non-finite.
 *
 * The last one is the reason this exists. NaN is absorbing: one render with a
 * bad `dt` poisons `elapsed`, the camera's Y and `uCamPos`, and every later
 * frame is black without an exception being thrown anywhere.
 *
 * Exposed as `window.nightshift.probe()` by `DebugHandle`; compiled out of
 * production builds.
 */

import { RENDER_HEIGHT, RENDER_WIDTH } from '../render/Screen'
import type { Renderer } from '../render/Renderer'

/** Luma below this (of 255) counts as crushed to black. */
const CRUSHED_BLACK_LUMA = 2
/** Fixed so two probes of the same scene are comparable; rain and grain move with time. */
const DEFAULT_STEP_SECONDS = 1 / 60

export interface ProbeOptions {
  /** Seconds the probe frame advances. Fixed by default, for reproducibility. */
  readonly stepSeconds?: number
}

export interface ProbeSummary {
  readonly meanLuminance: number
  readonly crushedBlackPct: number
}

export interface FrameProbe extends ProbeSummary {
  readonly width: number
  readonly height: number
  /** Names of camera values or uniforms that are not finite. Empty is healthy. */
  readonly nonFinite: readonly string[]
  readonly drawCalls: number
  readonly triangles: number
  /** False when the frame contains a NaN, or nothing was drawn at all. */
  readonly ok: boolean
}

type NamedValue = readonly [string, unknown]

/**
 * Mean luminance and crushed-black share of an RGBA byte buffer.
 *
 * Rec.709 weights, matching the composite shader's own luma term, so a probe
 * number and a shader tweak are talking about the same quantity.
 */
export function summariseFrame(pixels: Uint8Array): ProbeSummary {
  const count = Math.floor(pixels.length / 4)
  if (count === 0) return { meanLuminance: 0, crushedBlackPct: 100 }

  let sum = 0
  let crushed = 0
  for (let index = 0; index < count * 4; index += 4) {
    const luma =
      0.2126 * (pixels[index] ?? 0) +
      0.7152 * (pixels[index + 1] ?? 0) +
      0.0722 * (pixels[index + 2] ?? 0)
    sum += luma
    if (luma < CRUSHED_BLACK_LUMA) crushed += 1
  }

  return {
    meanLuminance: Number((sum / count).toFixed(2)),
    crushedBlackPct: Number(((crushed / count) * 100).toFixed(2)),
  }
}

/**
 * The names whose numbers include a non-finite value.
 *
 * Accepts plain numbers, numeric arrays and anything with `toArray` (the
 * vectors and colours the uniforms actually hold); textures and samplers carry
 * no numbers and are ignored.
 */
export function nonFiniteNames(entries: readonly NamedValue[]): string[] {
  const names: string[] = []
  for (const [name, value] of entries) {
    if (numbersIn(value).some((number) => !Number.isFinite(number))) names.push(name)
  }
  return names
}

function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return [value]
  if (Array.isArray(value)) return value.filter((item): item is number => typeof item === 'number')
  if (typeof value !== 'object' || value === null || !('toArray' in value)) return []
  const toArray = value.toArray
  if (typeof toArray !== 'function') return []
  const result: unknown = toArray.call(value)
  if (!Array.isArray(result)) return []
  return result.filter((item): item is number => typeof item === 'number')
}

/** Renders one frame and measures it. Reads pixels, so call it between frames. */
export function probeFrame(renderer: Renderer, options: ProbeOptions = {}): FrameProbe {
  renderer.render(options.stepSeconds ?? DEFAULT_STEP_SECONDS)
  const summary = summariseFrame(renderer.post.readComposite())

  const { rig, post, info } = renderer
  const entries: NamedValue[] = [
    ['camera.position', rig.position],
    ['camera.right', rig.right],
    ['camera.up', rig.up],
    ['camera.forward', rig.forward],
    ['camera.halfExtents', rig.halfExtents],
  ]
  for (const [name, uniform] of Object.entries(post.uniforms)) {
    entries.push([`uniform.${name}`, uniform.value])
  }
  const nonFinite = nonFiniteNames(entries)

  return {
    width: RENDER_WIDTH,
    height: RENDER_HEIGHT,
    ...summary,
    nonFinite,
    drawCalls: info.render.calls,
    triangles: info.render.triangles,
    // A frame carrying a NaN, or one with no light in it at all, is the two
    // ways a picture fails while still being 480x270 and full of draw calls.
    ok: nonFinite.length === 0 && summary.meanLuminance >= 1,
  }
}
