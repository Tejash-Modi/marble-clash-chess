import type { RenderSettings, RendererStatus } from '../../types/renderer'
import type { VisualModeId } from '../../game/modes/ModeConfig'
import { MODE_CONFIGS, VisualModeManager } from '../../game/modes/VisualModeManager'
import { CameraManager } from '../scene/CameraManager'
import { SceneManager } from '../scene/SceneManager'
import type { RendererContext, RendererExtension } from '../../game/GameView'
import { MAX_DPR, RendererManager } from './RendererManager'
import { DEFAULT_RENDER_SETTINGS } from './settings'
import { describeError, detectWebGL } from './webgl'

export type StatusListener = (status: RendererStatus) => void

export const INITIAL_STATUS: RendererStatus = {
  webglAvailable: null,
  webglVersion: null,
  gpuName: null,
  init: 'idle',
  mode: 'unavailable',
  drawWidth: 0,
  drawHeight: 0,
  pixelRatio: 1,
  fps: null,
  renderMs: null,
  gpuMs: null,
  drawCalls: null,
  triangles: null,
  visualMode: 'classic',
  quality: 'high',
  error: null,
}

/** Premium falls back to balanced quality when it cannot hold this frame rate for 2 s. */
const QUALITY_FLOOR_FPS = 38
const QUALITY_WINDOWS = 4

/** FPS/timing is averaged over this window, then published to the UI. */
const STATS_WINDOW_MS = 500
/** Largest simulated step, so a backgrounded tab does not teleport the animation. */
const MAX_DT_S = 0.1

/**
 * Facade that owns every renderer-side resource: GL context, scene, camera and
 * the render loop. The scene is drawn directly to the visible canvas. It knows
 * nothing about React; the UI observes it through the status listener and
 * drives it with `applySettings`.
 *
 * Lifecycle: `new` -> `init()` -> `dispose()`. `dispose()` is idempotent and
 * cancels the animation frame, observers, GPU queries and all GL resources.
 */
export class SceneRenderer {
  private status: RendererStatus = INITIAL_STATUS
  private settings: RenderSettings

  private manager: RendererManager | null = null
  private sceneManager: SceneManager | null = null
  private cameraManager: CameraManager | null = null
  private resizeObserver: ResizeObserver | null = null
  private stopWatchingDpr: (() => void) | null = null

  private extension: RendererExtension | null = null
  private readonly createExtension: ((ctx: RendererContext) => RendererExtension) | undefined
  private sizeKey = ''
  private modes: VisualModeManager | null = null
  private visualMode: VisualModeId
  private lowFpsWindows = 0
  private windowsInMode = 0

  private rafId = 0
  private lastFrameTime = 0
  private simTime = 0
  private statsStart = 0
  private statsFrames = 0
  private statsCpuMs = 0

  private contextLost = false
  private disposed = false
  private readonly container: HTMLElement
  private readonly onStatus: StatusListener

  constructor(
    container: HTMLElement,
    onStatus: StatusListener,
    settings: RenderSettings = DEFAULT_RENDER_SETTINGS,
    /** Optional: attaches game logic (picking, piece sync, highlights) once the scene exists. */
    createExtension?: (ctx: RendererContext) => RendererExtension,
    visualMode: VisualModeId = 'classic',
  ) {
    this.visualMode = visualMode
    this.container = container
    this.onStatus = onStatus
    this.settings = settings
    this.createExtension = createExtension
  }

  init(): void {
    if (this.disposed || this.status.init !== 'idle') return
    this.update({ init: 'initializing' })

    const support = detectWebGL()
    this.update({ webglAvailable: support.available, webglVersion: support.version })
    if (!support.available) {
      this.fail(support.reason ?? 'WebGL is unavailable.')
      return
    }

    try {
      this.manager = new RendererManager(this.container, {
        onContextLost: () => {
          this.contextLost = true
          this.update({ init: 'failed', mode: 'unavailable', error: 'WebGL context lost. Waiting for the browser to restore it...' })
        },
        onShaderError: (log) => {
          cancelAnimationFrame(this.rafId)
          this.fail(`Shader compilation failed: ${log.slice(0, 300)}`)
        },
        onContextRestored: () => {
          this.contextLost = false
          this.lastFrameTime = 0
          // Render targets (the reflection environment) come back empty after a restore: rebuild them.
          if (this.manager) this.sceneManager?.setEnvironment(this.manager.renderer)
          this.update({ init: 'ready', mode: 'webgl', error: null })
        },
      })
      this.sceneManager = new SceneManager(MODE_CONFIGS[this.visualMode])
      this.sceneManager.setEnvironment(this.manager.renderer)
      this.cameraManager = new CameraManager()
      const manager = this.manager
      this.modes = new VisualModeManager(
        { scene: this.sceneManager, camera: this.cameraManager, setExposure: (e) => (manager.renderer.toneMappingExposure = e) },
        this.visualMode,
      )
      this.extension =
        this.createExtension?.({
          sceneManager: this.sceneManager,
          camera: this.cameraManager.camera,
          cameraManager: this.cameraManager,
          canvas: this.manager.canvas,
          renderer: this.manager.renderer,
          modes: this.modes,
        }) ?? null

      this.cameraManager.setZoom(this.settings.zoom)

      this.resizeObserver = new ResizeObserver(() => this.handleResize())
      this.resizeObserver.observe(this.container)
      this.watchDevicePixelRatio()
      this.handleResize()

      this.update({ init: 'ready', mode: 'webgl', gpuName: this.manager.gpuName, visualMode: this.visualMode, quality: 'high', error: null })
      this.rafId = requestAnimationFrame(this.frame)
    } catch (error) {
      this.releaseResources()
      this.fail(describeError(error))
    }
  }

