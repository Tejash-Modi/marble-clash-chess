import type { Color } from '../engine/chess/ChessTypes'
import { DEFAULT_DIFFICULTY, isDifficulty } from '../engine/ai/AISettings'
import type { Difficulty } from '../engine/ai/AISettings'
import { DEFAULT_ANIMATION_MODE, isAnimationMode } from './AnimationPreference'
import type { GameSession } from './GameSession'
import type { AnimationMode } from './AnimationPreference'
import { isVisualMode } from './modes/ModeConfig'
import type { VisualModeId } from './modes/ModeConfig'

/** What the lobby collects before a game starts. */
export interface GameSetup {
  readonly visual: VisualModeId
  readonly opponent: 'local' | 'computer'
  /** The human's colour against the computer; 'random' is resolved when the game starts. */
  readonly color: 'w' | 'b' | 'random'
  readonly difficulty: Difficulty
  readonly animation: AnimationMode
}

export const DEFAULT_SETUP: GameSetup = {
  visual: 'classic',
  opponent: 'computer',
  color: 'w',
  difficulty: DEFAULT_DIFFICULTY,
  animation: DEFAULT_ANIMATION_MODE,
}

export const SETUP_KEY = 'ascii-chess.setup'

/** Resolves 'random' to a real colour with an injectable random source (tests pass a fixed one). */
export function resolveColor(choice: GameSetup['color'], random: () => number = Math.random): Color {
  if (choice === 'w' || choice === 'b') return choice
  return random() < 0.5 ? 'w' : 'b'
}

/** Validates untrusted data (storage, URL) into a setup, falling back field by field. */
export function sanitizeSetup(raw: unknown): GameSetup {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return {
    visual: isVisualMode(o['visual']) ? o['visual'] : DEFAULT_SETUP.visual,
    opponent: o['opponent'] === 'local' || o['opponent'] === 'computer' ? o['opponent'] : DEFAULT_SETUP.opponent,
    color: o['color'] === 'w' || o['color'] === 'b' || o['color'] === 'random' ? o['color'] : DEFAULT_SETUP.color,
    difficulty: isDifficulty(o['difficulty']) ? o['difficulty'] : DEFAULT_SETUP.difficulty,
    animation: isAnimationMode(o['animation']) ? o['animation'] : DEFAULT_SETUP.animation,
  }
}

interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * Remembers the lobby's last choices (guarded storage, like the animation
 * preference) and hands the chosen setup to the game screen. The pending setup
 * is held in memory only: it applies to the game that Start creates; reloading
 * the play page starts a default game.
 */
export class SetupStore {
  private readonly store: KeyValueStore | null
  private pending: GameSetup | null = null

  constructor(store: KeyValueStore | null = browserStore()) {
    this.store = store
  }

  /** The last-used lobby choices (defaults when nothing valid is stored). */
  load(): GameSetup {
    try {
      const raw = this.store?.getItem(SETUP_KEY)
      return sanitizeSetup(raw ? JSON.parse(raw) : null)
    } catch {
      return DEFAULT_SETUP
    }
  }

  save(setup: GameSetup): void {
    try {
      this.store?.setItem(SETUP_KEY, JSON.stringify(setup))
    } catch {
      /* not remembered; the choice still applies to this game */
    }
  }

  /** The lobby's Start: remember the choices and hand them to the game screen. */
  begin(setup: GameSetup): void {
    this.save(setup)
    this.pending = setup
  }

  /** The setup for the game that is starting, or null for a default game (direct visit). */
  peek(): GameSetup | null {
    return this.pending
  }

  clear(): void {
    this.pending = null
  }
}

/** The app-wide store. */
export const setupStore = new SetupStore()

/**
 * Starts the game the lobby configured: animation preference, opponent, colour
 * and difficulty, on the one GameSession. A direct visit (no setup) leaves the
 * default local game.
 */
export function applySetup(session: GameSession, setup: GameSetup, random: () => number = Math.random): void {
  session.setAnimationMode(setup.animation)
  if (setup.opponent === 'computer') {
    session.newGame('vs-computer', { humanColor: resolveColor(setup.color, random), difficulty: setup.difficulty })
  } else {
    session.newGame('local')
  }
}
