import { lazy, Suspense } from 'react'
import { Landing } from '../site/Landing'
import { Lobby } from '../site/Lobby'
import { useRoute } from '../site/router'

// The 3D game (Three.js, the renderer, Stockfish glue) is a separate chunk: the landing page and lobby never load it.
const GameScreen = lazy(() => import('../site/GameScreen'))

function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="loading__ring" aria-hidden="true" />
      Summoning the board
    </div>
  )
}

export default function App() {
  const route = useRoute()
  if (route === 'play') {
    return (
      <Suspense fallback={<Loading />}>
        <GameScreen />
      </Suspense>
    )
  }
  return route === 'lobby' ? <Lobby /> : <Landing />
}
