import { Vector3 } from 'three'
import type { PerspectiveCamera, WebGLRenderer } from 'three'
import { AnimationManager } from '../animation/AnimationManager'
import { BattleDirector } from '../renderer/animation/BattleDirector'
import { IdleAnimator } from '../renderer/animation/IdleAnimator'
import type { Piece } from '../renderer/pieces/Piece'
import { BoardHighlights } from '../renderer/interaction/BoardHighlights'
import { BoardPicker } from '../renderer/interaction/BoardPicker'
import { HoverIndicator } from '../renderer/interaction/HoverIndicator'
import { squareToWorld } from '../renderer/board/BoardCoordinates'
import type { SquareName } from '../renderer/board/BoardCoordinates'
import { PieceSynchronizer } from '../renderer/pieces/PieceSynchronizer'
import type { CameraManager } from '../renderer/scene/CameraManager'
import type { SceneManager } from '../renderer/scene/SceneManager'
import type { GameSession, GameSnapshot } from './GameSession'
import type { ModeConfig } from './modes/ModeConfig'
import type { VisualModeManager } from './modes/VisualModeManager'

/** What the renderer hands an extension when the scene is ready. */
export interface RendererContext {
  readonly sceneManager: SceneManager
  readonly camera: PerspectiveCamera
  readonly cameraManager: CameraManager
  readonly canvas: HTMLCanvasElement
  /** The WebGL renderer (for resource statistics). */
  readonly renderer: WebGLRenderer
  /** The active visual mode (presentation only; the game is the same in every mode). */
  readonly modes: VisualModeManager
}

export interface RendererExtension {
  /** Called every frame with real elapsed seconds (not paused with the ambient animation). */
  update(dt: number, ambient?: boolean): void
  dispose(): void
}

/** Sample offsets (world units, x/z) across a destination disc of radius 0.25. */
const DISC_PROBES: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.2, 0],
  [-0.2, 0],
  [0, 0.2],
  [0, -0.2],
]
/** A disc is "visible enough" when at least this share of its probes are unobstructed. */
const MIN_VISIBLE_SHARE = 0.8

/** Candidate heights for a pin that must clear a character standing in front of a destination. */
const PIN_HEIGHTS = [0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4] as const

/** A click is a press and release this close together (CSS px); anything further is a drag. */
const CLICK_SLOP_PX = 6

/**
 * Connects a GameSession to the 3D scene: keeps the characters in step with
 * chess.js, animates moves, draws highlights and hover feedback, and turns
 * pointer input on the 3D canvas into board-square events via raycasting.
 *
 * Hover and highlights are scene geometry, so they reach the screen through
 * the normal 3D render. React is not involved: pointer movement only records the
 * latest position; the existing per-frame `update` resolves it once, so there
 * is no extra loop, no per-event raycast, and no React render.
 */
export class GameView implements RendererExtension {
  readonly animations = new AnimationManager()
  readonly synchronizer: PieceSynchronizer
  readonly highlights = new BoardHighlights()
  readonly hover = new HoverIndicator()
  readonly picker: BoardPicker
  /** Plays capture battles and owns the battle camera. */
  readonly battle: BattleDirector
  /** Subtle idle motion of the characters (off in animation mode Off). */
  readonly idle = new IdleAnimator()

  private readonly ctx: RendererContext
  private readonly session: GameSession
  private readonly cleanup: Array<() => void> = []
  private downAt: { x: number; y: number } | null = null
  private readonly probe = new Vector3()
  /** Latest pointer position over the canvas, or null when it is outside. */
  private pointer: { x: number; y: number } | null = null
  /** The pointer moved (or the scene changed under it) since hover was last resolved. */
  private hoverDirty = false
  /** 0-1: how far into a battle the lighting is spotlighting the fighters (eased; only Premium uses it). */
  private battleFocus = 0
  private idleClock = 0
  private idleEnabled = true
  private selectedSquare: SquareName | null = null
  /** Number of hover resolutions (raycasts) performed; lets tests prove it is not per-event. */
  hoverResolves = 0

