import type { Color, MoveRequest } from '../chess/ChessTypes'
import { EngineError } from './AIEngineTypes'
import type { ChessAI, ComputerPlayer } from './AIEngineTypes'
import { DEFAULT_DIFFICULTY, difficultyProfile } from './AISettings'
import { StockfishEngine } from './StockfishEngine'
import { createWorkerTransport } from './StockfishWorker'

const UCI_MOVE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/

/**
 * Turns the engine's text into a MoveRequest, or throws. Anything that is not
 * a well-formed UCI move is rejected here; whether the move is LEGAL is then
 * decided by chess.js when the session plays it, exactly as for a human click.
 */
export function parseUciMove(text: string): MoveRequest {
  const match = UCI_MOVE.exec(text.trim())
  if (!match) throw new EngineError('protocol', `The engine returned an unreadable move: "${text.slice(0, 20)}"`)
  const [, from, to, promotion] = match
  return { from: from as MoveRequest['from'], to: to as MoveRequest['to'], ...(promotion ? { promotion: promotion as MoveRequest['promotion'] } : {}) }
}

/**
 * The computer opponent: asks an engine for a move in a position and returns
 * it as a proposal. It owns difficulty and the "fresh game" flag; it never
 * touches the game or the scene.
 */
export class AIPlayer implements ComputerPlayer {
  private readonly engine: ChessAI
  private difficulty: string = DEFAULT_DIFFICULTY
  private fresh = true

  constructor(engine: ChessAI) {
    this.engine = engine
  }

  get ready(): boolean {
    return this.engine.ready
  }

  warmUp(): Promise<void> {
    return this.engine.start()
  }

  async requestMove(fen: string, _color: Color): Promise<MoveRequest> {
    const profile = difficultyProfile(this.difficulty)
    const best = await this.engine.search({
      fen,
      skillLevel: profile.skillLevel,
      depth: profile.depth,
      moveTimeMs: profile.moveTimeMs,
      newGame: this.fresh,
    })
    this.fresh = false
    return parseUciMove(best)
  }

  cancel(): void {
    this.engine.cancel()
  }

  newGame(): void {
    this.fresh = true
  }

  setDifficulty(level: string): void {
    this.difficulty = level
  }

  dispose(): void {
    this.engine.dispose()
  }
}

/** The production computer player: Stockfish in a Web Worker. Nothing is started until it is first needed. */
export function createStockfishPlayer(): ComputerPlayer {
  return new AIPlayer(new StockfishEngine(() => createWorkerTransport()))
}
