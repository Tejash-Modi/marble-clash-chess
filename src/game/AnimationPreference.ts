/**
 * How much cinematic animation the player wants for moves.
 *
 *  - full:    the complete capture battle (about 3-4 s)
 *  - reduced: a short, readable capture (about 1 s)
 *  - off:     moves and captures resolve immediately; no animation work at all
 *
 * The preference never touches chess: all three produce the identical game.
 */
export type AnimationMode = 'full' | 'reduced' | 'off'

export const ANIMATION_MODES: ReadonlyArray<{ readonly mode: AnimationMode; readonly label: string; readonly hint: string }> = [
  { mode: 'full', label: 'Full', hint: 'Cinematic battles (3-4 s)' },
  { mode: 'reduced', label: 'Reduced', hint: 'Short battles (about 1 s)' },
  { mode: 'off', label: 'Off', hint: 'Captures resolve instantly' },
]

export const DEFAULT_ANIMATION_MODE: AnimationMode = 'full'

export function isAnimationMode(value: unknown): value is AnimationMode {
  return value === 'full' || value === 'reduced' || value === 'off'
}

/** Minimal storage the preference needs (a subset of the Web Storage API). */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const ANIMATION_MODE_KEY = 'ascii-chess.animation-mode'

/**
 * Reads and writes the preference. Storage can be missing (Node, private
 * windows) or throw (quota, blocked site data), so every access is guarded and
 * the game simply falls back to the default.
 */
export class AnimationPreference {
  private readonly store: KeyValueStore | null

  constructor(store: KeyValueStore | null = browserStore()) {
    this.store = store
  }

  load(): AnimationMode {
    try {
      const raw = this.store?.getItem(ANIMATION_MODE_KEY)
      return isAnimationMode(raw) ? raw : DEFAULT_ANIMATION_MODE
    } catch {
      return DEFAULT_ANIMATION_MODE
    }
  }

  save(mode: AnimationMode): void {
    try {
      this.store?.setItem(ANIMATION_MODE_KEY, mode)
    } catch {
      /* not persisted; the choice still applies for this session */
    }
  }
}

function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
