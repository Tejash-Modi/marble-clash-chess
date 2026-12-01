export interface WebGLSupport {
  readonly available: boolean
  readonly version: string | null
  readonly reason: string | null
}

/**
 * Probes for WebGL 2 (the only context Three.js supports in recent releases)
 * on a throw-away canvas, then releases the probe context immediately.
 */
export function detectWebGL(): WebGLSupport {
  if (typeof document === 'undefined') {
    return { available: false, version: null, reason: 'No DOM available.' }
  }

  const probe = document.createElement('canvas')
  let gl: WebGL2RenderingContext | null = null
  try {
    gl = probe.getContext('webgl2')
  } catch (error) {
    return { available: false, version: null, reason: describeError(error) }
  }

  if (!gl) {
    return {
      available: false,
      version: null,
      reason: 'WebGL 2 is not supported or is disabled in this browser.',
    }
  }

  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return { available: true, version: 'WebGL 2', reason: null }
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
