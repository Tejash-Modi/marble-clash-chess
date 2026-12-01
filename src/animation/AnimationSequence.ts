import { AnimationClip } from './AnimationClip'
import type { ClipOptions } from './AnimationClip'
import type { Animator } from './MovementAnimator'

interface TimedEvent {
  readonly at: number
  readonly label: string
  readonly fn: () => void
  fired: boolean
}

/**
 * A timeline of clips and one-shot events, driven by delta time.
 *
 * Clips may overlap freely (each affects different properties, or later clips
 * deliberately override earlier ones). Clips and events are processed in time
 * order every update, so an event placed between two clips really runs between
 * them.
 *
 * Guarantees:
 *  - `update(dt)` only ever moves time forward by `dt`.
 *  - `finish()` runs every remaining clip at progress 1 and every remaining
 *    event, in time order, so the scene always ends in the sequence's defined
 *    end state however much of it had played. This is the recovery path for
 *    interruption.
 *  - `seek(t)` plays forward to time `t` (for tests and stills). It does not
 *    rewind; call it on a fresh sequence.
 *  - Events fire exactly once.
 */
export class AnimationSequence implements Animator {
  private readonly clips: AnimationClip[] = []
  private readonly events: TimedEvent[] = []
  private time = 0
  private sorted = true
  /** Labels of clips/events in the order they actually ran (the first time). Handy for tests. */
  readonly log: string[] = []

  /** Adds a clip. Returns this for chaining. */
  add(options: ClipOptions): this {
    this.clips.push(new AnimationClip(options))
    this.sorted = false
    return this
  }

  /** Adds an event that fires once when the sequence reaches `at` seconds. */
  at(at: number, label: string, fn: () => void): this {
    this.events.push({ at, label, fn, fired: false })
    this.sorted = false
    return this
  }

  get currentTime(): number {
    return this.time
  }

  /** Total length in seconds (end of the last clip or event). */
  get duration(): number {
    let d = 0
    for (const c of this.clips) d = Math.max(d, c.end)
    for (const e of this.events) d = Math.max(d, e.at)
    return d
  }

  get progress(): number {
    const d = this.duration
    return d === 0 ? 1 : Math.min(1, this.time / d)
  }

  get finished(): boolean {
    return this.time >= this.duration && this.clips.every((c) => c.done) && this.events.every((e) => e.fired)
  }

  update(dt: number): boolean {
    this.time += Math.max(0, dt)
    this.step()
    return this.finished
  }

  seek(time: number): void {
    this.time = Math.max(this.time, time)
    this.step()
  }

  finish(): void {
    this.time = this.duration
    this.step()
  }

  private step(): void {
    this.sortIfNeeded()
    // Merge clips and events by start time so they interleave correctly.
    let ci = 0
    let ei = 0
    const clips = this.clips
    const events = this.events
    while (ci < clips.length || ei < events.length) {
      const clip = clips[ci]
      const event = events[ei]
      const takeClip = clip !== undefined && (event === undefined || clip.start <= event.at)
      if (takeClip && clip) {
        ci++
        if (!clip.done && this.time >= clip.start) {
          const first = !clip.started
          clip.run(this.time)
          if (first && clip.label) this.log.push(clip.label)
        }
      } else if (event) {
        ei++
        if (!event.fired && this.time >= event.at) {
          event.fired = true
          this.log.push(event.label)
          event.fn()
        }
      }
    }
  }

  private sortIfNeeded(): void {
    if (this.sorted) return
    this.clips.sort((a, b) => a.start - b.start)
    this.events.sort((a, b) => a.at - b.at)
    this.sorted = true
  }
}
