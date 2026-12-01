import { clamp01, linear } from './AnimationEasing'
import type { Easing } from './AnimationEasing'

export interface ClipOptions {
  /** Seconds from the start of the sequence. */
  readonly start: number
  /** Seconds. A zero-length clip fires once when its start time is reached. */
  readonly duration: number
  readonly ease?: Easing
  /**
   * Applies the clip's effect at eased progress `p`. It MUST be a pure function
   * of `p` (set absolute values, never accumulate), so that applying p = 1 at
   * any time leaves exactly the clip's end state. That property is what makes
   * `finish()` and `seek()` safe.
   */
  readonly apply: (p: number) => void
  /** Name used for logging and tests (e.g. "strike"). */
  readonly label?: string
}

/** One timed effect inside a sequence. */
export class AnimationClip {
  readonly start: number
  readonly duration: number
  readonly end: number
  readonly label: string
  private readonly ease: Easing
  private readonly applyFn: (p: number) => void
  private completed = false
  private began = false

  constructor(options: ClipOptions) {
    this.start = options.start
    this.duration = Math.max(0, options.duration)
    this.end = this.start + this.duration
    this.label = options.label ?? ''
    this.ease = options.ease ?? linear
    this.applyFn = options.apply
  }

  get done(): boolean {
    return this.completed
  }

  /** True once the clip has been applied at least once. */
  get started(): boolean {
    return this.began
  }

  /** Linear (un-eased) progress at sequence time `time`. */
  progressAt(time: number): number {
    if (this.duration === 0) return time >= this.start ? 1 : 0
    return clamp01((time - this.start) / this.duration)
  }

  /** Applies the clip for sequence time `time`. Does nothing before its start or after it completed. */
  run(time: number): void {
    if (this.completed || time < this.start) return
    this.began = true
    const p = this.progressAt(time)
    this.applyFn(this.ease(p))
    if (p >= 1) this.completed = true
  }

  /** Marks the clip as not yet played (used to replay a sequence). */
  rewind(): void {
    this.completed = false
    this.began = false
  }
}
