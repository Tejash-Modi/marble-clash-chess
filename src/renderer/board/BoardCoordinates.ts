/**
 * Board coordinate convention (single source of truth).
 *
 *   World axes (Three.js, right-handed, Y up):
 *     +X  = towards the h-file   (White's right hand)
 *     -X  = towards the a-file
 *     +Z  = towards the camera   = White's side = rank 1
 *     -Z  = away from the camera = Black's side = rank 8
 *     +Y  = up. The playing surface is the plane y = SURFACE_Y (0).
 *
 *   The board is centred on the origin. One square is SQUARE_SIZE (1) unit,
 *   so the 8x8 playing area spans x, z in [-4, +4].
 *
 *   Squares:
 *     file a..h  -> index 0..7 -> x centre = (index - 3.5) * SQUARE_SIZE
 *     rank 1..8  -> index 0..7 -> z centre = (3.5 - index) * SQUARE_SIZE
 *     a1 = (-3.5, 0, +3.5)  near-left, dark   (as seen by White)
 *     h1 = (+3.5, 0, +3.5)  near-right, light
 *     a8 = (-3.5, 0, -3.5)  far-left, light
 *     h8 = (+3.5, 0, -3.5)  far-right, dark
 *
 *   A square is dark when (fileIndex + rankIndex) is even, which gives the
 *   standard "light square on each player's right-hand corner" layout.
 *
 *   Square ownership is half-open so every world point maps to exactly one
 *   square: a square owns its low-X edge and its near (high-Z) edge. The
 *   board's own edges follow the same rule, so x = -4 and z = +4 are on the
 *   board, while x = +4 and z = -4 are outside it.
 *
 * Everything here is pure maths: no rendering state, safe to use from the
 * chess integration layer.
 */
import { Vector3 } from 'three'

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
export const RANKS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export type FileLetter = (typeof FILES)[number]
export type RankNumber = (typeof RANKS)[number]
export type SquareName = `${FileLetter}${RankNumber}`

/** Zero-based file/rank: file 0 = a, rank 0 = rank 1. */
export interface SquareIndex {
  readonly file: number
  readonly rank: number
}

export const BOARD_SQUARES = 8
/** Edge length of one square in world units. */
export const SQUARE_SIZE = 1
/** World Y of the playing surface. */
export const SURFACE_Y = 0
/** Half the width of the playing area. */
export const BOARD_HALF = (BOARD_SQUARES * SQUARE_SIZE) / 2

export interface BoardBounds {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
  readonly y: number
}

/** Extent of the 8x8 playing area (not the frame). */
export const BOARD_BOUNDS: BoardBounds = {
  minX: -BOARD_HALF,
  maxX: BOARD_HALF,
  minZ: -BOARD_HALF,
  maxZ: BOARD_HALF,
  y: SURFACE_Y,
}

export function squareName(file: number, rank: number): SquareName {
  return `${FILES[file] as FileLetter}${(rank + 1) as RankNumber}`
}

/** All 64 squares, a1, b1 ... h1, a2 ... h8. */
export const ALL_SQUARES: readonly SquareName[] = Array.from({ length: 64 }, (_, i) =>
  squareName(i % 8, Math.floor(i / 8)),
)

const SQUARE_PATTERN = /^[a-h][1-8]$/

/** Parses "e4" (case-insensitive). Returns `null` for anything else. */
export function parseSquare(name: string): SquareIndex | null {
  const lower = name.toLowerCase()
  if (!SQUARE_PATTERN.test(lower)) return null
  return { file: lower.charCodeAt(0) - 97, rank: lower.charCodeAt(1) - 49 }
}

function toIndex(square: SquareName | SquareIndex): SquareIndex {
  if (typeof square !== 'string') return square
  const index = parseSquare(square)
  if (!index) throw new Error(`Invalid square: ${square}`)
  return index
}

/** True for dark squares. a1 is dark, h1 is light. */
export function isDarkSquare(square: SquareName | SquareIndex): boolean {
  const { file, rank } = toIndex(square)
  return (file + rank) % 2 === 0
}

/** World-space centre of a square, on the playing surface (y = SURFACE_Y + `height`). */
export function squareToWorld(
  square: SquareName | SquareIndex,
  height = 0,
  target: Vector3 = new Vector3(),
): Vector3 {
  const { file, rank } = toIndex(square)
  return target.set(
    (file - (BOARD_SQUARES - 1) / 2) * SQUARE_SIZE,
    SURFACE_Y + height,
    ((BOARD_SQUARES - 1) / 2 - rank) * SQUARE_SIZE,
  )
}

/** True when the world XZ position lies on the 8x8 playing area. */
export function isOnBoard(x: number, z: number): boolean {
  return x >= BOARD_BOUNDS.minX && x < BOARD_BOUNDS.maxX && z > BOARD_BOUNDS.minZ && z <= BOARD_BOUNDS.maxZ
}

/** Maps a world XZ position to zero-based file/rank, or `null` off the board. */
export function worldToSquareIndex(x: number, z: number): SquareIndex | null {
  if (!isOnBoard(x, z)) return null
  const file = Math.floor(x / SQUARE_SIZE + BOARD_SQUARES / 2)
  const rank = Math.floor(BOARD_SQUARES / 2 - z / SQUARE_SIZE)
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null
  return { file, rank }
}

/** Maps a world XZ position to a square name, or `null` off the board. */
export function worldToSquare(x: number, z: number): SquareName | null {
  const index = worldToSquareIndex(x, z)
  return index ? squareName(index.file, index.rank) : null
}
