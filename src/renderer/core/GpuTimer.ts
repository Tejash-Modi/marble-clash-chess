/** Subset of EXT_disjoint_timer_query_webgl2 that we use. */
interface TimerExtension {
  readonly TIME_ELAPSED_EXT: number
  readonly GPU_DISJOINT_EXT: number
}

const MAX_IN_FLIGHT = 4

/**
 * GPU frame timing via EXT_disjoint_timer_query_webgl2. Results arrive a few
 * frames late; `lastMs` holds the most recent valid one. Unsupported browsers
 * simply leave `lastMs` null.
 */
export class GpuTimer {
  lastMs: number | null = null

  private readonly gl: WebGL2RenderingContext
  private ext: TimerExtension | null
  private readonly pending: WebGLQuery[] = []
  private active: WebGLQuery | null = null

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  }

  /**
   * Forgets all in-flight queries. Must be called when the context is lost:
   * those query objects died with it, and a dead query at the head of the
   * queue would otherwise block polling forever. They are NOT deleted, since
   * the objects no longer belong to the live context.
   */
  reset(): void {
    this.pending.length = 0
    this.active = null
    this.lastMs = null
  }

  /**
   * Re-acquires the extension after a context restore (extension objects do
   * not survive a loss, and `getExtension` returns null while lost, so this
   * cannot be done in `reset`).
   */
  reacquire(): void {
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  }

  get supported(): boolean {
    return this.ext !== null
  }

  begin(): void {
    const { ext, gl } = this
    if (!ext || this.active || this.pending.length >= MAX_IN_FLIGHT) return
    const query = gl.createQuery()
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
    this.active = query
  }

  end(): void {
    const { ext, gl } = this
    if (!ext || !this.active) return
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    this.pending.push(this.active)
    this.active = null
  }

  /** Collects a finished query, if any. Call once per frame. */
  poll(): void {
    const { ext, gl } = this
    const query = this.pending[0]
    if (!ext || !query) return
    if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean
    if (!disjoint) {
      this.lastMs = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6
    }
    gl.deleteQuery(query)
    this.pending.shift()
  }

  dispose(): void {
    const { ext, gl } = this
    if (ext && this.active) {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      gl.deleteQuery(this.active)
      this.active = null
    }
    for (const query of this.pending) gl.deleteQuery(query)
    this.pending.length = 0
  }
}