  constructor(ctx: RendererContext, session: GameSession) {
    this.ctx = ctx
    this.session = session
    const { sceneManager, camera, canvas } = ctx

    this.picker = new BoardPicker(camera, [sceneManager.pieces, sceneManager.boardRoot])
    // The battle camera asks whether a candidate viewpoint can see the fighters (tolerance covers the fighter's own body).
    this.battle = new BattleDirector(sceneManager.scene, ctx.cameraManager, (from, target) => this.picker.isVisible(target, 0.6, from))
    this.synchronizer = new PieceSynchronizer(sceneManager.pieces, session.chess, this.animations, this.battle)
    this.synchronizer.mode = session.getSnapshot().animationMode
    this.synchronizer.onBeforeChange = () => this.idle.reset()
    this.idleEnabled = session.getSnapshot().animationMode !== 'off'
    sceneManager.scene.add(this.highlights.group, this.hover.group)
    // Skip fast-forwards the running animation through the same path Undo/Restart use.
    session.setSkipHandler(() => this.animations.completeAll())
    this.cleanup.push(() => session.setSkipHandler(null))

    this.cleanup.push(
      this.animations.onBusyChange((busy) => {
        session.setInputLocked(busy)
        session.setBattleActive(busy && this.battle.isActive)
        this.hoverDirty = true // pieces moved under a resting pointer
      }),
    )
    this.cleanup.push(
      session.subscribe((s) => {
        this.selectedSquare = s.selected
        this.applyAnimationMode(s.animationMode)
        this.showHighlights(s)
        this.hoverDirty = true // cursor style depends on the selection
      }),
    )
    this.showHighlights(session.getSnapshot())

    // Visual mode: presentation only. A switch resolves any running animation first, then re-frames battles.
    this.cleanup.push(
      ctx.modes.subscribe((config) => {
        this.animations.completeAll()
        this.idle.reset()
        this.applyVisual(config)
      }),
    )
    this.applyVisual(ctx.modes.config)

    const onDown = (e: PointerEvent): void => {
      if (e.button === 0) this.downAt = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent): void => {
      const down = this.downAt
      this.downAt = null
      if (!down || e.button !== 0) return
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP_PX) return
      this.handleClick(e.clientX, e.clientY)
    }
    const onMove = (e: PointerEvent): void => {
      this.pointer = { x: e.clientX, y: e.clientY }
      this.hoverDirty = true
    }
    const onLeave = (): void => {
      this.pointer = null
      this.hoverDirty = false
      this.hover.clear()
      canvas.style.cursor = ''
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('pointercancel', onLeave)
    this.cleanup.push(() => {
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('pointercancel', onLeave)
      canvas.style.cursor = ''
    })

    if (import.meta.env.DEV) {
      // Test hook (development server only; removed from production builds).
      ;(window as unknown as { __asciiChess?: unknown }).__asciiChess = {
        session,
        view: this,
        pieces: sceneManager.pieces,
        scene: sceneManager.scene,
        camera,
        cameraManager: ctx.cameraManager,
        renderer: ctx.renderer,
        modes: ctx.modes,
        /** Pixel position (client coordinates) of the centre of a square, at `height` above the surface. */
        screenOf: (square: SquareName, height = 0): { x: number; y: number } => this.screenOf(square, height),
        clickPointFor: (square: SquareName): { x: number; y: number } | null => this.clickPointFor(square),
      }
    }
  }

  /** The player changed the animation preference. Turning animation off also resolves anything still playing. */
  private applyAnimationMode(mode: GameSnapshot['animationMode']): void {
    if (this.synchronizer.mode === mode) return
    this.synchronizer.mode = mode
    this.idleEnabled = mode !== 'off'
    if (!this.idleEnabled) this.idle.reset()
    if (mode === 'off') this.animations.completeAll()
  }

  /** Battle framing, impact flash and spotlighting for the active visual mode. */
  private applyVisual(config: ModeConfig): void {
    const b = config.battle
    this.battle.camera.fovDeg = b.fovDeg
    this.battle.camera.distance = b.distance
    this.battle.camera.elevationDeg = b.elevationDeg
    this.battle.burst.configure(b.impactScale, b.flashLight)
    this.ctx.sceneManager.setBattleFocus(this.battleFocus)
  }

  update(dt: number, ambient = true): void {
    this.animations.update(dt)
    this.updateIdle(ambient ? dt : 0)
    const focusTarget = this.battle.isActive ? 1 : 0
    if (this.battleFocus !== focusTarget) {
      this.battleFocus += (focusTarget - this.battleFocus) * Math.min(1, dt * 4)
      if (Math.abs(focusTarget - this.battleFocus) < 0.005) this.battleFocus = focusTarget
      this.ctx.sceneManager.setBattleFocus(this.battleFocus)
    }
    if (this.hoverDirty) {
      this.hoverDirty = false
      this.resolveHover()
    }
  }

  /** Idle motion runs only while nothing else animates; the selected character stands to attention. */
  private updateIdle(dt: number): void {
    this.idleClock += dt
    if (dt === 0 || !this.idleEnabled || this.animations.busy) return
    const pieces = this.ctx.sceneManager.pieces
    const still = this.selectedSquare ? pieces.getPieceAt(this.selectedSquare) : null
    this.idle.update(this.idleClock, pieces.children as unknown as Iterable<Piece>, still ?? null)
  }

  /** Client-space pixel of a point above a square. Used by tests to click like a player. */
  screenOf(square: SquareName, height = 0): { x: number; y: number } {
    const v = squareToWorld(square, height)
    v.project(this.ctx.camera)
    const rect = this.ctx.canvas.getBoundingClientRect()
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }

