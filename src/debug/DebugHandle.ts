/**
 * Dev-only handle for inspecting live state from the console / automation.
 *
 * Compiled out of production builds (guarded by `import.meta.env.DEV`), so
 * nothing here can become load-bearing at runtime.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import type { Input } from '../core/Input'
import type { Loop } from '../core/Loop'
import type { DistrictAudit, SeedAudit } from './DistrictAudit'
import type { FrameProbe, ProbeOptions } from './FrameProbe'
import type { FrameBudget } from './FrameBudget'
import type { PerfHUD } from './PerfHUD'
import type { StressTest } from './StressTest'
import type { AudioDirector } from '../audio/AudioDirector'
import type { Ambient } from '../narrative/Ambient'
import type { DialogueDirector } from '../narrative/DialogueGraph'
import type { Atmosphere } from '../render/Atmosphere'
import type { Renderer } from '../render/Renderer'
import type { TitleView } from '../ui/TitleView'
import type { Simulation } from '../sim/Simulation'
import type { District } from '../world/Block'
import type { InteriorScene } from '../world/Interior'
import type { Player } from '../world/Player'

export interface DebugHandles {
  renderer: Renderer
  loop: Loop
  hud: PerfHUD
  budget: FrameBudget
  stress: StressTest
  bus: EventBus<GameEvents>
  input: Input
  sim: Simulation
  dialogue: DialogueDirector
  ambient: Ambient
  atmosphere: Atmosphere
  audio: AudioDirector
  title: TitleView
  /** Null in bench mode, where no district was generated. */
  getDistrict: () => District | null
  loadDistrict: (seed: number) => District
  auditSeeds: (seeds?: readonly number[]) => SeedAudit
  auditDistrict: (seed: number) => DistrictAudit
  getPlayer: () => Player | null
  getInterior: () => InteriorScene | null
  /** Enters the interior attached to a plot id; returns a status line. */
  enterInterior: (plotId: string) => string
  exitInterior: () => string
  teleport: (x: number, z: number) => string
  /** Renders one fixed-step frame and reports its luminance and any NaN. */
  probe: (options?: ProbeOptions) => FrameProbe
  /**
   * Runs N simulation steps with a fixed screen-space input, then snaps the
   * camera. Lets a headless check walk into a door and observe the transition.
   */
  step: (move: { forward: number; right: number }, steps?: number) => string
}

declare global {
  interface Window {
    nightshift?: DebugHandles
  }
}

export function installDebugHandle(handles: DebugHandles): void {
  window.nightshift = handles
}
