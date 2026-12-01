import type { BoardPiece, Color, MoveRecord, PieceSymbol, Square } from './ChessTypes'

/**
 * Stable character identity.
 *
 * chess.js knows WHAT stands on a square, not WHICH individual piece it is,
 * and two pawns or two rooks are interchangeable to it. The 3D scene needs to
 * know which model to slide where, so this tracker gives every piece an id for
 * its whole life:
 *
 *   id = "<color>-<type at start>-<start square>",  e.g. "white-pawn-e2"
 *
 * Start squares are unique, so ids are unique and deterministic. A pawn keeps
 * its id when it promotes (its `type` changes, its id does not).
 *
 * It does not decide anything about chess. It only replays the moves chess.js
 * has already accepted, and `matches()` lets the caller prove it still agrees
 * with chess.js after every move (the caller rebuilds if it ever does not).
 * Undo restores the exact earlier identity map from a stack of snapshots.
 */
export interface TrackedPiece {
  readonly id: string
  readonly type: PieceSymbol
  readonly color: Color
  readonly square: Square
}

export interface CapturedInfo {
  readonly id: string
  readonly square: Square
}

/** Everything the 3D scene needs to animate one accepted move. */
export interface MoveEffects {
  readonly moved: { readonly id: string; readonly from: Square; readonly to: Square }
  readonly captured?: CapturedInfo
  /** The rook that also moved when castling. */
  readonly rook?: { readonly id: string; readonly from: Square; readonly to: Square }
  /** The type the mover becomes on promotion. */
  readonly promotedTo?: PieceSymbol
}

const TYPE_NAME: Record<PieceSymbol, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
}

export function makePieceId(color: Color, type: PieceSymbol, startSquare: Square): string {
  return `${color === 'w' ? 'white' : 'black'}-${TYPE_NAME[type]}-${startSquare}`
}

type Frame = ReadonlyMap<string, TrackedPiece>

export class PieceIdentityTracker {
  private pieces = new Map<string, TrackedPiece>()
  private readonly frames: Frame[] = []

  constructor(board: readonly BoardPiece[]) {
    this.reset(board)
  }

  /** Forgets all history and assigns fresh ids from a chess.js board. */
  reset(board: readonly BoardPiece[]): void {
    this.frames.length = 0
    this.pieces = new Map(
      board.map((p) => {
        const id = makePieceId(p.color, p.type, p.square)
        return [id, { id, type: p.type, color: p.color, square: p.square }]
      }),
    )
  }

  get all(): readonly TrackedPiece[] {
    return [...this.pieces.values()]
  }

  get count(): number {
    return this.pieces.size
  }

  get undoDepth(): number {
    return this.frames.length
  }

  idAt(square: Square): string | null {
    for (const p of this.pieces.values()) if (p.square === square) return p.id
    return null
  }

  get(id: string): TrackedPiece | undefined {
    return this.pieces.get(id)
  }

  /** Replays a move chess.js accepted. Returns what moved, was captured, or castled. */
  applyMove(move: MoveRecord): MoveEffects {
    this.frames.push(new Map(this.pieces))

    const moverId = this.idAt(move.from)
    if (!moverId) throw new Error(`Identity tracker: no piece on ${move.from}`)

    let captured: CapturedInfo | undefined
    if (move.captured) {
      // En passant captures the pawn beside the mover, not the piece on the destination.
      const capturedSquare: Square = move.flags.includes('e') ? (`${move.to[0]}${move.from[1]}` as Square) : move.to
      const capturedId = this.idAt(capturedSquare)
      if (!capturedId) throw new Error(`Identity tracker: nothing to capture on ${capturedSquare}`)
      captured = { id: capturedId, square: capturedSquare }
      this.pieces.delete(capturedId)
    }

    const mover = this.pieces.get(moverId) as TrackedPiece
    this.pieces.set(moverId, { ...mover, square: move.to, type: move.promotion ?? mover.type })

    let rook: MoveEffects['rook']
    const kingside = move.flags.includes('k')
    if (kingside || move.flags.includes('q')) {
      const rank = move.from[1]
      const from = `${kingside ? 'h' : 'a'}${rank}` as Square
      const to = `${kingside ? 'f' : 'd'}${rank}` as Square
      const rookId = this.idAt(from)
      if (!rookId) throw new Error(`Identity tracker: no rook on ${from} to castle`)
      const r = this.pieces.get(rookId) as TrackedPiece
      this.pieces.set(rookId, { ...r, square: to })
      rook = { id: rookId, from, to }
    }

    return {
      moved: { id: moverId, from: move.from, to: move.to },
      captured,
      rook,
      promotedTo: move.promotion,
    }
  }

  /** Restores the identity map from before the last applied move. */
  undo(): boolean {
    const frame = this.frames.pop()
    if (!frame) return false
    this.pieces = new Map(frame)
    return true
  }

  /** True when this tracker and a chess.js board agree on every square's colour and type. */
  matches(board: readonly BoardPiece[]): boolean {
    if (board.length !== this.pieces.size) return false
    const bySquare = new Map<Square, TrackedPiece>()
    for (const p of this.pieces.values()) bySquare.set(p.square, p)
    return board.every((b) => {
      const p = bySquare.get(b.square)
      return p !== undefined && p.type === b.type && p.color === b.color
    })
  }
}
