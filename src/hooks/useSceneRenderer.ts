import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { SceneRenderer, INITIAL_STATUS } from '../renderer/core/SceneRenderer'
import type { GameSession } from '../game/GameSession'
import { GameView } from '../game/GameView'
import type { VisualModeId } from '../game/modes/ModeConfig'
import { DEFAULT_RENDER_SETTINGS } from '../renderer/core/settings'
import type { RenderSettings, RendererStatus } from '../types/renderer'

export interface UseSceneRenderer {
  status: RendererStatus
  settings: RenderSettings
  updateSettings: (patch: Partial<RenderSettings>) => void
}

/**
 * Binds a SceneRenderer to a container element for the lifetime of the
 * component, and exposes its status and settings. The animation frame, GL
 * resources and observers are all released on unmount. `visualMode` selects the
 * presentation (Classic / Premium); changing it switches live without
 * recreating the renderer or touching the game.
 */
export function useSceneRenderer(containerRef: RefObject<HTMLElement | null>, session?: GameSession, visualMode: VisualModeId = 'classic'): UseSceneRenderer {
  const [status, setStatus] = useState<RendererStatus>(INITIAL_STATUS)
  const [settings, setSettings] = useState<RenderSettings>(DEFAULT_RENDER_SETTINGS)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const settingsRef = useRef(settings)
  const visualRef = useRef(visualMode)

  // Declared before the creation effect so it runs first on mount.
  useEffect(() => {
    settingsRef.current = settings
    rendererRef.current?.applySettings(settings)
  }, [settings])

  useEffect(() => {
    visualRef.current = visualMode
    rendererRef.current?.setVisualMode(visualMode)
  }, [visualMode])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const renderer = new SceneRenderer(
      container,
      setStatus,
      settingsRef.current,
      session ? (ctx) => new GameView(ctx, session) : undefined,
      visualRef.current,
    )
    rendererRef.current = renderer
    renderer.init()
    return () => {
      renderer.dispose()
      rendererRef.current = null
    }
  }, [containerRef, session])

  const updateSettings = useCallback((patch: Partial<RenderSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }))
  }, [])

  return { status, settings, updateSettings }
}
