import { useSyncExternalStore } from 'react'

/** The three screens. The URL hash selects one, so no router library or server config is needed. */
export type Route = 'home' | 'lobby' | 'play'

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').split('?')[0]
  if (path === 'lobby') return 'lobby'
  if (path === 'play') return 'play'
  return 'home'
}

const HASH: Record<Route, string> = { home: '#/', lobby: '#/lobby', play: '#/play' }

export function navigate(route: Route): void {
  if (parseHash(window.location.hash) === route && (route !== 'home' || window.location.hash === '' || window.location.hash === '#/')) {
    window.scrollTo({ top: 0 })
    return
  }
  window.location.hash = HASH[route]
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

/** The current route; re-renders only when it changes. */
export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => parseHash(window.location.hash), () => 'home')
}

/** Public URL of a file in `public/` (respects the Vite base path). */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`
}
