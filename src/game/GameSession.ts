import { ChessController } from '../engine/chess/ChessController'
import type { ChessState, Color, MoveRecord, PromotionPiece, Square } from '../engine/chess/ChessTypes'
import { DEFAULT_DIFFICULTY, isDifficulty } from '../engine/ai/AISettings'
import type { Difficulty } from '../engine/ai/AISettings'
import type { ComputerPlayer } from '../engine/ai/AIEngineTypes'
import { GAME_MODES } from '../engine/MoveProvider'
import type { GameMode, MoveProvider } from '../engine/MoveProvider'
import { AnimationPreference, isAnimationMode } from './AnimationPreference'
import type { AnimationMode } from './AnimationPreference'

/** A square the selected piece may move to, as reported by chess.js. */
export interface MoveTarget {
  readonly square: Square
  readonly capture: boolean
  /** The move is a pawn promotion: the player must choose a piece first. */
  readonly promotion: boolean
}

export interface PendingPromotion {
  readonly from: Square
  readonly to: Square
}

/** Everything the UI and the 3D highlights need. Immutable; replaced on every change. */
export interface GameSnapshot {
  readonly chess: ChessState
  readonly mode: GameMode
  readonly selected: Square | null
  readonly targets: readonly MoveTarget[]
  readonly pendingPromotion: PendingPromotion | null
  /** True while a move animation plays; board input is ignored. */
  readonly inputLocked: boolean
  /** A capture battle is playing (the Skip control is shown). */
  readonly battleActive: boolean
  /** The player's animation preference (persisted). */
  readonly animationMode: AnimationMode
  /** Square of the king in check, for highlighting. */
  readonly checkedKing: Square | null
  readonly lastMove: MoveRecord | null
  /** The colour the computer plays (vs-computer mode), else null. */
  readonly computerColor: Color | null
  readonly difficulty: Difficulty
  readonly aiStatus: AIStatus
  /** Why the computer is unavailable (aiStatus 'error'), else null. */
  readonly aiError: string | null
  readonly revision: number
}

/** The computer opponent's state. 'idle' also covers "not the computer's turn" and "no computer". */
export type AIStatus = 'idle' | 'initializing' | 'thinking' | 'error'

/** Options for starting a game against the computer. */
export interface NewGameOptions {
  readonly humanColor?: Color
  readonly difficulty?: Difficulty
}

/** Creates the computer player lazily, the first time a game against it starts. */
export type ComputerFactory = () => ComputerPlayer

export type SessionListener = (snapshot: GameSnapshot) => void

/**
 * The game as the player experiences it: whose click does what.
 *
 * Owns the ChessController (the only chess authority) and the selection /
 * promotion flow. Contains NO chess rules: legal destinations come from
 * chess.js, and a move happens only if chess.js accepts it. It is
 * independent of React and Three.js, so it is tested directly and driven both
 * by 3D raycast clicks and by UI buttons.
 */
export class GameSession {
  readonly chess: ChessController
  private mode: GameMode = 'local'
  private selected: Square | null = null
  private targets: readonly MoveTarget[] = []
  private pending: PendingPromotion | null = null
  private locked = false
  private battle = false
  private animationMode: AnimationMode
  private readonly preference: AnimationPreference
  private skipHandler: (() => void) | null = null
  private revision = 0
  private snapshot: GameSnapshot
  private readonly listeners = new Set<SessionListener>()
  private readonly providers: Partial<Record<Color, MoveProvider>> = {}
  private readonly createComputer: ComputerFactory | null
  private computer: ComputerPlayer | null = null
  private computerColor: Color | null = null
  private difficulty: Difficulty = DEFAULT_DIFFICULTY
  private aiStatus: AIStatus = 'idle'
  private aiError: string | null = null
  /**
   * Bumped on EVERY change to the game (move, undo, restart, load) and on
   * every mode change. A computer answer is used only if the epoch it was
   * requested in is still current, so an outdated search can never move.
   */
  private epoch = 0
  /** The epoch a computer request is currently in flight for (-1: none). */
  private requestedEpoch = -1