  /**
   * A client-space pixel that the real picker resolves to `square`, found by
   * probing a few heights around its centre. Tall pieces in front hide part of
   * a square from this camera, exactly as they hide it from a player, so a
   * square can have no clickable pixel; then this returns null. Test helper.
   */
  clickPointFor(square: SquareName): { x: number; y: number } | null {
    this.picker.refresh()
    const rect = this.ctx.canvas.getBoundingClientRect()
    const occupied = this.ctx.sceneManager.pieces.getPieceAt(square) !== undefined
    for (const strict of occupied ? [true, false] : [false]) {
    for (const height of [0.6, 1.0, 0.3, 1.4, 0.1, 0]) {
      for (const dx of [0, -0.18, 0.18]) {
        const v = squareToWorld(square, height)
        v.x += dx
        v.project(this.ctx.camera)
        const hit = this.picker.pickDetailed(v.x, v.y)
        if (hit?.square === square && (!strict || hit.kind === 'piece')) {
          return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
        }
      }
    }
    }
    return null
  }

  private showHighlights(s: GameSnapshot): void {
    const pieces = this.ctx.sceneManager.pieces
    if (s.targets.length > 0) this.picker.refresh() // pin heights use ray tests against the current models
    this.highlights.show({
      selected: s.selected,
      targets: s.targets.map((t) => ({
        square: t.square,
        capture: t.capture,
        pinHeight: t.capture ? 0 : this.pinHeightFor(t.square),
        targetHeight: t.capture ? pieces.getPieceAt(t.square)?.stats.height : undefined,
      })),
      checkedKing: s.checkedKing,
      lastMove: s.lastMove ? { from: s.lastMove.from as SquareName, to: s.lastMove.to as SquareName } : null,
      selectedHeight: s.selected ? pieces.getPieceAt(s.selected)?.stats.height : undefined,
      checkedHeight: s.checkedKing ? pieces.getPieceAt(s.checkedKing)?.stats.height : undefined,
    })
  }

  /**
   * 0 when the ground marker on `square` can be seen from the camera; otherwise
   * the smallest height at which a marker above that square is visible (a tall
   * character in front hides the square behind it from this camera).
   */
  private pinHeightFor(square: SquareName): number {
    // A disc is judged by points across it, not just its centre: a centre that
    // peeks past a character does not make a mostly hidden disc readable.
    const visibleShare = (height: number): number => {
      const c = squareToWorld(square, height)
      let seen = 0
      for (const [dx, dz] of DISC_PROBES) {
        if (this.picker.isVisible(this.probe.set(c.x + dx, c.y, c.z + dz))) seen++
      }
      return seen / DISC_PROBES.length
    }
    if (visibleShare(0.05) >= MIN_VISIBLE_SHARE) return 0
    for (const h of PIN_HEIGHTS) if (visibleShare(h) >= 1) return h
    return PIN_HEIGHTS[PIN_HEIGHTS.length - 1] ?? 2.3
  }

  /** Raycasts once for the latest pointer position and updates hover and cursor. Never touches the game. */
  private resolveHover(): void {
    const pointer = this.pointer
    if (!pointer) return
    this.hoverResolves++
    const { x, y } = this.toNdc(pointer.x, pointer.y)
    const hit = this.picker.pickDetailed(x, y)
    if (!hit) {
      this.hover.clear()
      this.ctx.canvas.style.cursor = ''
      return
    }
    this.hover.show({ square: hit.square, kind: hit.kind === 'piece' ? 'piece' : 'square' })
    this.ctx.canvas.style.cursor = this.isActionable(hit.square) ? 'pointer' : ''
  }

  /** Would clicking this square do something right now? (Selects a piece, or plays a legal move.) */
  private isActionable(square: SquareName): boolean {
    const s = this.session.getSnapshot()
    if (s.inputLocked || s.pendingPromotion || s.chess.result.over || s.computerColor === s.chess.turn) return false
    if (s.targets.some((t) => t.square === square)) return true
    const piece = this.session.chess.pieceAt(square)
    return piece !== null && piece.color === s.chess.turn && this.session.chess.legalMoves(square).length > 0
  }

  private toNdc(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.ctx.canvas.getBoundingClientRect()
    return { x: ((clientX - rect.left) / rect.width) * 2 - 1, y: -(((clientY - rect.top) / rect.height) * 2 - 1) }
  }

  private handleClick(clientX: number, clientY: number): void {
    this.picker.refresh()
    const { x, y } = this.toNdc(clientX, clientY)
    const square = this.picker.pick(x, y)
    if (square) this.session.clickSquare(square)
    else this.session.clearSelection()
  }

  dispose(): void {
    this.animations.completeAll()
    this.idle.dispose()
    this.synchronizer.onBeforeChange = null
    for (const undo of this.cleanup.splice(0)) undo()
    this.session.setInputLocked(false)
    this.session.setBattleActive(false)
    this.ctx.sceneManager.setBattleFocus(0)
    this.synchronizer.dispose()
    this.battle.dispose()
    this.highlights.dispose()
    this.hover.dispose()
    if (import.meta.env.DEV) delete (window as unknown as { __asciiChess?: unknown }).__asciiChess
  }
}
