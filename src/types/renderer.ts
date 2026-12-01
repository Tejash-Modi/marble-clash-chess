/** Lifecycle of the renderer, as surfaced to the UI. */
export type RendererInitState = 'idle' | 'initializing' | 'ready' | 'failed'

/**
 * What the renderer is currently producing.
 * - `unavailable`: no renderer exists (WebGL missing, init failed, context lost).
 * - `webgl`: the Three.js scene is drawn directly to the visible WebGL canvas.
 */
export type RenderingMode = 'unavailable' | 'webgl'

export interface RendererStatus {
  /** `null` until detection has run. */
  readonly webglAvailable: boolean | null
  /** Human-readable context description, e.g. "WebGL 2". `null` if unknown. */
  readonly webglVersion: string | null
  /** Unmasked GPU/driver string when the browser exposes it. */
  readonly gpuName: string | null
  readonly init: RendererInitState
  readonly mode: RenderingMode
  /** Drawing-buffer size in device pixels, and the device pixel ratio used. */
  readonly drawWidth: number
  readonly drawHeight: number
  readonly pixelRatio: number
  /** Measured frames per second (rolling 0.5 s window). `null` before the first window. */
  readonly fps: number | null
  /** Mean CPU time spent submitting a frame, in ms. */
  readonly renderMs: number | null
  /** GPU time for the frame in ms. `null` if the timer extension is missing. */
  readonly gpuMs: number | null
  /** Draw calls and triangles of the last frame (shadow pass included). */
  readonly drawCalls: number | null
  readonly triangles: number | null
  /** The visual presentation mode in effect, and its quality level (Premium may fall back to 'balanced'). */
  readonly visualMode: 'classic' | 'premium'
  readonly quality: 'high' | 'balanced'
  readonly error: string | null
}

/** User-adjustable view parameters. */
export interface RenderSettings {
  readonly zoom: number
  readonly animate: boolean
  /** Key-light azimuth in degrees. */
  readonly lightAngle: number
  readonly lightIntensity: number
}
