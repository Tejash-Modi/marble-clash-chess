import { Chess } from 'chess.js'
import { buildState, toMoveRecord } from './ChessState'
import type { BoardPiece, ChessEvent, ChessState, LegalMove, MoveRecord, MoveRequest, MoveResult, Square } from './ChessTypes'

export type ChessListener = (event: ChessEvent, state: ChessState) => void

/**
 * The only door to chess.js. It owns the single `Chess` instance and exposes
 * rules (legal moves, check, mate, draws), history, undo and restart as plain
 * data. There is no second copy of the position anywhere: every answer is
 * read from chess.js, and `state` is a snapshot rebuilt from it.
 */
export class ChessController {
  private readonly chess: Chess
  private readonly listeners = new Set<ChessListener>()
  private snapshot: ChessState
  private revision = 0
  /** Records of moves chess.js accepted, appended on move and popped on undo. */
  private history: MoveRecord[]

  constructor(fen?: string) {
    this.chess = fen ? new Chess(fen) : new Chess()
    this.history = this.readHistory()
    this.snapshot = this.buildState()
  }

  get state(): ChessState {
    return this.snapshot
  }

  subscribe(listener: ChessListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Legal moves for the side to move, optionally from one square. Straight from chess.js. */
  legalMoves(from?: Square): readonly LegalMove[] {
    const moves = from ? this.chess.moves({ square: from, verbose: true }) : this.chess.moves({ verbose: true })
    return moves.map(toMoveRecord)
  }

  /** What chess.js says stands on `square`. */
  pieceAt(square: Square): BoardPiece | null {
    const p = this.chess.get(square)
    return p ? { square, type: p.type, color: p.color } : null
  }

  /**
   * Asks chess.js to play a move. Illegal requests are rejected by chess.js
   * itself (it throws; we turn that into a result). A promotion move without
   * a promotion piece is rejected too, so the UI must ask first.
   */
  tryMove(request: MoveRequest): MoveResult {
    let played: ReturnType<Chess['move']>
    try {
      played = this.chess.move({ from: request.from, to: request.to, promotion: request.promotion })
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) }
    }
    const move = toMoveRecord(played)
    this.history = [...this.history, move]
    this.publish({ type: 'move', move })
    return { ok: true, move }
  }

  /** Takes back the last move. Returns it, or null when there is nothing to undo. */
  undo(): MoveRecord | null {
    const undone = this.chess.undo()
    if (!undone) return null
    const move = toMoveRecord(undone)
    this.history = this.history.slice(0, -1)
    this.publish({ type: 'undo', move })
    return move
  }

  /** Back to the standard starting position with empty history. */
  restart(): void {
    this.chess.reset()
    this.history = this.readHistory()
    this.publish({ type: 'reset' })
  }

  /** Replaces the game with a FEN. Returns false (and changes nothing) if chess.js rejects it. */
  load(fen: string): boolean {
    try {
      this.chess.load(fen)
    } catch {
      return false
    }
    this.history = this.readHistory()
    this.publish({ type: 'load' })
    return true
  }

  private publish(event: ChessEvent): void {
    this.snapshot = this.buildState()
    for (const listener of [...this.listeners]) listener(event, this.snapshot)
  }

  private readHistory(): MoveRecord[] {
    return this.chess.history({ verbose: true }).map(toMoveRecord)
  }

  private buildState(): ChessState {
    return buildState(this.chess, ++this.revision, this.history)
  }
}
