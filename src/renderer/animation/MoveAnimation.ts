import { Vector3 } from 'three'
import { easeInOutQuad, easeInOutSine, easeOutCubic, lerp } from '../../animation/AnimationEasing'
import type { Easing } from '../../animation/AnimationEasing'
import type { Animator } from '../../animation/MovementAnimator'
import type { Piece } from '../pieces/Piece'
import type { PieceType } from '../pieces/PieceTypes'
import { CharacterAnimator } from './CharacterAnimator'

/**
 * How each kind of character moves across the board. Pure data, like the attack
 * styles: a profile gives the duration, easing, a hop, footfall bobbing, a lean
 * into the direction of travel, and the swing of legs and arms, so a move reads
 * as THAT character walking rather than an object sliding.
 *
 * Every move lasts between MIN_MOVE_SECONDS and MAX_MOVE_SECONDS.
 */
export interface MoveProfile {
  readonly name: string
  /** Seconds for a one-square move, and the extra per square beyond that. */
  readonly base: number
  readonly perSquare: number
  readonly ease: Easing
  /** Hop height (m) at mid-journey. */
  readonly arc: number
  /** `steps` footfalls, each lifting the body by up to `amp` m. */
  readonly bob: { readonly steps: number; readonly amp: number }
  /** Radians of lean into the direction of travel, peaking mid-move. */
  readonly lean: number
  /** Radians of roll (side to side) that rocks with the footfalls. */
  readonly sway: number
  /** Legs (and arms) that swing while travelling: part name, phase (0 or 1 = opposite). */
  readonly swing?: { readonly amp: number; readonly parts: ReadonlyArray<readonly [string, 0 | 1]> }
  /** Weight of the landing: squash and recover over the last `span` of the move. */
  readonly land?: { readonly squash: number; readonly span: number }
  /** Whole-body twist (radians) across the move, for a flourish. */
  readonly twist?: number
}

export const MIN_MOVE_SECONDS = 0.25
export const MAX_MOVE_SECONDS = 0.6

export const MOVE_PROFILES: Readonly<Record<PieceType, MoveProfile>> = {
  // A confident short march: two firm steps, arms swinging, a little forward lean.
  pawn: {
    name: 'march',
    base: 0.3,
    perSquare: 0.05,
    ease: easeInOutQuad,
    arc: 0,
    bob: { steps: 2, amp: 0.04 },
    lean: 0.08,
    sway: 0.05,
    swing: { amp: 0.45, parts: [['legL', 0], ['legR', 1], ['armR', 1], ['armL', 0]] },
  },
  // A horse: a gathered leap with a diagonal gait, then a landing that takes the weight.
  knight: {
    name: 'gallop',
    base: 0.46,
    perSquare: 0,
    ease: easeInOutSine,
    arc: 0.5,
    bob: { steps: 2, amp: 0.03 },
    lean: 0.14,
    sway: 0.03,
    swing: { amp: 0.75, parts: [['legFL', 0], ['legBR', 0], ['legFR', 1], ['legBL', 1]] },
    land: { squash: 0.07, span: 0.22 },
  },
  // A smooth, deliberate glide with a gentle rocking of the robes.
  bishop: {
    name: 'glide',
    base: 0.32,
    perSquare: 0.05,
    ease: easeInOutSine,
    arc: 0.02,
    bob: { steps: 2, amp: 0.015 },
    lean: 0.04,
    sway: 0.07,
  },
  // Heavy and grounded: slow lumbering steps and a thud as it arrives.
  rook: {
    name: 'stomp',
    base: 0.38,
    perSquare: 0.045,
    ease: easeInOutQuad,
    arc: 0,
    bob: { steps: 3, amp: 0.025 },
    lean: 0.06,
    sway: 0.05,
    swing: { amp: 0.32, parts: [['legL', 0], ['legR', 1], ['armL', 1]] },
    land: { squash: 0.1, span: 0.2 },
  },
  // Elegant and quick, with a small spin of the gown.
  queen: {
    name: 'sweep',
    base: 0.27,
    perSquare: 0.035,
    ease: easeOutCubic,
    arc: 0.03,
    bob: { steps: 1, amp: 0.012 },
    lean: 0.05,
    sway: 0.04,
    twist: 0.35,
  },
  // Slow and authoritative: long strides, an upright bearing.
  king: {
    name: 'stride',
    base: 0.44,
    perSquare: 0.05,
    ease: easeInOutQuad,
    arc: 0,
    bob: { steps: 2, amp: 0.03 },
    lean: 0.05,
    sway: 0.03,
    swing: { amp: 0.36, parts: [['legL', 0], ['legR', 1], ['armL', 1]] },
  },
}

