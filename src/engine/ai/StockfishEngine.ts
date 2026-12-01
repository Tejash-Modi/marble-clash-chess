import { EngineError } from './AIEngineTypes'
import type { ChessAI, EngineTransport, SearchRequest, TransportFactory } from './AIEngineTypes'

export interface StockfishEngineOptions {
  /** Max wait for the uci/isready handshake (ms). */
  readonly initTimeoutMs?: number
  /** Extra time beyond a search's own movetime before it is declared hung (ms). */
  readonly searchGraceMs?: number
  /** Max wait for a stopped search to report its bestmove (ms). */
  readonly stopTimeoutMs?: number
}

interface ActiveSearch {
  readonly id: number
  /** `go` has been sent, so a bestmove is owed by the engine. */
  sent: boolean
  readonly resolve: (move: string) => void
  readonly reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout> | null
}

interface LineWaiter {
  readonly test: (line: string) => boolean
  readonly resolve: () => void
  readonly reject: (error: Error) => void
  readonly timer: ReturnType<typeof setTimeout>
}

/**
 * A UCI client over an EngineTransport (a Stockfish Web Worker in the app).
 *
 * Guarantees
 *  - At most one engine instance and one search at a time.
 *  - Searches are serialised the UCI way: after `stop`, the next `go` is sent
 *    only once the stopped search's `bestmove` has arrived, so a late answer
 *    can never be taken for the next search's result.
 *  - A cancelled or superseded search is rejected immediately with a
 *    'cancelled' EngineError; its eventual bestmove is discarded.
 *  - A crash, load failure, protocol failure or hang tears the worker down and
 *    rejects whatever was waiting; the next `start()` / `search()` spawns a
 *    fresh engine (restart after failure).
 *  - It never reasons about chess; it only forwards a FEN and returns the
 *    move text. Validation is the caller's job.
 */
export class StockfishEngine implements ChessAI {
  private readonly factory: TransportFactory
  private readonly initTimeoutMs: number
  private readonly searchGraceMs: number
  private readonly stopTimeoutMs: number

  private transport: EngineTransport | null = null
  private starting: Promise<void> | null = null
  private isReady = false
  private disposed = false
  private active: ActiveSearch | null = null
  private searchSeq = 0
  /** A `go` was sent and its `bestmove` has not arrived yet. */
  private awaitingBestmove = false
  private idleWaiters: Array<() => void> = []
  private readonly lineWaiters = new Set<LineWaiter>()

  /** Engines spawned over the lifetime of this object (1 normally; more means restarts). */
  spawns = 0

  constructor(factory: TransportFactory, options: StockfishEngineOptions = {}) {
    this.factory = factory
    this.initTimeoutMs = options.initTimeoutMs ?? 20000
    this.searchGraceMs = options.searchGraceMs ?? 8000
    this.stopTimeoutMs = options.stopTimeoutMs ?? 3000
  }

  get ready(): boolean {
    return this.isReady
  }

  start(): Promise<void> {
    if (this.disposed) return Promise.reject(new EngineError('disposed', 'The engine was shut down'))
    if (this.isReady) return Promise.resolve()
    if (!this.starting) {
      const attempt = this.boot()
      this.starting = attempt
      // Clear the shared promise once settled so a failed start can be retried.
      const clear = (): void => {
        if (this.starting === attempt) this.starting = null
      }
      attempt.then(clear, clear)
    }
    return this.starting
  }

