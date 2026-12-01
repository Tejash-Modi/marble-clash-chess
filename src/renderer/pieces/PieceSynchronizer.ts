import type { AnimationManager } from '../../animation/AnimationManager'
import type { ChessController } from '../../engine/chess/ChessController'
import { PieceIdentityTracker } from '../../engine/chess/PieceIdentityTracker'
import type { MoveEffects } from '../../engine/chess/PieceIdentityTracker'
import type { ChessEvent, ChessState, MoveRecord } from '../../engine/chess/ChessTypes'
import type { SquareName } from '../board/BoardCoordinates'
import type { AnimationMode } from '../../game/AnimationPreference'
import type { BattleDirector } from '../animation/BattleDirector'
import type { Piece } from './Piece'
import type { PieceSet } from './PieceSet'
import { CharacterMoveAnimator } from '../animation/MoveAnimation'
import { pieceTypeOf, sideOf, squarePosition } from './PiecePositionMapper'

/**
 * Keeps the 3D characters in step with chess.js, incrementally.
 *
 * Strategy
 *  - chess.js is the only source of truth. This class never judges a move; it
 *    reacts to events from the ChessController.
 *  - Identity: a PieceIdentityTracker gives every piece a stable id for the
 *    whole game, so "which pawn moved" is never guessed from type + square.
 *  - Ordinary move: the tracker reports what moved/was captured/castled, the
 *    mover (and the castling rook) slide with an animation, and when it ends
 *    the captured model is removed, squares are updated, and a promoted pawn is
 *    swapped for its new model. No other model is touched or rebuilt.
 *  - Undo / restart / load: identity is rewound or rebuilt from chess.js, then
 *    `reconcile()` diffs the scene against it and fixes only what differs
 *    (moves models that are on the wrong square, re-creates ones that were
 *    captured, turns a promoted piece back into a pawn, removes extras).
 *  - Safety net: after every move the tracker is checked against chess.js's
 *    board; if they ever disagree the identity map is rebuilt from chess.js.
 *  - Captures (not castling, not plain moves) are played as a battle by the
 *    BattleDirector, if one is supplied. It animates the same two models and
 *    ends in exactly the same state as the plain slide, so the chess result
 *    never depends on the animation: skipping, failing or interrupting it
 *    leaves the identical board. The same reconcile() used for undo is the
 *    recovery path if an animation throws.
 */
export class PieceSynchronizer {
  /** Times the safety net had to rebuild identity. Should always stay 0. */
  rebuilds = 0

  private readonly pieces: PieceSet
  private readonly controller: ChessController
  private readonly animations: AnimationManager
  private readonly tracker: PieceIdentityTracker
  private readonly unsubscribe: () => void
  private readonly battle: BattleDirector | undefined
  /** Animations that failed and were recovered by reconciling the scene. */
  recoveries = 0
  /**
   * Animation preference. 'off' resolves every move at once (no animators are
   * created and the camera never moves); 'reduced' plays the short capture.
   * The chess result and the final scene are identical in all three.
   */
  mode: AnimationMode = 'full'
  /** Called first on every chess change, before any animator records a rest pose (idle motion must be undone by then). */
  onBeforeChange: (() => void) | null = null

  constructor(pieces: PieceSet, controller: ChessController, animations: AnimationManager, battle?: BattleDirector) {
    this.pieces = pieces
    this.controller = controller
    this.animations = animations
    this.battle = battle
    this.tracker = new PieceIdentityTracker(controller.state.pieces)
    this.reconcile()
    this.unsubscribe = controller.subscribe(this.handle)
  }

  /** True when every chess.js piece has a model of the right type and side on its square, and no others exist. */
  isInSync(): boolean {
    const { pieces: board } = this.controller.state
    if (this.pieces.count !== board.length) return false
    return board.every((b) => {
      const model = this.pieces.getPieceAt(b.square)
      return model !== undefined && model.pieceType === pieceTypeOf(b.type) && model.side === sideOf(b.color)
    })
  }

  private readonly handle = (event: ChessEvent, state: ChessState): void => {
    // Idle motion is undone before anything records a rest pose; a new action never waits for an old animation.
    this.onBeforeChange?.()
    this.animations.completeAll()
    switch (event.type) {
      case 'move':
        this.onMove(event.move, state)
        break
      case 'undo':
        if (!this.tracker.undo() || !this.tracker.matches(state.pieces)) this.rebuild(state)
        this.reconcile()
        break
      case 'reset':
      case 'load':
        this.tracker.reset(state.pieces)
        this.reconcile()
        break
    }
  }

