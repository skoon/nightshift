/**
 * Keyboard input, sampled once per simulation step.
 *
 * Movement is screen-relative: `right` is what the player sees as right, which
 * the controller maps onto the camera's ground basis. Keys are tracked as a set
 * so a diagonal is two independent keys rather than a special case.
 */

export interface MoveInput {
  /** +1 = towards the top of the screen. */
  readonly forward: number
  /** +1 = towards the right of the screen. */
  readonly right: number
}

const FORWARD_KEYS = new Set(['KeyW', 'ArrowUp'])
const BACK_KEYS = new Set(['KeyS', 'ArrowDown'])
const LEFT_KEYS = new Set(['KeyA', 'ArrowLeft'])
const RIGHT_KEYS = new Set(['KeyD', 'ArrowRight'])

export class Input {
  private readonly held = new Set<string>()

  constructor(private readonly target: Window = window) {
    this.target.addEventListener('keydown', this.onKeyDown)
    this.target.addEventListener('keyup', this.onKeyUp)
    this.target.addEventListener('blur', this.onBlur)
  }

  sample(): MoveInput {
    let forward = 0
    let right = 0
    for (const code of this.held) {
      if (FORWARD_KEYS.has(code)) forward += 1
      else if (BACK_KEYS.has(code)) forward -= 1
      else if (LEFT_KEYS.has(code)) right -= 1
      else if (RIGHT_KEYS.has(code)) right += 1
    }
    return {
      forward: Math.max(-1, Math.min(1, forward)),
      right: Math.max(-1, Math.min(1, right)),
    }
  }

  isHeld(code: string): boolean {
    return this.held.has(code)
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown)
    this.target.removeEventListener('keyup', this.onKeyUp)
    this.target.removeEventListener('blur', this.onBlur)
    this.held.clear()
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return
    this.held.add(event.code)
  }

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code)
  }

  /** Losing focus must not leave the player walking into a wall forever. */
  private readonly onBlur = (): void => {
    this.held.clear()
  }
}
