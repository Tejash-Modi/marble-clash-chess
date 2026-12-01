import { forwardRef } from 'react'
import type { RendererStatus } from '../../types/renderer'

interface ViewportProps {
  status: RendererStatus
}

/**
 * Host element for the renderer. The renderer appends its own canvas (which
 * shows the 3D scene rendered directly) to the `.viewport-surface` div;
 * React only owns the error overlay around it.
 */
export const Viewport = forwardRef<HTMLDivElement, ViewportProps>(function Viewport(
  { status },
  ref,
) {
  return (
    <section className="viewport" aria-label="Chess viewport">
      <div ref={ref} className="viewport-surface" />
      {status.init === 'failed' && (
        <div className="viewport-overlay" role="alert">
          <p className="overlay-title">[ RENDERER UNAVAILABLE ]</p>
          <p className="overlay-body">{status.error}</p>
        </div>
      )}
    </section>
  )
})
