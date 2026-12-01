import type { Chess, Move } from 'chess.js'
import type { BoardPiece, ChessState, DrawReason, GameResult, MoveRecord } from './ChessTypes'

export function toMoveRecord(m: Move): MoveRecord {
  return {
    color: m.color,
    from: m.from,
    to: m.to,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion,
    flags: m.flags,
    san: m.san,
    lan: m.lan,
    before: m.before,
    after: m.after,
  }
}

/** Reads the game result from chess.js. Never decides anything itself. */
export function readResult(chess: Chess): GameResult {
  if (chess.isCheckmate()) return { over: true, outcome: 'checkmate', winner: chess.turn() === 'w' ? 'b' : 'w' }
  if (chess.isStalemate()) return { over: true, outcome: 'stalemate', reason: 'stalemate' }
  if (chess.isDraw()) {
    const reason: DrawReason = chess.isInsufficientMaterial()
      ? 'insufficient-material'
      : chess.isThreefoldRepetition()
        ? 'threefold-repetition'
        : 'fifty-move-rule'
    return { over: true, outcome: 'draw', reason }
  }
  return { over: false }
}

/** Builds an immutable snapshot of the whole game from chess.js. */
/**
 * `history` is passed in because chess.js re-plays the entire game to produce
 * a verbose history, which is too slow to do on every change.
 */
export function buildState(chess: Chess, revision: number, history: readonly MoveRecord[]): ChessState {
  const pieces: BoardPiece[] = []
  for (const row of chess.board()) {
    for (const cell of row) if (cell) pieces.push({ square: cell.square, type: cell.type, color: cell.color })
  }
  return {
    fen: chess.fen(),
    turn: chess.turn(),
    inCheck: chess.isCheck(),
    result: readResult(chess),
    history,
    pieces,
    canUndo: history.length > 0,
    revision,
  }
}
