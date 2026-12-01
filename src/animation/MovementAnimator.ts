import { easeInOutCubic } from './AnimationEasing'
import type { Easing } from './AnimationEasing'
/** Anything the AnimationManager can run. */
export interface Animator {
  /** Advances by `dt` seconds. Returns true once finished. */
  update(dt: number): boolean
  /** Jumps straight to the end state (used when a new action must not wait). */
  finish(): void
}

export interface Positionable {
  position: { set(x: number, y: number, z: number): unknown }
}

export interface Point3 {
  readonly x: number
  readonly y: number
  readonly z: number
}


export interface MovementOptions {
  readonly from: Point3
  readonly to: Point3
  /** Seconds. */
  readonly duration: number
  readonly ease?: Easing
  /** Extra height at mid-journey (a hop). 0 = slide along the ground. */
  readonly arcHeight?: number
}

/**
 * Moves an object from one point to another over a duration, driven by delta
 * time (never by frame count), with easing and an optional hop. The end state
 * is set exactly, so the object always lands on the precise target
 * coordinates regardless of frame timing.
 */
export class MovementAnimator implements Animator {
  private elapsed = 0
  private done = false
  private readonly target: Positionable
  private readonly options: MovementOptions

  constructor(target: Positionable, options: MovementOptions) {
    this.target = target
    this.options = options
    this.apply(0)
  }

  get progress(): number {
    return this.options.duration <= 0 ? 1 : Math.min(1, this.elapsed / this.options.duration)
  }

  get finished(): boolean {
    return this.done
  }

  update(dt: number): boolean {
    if (this.done) return true
    this.elapsed += Math.max(0, dt)
    const t = this.progress
    this.apply(t)
    if (t >= 1) this.done = true
    return this.done
  }

  finish(): void {
    this.elapsed = this.options.duration
    this.apply(1)
    this.done = true
  }

  private apply(t: number): void {
    const { from, to, ease = easeInOutCubic, arcHeight = 0 } = this.options
    if (t >= 1) {
      this.target.position.set(to.x, to.y, to.z)
      return
    }
    const k = ease(t)
    const hop = arcHeight > 0 ? arcHeight * 4 * k * (1 - k) : 0
    this.target.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + hop, from.z + (to.z - from.z) * k)
  }
}