  constructor(chess: ChessController = new ChessController(), preference: AnimationPreference = new AnimationPreference(), createComputer: ComputerFactory | null = null) {
    this.chess = chess
    this.preference = preference
    this.createComputer = createComputer
    this.animationMode = preference.load()
    this.snapshot = this.build()
    // Any change to the game (including moves made through the controller directly) clears selection.
    this.chess.subscribe((event) => {
      this.invalidateComputer()
      if (event.type === 'reset' || event.type === 'load') this.computer?.newGame()
      this.selected = null
      this.targets = []
      this.pending = null
      this.publish()
      void this.maybeRequestComputerMove()
    })
  }

  getSnapshot = (): GameSnapshot => this.snapshot

  subscribe = (listener: SessionListener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  // --- Board interaction --------------------------------------------------

  /**
   * The single entry point for a click on a board square (from raycasting or
   * anywhere else). Returns what happened, for tests and feedback.
   */
  clickSquare(square: Square): 'ignored' | 'selected' | 'deselected' | 'moved' | 'needs-promotion' | 'rejected' {
    if (this.locked || this.pending || this.chess.state.result.over) return 'ignored'
    if (!this.humanMayMove(this.chess.state.turn)) return 'ignored'

    if (this.selected) {
      if (square === this.selected) {
        this.clearSelection()
        return 'deselected'
      }
      const target = this.targets.find((t) => t.square === square)
      if (target) {
        if (target.promotion) {
          this.pending = { from: this.selected, to: square }
          this.publish()
          return 'needs-promotion'
        }
        const result = this.chess.tryMove({ from: this.selected, to: square })
        return result.ok ? 'moved' : 'rejected'
      }
      // Not a destination: clicking another of our own pieces switches to it, anything else deselects.
      if (this.select(square)) return 'selected'
      this.clearSelection()
      return 'deselected'
    }
    return this.select(square) ? 'selected' : 'ignored'
  }

  /** Completes a pending promotion with the chosen piece. */
  choosePromotion(piece: PromotionPiece): boolean {
    const pending = this.pending
    if (!pending) return false
    const result = this.chess.tryMove({ from: pending.from, to: pending.to, promotion: piece })
    if (!result.ok) {
      this.pending = null
      this.publish()
    }
    return result.ok
  }

  /** Abandons a pending promotion; the pawn stays selected. */
  cancelPromotion(): void {
    if (!this.pending) return
    this.pending = null
    this.publish()
  }

  clearSelection(): void {
    if (!this.selected && !this.pending) return
    this.selected = null
    this.targets = []
    this.pending = null
    this.publish()
  }

  // --- Game control -------------------------------------------------------

  /**
   * Local game: takes back one move.
   * Against the computer: takes back plies until it is the human's turn again,
   * i.e. the computer's last reply AND the human move before it (or just the
   * human's move if the computer had not answered yet). With the human playing
   * Black and only the computer's opening move on the board, that move is
   * undone and the computer opens again. A search in progress is cancelled.
   */
  undo(): boolean {
    if (!this.chess.state.canUndo) return false
    if (this.mode !== 'vs-computer' || this.computerColor === null) return this.chess.undo() !== null
    let undone = 0
    do {
      if (this.chess.undo() === null) break
      undone++
    } while (this.chess.state.turn === this.computerColor && this.chess.state.canUndo)
    return undone > 0
  }

  restart(): void {
    this.chess.restart()
  }

  /**
   * Starts a fresh game in `mode`. Against the computer the human picks a
   * colour (default White) and the computer plays the other; a computer that
   * moves first opens at once. Refused when there is no engine to play against.
   */
  newGame(mode: GameMode = 'local', options: NewGameOptions = {}): boolean {
    const info = GAME_MODES.find((m) => m.mode === mode)
    if (!info?.available) return false
    if (mode === 'vs-computer' && !this.createComputer) return false
    this.epoch++
    this.computer?.cancel()
    this.resetAIStatus()
    this.mode = mode
    this.clearProviders()
    if (options.difficulty && isDifficulty(options.difficulty)) this.difficulty = options.difficulty
    if (mode === 'vs-computer') {
      this.computerColor = (options.humanColor ?? 'w') === 'w' ? 'b' : 'w'
      this.computer ??= this.createComputer?.() ?? null
      this.computer?.setDifficulty(this.difficulty)
      if (this.computer) this.providers[this.computerColor] = this.computer
    } else {
      this.computerColor = null
      this.disposeComputer()
    }
    this.chess.restart() // publishes, and (vs-computer) triggers the computer's opening move
    this.publish()
    return true
  }

  /** Leaves the computer game and continues the current position as a two-player game. */
  playLocally(): void {
    if (this.mode === 'local') return
    this.epoch++
    this.resetAIStatus()
    this.mode = 'local'
    this.computerColor = null
    this.clearProviders()
    this.disposeComputer()
    this.publish()
  }

  /** The computer's strength for its next move (a search already running keeps its setting). */
  setDifficulty(level: Difficulty): boolean {
    if (!isDifficulty(level)) return false
    if (level === this.difficulty) return true
    this.difficulty = level
    this.computer?.setDifficulty(level)
    this.publish()
    return true
  }

  /** After the computer failed (engine error or illegal move): try again; the engine is restarted if it died. */
  retryComputer(): void {
    if (this.aiStatus !== 'error') return
    this.requestedEpoch = -1
    this.aiStatus = 'idle'
    this.aiError = null
    this.publish()
    void this.maybeRequestComputerMove()
  }

  /** Frees the engine. The session stays usable for local play. */
  dispose(): void {
    this.epoch++
    this.resetAIStatus()
    this.mode = 'local'
    this.computerColor = null
    this.clearProviders()
    this.disposeComputer()
    this.publish()
  }

  /** The 3D view reports animation state here so clicks mid-move are ignored. */
  setInputLocked(locked: boolean): void {
    if (this.locked === locked) return
    this.locked = locked
    this.publish()
    if (!locked) void this.maybeRequestComputerMove() // the computer waits for the animation to finish
  }

  /** The 3D view reports whether a capture battle is playing (shows the Skip control). */
  setBattleActive(active: boolean): void {
    if (this.battle === active) return
    this.battle = active
    this.publish()
  }

  /** Changes and persists the animation preference. Takes effect from the next move. */
  setAnimationMode(mode: AnimationMode): boolean {
    if (!isAnimationMode(mode)) return false
    if (mode === this.animationMode) return true
    this.animationMode = mode
    this.preference.save(mode)
    this.publish()
    return true
  }

  /** The 3D view registers how to fast-forward the running animation. */
  setSkipHandler(handler: (() => void) | null): void {
    this.skipHandler = handler
  }

  /**
   * Resolves the running animation immediately. Safe to call any number of
   * times, with nothing running, or from several places at once: it only
   * fast-forwards what already exists and never makes a move.
   */
  skipAnimation(): boolean {
    if (!this.skipHandler) return false
    this.skipHandler()
    return true
  }

  /** Registers a computer player for a colour (future Stockfish). Humans need no provider. */
  setProvider(color: Color, provider: MoveProvider | undefined): void {
    if (provider) this.providers[color] = provider
    else delete this.providers[color]
    void this.maybeRequestComputerMove()
  }

  // --- internals ----------------------------------------------------------

  private clearProviders(): void {
    delete this.providers.w
    delete this.providers.b
  }

  private disposeComputer(): void {
    this.computer?.cancel()
    this.computer?.dispose()
    this.computer = null
  }

  private resetAIStatus(): void {
    this.requestedEpoch = -1
    this.aiStatus = 'idle'
    this.aiError = null
  }

  /** The game changed: whatever the computer was working on is out of date. */
  private invalidateComputer(): void {
    this.epoch++
    this.requestedEpoch = -1
    this.computer?.cancel()
    this.aiStatus = 'idle'
    this.aiError = null
  }

  private setAIStatus(status: AIStatus, error: string | null = null): void {
    if (this.aiStatus === status && this.aiError === error) return
    this.aiStatus = status
    this.aiError = error
    this.publish()
  }

  private humanMayMove(color: Color): boolean {
    return this.providers[color] === undefined
  }

  private select(square: Square): boolean {
    const piece = this.chess.pieceAt(square)
    if (!piece || piece.color !== this.chess.state.turn) return false
    const moves = this.chess.legalMoves(square)
    if (moves.length === 0) return false
    const byDestination = new Map<Square, MoveTarget>()
    for (const m of moves) {
      byDestination.set(m.to, { square: m.to, capture: m.flags.includes('c') || m.flags.includes('e'), promotion: m.flags.includes('p') })
    }
    this.selected = square
    this.targets = [...byDestination.values()]
    this.publish()
    return true
  }

  /**
   * Asks the computer for a move when it is its turn. The answer is only a
   * proposal: it is used only if the game is exactly as it was when asked
   * (same epoch and FEN), and chess.js must accept it. The request waits for a
   * running move animation (see setInputLocked), so a battle always finishes
   * before the reply is even calculated.
   */
  private async maybeRequestComputerMove(): Promise<void> {
    const epoch = this.epoch
    await Promise.resolve() // let the other listeners of this change (the 3D view) lock input first
    if (epoch !== this.epoch || this.locked) return
    const state = this.chess.state
    const provider = this.providers[state.turn]
    if (!provider || state.result.over || this.requestedEpoch === epoch || this.aiStatus === 'error') return
    this.requestedEpoch = epoch
    const fen = state.fen
    const stale = (): boolean => epoch !== this.epoch || this.chess.state.fen !== fen
    const computer = provider === this.computer ? this.computer : null
    try {
      if (computer && !computer.ready) {
        this.setAIStatus('initializing')
        await computer.warmUp()
        if (stale()) return
      }
      this.setAIStatus('thinking')
      const request = await provider.requestMove(fen, state.turn)
      if (stale()) return
      this.setAIStatus('idle')
      const result = this.chess.tryMove(request) // the same door a human move uses
      if (!result.ok) this.failComputer(epoch, 'The computer proposed an illegal move, so it was not played.')
    } catch (error) {
      if (stale()) return
      this.failComputer(epoch, error instanceof Error ? error.message : 'The computer failed to move.')
    }
  }

  private failComputer(epoch: number, message: string): void {
    if (epoch !== this.epoch) return
    this.requestedEpoch = -1
    this.setAIStatus('error', message)
  }

  private publish(): void {
    this.snapshot = this.build()
    for (const listener of [...this.listeners]) listener(this.snapshot)
  }

  private build(): GameSnapshot {
    const chess = this.chess.state
    const last = chess.history[chess.history.length - 1] ?? null
    let checkedKing: Square | null = null
    if (chess.inCheck) checkedKing = chess.pieces.find((p) => p.type === 'k' && p.color === chess.turn)?.square ?? null
    return {
      chess,
      mode: this.mode,
      selected: this.selected,
      targets: this.targets,
      pendingPromotion: this.pending,
      inputLocked: this.locked,
      battleActive: this.battle,
      animationMode: this.animationMode,
      computerColor: this.computerColor,
      difficulty: this.difficulty,
      aiStatus: this.aiStatus,
      aiError: this.aiError,
      checkedKing,
      lastMove: last,
      revision: ++this.revision,
    }
  }
}
