import { Box3, Group, Mesh, Vector3 } from 'three'
import type { Object3D } from 'three'
import type { SquareName } from '../board/BoardCoordinates'
import { MODEL_FORWARD } from './PieceTypes'
import type { PieceMeta, PieceType, Side } from './PieceTypes'

export interface PieceStats {
  /** Triangles in this piece (sum over all its meshes). */
  readonly triangles: number
  readonly meshes: number
  /** Axis-aligned bounds in model space (piece at the origin, unrotated). */
  readonly bounds: Box3
  /** Largest horizontal distance of any vertex from the origin axis. */
  readonly footprintRadius: number
  readonly height: number
}

/**
 * One character on the board.
 *
 *   Piece (placement: position/yaw set by the board)
 *     `- model group ('king', 'pawn', ...)
 *          `- named parts: head, torso, armL, armR, legL, legR, weapon,
 *             shield, cape, horse > horseBody/horseNeck/horseHead/horseTail/
 *             legFL.. and so on, where the design has them
 *
 * Every named Object3D is registered in `parts` and may be animated
 * independently; no meshes are merged. Names are unique within a piece.
 */
export class Piece extends Group {
  readonly pieceType: PieceType
  readonly side: Side
  /** The model-space hierarchy (a child of this Piece). Replaced only by `replaceModel` (a visual-mode change). */
  model: Group
  parts: ReadonlyMap<string, Object3D>
  stats: PieceStats
  /** Square this piece is currently placed on, if any. Maintained by PieceSet. */
  square: SquareName | null = null
  /**
   * Stable identity for the whole game (e.g. "white-pawn-e2"). Survives moves
   * and promotion; distinguishes pawns and rooks that look alike to chess.js.
   */
  pieceId = ''

  constructor(pieceType: PieceType, side: Side, model: Group) {
    super()
    this.pieceType = pieceType
    this.side = side
    this.model = model
    this.name = `${side}-${pieceType}`
    this.add(model)
    this.parts = collectParts(this.name, model)
    this.stats = measure(this)

    const meta: PieceMeta = { pieceType, side }
    Object.assign(this.userData, meta)

  }

  /**
   * Swaps the model for another of the same piece (same type and faction), keeping the piece's identity, square and
   * placement. Used when a visual mode brings its own character design. The old model's shared geometry is untouched.
   */
  replaceModel(model: Group): void {
    this.remove(this.model)
    this.model = model
    this.add(model)
    this.parts = collectParts(this.name, model)
    this.stats = measureAtOrigin(this)
  }

  /** Direction the character faces in world space, accounting for the piece's yaw. */
  get facing(): Vector3 {
    this.updateWorldMatrix(true, false)
    return MODEL_FORWARD.clone().transformDirection(this.matrixWorld)
  }

  getPart(name: string): Object3D {
    const part = this.parts.get(name)
    if (!part) throw new Error(`${this.name} has no part "${name}"`)
    return part
  }

  /** Current world-space bounds (includes placement and any animation). */
  getWorldBounds(target = new Box3()): Box3 {
    this.updateWorldMatrix(true, true)
    return target.setFromObject(this)
  }
}

function collectParts(name: string, model: Group): ReadonlyMap<string, Object3D> {
  const parts = new Map<string, Object3D>()
  model.traverse((o) => {
    if (o === model || !o.name) return
    if (parts.has(o.name)) throw new Error(`${name}: duplicate part name "${o.name}"`)
    parts.set(o.name, o)
  })
  return parts
}

/** Measures a piece that has been placed: temporarily moves it to the origin with identity transform. */
function measureAtOrigin(piece: Piece): PieceStats {
  const position = piece.position.clone()
  const rotation = piece.rotation.clone()
  piece.position.set(0, 0, 0)
  piece.rotation.set(0, 0, 0)
  const stats = measure(piece)
  piece.position.copy(position)
  piece.rotation.copy(rotation)
  piece.updateMatrixWorld(true)
  return stats
}

/** Measures a freshly built piece while it is still at the origin with identity transform. */
function measure(piece: Piece): PieceStats {
  piece.updateMatrixWorld(true)
  const bounds = new Box3()
  const v = new Vector3()
  let triangles = 0
  let meshes = 0
  let radiusSq = 0
  piece.traverse((o) => {
    if (!(o instanceof Mesh)) return
    meshes++
    const g = o.geometry
    const position = g.getAttribute('position')
    triangles += (g.index ? g.index.count : position.count) / 3
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld)
      bounds.expandByPoint(v)
      radiusSq = Math.max(radiusSq, v.x * v.x + v.z * v.z)
    }
  })
  return { triangles, meshes, bounds, footprintRadius: Math.sqrt(radiusSq), height: bounds.max.y - Math.min(0, bounds.min.y) }
}
