import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { Camera, Object3D } from 'three'
import { worldToSquare } from '../board/BoardCoordinates'
import type { SquareName } from '../board/BoardCoordinates'
import type { Piece } from '../pieces/Piece'

/**
 * Turns a pointer position into a board square by raycasting into the 3D
 * scene. Only characters and the board's own squares are tested (highlights
 * are never hit), nearest hit wins:
 *   - a character  -> the square that character stands on (so a tall piece
 *     that visually covers other squares is picked as itself)
 *   - a board square mesh -> that square
 *   - anything else (frame, plinth) -> intersect the ground plane and map the
 *     point with worldToSquare, which gives null off the board
 */
export interface PickResult {
  readonly square: SquareName
  /** piece: a character was hit. square: a board square mesh. ground: only the ground plane under the ray. */
  readonly kind: 'piece' | 'square' | 'ground'
}

export class BoardPicker {
  private readonly raycaster = new Raycaster()
  private readonly ndc = new Vector2()
  private readonly ground = new Plane(new Vector3(0, 1, 0), 0)
  private readonly point = new Vector3()
  private readonly origin = new Vector3()
  private readonly direction = new Vector3()
  private readonly camera: Camera
  private readonly targets: readonly Object3D[]

  constructor(camera: Camera, targets: readonly Object3D[]) {
    this.camera = camera
    this.targets = targets
  }

  /**
   * Refreshes the world matrices of everything that can be picked. three.js only
   * does this while rendering, so a pick made in the instant after the scene
   * changed (a restart recreated the models) would otherwise test stale bounds.
   * Call before a one-off pick (a click); not needed every frame.
   */
  refresh(): void {
    for (const target of this.targets) target.updateMatrixWorld()
  }

  /** `ndcX`/`ndcY` are in [-1, 1], y up. */
  pick(ndcX: number, ndcY: number): SquareName | null {
    return this.pickDetailed(ndcX, ndcY)?.square ?? null
  }

  /**
   * True when nothing in the scene (characters or the board) stands between
   * the camera and `point`. Used to decide whether a ground marker is hidden
   * behind a tall character. `tolerance` allows for the surface the point lies on.
   * `from` tests visibility from another viewpoint (e.g. a candidate battle camera).
   */
  isVisible(point: Vector3, tolerance = 0.14, from?: Vector3): boolean {
    const origin = from ? this.origin.copy(from) : this.camera.getWorldPosition(this.origin)
    this.direction.copy(point).sub(origin)
    const distance = this.direction.length()
    this.raycaster.set(origin, this.direction.normalize())
    this.raycaster.far = distance
    const hit = this.raycaster.intersectObjects(this.targets as Object3D[], true)[0]
    this.raycaster.far = Infinity
    return !hit || hit.distance >= distance - tolerance
  }

  /** Like `pick`, but also says what was hit: a character, a board square, or just the ground plane. */
  pickDetailed(ndcX: number, ndcY: number): PickResult | null {
    this.ndc.set(ndcX, ndcY)
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hit = this.raycaster.intersectObjects(this.targets as Object3D[], true)[0]
    if (hit) {
      for (let o: Object3D | null = hit.object; o; o = o.parent) {
        const piece = o as Piece
        if (piece.pieceId && piece.square) return { square: piece.square, kind: 'piece' }
        const square = o.userData['square'] as SquareName | undefined
        if (square) return { square, kind: 'square' }
      }
    }
    const p = this.raycaster.ray.intersectPlane(this.ground, this.point)
    const square = p ? worldToSquare(p.x, p.z) : null
    return square ? { square, kind: 'ground' } : null
  }
}
