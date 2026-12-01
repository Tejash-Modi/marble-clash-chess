/**
 * Difficulty levels. Each is a combination of real Stockfish controls:
 *  - Skill Level (UCI option, 0-20): makes the engine deliberately choose
 *    weaker moves at lower values.
 *  - depth: a cap on search depth in plies.
 *  - movetime: a cap on thinking time in ms (whichever cap is hit first ends the search).
 * They are NOT rated Elo values; they only order the levels by strength.
 */
export type Difficulty = 'beginner' | 'easy' | 'medium' | 'hard' | 'expert'

export interface DifficultyProfile {
  readonly level: Difficulty
  readonly label: string
  readonly hint: string
  readonly skillLevel: number
  readonly depth: number
  readonly moveTimeMs: number
}

export const DIFFICULTIES: readonly DifficultyProfile[] = [
  { level: 'beginner', label: 'Beginner', hint: 'Plays quickly and makes many mistakes', skillLevel: 0, depth: 2, moveTimeMs: 150 },
  { level: 'easy', label: 'Easy', hint: 'Shallow search, still makes mistakes', skillLevel: 4, depth: 5, moveTimeMs: 300 },
  { level: 'medium', label: 'Medium', hint: 'Balanced', skillLevel: 10, depth: 8, moveTimeMs: 700 },
  { level: 'hard', label: 'Hard', hint: 'Deeper search, rarely errs', skillLevel: 16, depth: 14, moveTimeMs: 1200 },
  { level: 'expert', label: 'Expert', hint: 'Full strength, thinks up to 2.5 s per move', skillLevel: 20, depth: 40, moveTimeMs: 2500 },
]

export const DEFAULT_DIFFICULTY: Difficulty = 'medium'

export function isDifficulty(value: unknown): value is Difficulty {
  return DIFFICULTIES.some((d) => d.level === value)
}

export function difficultyProfile(level: string): DifficultyProfile {
  return DIFFICULTIES.find((d) => d.level === level) ?? DIFFICULTIES[2]!
}
