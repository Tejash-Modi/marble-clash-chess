import type { Color, PieceSymbol, Square } from 'chess.js'

/**
 * Shared engine types. Colour, piece and square primitives come straight from
 * chess.js, so there is exactly one vocabulary for chess concepts.
 */
export type { Color, PieceSymbol, Square }

export type PromotionPiece = 'q' | 'r' | 'b' | 'n'
export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n']

/** A move as the UI proposes it. Legality is decided only by chess.js. */
export interface MoveRequest {
  readonly from: Square
  readonly to: Square
  readonly promotion?: PromotionPiece
}

/** A move chess.js has accepted, copied out of its verbose move object. */
export interface MoveRecord {
  readonly color: Color
  readonly from: Square
  readonly to: Square
  readonly piece: PieceSymbol
  readonly captured?: PieceSymbol
  readonly promotion?: PieceSymbol
  /** chess.js flag letters: n normal, b double push, e en passant, c capture, p promotion, k/q castling. */
  readonly flags: string
  readonly san: string
  readonly lan: string
  readonly before: string
  readonly after: string
}

/** A legal move offered to the UI (verbose chess.js move). */
export type LegalMove = MoveRecord

export interface BoardPiece {
  readonly square: Square
  readonly type: PieceSymbol
  readonly color: Color
}

export type GameOutcome = 'checkmate' | 'stalemate' | 'draw'
export type DrawReason = 'insufficient-material' | 'threefold-repetition' | 'fifty-move-rule' | 'stalemate'

export type GameResult =
  | { readonly over: false }
  | { readonly over: true; readonly outcome: 'checkmate'; readonly winner: Color }
  | { readonly over: true; readonly outcome: 'stalemate' | 'draw'; readonly reason: DrawReason }

/** An immutable picture of the game, rebuilt from chess.js after every change. */
export interface ChessState {
  readonly fen: string
  readonly turn: Color
  readonly inCheck: boolean
  readonly result: GameResult
  readonly history: readonly MoveRecord[]
  readonly pieces: readonly BoardPiece[]
  readonly canUndo: boolean
  /** Increments on every change; lets consumers cheaply detect a new state. */
  readonly revision: number
}

export type ChessEvent =
  | { readonly type: 'move'; readonly move: MoveRecord }
  | { readonly type: 'undo'; readonly move: MoveRecord }
  | { readonly type: 'reset' }
  | { readonly type: 'load' }

export type MoveResult =
  | { readonly ok: true; readonly move: MoveRecord }
  | { readonly ok: false; readonly reason: string }

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w'
}
