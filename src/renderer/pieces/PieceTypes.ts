import { Vector3 } from 'three'

export type PieceType = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn'
export type Side = 'white' | 'black'

export const PIECE_TYPES: readonly PieceType[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']
export const SIDES: readonly Side[] = ['white', 'black']

/** Standard algebraic / chess.js piece letters. */
export const PIECE_SYMBOL: Readonly<Record<PieceType, 'k' | 'q' | 'r' | 'b' | 'n' | 'p'>> = {
  king: 'k',
  queen: 'q',
  rook: 'r',
  bishop: 'b',
  knight: 'n',
  pawn: 'p',
}

/**
 * Model-space conventions shared by every character:
 *   origin  = centre of the feet (or of the mount's hooves) on the ground plane
 *   +Y      = up
 *   forward = -Z  (the direction the character faces)
 *   right   = +X  (the character's right hand)
 * White pieces are placed unrotated, so they face -Z, towards Black.
 * Black pieces are rotated by PI, so they face +Z, towards White.
 */
export const MODEL_FORWARD: Readonly<Vector3> = new Vector3(0, 0, -1)

/**
 * Every vertex of every character must lie within this horizontal radius of
 * its origin. A radius (not a box) is used so the piece fits its square at any
 * yaw. A square's inscribed circle has radius 0.5.
 */
export const MAX_FOOTPRINT_RADIUS = 0.49

export interface PieceMeta {
  readonly pieceType: PieceType
  readonly side: Side
}
