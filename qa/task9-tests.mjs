/**
 * Task 009 tests that need no browser and no real engine: the UCI engine client (over a scripted fake
 * transport), the AI player, difficulty settings, and the game session with a controllable computer.
 * Real modules via Vite's SSR loader. Every timing here is explicit, so the results are deterministic.
 */
import { Chess } from 'chess.js'

export async function runTask9NodeTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
  const settle = async () => { for (let i = 0; i < 6; i++) await tick(0) }

  const { StockfishEngine } = await load('/src/engine/ai/StockfishEngine.ts')
  const { AIPlayer, parseUciMove } = await load('/src/engine/ai/AIPlayer.ts')
  const { EngineError } = await load('/src/engine/ai/AIEngineTypes.ts')
  const { DIFFICULTIES, DEFAULT_DIFFICULTY, isDifficulty, difficultyProfile } = await load('/src/engine/ai/AISettings.ts')
  const { GameSession } = await load('/src/game/GameSession.ts')
  const { AnimationPreference } = await load('/src/game/AnimationPreference.ts')

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  // ---------------------------------------------------------------- fake UCI transport
  /**
   * Behaves like a UCI engine. Options: answerMs (delay before bestmove), best(fen) -> move text,
   * noUciok, hang (never answers go), crashOnGo. Records every command.
   */
  function fakeEngineKit(opts = {}) {
    const instances = []
    const factory = () => {
      const t = {
        sent: [], terminated: false, lineH: null, errH: null,
        onLine(h) { this.lineH = h },
        onError(h) { this.errH = h },
        terminate() { this.terminated = true },
        emit(l) { if (!this.terminated) this.lineH?.(l) },
        pendingGo: null,
        send(cmd) {
          this.sent.push(cmd)
          if (this.terminated) return
          if (cmd === 'uci') { if (!opts.noUciok) setTimeout(() => { this.emit('option name Skill Level type spin default 20 min 0 max 20'); this.emit('uciok') }, 0) }
          else if (cmd === 'isready') setTimeout(() => this.emit('readyok'), 0)
          else if (cmd.startsWith('position fen ')) this.fen = cmd.slice('position fen '.length)
          else if (cmd.startsWith('go')) {
            if (opts.crashOnGo) { setTimeout(() => this.errH?.('boom'), 0); return }
            if (opts.hang) return
            const fen = this.fen
            this.pendingGo = setTimeout(() => { this.pendingGo = null; this.emit('info depth 1 score cp 10'); this.emit(`bestmove ${(opts.best ?? (() => 'e2e4'))(fen)} ponder e7e5`) }, opts.answerMs ?? 0)
          } else if (cmd === 'stop') {
            // a real engine answers a stop with its best move so far
            clearTimeout(this.pendingGo); this.pendingGo = null
            setTimeout(() => this.emit(`bestmove ${(opts.best ?? (() => 'a2a3'))(this.fen)}`), opts.stopMs ?? 0)
          }
        },
      }
      instances.push(t)
      return t
    }
    return { factory, instances }
  }
  const req = (fen = START, extra = {}) => ({ fen, skillLevel: 10, depth: 8, moveTimeMs: 500, ...extra })
  const rejection = async (p) => { try { await p; return null } catch (e) { return e } }

  // ============================================================ ENGINE
  setSection('14a UCI engine client')
  {
    const kit = fakeEngineKit()
    const eng = new StockfishEngine(kit.factory)
    check('engine starts idle: not ready, nothing spawned (no worker until needed)', !eng.ready && kit.instances.length === 0)
    await eng.start()
    const t = kit.instances[0]
    check('initialisation: sends uci, waits for uciok, sends isready, waits for readyok, then reports ready', eng.ready && t.sent[0] === 'uci' && t.sent[1] === 'isready', t.sent.join('|'))
    await Promise.all([eng.start(), eng.start()])
    check('start() is idempotent: one engine instance however often it is called', eng.spawns === 1 && kit.instances.length === 1)

    const best = await eng.search(req('8/8/8/8/8/8/8/K1k5 w - - 0 1', { skillLevel: 7, depth: 5, moveTimeMs: 250 }))
    const iPos = t.sent.findIndex((c) => c.startsWith('position fen '))
    const iGo = t.sent.findIndex((c) => c.startsWith('go'))
    const iSkill = t.sent.findIndex((c) => c.startsWith('setoption name Skill Level'))
    check('position synchronisation: the current FEN is sent before go', t.sent[iPos] === 'position fen 8/8/8/8/8/8/8/K1k5 w - - 0 1' && iPos < iGo, t.sent.join('|'))
    check('strength is configured with real UCI controls: Skill Level option, then go with depth and movetime caps', t.sent[iSkill] === 'setoption name Skill Level value 7' && iSkill < iGo && t.sent[iGo] === 'go depth 5 movetime 250', t.sent[iGo])
    check('best-move parsing: "bestmove e2e4 ponder e7e5" resolves with "e2e4"', best === 'e2e4', best)

    const eng2 = new StockfishEngine(fakeEngineKit({ best: () => '(none)' }).factory)
    const noMove = await rejection(eng2.search(req()))
    check('invalid engine output: "bestmove (none)" rejects with a protocol error instead of a move', noMove instanceof EngineError && noMove.kind === 'protocol', noMove?.message)
    eng2.dispose()

    const eng3 = new StockfishEngine(fakeEngineKit({ best: () => '0000' }).factory)
    check('invalid engine output: "bestmove 0000" is rejected too', (await rejection(eng3.search(req())))?.kind === 'protocol')
    eng3.dispose()

    const kitNo = fakeEngineKit({ noUciok: true })
    const engNo = new StockfishEngine(kitNo.factory, { initTimeoutMs: 40 })
    const initFail = await rejection(engNo.start())
    check('UCI readiness: an engine that never says uciok fails to start after the timeout, is not ready, and its worker is terminated', initFail instanceof EngineError && initFail.kind === 'init' && !engNo.ready && kitNo.instances[0].terminated, initFail?.message)
    const kitThrow = new StockfishEngine(() => { throw new Error('no worker support') })
    const spawnFail = await rejection(kitThrow.start())
    check('a factory that throws (no Worker support, blocked script) becomes a clear init error', spawnFail?.kind === 'init' && /could not be started/.test(spawnFail.message), spawnFail?.message)
    eng.dispose()
    engNo.dispose()
  }

  setSection('14b engine cancellation, staleness, failure, restart, shutdown')
  {
    // cancellation
    const kit = fakeEngineKit({ answerMs: 120 })
    const eng = new StockfishEngine(kit.factory)
    await eng.start()
    const t = kit.instances[0]
    const p1 = eng.search(req('fen-A'))
    await tick(10)
    eng.cancel()
    const e1 = await rejection(p1)
    check('cancellation: a running search is rejected at once with kind "cancelled" and the engine is told to stop', e1?.kind === 'cancelled' && t.sent.includes('stop'), e1?.message)
    const p2 = eng.search(req('fen-B'))
    const r2 = await p2
    const goIdx = t.sent.map((c, i) => (c.startsWith('go') ? i : -1)).filter((i) => i >= 0)
    check('stale result rejection: the cancelled search\'s late bestmove (a2a3) is discarded; the next search gets its own answer (e2e4)', r2 === 'e2e4', r2)
    check('searches are serialised: the second go was sent only after the first search\'s bestmove arrived', goIdx.length === 2)
    eng.cancel()
    check('cancel() with nothing running is a no-op and the engine still works afterwards', (await eng.search(req('fen-C'))) === 'e2e4')

    // superseding
    const kitS = fakeEngineKit({ answerMs: 60, best: (fen) => (fen.includes('S2') ? 'g1f3' : 'b1c3') })
    const engS = new StockfishEngine(kitS.factory)
    const a = engS.search(req('S1'))
    await tick(5)
    const b = engS.search(req('S2'))
    const [ea, rb] = [await rejection(a), await b]
    check('a newer search supersedes the older one: the old is rejected (cancelled), the new resolves with the new position\'s answer', ea?.kind === 'cancelled' && rb === 'g1f3', `${ea?.kind} ${rb}`)
    engS.dispose()

    // newGame flag
    const kitG = fakeEngineKit()
    const engG = new StockfishEngine(kitG.factory)
    await engG.search(req(START, { newGame: true }))
    const sentG = kitG.instances[0].sent
    check('a fresh game sends ucinewgame and waits for isready before the search', sentG.indexOf('ucinewgame') > 0 && sentG.indexOf('ucinewgame') < sentG.findIndex((c) => c.startsWith('go')))
    engG.dispose()

    // crash
    const kitC = fakeEngineKit({ crashOnGo: true })
    const engC = new StockfishEngine(kitC.factory)
    const crash = await rejection(engC.search(req()))
    check('worker error handling: a crash during a search rejects it with kind "crash", marks the engine not ready and terminates the worker', crash?.kind === 'crash' && !engC.ready && kitC.instances[0].terminated, crash?.message)
    engC.dispose()

    // restart after failure
    const kitR = fakeEngineKit({ answerMs: 0 })
    const engR = new StockfishEngine(kitR.factory)
    await engR.start()
    kitR.instances[0].errH('worker died')
    await settle()
    check('a worker error after start tears the engine down', !engR.ready && kitR.instances[0].terminated)
    const afterCrash = await engR.search(req())
    check('restart after failure: the next search spawns a fresh worker and succeeds', afterCrash === 'e2e4' && engR.spawns === 2 && kitR.instances.length === 2 && !kitR.instances[1].terminated, `${engR.spawns}`)
    await engR.restart()
    check('restart(): replaces the worker explicitly (old one terminated, new one ready)', engR.spawns === 3 && kitR.instances[1].terminated && engR.ready)

    // hang watchdog
    const kitH = fakeEngineKit({ hang: true })
    const engH = new StockfishEngine(kitH.factory, { searchGraceMs: 40 })
    const hang = await rejection(engH.search(req(START, { moveTimeMs: 20 })))
    check('a search that never answers is failed by the watchdog (kind "timeout") and its worker is thrown away', hang?.kind === 'timeout' && kitH.instances[0].terminated, hang?.message)
    engH.dispose()

    // shutdown
    const kitD = fakeEngineKit({ answerMs: 200 })
    const engD = new StockfishEngine(kitD.factory)
    const pending = engD.search(req())
    await tick(20)
    engD.dispose()
    const disposedErr = await rejection(pending)
    check('shutdown: dispose() terminates the worker and rejects a running search (kind "disposed")', disposedErr?.kind === 'disposed' && kitD.instances[0].terminated && !engD.ready, disposedErr?.message)
    check('after shutdown start() and search() are refused', (await rejection(engD.start()))?.kind === 'disposed' && (await rejection(engD.search(req())))?.kind === 'disposed')
    engR.dispose(); eng.dispose()
  }

  setSection('14c UCI move parsing, AI player and difficulty settings')
  {
    const ok = (s) => { try { return parseUciMove(s) } catch { return null } }
    check('parseUciMove reads a plain move', JSON.stringify(ok('e2e4')) === '{"from":"e2","to":"e4"}')
    check('parseUciMove reads a promotion', JSON.stringify(ok('e7e8q')) === '{"from":"e7","to":"e8","promotion":"q"}' && ok('a2a1n').promotion === 'n')
    const junk = ['', 'e2e9', 'i2e4', 'e2e4x', 'e2', 'e2e4qq', '(none)', '0000', 'E2E4', 'bestmove', 'e7e8k']
    check('parseUciMove rejects malformed text (never reaches chess.js)', junk.every((j) => ok(j) === null), junk.filter((j) => ok(j) !== null).join())

    const sent = []
    const fakeAI = {
      ready: true,
      start: async () => {},
      search: async (r) => { sent.push(r); return 'e7e5' },
      cancel: () => sent.push('cancel'),
      dispose: () => sent.push('dispose'),
    }
    const player = new AIPlayer(fakeAI)
    player.setDifficulty('hard')
    const m1 = await player.requestMove(START, 'b')
    await player.requestMove(START, 'b')
    const prof = difficultyProfile('hard')
    check('AIPlayer forwards the difficulty\'s Skill Level, depth and movetime and returns a parsed MoveRequest', m1.from === 'e7' && sent[0].skillLevel === prof.skillLevel && sent[0].depth === prof.depth && sent[0].moveTimeMs === prof.moveTimeMs)
    check('only the first search after newGame() asks for ucinewgame', sent[0].newGame === true && sent[1].newGame === false)
    player.newGame()
    await player.requestMove(START, 'b')
    check('newGame() makes the next search fresh again', sent[2].newGame === true)
    player.cancel(); player.dispose()
    check('cancel() and dispose() reach the engine', sent.includes('cancel') && sent.includes('dispose'))

    check('five difficulty levels, in order beginner < easy < medium < hard < expert, default Medium', DIFFICULTIES.map((d) => d.level).join() === 'beginner,easy,medium,hard,expert' && DEFAULT_DIFFICULTY === 'medium')
    const mono = (k) => DIFFICULTIES.every((d, i) => i === 0 || d[k] > DIFFICULTIES[i - 1][k])
    check('every level is strictly stronger than the previous one in Skill Level, depth cap and time cap', mono('skillLevel') && mono('depth') && mono('moveTimeMs'))
    check('Skill Level stays inside the engine\'s supported 0-20 range and Expert is full strength (20)', DIFFICULTIES.every((d) => d.skillLevel >= 0 && d.skillLevel <= 20) && DIFFICULTIES.at(-1).skillLevel === 20)
    check('no level claims an Elo rating', DIFFICULTIES.every((d) => !/elo|\d{4}/i.test(d.label + d.hint)))
    check('isDifficulty / difficultyProfile validate input and fall back to Medium', isDifficulty('hard') && !isDifficulty('god') && !isDifficulty(3) && difficultyProfile('nonsense').level === 'medium')
  }

  // ============================================================ SESSION
  /**
   * A computer whose answers the test controls. `script`: function(fen) -> move text|{reject:..}.
   * With manual=true, requests wait until release(); otherwise they answer after `delay` ms.
   */
  function mockComputer(o = {}) {
    const c = {
      ready: o.ready ?? true,
      calls: [], cancels: 0, disposed: false, newGames: 0, difficulties: [], warmUps: 0,
      pending: [],
      async warmUp() { c.warmUps++; if (o.warmDelay) await tick(o.warmDelay); if (o.warmFail) throw new EngineError('init', 'engine missing'); c.ready = true },
      requestMove(fen, color) {
        c.calls.push({ fen, color, difficulty: c.difficulties.at(-1) })
        return new Promise((resolve, reject) => {
          const answer = () => {
            const v = o.script ? o.script(fen, c.calls.length) : null
            if (v && v.reject) return reject(new EngineError('crash', v.reject))
            const move = typeof v === 'string' ? v : firstLegal(fen)
            resolve(toReq(move))
          }
          if (o.manual) c.pending.push({ answer, resolve, reject })
          else setTimeout(answer, o.delay ?? 0)
        })
      },
      cancel() { c.cancels++ },
      newGame() { c.newGames++ },
      setDifficulty(d) { c.difficulties.push(d) },
      dispose() { c.disposed = true },
    }
    return c
  }
  const firstLegal = (fen) => { const m = new Chess(fen).moves({ verbose: true })[0]; return m.from + m.to + (m.promotion ?? '') }
  const toReq = (s) => ({ from: s.slice(0, 2), to: s.slice(2, 4), ...(s[4] ? { promotion: s[4] } : {}) })
  const sessionWith = (comp) => {
    const made = []
    const s = new GameSession(undefined, new AnimationPreference(null), () => { made.push(comp); return comp })
    return { s, made }
  }
  const human = (s, from, to) => { s.clickSquare(from); return s.clickSquare(to) }

  setSection('14d game modes')
  {
    const noAI = new GameSession(undefined, new AnimationPreference(null))
    check('local two-player regression: without a computer factory vs-computer is refused and the game is unchanged', noAI.newGame('vs-computer') === false && noAI.getSnapshot().mode === 'local' && noAI.getSnapshot().computerColor === null)
    human(noAI, 'e2', 'e4'); human(noAI, 'e7', 'e5')
    check('local two-player regression: both colours are played by clicks and no computer status appears', noAI.getSnapshot().chess.history.length === 2 && noAI.getSnapshot().aiStatus === 'idle')

    const compW = mockComputer({ script: () => 'e7e5' })
    const { s: sw } = sessionWith(compW)
    check('newGame(vs-computer, human White) is accepted: the computer plays Black', sw.newGame('vs-computer', { humanColor: 'w' }) && sw.getSnapshot().mode === 'vs-computer' && sw.getSnapshot().computerColor === 'b')
    await settle()
    check('human White: the human moves first; the computer does not move at the start', sw.getSnapshot().chess.history.length === 0 && compW.calls.length === 0)
    check('human White: a human move is answered automatically by the computer', human(sw, 'e2', 'e4') === 'moved')
    await settle()
    const h = sw.getSnapshot().chess.history
    check('AI response: the computer is asked once, with the position after the human move, and its move (e7e5) is played through chess.js', compW.calls.length === 1 && compW.calls[0].fen.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b') && h.length === 2 && h[1].san === 'e5' && h[1].color === 'b', JSON.stringify(h.map((m) => m.san)))
    check('after the reply it is the human\'s turn again and the computer is idle', sw.getSnapshot().chess.turn === 'w' && sw.getSnapshot().aiStatus === 'idle')

    const compB = mockComputer({ script: () => 'e2e4' })
    const { s: sb } = sessionWith(compB)
    sb.newGame('vs-computer', { humanColor: 'b' })
    await settle()
    check('human Black + AI opening move: the computer plays White\'s first move on its own', sb.getSnapshot().computerColor === 'w' && sb.getSnapshot().chess.history.length === 1 && sb.getSnapshot().chess.history[0].san === 'e4' && compB.calls[0].fen === START)
    check('human Black: it is then the human\'s (Black) turn, and the computer made exactly one move', sb.getSnapshot().chess.turn === 'b' && compB.calls.length === 1)
    await settle()
    check('the computer never moves twice in succession', compB.calls.length === 1 && sb.getSnapshot().chess.history.length === 1)

    // turn locking
    const compM = mockComputer({ manual: true })
    const { s: sm } = sessionWith(compM)
    sm.newGame('vs-computer', { humanColor: 'w' })
    human(sm, 'd2', 'd4')
    await settle()
    check('turn locking: while the computer thinks the status is "thinking" and it is its colour\'s turn', sm.getSnapshot().aiStatus === 'thinking' && sm.getSnapshot().chess.turn === 'b' && compM.pending.length === 1)
    const before = sm.getSnapshot().chess.fen
    const clicks = ['e7', 'e5', 'a7', 'a6', 'd4', 'e2'].map((q) => sm.clickSquare(q))
    check('human input during AI thinking: every board click is ignored (no selection, no move)', clicks.every((c) => c === 'ignored') && sm.getSnapshot().selected === null && sm.getSnapshot().chess.fen === before, clicks.join())
    check('human input during AI thinking: choosePromotion has nothing to act on', sm.choosePromotion('q') === false)
    compM.pending[0].answer()
    await settle()
    check('the computer\'s answer is then played, input is back with the human', sm.getSnapshot().chess.history.length === 2 && sm.getSnapshot().aiStatus === 'idle' && sm.clickSquare('c2') === 'selected')

    // result handling
    const compFool = mockComputer({ script: (fen, n) => (n === 1 ? 'f2f3' : 'g2g4') })
    const { s: sf } = sessionWith(compFool)
    sf.newGame('vs-computer', { humanColor: 'b' })
    await settle()
    human(sf, 'e7', 'e5'); await settle()
    human(sf, 'd8', 'h4'); await settle()
    const fool = sf.getSnapshot().chess
    check('checkmate (fool\'s mate): the game ends, the winner is Black, and the computer is not asked to move afterwards', fool.result.over && fool.result.outcome === 'checkmate' && fool.result.winner === 'b' && compFool.calls.length === 2 && sf.getSnapshot().aiStatus === 'idle', JSON.stringify(fool.result))
    check('after checkmate the board refuses input', sf.clickSquare('a2') === 'ignored')

    const compSt = mockComputer()
    const { s: ss } = sessionWith(compSt)
    ss.newGame('vs-computer', { humanColor: 'w' })
    ss.chess.load('k7/8/1K6/2Q5/8/8/8/8 w - - 0 1')
    await settle()
    human(ss, 'c5', 'c7'); await settle()
    check('stalemate: the human stalemates the computer; the game is a drawn stalemate and no move is requested', ss.getSnapshot().chess.result.outcome === 'stalemate' && compSt.calls.length === 0, JSON.stringify(ss.getSnapshot().chess.result))

    const compDr = mockComputer()
    const { s: sd } = sessionWith(compDr)
    sd.newGame('vs-computer', { humanColor: 'w' })
    sd.chess.load('7k/8/8/8/8/8/1n6/K7 w - - 0 1')
    await settle()
    human(sd, 'a1', 'b2'); await settle()
    check('draw (insufficient material): the game ends in a draw and the computer does not move', sd.getSnapshot().chess.result.over && sd.getSnapshot().chess.result.outcome === 'draw' && compDr.calls.length === 0, JSON.stringify(sd.getSnapshot().chess.result))
  }

  setSection('14e chess functionality played by the computer')
  {
    const playAs = async (fen, uci, humanColor = 'b') => {
      const comp = mockComputer({ script: () => uci })
      const { s } = sessionWith(comp)
      s.newGame('vs-computer', { humanColor })
      s.chess.load(fen)
      await settle()
      return { s, comp, last: s.getSnapshot().chess.history.at(-1), st: s.getSnapshot() }
    }
    let r = await playAs('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')
    check('AI castling: king side castling is played (flags k, king on g1, rook on f1)', r.last?.flags.includes('k') && r.s.chess.pieceAt('g1')?.type === 'k' && r.s.chess.pieceAt('f1')?.type === 'r', r.last?.san)
    r = await playAs('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')
    check('AI en passant: the capture is played (flag e, the d5 pawn removed)', r.last?.flags.includes('e') && r.s.chess.pieceAt('d5') === null && r.s.chess.pieceAt('d6')?.color === 'w', r.last?.san)
    r = await playAs('7k/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7e8q')
    check('AI promotion: e7e8q promotes to a queen', r.last?.promotion === 'q' && r.s.chess.pieceAt('e8')?.type === 'q', r.last?.san)
    r = await playAs('r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8')
    check('AI capture: the rook takes the rook (captured piece recorded)', r.last?.captured === 'r' && r.s.chess.pieceAt('a8')?.color === 'w', r.last?.san)
    r = await playAs('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8')
    check('AI check: the computer\'s move gives check and the human is told', r.st.chess.inCheck && r.st.chess.turn === 'b' && r.st.checkedKing === 'e8')
    r = await playAs('6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1', 'e1e8')
    check('AI checkmate: the computer mates; the game is over with White the winner and nothing more is requested', r.st.chess.result.over && r.st.chess.result.winner === 'w' && r.comp.calls.length === 1, JSON.stringify(r.st.chess.result))

    // the move still has to be legal for chess.js
    const bad = await playAs('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a9'.replace('a9', 'h8'))
    check('no illegal AI move: an illegal proposal (a1h8) is rejected by chess.js, the position is untouched, and the failure is reported', bad.st.chess.history.length === 0 && bad.st.aiStatus === 'error' && /illegal/.test(bad.st.aiError ?? ''), bad.st.aiError)
    const noPromo = await playAs('7k/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7e8')
    check('no illegal AI move: a promotion without a piece is rejected by chess.js', noPromo.st.chess.history.length === 0 && noPromo.st.aiStatus === 'error')
    const wrongSide = await playAs('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'e8e7')
    check('no illegal AI move: moving the other side\'s piece is rejected', wrongSide.st.chess.history.length === 0 && wrongSide.st.aiStatus === 'error')
  }

  setSection('14f game lifecycle: cancel, undo, restart, new game, modes, failure')
  {
    // restart during thinking
    const c1 = mockComputer({ manual: true })
    const { s: s1 } = sessionWith(c1)
    s1.newGame('vs-computer', { humanColor: 'w' })
    human(s1, 'e2', 'e4'); await settle()
    const cancelsBefore = c1.cancels
    s1.restart()
    await settle()
    check('restart during AI thinking: the search is cancelled and the status resets', c1.cancels > cancelsBefore && s1.getSnapshot().aiStatus === 'idle' && s1.getSnapshot().chess.history.length === 0)
    c1.pending[0].answer() // the old search answers anyway (a worker can be late)
    await settle()
    check('restart during AI thinking: the late answer from the old search is NOT executed', s1.getSnapshot().chess.history.length === 0 && s1.getSnapshot().chess.fen === START, s1.getSnapshot().chess.fen)
    check('restart keeps the game mode, colours and difficulty (human White: no opening request)', s1.getSnapshot().computerColor === 'b' && c1.calls.length === 1)

    // undo during thinking
    const c2 = mockComputer({ manual: true })
    const { s: s2 } = sessionWith(c2)
    s2.newGame('vs-computer', { humanColor: 'w' })
    human(s2, 'e2', 'e4'); await settle()
    const ok2 = s2.undo()
    await settle()
    check('undo during AI thinking: cancels the search and takes back the human\'s move (one ply)', ok2 && c2.cancels > 0 && s2.getSnapshot().chess.history.length === 0 && s2.getSnapshot().chess.turn === 'w' && s2.getSnapshot().aiStatus === 'idle')
    c2.pending[0].answer(); await settle()
    check('undo during AI thinking: the stale answer is discarded and the engine is not asked again', s2.getSnapshot().chess.fen === START && c2.calls.length === 1)

    // undo after the computer replied
    const c3 = mockComputer({ script: (fen, n) => (n === 1 ? 'e7e5' : 'd7d5') })
    const { s: s3 } = sessionWith(c3)
    s3.newGame('vs-computer', { humanColor: 'w' })
    human(s3, 'e2', 'e4'); await settle()
    human(s3, 'd2', 'd4'); await settle()
    const four = s3.getSnapshot().chess.history.length
    s3.undo(); await settle()
    check('undo against the computer takes back BOTH the computer\'s reply and the human move before it', four === 4 && s3.getSnapshot().chess.history.length === 2 && s3.getSnapshot().chess.turn === 'w', JSON.stringify(s3.getSnapshot().chess.history.map((m) => m.san)))
    check('after such an undo the engine is not asked to move (it is the human\'s turn) and the position is deterministic', c3.calls.length === 2 && s3.getSnapshot().chess.fen.startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w') && c3.calls.length === 2)
    s3.undo(); await settle()
    check('a second undo returns to the initial position', s3.getSnapshot().chess.history.length === 0 && s3.getSnapshot().chess.fen === START && !s3.getSnapshot().chess.canUndo)

    // undo of the opening move when the human plays Black
    const c4 = mockComputer({ script: () => 'd2d4' })
    const { s: s4 } = sessionWith(c4)
    s4.newGame('vs-computer', { humanColor: 'b' })
    await settle()
    const opened = s4.getSnapshot().chess.history.length
    s4.undo()
    await settle()
    check('undo with only the computer\'s opening on the board: the initial position is restored and the computer opens again (it is White\'s turn)', opened === 1 && c4.calls.length === 2 && s4.getSnapshot().chess.history.length === 1 && s4.getSnapshot().chess.history[0].san === 'd4')
    const noop = new GameSession(undefined, new AnimationPreference(null), () => mockComputer())
    noop.newGame('vs-computer', { humanColor: 'w' })
    check('undo with nothing to undo does nothing', noop.undo() === false)

    // local undo unchanged
    const loc = new GameSession(undefined, new AnimationPreference(null))
    human(loc, 'e2', 'e4'); human(loc, 'e7', 'e5')
    loc.undo()
    check('local two-player undo is unchanged: exactly one move', loc.getSnapshot().chess.history.length === 1 && loc.getSnapshot().chess.turn === 'b')

    // new game during thinking
    const c5 = mockComputer({ manual: true })
    const { s: s5 } = sessionWith(c5)
    s5.newGame('vs-computer', { humanColor: 'w' })
    human(s5, 'e2', 'e4'); await settle()
    s5.newGame('vs-computer', { humanColor: 'b' })
    await settle()
    check('new game during AI thinking: the old search is cancelled and a new one starts for the NEW game (computer now opens as White)', c5.cancels > 0 && c5.calls.length === 2 && c5.calls[1].fen === START && s5.getSnapshot().computerColor === 'w')
    c5.pending[0].answer() // the OLD search answers (e7e5-like proposal for the old position)
    await settle()
    check('new game during AI thinking: the old answer is not executed', s5.getSnapshot().chess.history.length === 0)
    c5.pending[1].answer(); await settle()
    check('new game: the new search\'s answer is played as the opening move', s5.getSnapshot().chess.history.length === 1 && s5.getSnapshot().chess.history[0].color === 'w')
    check('new game resets selection, pending promotion, result and error state', s5.getSnapshot().selected === null && s5.getSnapshot().pendingPromotion === null && s5.getSnapshot().aiError === null && !s5.getSnapshot().chess.result.over)

    // difficulty
    const c6 = mockComputer({ manual: true })
    const { s: s6 } = sessionWith(c6)
    s6.newGame('vs-computer', { humanColor: 'w', difficulty: 'easy' })
    check('difficulty is chosen at game start', s6.getSnapshot().difficulty === 'easy' && c6.difficulties.at(-1) === 'easy')
    check('difficulty change: accepted, published, forwarded to the computer', s6.setDifficulty('expert') && s6.getSnapshot().difficulty === 'expert' && c6.difficulties.at(-1) === 'expert')
    check('difficulty change: an unknown level is refused', s6.setDifficulty('godlike') === false && s6.getSnapshot().difficulty === 'expert')
    human(s6, 'e2', 'e4'); await settle()
    check('the changed difficulty applies to the next search', c6.calls[0].difficulty === 'expert')
    let pubs = 0
    s6.subscribe(() => pubs++)
    s6.setDifficulty('expert')
    check('setting the difficulty it already has publishes nothing', pubs === 0)

    // mode change
    const c7 = mockComputer({ manual: true })
    const { s: s7 } = sessionWith(c7)
    s7.newGame('vs-computer', { humanColor: 'w' })
    human(s7, 'e2', 'e4'); await settle()
    s7.newGame('local')
    await settle()
    check('mode change vs-computer -> local: the search is cancelled, the computer is released, status resets', c7.cancels > 0 && c7.disposed && s7.getSnapshot().mode === 'local' && s7.getSnapshot().computerColor === null && s7.getSnapshot().aiStatus === 'idle')
    c7.pending[0].answer(); await settle()
    check('mode change: the stale computer answer is not executed and both colours are human again', s7.getSnapshot().chess.history.length === 0 && human(s7, 'e2', 'e4') === 'moved' && human(s7, 'e7', 'e5') === 'moved')
    s7.newGame('vs-computer', { humanColor: 'w' })
    check('mode change local -> vs-computer works again (a fresh computer is created on demand)', s7.getSnapshot().mode === 'vs-computer')

    // playLocally keeps the position
    const c8 = mockComputer({ script: () => 'e7e5' })
    const { s: s8 } = sessionWith(c8)
    s8.newGame('vs-computer', { humanColor: 'w' })
    human(s8, 'e2', 'e4'); await settle()
    const fen8 = s8.getSnapshot().chess.fen
    s8.playLocally()
    check('playLocally(): continues the same position as a two-player game', s8.getSnapshot().mode === 'local' && s8.getSnapshot().chess.fen === fen8 && c8.disposed)

    // engine failure recovery
    let n = 0
    const c9 = mockComputer({ script: () => (++n === 1 ? { reject: 'Stockfish crashed' } : 'e7e5') })
    const { s: s9 } = sessionWith(c9)
    s9.newGame('vs-computer', { humanColor: 'w' })
    human(s9, 'e2', 'e4'); await settle()
    check('engine failure: the game shows an error with the reason, the position is untouched, no move was made for the computer', s9.getSnapshot().aiStatus === 'error' && /crashed/.test(s9.getSnapshot().aiError) && s9.getSnapshot().chess.history.length === 1)
    s9.retryComputer(); await settle()
    check('engine failure recovery: Retry asks again and the game continues', s9.getSnapshot().aiStatus === 'idle' && s9.getSnapshot().chess.history.length === 2 && c9.calls.length === 2)
    const c10 = mockComputer({ script: () => ({ reject: 'dead' }) })
    const { s: s10 } = sessionWith(c10)
    s10.newGame('vs-computer', { humanColor: 'w' })
    human(s10, 'e2', 'e4'); await settle()
    s10.playLocally()
    check('engine failure: "play two-player instead" clears the error and unlocks both colours', s10.getSnapshot().aiStatus === 'idle' && s10.getSnapshot().aiError === null && human(s10, 'e7', 'e5') === 'moved')
    await settle()
    check('a failed computer is not asked again in a loop', c10.calls.length === 1)

    const c11 = mockComputer({ warmFail: true, ready: false })
    const { s: s11 } = sessionWith(c11)
    s11.newGame('vs-computer', { humanColor: 'b' })
    await settle()
    check('engine initialisation failure (human Black, computer must open): reported as an error, not a hang; retry warms up again', s11.getSnapshot().aiStatus === 'error' && /engine missing/.test(s11.getSnapshot().aiError) && c11.warmUps === 1)
    s11.retryComputer(); await settle()
    check('initialisation failure: retry runs the warm-up again and can fail again without looping', c11.warmUps === 2 && s11.getSnapshot().aiStatus === 'error')

    // engine initialisation is reported separately from thinking, and publishes only on real changes
    const c12 = mockComputer({ ready: false, warmDelay: 20, delay: 10 })
    const { s: s12 } = sessionWith(c12)
    const seen = []
    s12.subscribe((snap) => { if (seen.at(-1) !== snap.aiStatus) seen.push(snap.aiStatus) })
    let publishes = 0
    s12.subscribe(() => publishes++)
    s12.newGame('vs-computer', { humanColor: 'b' })
    await tick(120)
    check('first use: status goes initializing -> thinking -> idle (engine start is separate from thinking)', seen.join() === 'idle,initializing,thinking,idle' || seen.join() === 'initializing,thinking,idle', seen.join())
    check('a whole computer turn publishes only a handful of snapshots (no per-engine-line updates)', publishes <= 7, String(publishes))

    // AI waits for a battle animation
    const c13 = mockComputer({ script: () => 'e7e5' })
    const { s: s13 } = sessionWith(c13)
    s13.newGame('vs-computer', { humanColor: 'w' })
    s13.setInputLocked(true) // a battle starts
    s13.chess.tryMove({ from: 'e2', to: 'e4' })
    await settle(); await tick(20)
    check('AI move after battle: while an animation holds the input lock the computer is NOT asked', c13.calls.length === 0 && s13.getSnapshot().chess.history.length === 1)
    s13.setInputLocked(false)
    await settle()
    check('AI move after battle: as soon as the animation ends the computer replies', c13.calls.length === 1 && s13.getSnapshot().chess.history.length === 2)
    s13.setInputLocked(true)
    s13.chess.tryMove({ from: 'd2', to: 'd4' })
    s13.undo(); await settle()
    s13.setInputLocked(false); await settle()
    check('a lock released after the position changed does not trigger an outdated request', c13.calls.length === 1 && s13.getSnapshot().chess.turn === 'w')

    // stale fen: the game changed behind the computer's back
    const c14 = mockComputer({ manual: true })
    const { s: s14 } = sessionWith(c14)
    s14.newGame('vs-computer', { humanColor: 'w' })
    human(s14, 'e2', 'e4'); await settle()
    s14.chess.undo(); s14.chess.tryMove({ from: 'd2', to: 'd4' }) // bypass the session entirely
    await settle()
    c14.pending[0].answer(); await settle()
    check('stale result rejection: an answer for a position that no longer exists is never executed', c14.calls.length >= 2 && s14.getSnapshot().chess.history.length === 1 && c14.calls[0].fen !== c14.calls[1].fen)
    c14.pending[1]?.answer(); await settle()
    check('...and the computer then answers the CURRENT position', s14.getSnapshot().chess.history.length === 2 && s14.getSnapshot().chess.history[0].san === 'd4')

    // dispose
    const c15 = mockComputer({ manual: true })
    const { s: s15 } = sessionWith(c15)
    s15.newGame('vs-computer', { humanColor: 'w' })
    human(s15, 'e2', 'e4'); await settle()
    s15.dispose()
    c15.pending[0].answer(); await settle()
    check('session dispose(): cancels and releases the computer; a late answer is ignored', c15.disposed && s15.getSnapshot().chess.history.length === 1 && s15.getSnapshot().mode === 'local')
  }
}
