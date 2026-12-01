import { useEffect, useRef, useState } from 'react'
import { AppShell } from '../components/layout/AppShell'
import { ConfirmDialog } from '../components/layout/ConfirmDialog'
import { GamePanel } from '../components/layout/GamePanel'
import { Header } from '../components/layout/Header'
import { RenderControlsPanel } from '../components/layout/RenderControlsPanel'
import { RendererStatusPanel } from '../components/layout/RendererStatusPanel'
import { Viewport } from '../components/layout/Viewport'
import { createStockfishPlayer } from '../engine/ai/AIPlayer'
import { GameSession } from '../game/GameSession'
import { applySetup, DEFAULT_SETUP, setupStore } from '../game/GameSetup'
import type { VisualModeId } from '../game/modes/ModeConfig'
import { useSceneRenderer } from '../hooks/useSceneRenderer'
import { navigate } from './router'

/**
 * The play screen: the 3D viewport, the game panel and the view controls. It
 * owns one GameSession for as long as it is mounted and disposes it when the
 * player leaves, which cancels any AI search and fast-forwards animations; the
 * renderer is torn down by its hook. Nothing here is loaded until the player
 * actually starts a game (the route is code-split).
 */
export default function GameScreen() {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [session] = useState(() => new GameSession(undefined, undefined, createStockfishPlayer))
  const initial = setupStore.peek()
  const [visual, setVisual] = useState<VisualModeId>(() => (initial ?? setupStore.load() ?? DEFAULT_SETUP).visual)
  const { status, settings, updateSettings } = useSceneRenderer(viewportRef, session, visual)
  const [confirming, setConfirming] = useState(false)

  // Apply the lobby's setup once (guarded so React StrictMode's second mount does not restart the game).
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current) return
    applied.current = true
    if (initial) applySetup(session, initial)
  }, [session, initial])

  // Dispose the session on leaving. Deferred a tick so StrictMode's simulated unmount/remount does not dispose a live game.
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      setTimeout(() => {
        if (!mounted.current) {
          session.dispose()
          setupStore.clear()
        }
      }, 0)
    }
  }, [session])

  const leave = (): void => {
    setupStore.clear()
    navigate('lobby')
  }
  const askLeave = (): void => {
    const s = session.getSnapshot().chess
    if (s.history.length > 0 && !s.result.over) setConfirming(true)
    else leave()
  }

  return (
    <>
      <AppShell
        header={<Header onLeave={askLeave} />}
        viewport={<Viewport ref={viewportRef} status={status} />}
        sidebar={
          <>
            <GamePanel session={session} />
            <RendererStatusPanel status={status} />
            <RenderControlsPanel settings={settings} onChange={updateSettings} visual={visual} onVisualChange={setVisual} session={session} />
          </>
        }
      />
      <ConfirmDialog open={confirming} title="Leave this game?" message="The game in progress will be lost." confirmLabel="Leave game" onConfirm={leave} onCancel={() => setConfirming(false)} />
    </>
  )
}
