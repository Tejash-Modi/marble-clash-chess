import { Vector3 } from 'three'
import type { Object3D } from 'three'
import { lerp } from '../../animation/AnimationEasing'
import type { Piece } from '../pieces/Piece'

/**
 * Offsets for ONE named part of a character, relative to that part's rest
 * pose. Rotations and positions are added to the rest values; scales are
 * multipliers (default 1). Axes follow the model convention: forward is -Z,
 * so a POSITIVE `rx` swings a hanging limb forward.
 */
export interface PartOffset {
  rx?: number
  ry?: number
  rz?: number
  px?: number
  py?: number
  pz?: number
  sx?: number
  sy?: number
  sz?: number
}

/**
 * A whole-body pose, expressed as offsets from rest (so the empty pose `{}`
 * IS the rest pose).
 *   lean   radians, + = forward, about the feet
 *   side   radians, roll about the feet
 *   twist  radians, yaw of the body about its own vertical axis
 *   lift   metres, raises the body (falling bodies are lifted to lie on the floor, not in it)
 *   squash [x, y, z] body scale multipliers
 *   lunge  metres along the battle axis (attacker -> defender direction)
 *   parts  per-part offsets, keyed by the existing part names (head, torso, armR, legFL, ...)
 */
export interface Pose {
  lean?: number
  side?: number
  twist?: number
  lift?: number
  squash?: readonly [number, number, number]
  lunge?: number
  parts?: Readonly<Record<string, PartOffset>>
}

interface Rest {
  readonly obj: Object3D
  readonly px: number
  readonly py: number
  readonly pz: number
  readonly rx: number
  readonly ry: number
  readonly rz: number
  readonly sx: number
  readonly sy: number
  readonly sz: number
}

function capture(obj: Object3D): Rest {
  return {
    obj,
    px: obj.position.x,
    py: obj.position.y,
    pz: obj.position.z,
    rx: obj.rotation.x,
    ry: obj.rotation.y,
    rz: obj.rotation.z,
    sx: obj.scale.x,
    sy: obj.scale.y,
    sz: obj.scale.z,
  }
}

function restore(r: Rest): void {
  r.obj.position.set(r.px, r.py, r.pz)
  r.obj.rotation.set(r.rx, r.ry, r.rz)
  r.obj.scale.set(r.sx, r.sy, r.sz)
}

/**
 * Moves a character without rebuilding it. It records the rest pose of every
 * named part (and of the body and the whole piece) when created, and offers
 * allocation-free setters that always compute from that rest pose, so any
 * animation can be undone exactly with `reset()`.
 *
 * It only ever changes transforms of objects that already exist: geometry and
 * materials are shared and never touched.
 */
export class CharacterAnimator {
  readonly piece: Piece
  private readonly parts = new Map<string, Rest>()
  private readonly body: Rest
  private readonly restPos = new Vector3()
  private readonly restYawValue: number

  constructor(piece: Piece) {
    this.piece = piece
    this.body = capture(piece.model)
    for (const [name, obj] of piece.parts) this.parts.set(name, capture(obj))
    this.restPos.copy(piece.position)
    this.restYawValue = piece.rotation.y
  }

  /** Where the piece stood when the animator was created. Do not mutate. */
  get restPosition(): Readonly<Vector3> {
    return this.restPos
  }

  get restYaw(): number {
    return this.restYawValue
  }

  has(name: string): boolean {
    return this.parts.has(name)
  }

  /** Sets one part's pose from its rest values. Unknown parts are ignored (not every character has every part). */
  setPart(
    name: string,
    rx: number,
    ry: number,
    rz: number,
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
  ): void {
    const r = this.parts.get(name)
    if (!r) return
    r.obj.rotation.set(r.rx + rx, r.ry + ry, r.rz + rz)
    r.obj.position.set(r.px + px, r.py + py, r.pz + pz)
    r.obj.scale.set(r.sx * sx, r.sy * sy, r.sz * sz)
  }

  /** Sets the whole-body pose (about the feet). */
  setBody(lean: number, side: number, twist: number, lift: number, sx: number, sy: number, sz: number): void {
    const m = this.piece.model
    m.rotation.set(this.body.rx - lean, this.body.ry + twist, this.body.rz + side)
    m.position.set(this.body.px, this.body.py + lift, this.body.pz)
    m.scale.set(this.body.sx * sx, this.body.sy * sy, this.body.sz * sz)
  }

  /** Places the whole piece on the ground plane, facing `yaw`. */
  setRoot(x: number, y: number, z: number, yaw: number): void {
    this.piece.position.set(x, y, z)
    this.piece.rotation.y = yaw
  }

  /** Puts every part, the body and the piece back exactly as they were when the animator was created. */
  reset(): void {
    for (const r of this.parts.values()) restore(r)
    restore(this.body)
    this.piece.position.copy(this.restPos)
    this.piece.rotation.y = this.restYawValue
  }
}

/**
 * Blends between two poses with no allocation per frame. Everything that
 * varies is resolved when it is constructed (the union of part names), so
 * `apply` only does arithmetic.
 */
export class PoseBlender {
  private readonly a: Pose
  private readonly b: Pose
  private readonly names: readonly string[]

  constructor(a: Pose, b: Pose) {
    this.a = a
    this.b = b
    this.names = [...new Set([...Object.keys(a.parts ?? {}), ...Object.keys(b.parts ?? {})])]
  }

  /** Extra distance along the battle axis at blend `t`. */
  lunge(t: number): number {
    return lerp(this.a.lunge ?? 0, this.b.lunge ?? 0, t)
  }

  /** Applies the blend at `t` (0 = pose a, 1 = pose b) to the animator's body and parts. */
  apply(target: CharacterAnimator, t: number): void {
    const { a, b } = this
    const sa = a.squash
    const sb = b.squash
    target.setBody(
      lerp(a.lean ?? 0, b.lean ?? 0, t),
      lerp(a.side ?? 0, b.side ?? 0, t),
      lerp(a.twist ?? 0, b.twist ?? 0, t),
      lerp(a.lift ?? 0, b.lift ?? 0, t),
      lerp(sa?.[0] ?? 1, sb?.[0] ?? 1, t),
      lerp(sa?.[1] ?? 1, sb?.[1] ?? 1, t),
      lerp(sa?.[2] ?? 1, sb?.[2] ?? 1, t),
    )
    for (const name of this.names) {
      const pa = a.parts?.[name]
      const pb = b.parts?.[name]
      target.setPart(
        name,
        lerp(pa?.rx ?? 0, pb?.rx ?? 0, t),
        lerp(pa?.ry ?? 0, pb?.ry ?? 0, t),
        lerp(pa?.rz ?? 0, pb?.rz ?? 0, t),
        lerp(pa?.px ?? 0, pb?.px ?? 0, t),
        lerp(pa?.py ?? 0, pb?.py ?? 0, t),
        lerp(pa?.pz ?? 0, pb?.pz ?? 0, t),
        lerp(pa?.sx ?? 1, pb?.sx ?? 1, t),
        lerp(pa?.sy ?? 1, pb?.sy ?? 1, t),
        lerp(pa?.sz ?? 1, pb?.sz ?? 1, t),
      )
    }
  }
}