  search(request: SearchRequest): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      if (this.active) this.cancel() // a newer search supersedes the old one
      const id = ++this.searchSeq
      const entry: ActiveSearch = { id, sent: false, resolve, reject, timer: null }
      this.active = entry
      void this.run(entry, request).catch((error: unknown) => {
        if (this.active === entry) this.active = null
        this.clearTimer(entry)
        reject(error instanceof Error ? error : new EngineError('protocol', String(error)))
      })
    })
  }

  cancel(): void {
    const entry = this.active
    if (!entry) return
    this.active = null
    this.clearTimer(entry)
    if (entry.sent) this.transport?.send('stop') // the engine will still owe a bestmove; it is discarded
    entry.reject(new EngineError('cancelled', 'The search was cancelled'))
  }

  /** Throws the worker away and starts a fresh one. */
  async restart(): Promise<void> {
    this.teardown(new EngineError('crash', 'The engine was restarted'))
    return this.start()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.teardown(new EngineError('disposed', 'The engine was shut down'))
  }

  // --- internals ----------------------------------------------------------

  private async boot(): Promise<void> {
    let transport: EngineTransport
    try {
      transport = this.factory()
    } catch (error) {
      throw new EngineError('init', `The chess engine could not be started: ${messageOf(error)}`)
    }
    this.spawns++
    this.transport = transport
    transport.onLine((line) => {
      if (this.transport === transport) this.handleLine(line)
    })
    transport.onError((message) => {
      if (this.transport === transport) this.teardown(new EngineError('crash', `The chess engine stopped: ${message}`))
    })
    try {
      transport.send('uci')
      await this.waitForLine((l) => l === 'uciok', this.initTimeoutMs, 'The chess engine did not respond (uci)')
      transport.send('isready')
      await this.waitForLine((l) => l === 'readyok', this.initTimeoutMs, 'The chess engine did not become ready')
    } catch (error) {
      if (this.transport === transport) this.teardown(error instanceof EngineError ? error : new EngineError('init', messageOf(error)))
      throw error instanceof EngineError && error.kind !== 'timeout' ? error : new EngineError('init', messageOf(error))
    }
    if (this.transport !== transport) throw new EngineError('crash', 'The chess engine stopped while starting')
    this.isReady = true
  }

  private async run(entry: ActiveSearch, request: SearchRequest): Promise<void> {
    await this.start()
    this.assertCurrent(entry)
    await this.untilIdle()
    this.assertCurrent(entry)
    const t = this.transport
    if (!t) throw new EngineError('crash', 'The chess engine is not running')
    if (request.newGame) {
      t.send('ucinewgame')
      t.send('isready')
      await this.waitForLine((l) => l === 'readyok', this.stopTimeoutMs, 'The chess engine did not become ready')
      this.assertCurrent(entry)
    }
    t.send(`setoption name Skill Level value ${Math.max(0, Math.min(20, Math.round(request.skillLevel)))}`)
    t.send(`position fen ${request.fen}`)
    entry.sent = true
    this.awaitingBestmove = true
    entry.timer = setTimeout(() => {
      if (this.active !== entry) return
      this.teardown(new EngineError('timeout', 'The chess engine took too long to answer'))
    }, request.moveTimeMs + this.searchGraceMs)
    t.send(`go depth ${Math.max(1, Math.round(request.depth))} movetime ${Math.max(10, Math.round(request.moveTimeMs))}`)
  }

  private assertCurrent(entry: ActiveSearch): void {
    if (this.active !== entry) throw new EngineError('cancelled', 'The search was cancelled')
  }

  private handleLine(line: string): void {
    for (const waiter of [...this.lineWaiters]) {
      if (waiter.test(line)) {
        this.lineWaiters.delete(waiter)
        clearTimeout(waiter.timer)
        waiter.resolve()
      }
    }
    if (!line.startsWith('bestmove')) return
    this.awaitingBestmove = false
    const idle = this.idleWaiters
    this.idleWaiters = []
    for (const wake of idle) wake()
    const entry = this.active
    if (!entry || !entry.sent) return // the answer to a cancelled search: discard
    this.active = null
    this.clearTimer(entry)
    const move = line.split(/\s+/)[1]
    if (!move || move === '(none)' || move === '0000') {
      entry.reject(new EngineError('protocol', 'The engine found no move'))
      return
    }
    entry.resolve(move)
  }

  /** Resolves when no `go` is outstanding. A stopped search that never answers restarts the engine. */
  private untilIdle(): Promise<void> {
    if (!this.awaitingBestmove) return Promise.resolve()
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.teardown(new EngineError('timeout', 'The chess engine did not stop'))
        reject(new EngineError('timeout', 'The chess engine did not stop'))
      }, this.stopTimeoutMs)
      this.idleWaiters.push(() => {
        clearTimeout(timer)
        resolve()
      })
    })
  }

  private waitForLine(test: (line: string) => boolean, timeoutMs: number, timeoutMessage: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const waiter: LineWaiter = {
        test,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.lineWaiters.delete(waiter)
          reject(new EngineError('timeout', timeoutMessage))
        }, timeoutMs),
      }
      this.lineWaiters.add(waiter)
    })
  }

  private clearTimer(entry: ActiveSearch): void {
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = null
  }

  /** Drops the worker and rejects everything waiting on it. The next start() spawns a new one. */
  private teardown(error: EngineError): void {
    const transport = this.transport
    this.transport = null
    this.isReady = false
    this.awaitingBestmove = false
    this.starting = null
    transport?.terminate()
    const entry = this.active
    this.active = null
    if (entry) {
      this.clearTimer(entry)
      entry.reject(error)
    }
    for (const waiter of [...this.lineWaiters]) {
      clearTimeout(waiter.timer)
      waiter.reject(error)
    }
    this.lineWaiters.clear()
    const idle = this.idleWaiters
    this.idleWaiters = []
    for (const wake of idle) wake()
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
