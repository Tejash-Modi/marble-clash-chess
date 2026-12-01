import type { EngineTransport } from './AIEngineTypes'

/**
 * The Stockfish.js 19 "lite, single-threaded" build (about 1.7 MB WASM). It is
 * a self-contained Web Worker script that finds its `.wasm` beside itself, needs
 * no cross-origin isolation and works on any static host. The two files live in
 * `public/stockfish/`, so Vite copies them to the build output unchanged and
 * nothing is downloaded from a third party at runtime.
 */
export const STOCKFISH_SCRIPT = 'stockfish/stockfish-19-lite-single.js'

export function stockfishUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
  return `${base}${STOCKFISH_SCRIPT}`
}

/** Wraps a Web Worker running the Stockfish script as an EngineTransport. */
export function createWorkerTransport(url: string = stockfishUrl()): EngineTransport {
  const worker = new Worker(url)
  let lineHandler: ((line: string) => void) | null = null
  let errorHandler: ((message: string) => void) | null = null
  let stopped = false
  worker.onmessage = (event: MessageEvent): void => {
    if (typeof event.data === 'string') lineHandler?.(event.data)
  }
  worker.onerror = (event: ErrorEvent): void => {
    event.preventDefault()
    if (!stopped) errorHandler?.(event.message || 'The engine worker failed to load')
  }
  return {
    send: (command) => {
      if (!stopped) worker.postMessage(command)
    },
    onLine: (handler) => {
      lineHandler = handler
    },
    onError: (handler) => {
      errorHandler = handler
    },
    terminate: () => {
      if (stopped) return
      stopped = true
      lineHandler = null
      errorHandler = null
      worker.terminate()
    },
  }
}
