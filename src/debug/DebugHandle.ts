/**
 * Dev-only handle for inspecting live state from the console / automation.
 *
 * Compiled out of production builds (guarded by `import.meta.env.DEV`), so
 * nothing here can become load-bearing at runtime.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import type { Loop } from '../core/Loop'
import type { FrameBudget } from './FrameBudget'
import type { PerfHUD } from './PerfHUD'
import type { StressTest } from './StressTest'
import type { Renderer } from '../render/Renderer'

export interface DebugHandles {
  renderer: Renderer
  loop: Loop
  hud: PerfHUD
  budget: FrameBudget
  stress: StressTest
  bus: EventBus<GameEvents>
}

declare global {
  interface Window {
    nightshift?: DebugHandles
  }
}

export function installDebugHandle(handles: DebugHandles): void {
  window.nightshift = handles
}
