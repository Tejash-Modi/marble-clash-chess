import { Group } from 'three'
import { parseSquare, squareToWorld } from '../board/BoardCoordinates'
import type { SquareName } from '../board/BoardCoordinates'
import type { Piece } from './Piece'
import { PieceFactory } from './PieceFactory'
import type { CharacterStyle } from './PieceFactory'
import { PIECE_DEFINITIONS } from './PieceRegistry'
import type { PieceType, Side } from './PieceTypes'
import { STARTING_POSITION } from './StartingPosition'

/**
 * The characters on the board. Pure placement: this class creates pieces and
 * stands them on squares using the board coordinate API. It knows nothing
 * about chess rules and has no movement; a later milestone drives it.
 *
 * Facing: White pieces keep the model's forward (-Z), so they face Black.
 * Black pieces are turned by PI and face White. Knights are additionally
 * turned about 50 degrees towards the board centre to show their profile.
 */
export class PieceSet extends Group {
  readonly factory = new PieceFactory()
  private readonly bySquare = new Map<SquareName, Piece>()
  private readonly byId = new Map<string, Piece>()
  /** How many models this set has built. Ordinary moves must not increase it. */
  createdCount = 0

  constructor() {
    super()
    this.name = 'pieces'
    this.setStartingPosition()
  }

  /**
   * Switches the design set (a visual mode brings its own King). Every piece of a redesigned type gets its new model in
   * place: same Piece object, id, square and placement. Call while no animation is running.
   */
  setStyle(style: CharacterStyle): void {
    if (this.factory.style === style) return
    this.factory.style = style
    for (const piece of this.bySquare.values()) {
      if (piece.pieceType !== 'king') continue
      piece.replaceModel(this.factory.buildModel(piece.pieceType, piece.side))
      this.settle(piece)
    }
  }

  /** Replaces everything with the standard 32-piece starting position. */
  setStartingPosition(): void {
    this.clearPieces()
    for (const { square, type, side } of STARTING_POSITION) this.place(type, side, square)
  }

  /** Creates a piece and stands it on `square` (replacing any piece already there). */
  place(type: PieceType, side: Side, square: SquareName, id = `${side}-${type}-${square}`): Piece {
    this.removeAt(square)
    this.removeById(id)
    const piece = this.factory.create(type, side)
    this.createdCount++
    piece.pieceId = id
    piece.userData['pieceId'] = id
    piece.square = square
    this.settle(piece)
    this.bySquare.set(square, piece)
    this.byId.set(id, piece)
    this.add(piece)
    return piece
  }

  getById(id: string): Piece | undefined {
    return this.byId.get(id)
  }

  get ids(): readonly string[] {
    return [...this.byId.keys()]
  }

  /** Records that `piece` now stands on `square` (bookkeeping only; call `settle` to place it). */
  assignSquare(piece: Piece, square: SquareName): void {
    if (piece.square && this.bySquare.get(piece.square) === piece) this.bySquare.delete(piece.square)
    piece.square = square
    this.bySquare.set(square, piece)
  }

  /** Puts a piece exactly on its square's centre, at ground height, with its board facing. */
  settle(piece: Piece): void {
    const square = piece.square
    if (!square) return
    squareToWorld(square, 0, piece.position)
    piece.rotation.y = this.yawFor(piece.pieceType, piece.side, square)
  }

  /**
   * Turns the piece with this id into a different type (promotion), keeping
   * its id, square and faction. The old model is detached; shared geometry
   * and materials are untouched.
   */
  replaceType(id: string, type: PieceType): Piece | undefined {
    const old = this.byId.get(id)
    if (!old || !old.square) return undefined
    if (old.pieceType === type) return old
    const { side, square } = old
    this.remove(old)
    this.bySquare.delete(square)
    this.byId.delete(id)
    return this.place(type, side, square, id)
  }

  removeById(id: string): void {
    const piece = this.byId.get(id)
    if (!piece) return
    this.remove(piece)
    this.byId.delete(id)
    if (piece.square && this.bySquare.get(piece.square) === piece) this.bySquare.delete(piece.square)
  }

  getPieceAt(square: SquareName): Piece | undefined {
    return this.bySquare.get(square)
  }

  get pieces(): readonly Piece[] {
    return [...this.bySquare.values()]
  }

  get count(): number {
    return this.bySquare.size
  }

  /** Detaches and disposes the piece on `square`. Its shared geometry/materials are kept. */
  removeAt(square: SquareName): void {
    const piece = this.bySquare.get(square)
    if (!piece) return
    this.remove(piece)
    this.bySquare.delete(square)
    this.byId.delete(piece.pieceId)
  }

  private clearPieces(): void {
    for (const square of [...this.bySquare.keys()]) this.removeAt(square)
  }

  /** The facing a piece of this kind takes when it stands on `square`. */
  facingYaw(type: PieceType, side: Side, square: SquareName): number {
    return this.yawFor(type, side, square)
  }

  private yawFor(type: PieceType, side: Side, square: SquareName): number {
    const base = side === 'white' ? 0 : Math.PI
    const turn = PIECE_DEFINITIONS[type].displayYaw
    if (turn === 0) return base
    // Choose the turn direction so the piece faces towards the board centre (x = 0).
    const file = parseSquare(square)?.file ?? 4
    const wantX = file < 4 ? 1 : -1
    const facingX = (yaw: number): number => -Math.sin(yaw)
    const yaw = base + turn
    return Math.sign(facingX(yaw)) === wantX ? yaw : base - turn
  }

  dispose(): void {
    this.clearPieces()
    this.factory.dispose()
  }
}