/** Seconds a piece of `type` takes to travel `distance` metres (bounded to 0.25-0.6 s). */
export function moveSeconds(type: PieceType, distance: number): number {
  const p = MOVE_PROFILES[type]
  const t = p.base + p.perSquare * Math.max(0, distance - 1)
  return Math.min(MAX_MOVE_SECONDS, Math.max(MIN_MOVE_SECONDS, t))
}

const FORWARD = new Vector3()
const RIGHT = new Vector3()
const DIR = new Vector3()

/**
 * Moves a character from its current square to `to`, animating the character
 * itself (body, legs, arms) with a MoveProfile. It is driven by delta time and
 * lands exactly on the target with every part back at rest, however it ends
 * (`update` to completion, or `finish()`).
 */
export class CharacterMoveAnimator implements Animator {
  readonly profile: MoveProfile
  readonly duration: number
  private readonly piece: Piece
  private readonly anim: CharacterAnimator
  private readonly from: Vector3
  private readonly to: Vector3
  /** Components of the travel direction along the piece's facing and its right, in [-1, 1]. */
  private readonly along: number
  private readonly across: number
  private elapsed = 0
  private done = false

  constructor(piece: Piece, to: Vector3, scale = 1) {
    this.piece = piece
    this.anim = new CharacterAnimator(piece)
    this.from = piece.position.clone()
    this.to = to.clone()
    this.profile = MOVE_PROFILES[piece.pieceType]
    this.duration = moveSeconds(piece.pieceType, this.from.distanceTo(this.to)) * scale
    DIR.subVectors(this.to, this.from)
    DIR.y = 0
    if (DIR.lengthSq() > 1e-9) DIR.normalize()
    FORWARD.set(-Math.sin(piece.rotation.y), 0, -Math.cos(piece.rotation.y)) // the model's forward is -Z
    RIGHT.set(Math.cos(piece.rotation.y), 0, -Math.sin(piece.rotation.y))
    this.along = DIR.dot(FORWARD)
    this.across = DIR.dot(RIGHT)
    this.apply(0)
  }

  get finished(): boolean {
    return this.done
  }

  update(dt: number): boolean {
    if (this.done) return true
    this.elapsed += Math.max(0, dt)
    const t = this.duration <= 0 ? 1 : Math.min(1, this.elapsed / this.duration)
    this.apply(t)
    if (t >= 1) this.end()
    return this.done
  }

  finish(): void {
    if (this.done) return
    this.elapsed = this.duration
    this.end()
  }

  private end(): void {
    this.anim.reset()
    this.piece.position.copy(this.to)
    this.done = true
  }

  /** A pure function of progress `t`: absolute values from the rest pose, never accumulated. */
  private apply(t: number): void {
    const { profile: p, from, to, anim } = this
    const k = p.ease(t)
    const pulse = Math.sin(Math.PI * t)
    const bob = p.bob.steps > 0 ? Math.abs(Math.sin(t * p.bob.steps * Math.PI)) * p.bob.amp : 0
    const hop = p.arc > 0 ? p.arc * 4 * k * (1 - k) : 0
    this.piece.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) + hop, lerp(from.z, to.z, k))

    // Landing: squash down over the final span, then recover (to exactly 1 at t = 1).
    let sy = 1
    let sxz = 1
    if (p.land) {
      const u = (t - (1 - p.land.span)) / p.land.span
      if (u > 0) {
        const q = Math.sin(Math.PI * Math.min(1, u))
        sy = 1 - p.land.squash * q
        sxz = 1 + p.land.squash * 0.5 * q
      }
    }
    const lean = p.lean * pulse * this.along
    const side = p.sway * Math.sin(t * p.bob.steps * Math.PI * 2 + 0.6) * pulse - p.lean * 0.5 * pulse * this.across
    anim.setBody(lean, side, (p.twist ?? 0) * Math.sin(Math.PI * 2 * t) * 0.5 * pulse, bob, sxz, sy, sxz)
    const swing = p.swing
    if (swing) {
      const steps = Math.max(1, p.bob.steps)
      for (const [name, phase] of swing.parts) {
        const a = Math.sin(t * steps * Math.PI * 2 + (phase === 0 ? 0 : Math.PI)) * swing.amp * pulse
        anim.setPart(name, a, 0, 0, 0, 0, 0, 1, 1, 1)
      }
    }
  }
}

