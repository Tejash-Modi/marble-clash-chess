import { Vector3 } from 'three'
import { squareToWorld } from '../board/BoardCoordinates'
import type { SquareName } from '../board/BoardCoordinates'
import type { Color, PieceSymbol } from '../../engine/chess/ChessTypes'
import type { PieceType, Side } from './PieceTypes'

/**
 * Translation between chess.js's vocabulary (colour 'w'/'b', piece 'n', square
 * "e4") and the scene's (side 'white', type 'knight', world position).
 * Square names are identical in both worlds; world positions come exclusively
 * from the BoardCoordinates API.
 */
const TYPE_OF: Record<PieceSymbol, PieceType> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
}

const SYMBOL_OF: Record<PieceType, PieceSymbol> = {
  king: 'k',
  queen: 'q',
  rook: 'r',
  bishop: 'b',
  knight: 'n',
  pawn: 'p',
}

export const pieceTypeOf = (symbol: PieceSymbol): PieceType => TYPE_OF[symbol]
export const symbolOf = (type: PieceType): PieceSymbol => SYMBOL_OF[type]
export const sideOf = (color: Color): Side => (color === 'w' ? 'white' : 'black')
export const colorOf = (side: Side): Color => (side === 'white' ? 'w' : 'b')

/** Ground-level world position of a square's centre (a fresh vector). */
export function squarePosition(square: SquareName): Vector3 {
  return squareToWorld(square, 0, new Vector3())
}

const BASE_DURATION = 0.32
const PER_SQUARE = 0.1
const MAX_DURATION = 0.95

/** Seconds a move takes: longer for longer journeys, with sensible bounds. */
export function moveDuration(from: SquareName, to: SquareName): number {
  const distance = squarePosition(from).distanceTo(squarePosition(to))
  return Math.min(MAX_DURATION, BASE_DURATION + PER_SQUARE * distance)
}

/** Height of the hop mid-move. Knights jump over the crowd; everything else glides. */
export function moveArcHeight(type: PieceType): number {
  return type === 'knight' ? 0.55 : 0.06
}
