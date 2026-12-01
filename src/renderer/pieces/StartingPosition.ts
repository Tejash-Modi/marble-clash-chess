import { squareName } from '../board/BoardCoordinates'
import type { SquareName } from '../board/BoardCoordinates'
import type { PieceType, Side } from './PieceTypes'

export interface PlacedPiece {
  readonly square: SquareName
  readonly type: PieceType
  readonly side: Side
}

/** Back-rank order from the a-file to the h-file. */
export const BACK_RANK: readonly PieceType[] = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook']

/**
 * The standard chess starting position (rank 1/2 = White near the camera,
 * rank 7/8 = Black far away). Queens start on d1 and d8, so each queen stands
 * on her own colour (white queen on the light d1, black queen on the dark d8).
 * Ordered a1..h1, a2..h2, then rank 7 and rank 8.
 */
export const STARTING_POSITION: readonly PlacedPiece[] = [
  ...BACK_RANK.map((type, file): PlacedPiece => ({ square: squareName(file, 0), type, side: 'white' })),
  ...BACK_RANK.map((_, file): PlacedPiece => ({ square: squareName(file, 1), type: 'pawn', side: 'white' })),
  ...BACK_RANK.map((_, file): PlacedPiece => ({ square: squareName(file, 6), type: 'pawn', side: 'black' })),
  ...BACK_RANK.map((type, file): PlacedPiece => ({ square: squareName(file, 7), type, side: 'black' })),
]
