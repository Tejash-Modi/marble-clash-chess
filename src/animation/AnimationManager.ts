import type { Animator } from './MovementAnimator'

interface Running {
  readonly animator: Animator
  readonly onDone?: () => void
  readonly onError?: (error: unknown) => void
}

export type ErrorListener = (error: unknown) => void

/**
 * Runs animators from the existing frame loop. It knows nothing about React,
 * Three.js or chess.
 *
 *  - `busy` is true while anything is running, so input can be locked;
 *    `onBusyChange` fires only on the transitions, never per frame.
 *  - `completeAll()` fast-forwards everything to its end state (every
 *    animator's `finish()`), then runs completion callbacks. This is the
 *    single "skip" primitive used by Undo, Restart and any new move.
 *  - An animator that throws can never wedge the game: it is removed, given a
 *    chance to `finish()` itself, and its `onError` (plus every error
 *    listener) is called so the owner can restore a consistent scene. The
 *    exception is contained here; the frame loop keeps running.
 */
export class AnimationManager {
  private running: Running[] = []
  private wasBusy = false
  private readonly busyListeners = new Set<(busy: boolean) => void>()
  private readonly errorListeners = new Set<ErrorListener>()
  /** Total animators that failed since creation (for diagnostics and tests). */
  failures = 0

  get busy(): boolean {
    return this.running.length > 0
  }

  get activeCount(): number {
    return this.running.length
  }

  onBusyChange(listener: (busy: boolean) => void): () => void {
    this.busyListeners.add(listener)
    return () => {
      this.busyListeners.delete(listener)
    }
  }

  onError(listener: ErrorListener): () => void {
    this.errorListeners.add(listener)
    return () => {
      this.errorListeners.delete(listener)
    }
  }

  add(animator: Animator, onDone?: () => void, onError?: (error: unknown) => void): void {
    this.running.push({ animator, onDone, onError })
    this.notify()
  }

  /** Advances all animators by `dt` seconds. */
  update(dt: number): void {
    if (this.running.length === 0) return
    const finished: Running[] = []
    const failed: Array<{ r: Running; error: unknown }> = []
    // Iterate over a copy: an animator's callbacks may add animators.
    for (const r of [...this.running]) {
      try {
        if (r.animator.update(dt)) finished.push(r)
      } catch (error) {
        failed.push({ r, error })
      }
    }
    this.settle(finished, failed)
  }

  /** Finishes everything immediately (end states applied, completion callbacks run). */
  completeAll(): void {
    const all = [...this.running]
    const failed: Array<{ r: Running; error: unknown }> = []
    const finished: Running[] = []
    for (const r of all) {
      try {
        r.animator.finish()
        finished.push(r)
      } catch (error) {
        failed.push({ r, error })
      }
    }
    this.settle(finished, failed)
  }

  private settle(finished: readonly Running[], failed: ReadonlyArray<{ r: Running; error: unknown }>): void {
    if (finished.length > 0 || failed.length > 0) {
      const gone = new Set<Running>([...finished, ...failed.map((f) => f.r)])
      this.running = this.running.filter((r) => !gone.has(r))
    }
    for (const r of finished) {
      try {
        r.onDone?.()
      } catch (error) {
        this.report(r, error)
      }
    }
    for (const { r, error } of failed) {
      try {
        r.animator.finish() // best effort: put the animator's targets in their end state
      } catch {
        /* the owner's onError restores the scene */
      }
      this.report(r, error)
    }
    this.notify()
  }

  private report(r: Running, error: unknown): void {
    this.failures++
    try {
      r.onError?.(error)
    } catch {
      /* recovery itself must never throw out of the frame loop */
    }
    for (const listener of [...this.errorListeners]) {
      try {
        listener(error)
      } catch {
        /* ditto */
      }
    }
  }

  private notify(): void {
    const busy = this.busy
    if (busy === this.wasBusy) return
    this.wasBusy = busy
    for (const listener of [...this.busyListeners]) listener(busy)
  }
}