  private onMove(move: MoveRecord, state: ChessState): void {
    let effects: MoveEffects
    try {
      effects = this.tracker.applyMove(move)
    } catch {
      this.rebuild(state)
      this.reconcile()
      return
    }
    if (!this.tracker.matches(state.pieces)) {
      this.rebuild(state)
      this.reconcile()
      return
    }

    const mover = this.pieces.getById(effects.moved.id)
    if (!mover) {
      this.reconcile()
      return
    }

    if (this.mode === 'off') {
      this.finish(effects) // the same end state as the animated paths, with no animation work
      return
    }

    const defender = effects.captured ? this.pieces.getById(effects.captured.id) : undefined
    if (this.battle && effects.captured && defender) {
      this.startBattle(this.battle, effects, mover, defender)
      return
    }

    const rook = effects.rook ? this.pieces.getById(effects.rook.id) : undefined
    let pending = rook ? 2 : 1
    const oneDone = (): void => {
      if (--pending === 0) this.finish(effects)
    }
    this.slide(mover, effects.moved.from, effects.moved.to, oneDone)
    if (rook && effects.rook) this.slide(rook, effects.rook.from, effects.rook.to, oneDone)
  }

  private startBattle(battle: BattleDirector, effects: MoveEffects, attacker: Piece, defender: Piece): void {
    const sequence = battle.create(attacker, defender, squarePosition(effects.moved.to), this.mode === 'reduced' ? 'reduced' : 'full', this.pieces.facingYaw(attacker.pieceType, attacker.side, effects.moved.to))
    this.animations.add(
      sequence,
      () => {
        battle.finalize()
        this.finish(effects)
      },
      () => {
        // The animation threw. Chess state is unaffected; rebuild the scene from it.
        battle.finalize()
        this.recover()
      },
    )
  }

  /** Puts the scene back in line with the identity map after a failed animation. */
  private recover(): void {
    this.recoveries++
    this.reconcile()
  }

  /** A character-aware move (march, gallop, glide, stomp...). Reduced mode plays it a little faster. */
  private slide(piece: Piece, _from: SquareName, to: SquareName, done: () => void): void {
    this.animations.add(new CharacterMoveAnimator(piece, squarePosition(to), this.mode === 'reduced' ? 0.75 : 1), done)
  }

  /** Runs when a move's animation ends: bookkeeping, captures, promotion. */
  private finish(effects: MoveEffects): void {
    if (effects.captured) this.pieces.removeById(effects.captured.id)

    const mover = this.pieces.getById(effects.moved.id)
    if (mover) {
      this.pieces.assignSquare(mover, effects.moved.to)
      this.pieces.settle(mover)
    }
    if (effects.rook) {
      const rook = this.pieces.getById(effects.rook.id)
      if (rook) {
        this.pieces.assignSquare(rook, effects.rook.to)
        this.pieces.settle(rook)
      }
    }
    if (effects.promotedTo) this.pieces.replaceType(effects.moved.id, pieceTypeOf(effects.promotedTo))
  }

  private rebuild(state: ChessState): void {
    this.rebuilds++
    this.tracker.reset(state.pieces)
  }

  /** Makes the scene equal to the identity map, changing only what differs. */
  private reconcile(): void {
    const wanted = this.tracker.all
    const wantedIds = new Set(wanted.map((w) => w.id))

    for (const id of this.pieces.ids) if (!wantedIds.has(id)) this.pieces.removeById(id)

    // Pass 1: existing models (fix type and square). Pass 2: create the missing.
    const missing = []
    for (const w of wanted) {
      let model = this.pieces.getById(w.id)
      if (!model) {
        missing.push(w)
        continue
      }
      const type = pieceTypeOf(w.type)
      if (model.pieceType !== type) model = this.pieces.replaceType(w.id, type) ?? model
      if (model.square !== w.square) this.pieces.assignSquare(model, w.square)
      this.pieces.settle(model)
    }
    for (const w of missing) this.pieces.place(pieceTypeOf(w.type), sideOf(w.color), w.square, w.id)
  }

  dispose(): void {
    this.unsubscribe()
    this.animations.completeAll()
  }
}
