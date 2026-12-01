import type { Color, GameResult, MoveRecord, PieceSymbol } from './ChessTypes'

export const PIECE_NAME: Readonly<Record<PieceSymbol, string>> = {
  k: 'King',
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
}

export const COLOR_NAME: Readonly<Record<Color, string>> = { w: 'White', b: 'Black' }

/** One row of a scoresheet: move number with White's and Black's SAN. */
export interface MovePair {
  readonly number: number
  readonly white?: string
  readonly black?: string
}

/**
 * Groups a move history into scoresheet rows. Works for histories that start
 * with Black to move (loaded FENs) because it keys off each move's colour.
 */
export function toMovePairs(history: readonly MoveRecord[], firstMoveNumber = 1): MovePair[] {
  const rows: { number: number; white?: string; black?: string }[] = []
  let number = firstMoveNumber
  for (const move of history) {
    let row = rows[rows.length - 1]
    if (move.color === 'w') {
      row = { number: number++ }
      rows.push(row)
      row.white = move.san
    } else {
      if (!row || row.black !== undefined) {
        row = { number: number++ }
        rows.push(row)
      }
      row.black = move.san
    }
  }
  return rows
}

/** The full-move number a history started at, read from its first FEN. */
export function startingMoveNumber(history: readonly MoveRecord[]): number {
  const first = history[0]
  if (!first) return 1
  const n = Number(first.before.split(' ')[5])
  return Number.isFinite(n) && n > 0 ? n : 1
}

const DRAW_TEXT: Record<string, string> = {
  'insufficient-material': 'insufficient material',
  'threefold-repetition': 'threefold repetition',
  'fifty-move-rule': 'fifty-move rule',
  stalemate: 'stalemate',
}

export function describeResult(result: GameResult): string {
  if (!result.over) return ''
  if (result.outcome === 'checkmate') return `Checkmate. ${COLOR_NAME[result.winner]} wins.`
  if (result.outcome === 'stalemate') return 'Stalemate. The game is a draw.'
  return `Draw by ${DRAW_TEXT[result.reason] ?? result.reason}.`
}

const DRAW_EXPLANATION: Record<string, string> = {
  'insufficient-material': 'Neither side has enough pieces left to ever give checkmate.',
  'threefold-repetition': 'The same position has occurred three times.',
  'fifty-move-rule': 'Fifty moves have passed without a capture or a pawn move.',
  stalemate: 'The player to move has no legal move but is not in check.',
}

/** One plain-language sentence explaining why the game ended (empty while it is in progress). */
export function explainResult(result: GameResult): string {
  if (!result.over) return ''
  if (result.outcome === 'checkmate') {
    const loser = result.winner === 'w' ? 'Black' : 'White'
    return `The ${loser} king is attacked and cannot escape.`
  }
  if (result.outcome === 'stalemate') return DRAW_EXPLANATION['stalemate'] ?? ''
  return DRAW_EXPLANATION[result.reason] ?? ''
}

/** "e4", "Nxf3" ... plus a human description, e.g. "White Knight takes Pawn on f3". */
export function describeMove(move: MoveRecord): string {
  const who = `${COLOR_NAME[move.color]} ${PIECE_NAME[move.piece]}`
  if (move.flags.includes('k')) return `${COLOR_NAME[move.color]} castles kingside`
  if (move.flags.includes('q')) return `${COLOR_NAME[move.color]} castles queenside`
  const verb = move.captured ? `takes ${PIECE_NAME[move.captured]} on ${move.to}` : `to ${move.to}`
  const promo = move.promotion ? ` and becomes a ${PIECE_NAME[move.promotion]}` : ''
  return `${who} ${verb}${promo}`
}