  /** Applies new user settings. Cheap when nothing relevant changed. */
  applySettings(next: RenderSettings): void {
    if (this.disposed) return
    this.settings = next
    this.cameraManager?.setZoom(next.zoom)
  }

  /** Switches the visual presentation live (environment, lighting, camera, battle look). The game is untouched. */
  setVisualMode(id: VisualModeId): void {
    if (this.disposed) return
    this.visualMode = id
    if (!this.modes) return
    if (this.modes.set(id)) {
      this.lowFpsWindows = 0
      this.windowsInMode = 0
      this.update({ visualMode: id, quality: 'high' })
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.releaseResources()
  }

  // --- Render loop -------------------------------------------------------

  private readonly frame = (now: number): void => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.frame)
    if (this.contextLost) return

    const { manager, sceneManager, cameraManager } = this
    if (!manager || !sceneManager || !cameraManager) return

    const dt = this.lastFrameTime === 0 ? 0 : Math.min(MAX_DT_S, (now - this.lastFrameTime) / 1000)
    this.lastFrameTime = now
    if (this.settings.animate) this.simTime += dt

    try {
      const start = performance.now()
      sceneManager.update({
        time: this.simTime,
        lightAngle: this.settings.lightAngle,
        lightIntensity: this.settings.lightIntensity,
      })
      this.extension?.update(dt, this.settings.animate)
      manager.gpuTimer.begin()
      manager.renderer.render(sceneManager.scene, cameraManager.camera)
      manager.gpuTimer.end()
      manager.gpuTimer.poll()
      this.recordFrame(now, performance.now() - start)
    } catch (error) {
      cancelAnimationFrame(this.rafId)
      this.fail(`Render failed: ${describeError(error)}`)
    }
  }

  private recordFrame(now: number, cpuMs: number): void {
    if (this.statsStart === 0) this.statsStart = now
    this.statsFrames++
    this.statsCpuMs += cpuMs

    const span = now - this.statsStart
    if (span < STATS_WINDOW_MS) return

    const info = this.manager?.renderer.info.render
    const fps = (this.statsFrames * 1000) / span
    this.windowsInMode++
    // Quality fallback: only Premium, only after it has had time to warm up, only if it is persistently slow.
    if (this.modes?.id === 'premium' && this.sceneManager?.qualityLevel === 'high' && this.windowsInMode > 4) {
      this.lowFpsWindows = fps < QUALITY_FLOOR_FPS ? this.lowFpsWindows + 1 : 0
      if (this.lowFpsWindows >= QUALITY_WINDOWS) {
        this.modes.setQuality('balanced')
        this.update({ quality: 'balanced' })
      }
    }
    this.update({
      fps: (this.statsFrames * 1000) / span,
      renderMs: this.statsCpuMs / this.statsFrames,
      gpuMs: this.manager?.gpuTimer.lastMs ?? null,
      drawCalls: info?.calls ?? null,
      triangles: info?.triangles ?? null,
    })
    this.statsStart = now
    this.statsFrames = 0
    this.statsCpuMs = 0
  }

  /**
   * ResizeObserver does not fire when only the device pixel ratio changes
   * (e.g. the window is dragged to a monitor with a different scale), so
   * watch it explicitly. A `resolution` media query only matches one value, so
   * it is re-armed after every change.
   */
  private watchDevicePixelRatio(): void {
    this.stopWatchingDpr?.()
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    const onChange = (): void => {
      this.handleResize()
      this.watchDevicePixelRatio()
    }
    query.addEventListener('change', onChange, { once: true })
    this.stopWatchingDpr = () => query.removeEventListener('change', onChange)
  }

  private handleResize(): void {
    const { manager, cameraManager } = this
    if (!manager || !cameraManager) return

    const cssWidth = this.container.clientWidth
    const cssHeight = this.container.clientHeight
    if (cssWidth === 0 || cssHeight === 0) return

    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1)
    const key = `${cssWidth}x${cssHeight}@${dpr}`
    if (key === this.sizeKey) return
    this.sizeKey = key

    manager.setSize(cssWidth, cssHeight, dpr)
    cameraManager.setViewport(cssWidth, cssHeight)
    this.update({ drawWidth: Math.round(cssWidth * dpr), drawHeight: Math.round(cssHeight * dpr), pixelRatio: dpr })
  }

  // --- Teardown / status -------------------------------------------------

  private releaseResources(): void {
    cancelAnimationFrame(this.rafId)
    this.rafId = 0

    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.stopWatchingDpr?.()
    this.stopWatchingDpr = null

    this.extension?.dispose()
    this.extension = null

    this.sceneManager?.dispose()
    this.sceneManager = null
    this.cameraManager = null
    this.modes = null

    this.manager?.dispose()
    this.manager = null
  }

  private fail(message: string): void {
    this.update({ init: 'failed', mode: 'unavailable', error: message })
  }

  private update(patch: Partial<RendererStatus>): void {
    if (this.disposed) return
    this.status = { ...this.status, ...patch }
    this.onStatus(this.status)
  }
}
