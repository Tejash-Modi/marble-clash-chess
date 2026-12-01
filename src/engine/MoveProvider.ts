import type { Color, MoveRequest } from './chess/ChessTypes'

/**
 * Player vs Computer. A provider is asked for a move when it is its colour's
 * turn. Stockfish (src/engine/ai) is one. The provider only PROPOSES a move;
 * chess.js still decides whether it is legal, exactly as for a human click.
 */
export interface MoveProvider {
  /** Resolve with the move to play for the side to move in `fen`. */
  requestMove(fen: string, color: Color): Promise<MoveRequest>
}

export type GameMode = 'local' | 'vs-computer'

/** The modes the product offers. */
export const GAME_MODES: ReadonlyArray<{ readonly mode: GameMode; readonly label: string; readonly available: boolean }> = [
  { mode: 'local', label: 'Two players', available: true },
  { mode: 'vs-computer', label: 'Play the computer', available: true },
]
