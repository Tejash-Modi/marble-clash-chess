import type { Group } from 'three'
import type { ModelContext } from './PartBuilders'
import { buildBishop } from './models/BishopModel'
import { buildKing } from './models/KingModel'
import { buildKnight } from './models/KnightModel'
import { buildPawn } from './models/PawnModel'
import { buildQueen } from './models/QueenModel'
import { buildRook } from './models/RookModel'
import type { PieceType } from './PieceTypes'

export interface PieceDefinition {
  readonly type: PieceType
  readonly label: string
  /** Builds the character's model-space hierarchy. Pure: depends only on the context. */
  readonly build: (ctx: ModelContext) => Group
  /**
   * Extra turn (radians) applied on the board so the piece shows a better
   * profile to the camera. Only the mounted knight uses it; the sign is
   * chosen per square so both knights turn towards the centre.
   */
  readonly displayYaw: number
}

/** The single table mapping a piece type to its model. Add a type here to add a character. */
export const PIECE_DEFINITIONS: Readonly<Record<PieceType, PieceDefinition>> = {
  king: { type: 'king', label: 'King', build: buildKing, displayYaw: 0 },
  queen: { type: 'queen', label: 'Queen', build: buildQueen, displayYaw: 0 },
  rook: { type: 'rook', label: 'Rook', build: buildRook, displayYaw: 0 },
  bishop: { type: 'bishop', label: 'Bishop', build: buildBishop, displayYaw: 0 },
  knight: { type: 'knight', label: 'Knight', build: buildKnight, displayYaw: (50 * Math.PI) / 180 },
  pawn: { type: 'pawn', label: 'Pawn', build: buildPawn, displayYaw: 0 },
}
