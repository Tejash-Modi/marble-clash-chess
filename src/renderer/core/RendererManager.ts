import { ACESFilmicToneMapping, PCFSoftShadowMap, WebGLRenderer } from 'three'
import { GpuTimer } from './GpuTimer'

export interface RendererManagerEvents {
  onContextLost: () => void
  onContextRestored: () => void
  /** A shader failed to compile or link. Three only logs these by default. */
  onShaderError: (log: string) => void
}

/** Upper bound on the device pixel ratio, so a 4K display does not render 4x the pixels. */
export const MAX_DPR = 2

/**
 * Owns the single WebGL context and its canvas. The scene is drawn straight to
 * this canvas: multisampled, sRGB output, filmic tone mapping, soft shadows.
 */
export class RendererManager {
  readonly renderer: WebGLRenderer
  readonly canvas: HTMLCanvasElement
  readonly gpuTimer: GpuTimer
  readonly gpuName: string | null

  private readonly handleLost: (event: Event) => void
  private readonly handleRestored: () => void

  constructor(container: HTMLElement, events: RendererManagerEvents) {
    const renderer = new WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap

    renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
      const log =
        gl.getProgramInfoLog(program) ||
        gl.getShaderInfoLog(fragmentShader) ||
        gl.getShaderInfoLog(vertexShader) ||
        'unknown error'
      events.onShaderError(log.trim())
    }

    this.renderer = renderer
    this.canvas = renderer.domElement
    this.canvas.className = 'renderer-canvas'
    container.appendChild(this.canvas)

    this.handleLost = (event) => {
      event.preventDefault() // allow restoration
      this.gpuTimer.reset()
      events.onContextLost()
    }
    this.handleRestored = () => {
      this.gpuTimer.reacquire()
      events.onContextRestored()
    }
    this.canvas.addEventListener('webglcontextlost', this.handleLost)
    this.canvas.addEventListener('webglcontextrestored', this.handleRestored)

    const gl = renderer.getContext() as WebGL2RenderingContext
    this.gpuTimer = new GpuTimer(gl)
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    this.gpuName = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null
  }

  /** Sizes the drawing buffer to `cssWidth x cssHeight` CSS px at `devicePixelRatio`. */
  setSize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void {
    this.renderer.setPixelRatio(devicePixelRatio)
    this.renderer.setSize(cssWidth, cssHeight, false)
    this.canvas.style.width = `${cssWidth}px`
    this.canvas.style.height = `${cssHeight}px`
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleLost)
    this.canvas.removeEventListener('webglcontextrestored', this.handleRestored)
    this.gpuTimer.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
