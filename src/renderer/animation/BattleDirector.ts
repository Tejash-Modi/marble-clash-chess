import type { Object3D, Vector3 } from 'three'
import type { AnimationSequence } from '../../animation/AnimationSequence'
import type { CameraManager } from '../scene/CameraManager'
import type { Piece } from '../pieces/Piece'
import { BattleCameraController } from './BattleCameraController'
import { chooseBattle, hashSeed } from './BattleVariants'
import type { BattleChoice } from './BattleVariants'
import type { SightTest } from './BattleCameraController'
import { buildCaptureSequence } from './CaptureSequence'
import type { CaptureSequenceResult } from './CaptureSequence'
import { ImpactBurst } from './ImpactBurst'
import { buildReducedCaptureSequence } from './ReducedCaptureSequence'

/** Which choreography to play. (Off never reaches the director.) */
export type BattleProfile = 'full' | 'reduced'

/**
 * Owns the life of a capture animation: builds the timeline, remembers what it
 * is animating, and puts everything back afterwards.
 *
 * It does not run the animation (the AnimationManager does, from the existing
 * frame loop) and it has no say in the chess result. The caller registers the
 * sequence with the manager and calls `finalize()` when the sequence ends,
 * whether it ended normally, was fast-forwarded, or failed. `finalize()` is the
 * single cleanup path: it resets both characters' poses, hides the flash and
 * returns the camera to the exact gameplay pose. It is idempotent.
 *
 * Policy for interruption (Undo, Restart, a new move, an error):
 *   FAST-FORWARD, THEN ACT. The manager finishes the sequence, which lands on
 *   its defined end state (attacker on the square, defender hidden, camera
 *   restored); `finalize()` runs; only then does the next action proceed.
 *   Nothing is ever left half-animated, and the result never depends on how
 *   far the animation had got.
 *
 * The player's Skip button (and Escape) use exactly this path: the view's
 * skip handler is `AnimationManager.completeAll()`. Skip never disposes
 * anything and never makes a move; it only fast-forwards what already exists,
 * so it is safe to invoke repeatedly or with nothing playing.
 */
export class BattleDirector {
  readonly camera: BattleCameraController
  readonly burst = new ImpactBurst()

  /** Test hook: if set, called at the moment of impact (it may throw to simulate a failure). */
  faultAtImpact: (() => void) | null = null
  /** Battles started since creation. */
  battlesStarted = 0
  /**
   * 'auto' picks a variant per capture (70% serious, 20% personality, 10% funny, deterministic for a
   * given game). 'standard' always plays the original choreography. The page may pin the default
   * with globalThis.__ASCII_CHESS_BATTLE_MODE__ = 'standard' (the QA harness does, for tests that
   * measure the standard fights).
   */
  variantMode: 'auto' | 'standard' = (globalThis as { __ASCII_CHESS_BATTLE_MODE__?: string }).__ASCII_CHESS_BATTLE_MODE__ === 'standard' ? 'standard' : 'auto'
  /** QA and filmstrips: force a specific attack and/or defeat variant by id. */
  forceVariant: { attack?: string; defeat?: string } | null = null
  /** The variants chosen for the most recent battle. */
  lastChoice: BattleChoice | null = null
  /** Labels of the phases the most recent battle has run through, in order. */
  lastLog: readonly string[] = []
  /** Names of the styles used by the most recent battle. */
  lastStyles: { readonly attack: string; readonly defeat: string } | null = null

  private active: CaptureSequenceResult | null = null

  constructor(parent: Object3D, cameraManager: CameraManager, sight?: SightTest) {
    this.camera = new BattleCameraController(cameraManager, sight)
    parent.add(this.burst.group)
  }

  get isActive(): boolean {
    return this.active !== null
  }

  /**
   * Creates the capture timeline. If a previous battle is somehow still
   * active it is cleaned up first, so two can never overlap.
   */
  create(attacker: Piece, defender: Piece, attackerTarget: Vector3, profile: BattleProfile = 'full', attackerEndYaw?: number): AnimationSequence {
    if (this.active) this.finalize()
    const build = profile === 'reduced' ? buildReducedCaptureSequence : buildCaptureSequence
    const seed = hashSeed(`${this.battlesStarted}|${attacker.pieceId}|${defender.pieceId}|${attacker.square}|${defender.square}`)
    const choice = chooseBattle({ attacker: attacker.pieceType, defender: defender.pieceType, seed, mode: this.variantMode, ...(this.forceVariant ? { force: this.forceVariant } : {}) })
    this.lastChoice = choice
    const result = build({
      ctx: { camera: this.camera, burst: this.burst },
      attacker,
      defender,
      attackerTarget,
      attackerEndYaw,
      choice,
      onImpact: () => this.faultAtImpact?.(),
    })
    this.active = result
    this.battlesStarted++
    this.lastLog = result.sequence.log
    this.lastStyles = { attack: result.attackStyle, defeat: result.defeatStyle }
    return result.sequence
  }

  /** Puts poses, flash and camera back. Safe to call any number of times. */
  finalize(): void {
    const active = this.active
    if (!active) return
    this.active = null
    active.attacker.reset()
    active.defender.reset()
    this.burst.hide()
    this.camera.restore()
  }

  dispose(): void {
    this.finalize()
    this.burst.dispose()
  }
}
