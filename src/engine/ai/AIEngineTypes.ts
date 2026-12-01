import type { Color, MoveRequest } from '../chess/ChessTypes'

/**
 * A line-oriented channel to a UCI engine. The real one wraps a Web Worker;
 * tests supply a scripted fake. The engine layer never touches `Worker`
 * directly, so it is fully testable without a browser.
 */
export interface EngineTransport {
  /** Sends one UCI command line. */
  send(command: string): void
  /** Receives every output line (set once, before commands are sent). */
  onLine(handler: (line: string) => void): void
  /** Receives a fatal channel error (the worker crashed or failed to load). */
  onError(handler: (message: string) => void): void
  /** Stops the engine and frees the worker. Safe to call repeatedly. */
  terminate(): void
}

export type TransportFactory = () => EngineTransport

/** What one search needs. Strength comes from AISettings; this layer only forwards it. */
export interface SearchRequest {
  readonly fen: string
  /** UCI "Skill Level", 0 to 20. */
  readonly skillLevel: number
  /** Upper bound on search depth (plies). */
  readonly depth: number
  /** Upper bound on thinking time (ms). */
  readonly moveTimeMs: number
  /** Send `ucinewgame` first (a fresh game clears the engine's hash and history). */
  readonly newGame?: boolean
}

export type EngineErrorKind = 'init' | 'timeout' | 'crash' | 'protocol' | 'cancelled' | 'disposed'

export class EngineError extends Error {
  readonly kind: EngineErrorKind
  constructor(kind: EngineErrorKind, message: string) {
    super(message)
    this.name = 'EngineError'
    this.kind = kind
  }
}

/** A UCI engine, as the AI player sees it. */
export interface ChessAI {
  readonly ready: boolean
  /** Spawns and handshakes (uci / isready). Idempotent; after a failure it starts a fresh engine. */
  start(): Promise<void>
  /** Resolves with the engine's raw best move in UCI notation (e.g. "e2e4", "e7e8q"). */
  search(request: SearchRequest): Promise<string>
  /** Aborts the running search (rejects it with a 'cancelled' EngineError). Safe with none running. */
  cancel(): void
  /** Terminates the engine for good. */
  dispose(): void
}

/** The computer opponent as the game session sees it. */
export interface ComputerPlayer {
  readonly ready: boolean
  warmUp(): Promise<void>
  requestMove(fen: string, color: Color): Promise<MoveRequest>
  /** Aborts a search in progress. */
  cancel(): void
  /** The next search starts a fresh engine game. */
  newGame(): void
  setDifficulty(level: string): void
  dispose(): void
}
