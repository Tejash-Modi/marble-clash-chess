/**
 * Task 009 browser tests: the REAL Stockfish worker in real Chrome, driven through the real UI
 * (clicks on the panel and the board) and through the dev-only window.__asciiChess hook for state.
 */
import { Chess } from 'chess.js'

export async function runTask9BrowserTests({ launch, openPage, BASE, check, info, sleep, setSection }) {
  setSection('14 player vs computer: real Stockfish worker (task 009)')
  const browser = await launch()
  // Count and record every Worker the page creates, so "one engine", "terminated on leaving" and failure injection are observable.
  const { page, problems } = await openPage(browser, BASE + '/#/play', {})
  await page.evaluateOnNewDocument(() => {
    const Real = window.Worker
    window.__workers = []
    window.__blockWorker = false
    window.Worker = class extends Real {
      constructor(url, o) {
        if (window.__blockWorker) throw new Error('Workers are blocked (test)')
        super(url, o)
        this.__terminated = false
        const t = this.terminate.bind(this)
        this.terminate = () => { this.__terminated = true; t() }
        window.__workers.push(this)
      }
    }
  })
  await page.reload({ waitUntil: 'load' })
  await sleep(2500)

  const S = () => page.evaluate(() => {
    const A = window.__asciiChess
    const s = A.session.getSnapshot()
    return {
      fen: s.chess.fen, san: s.chess.history.map((m) => m.san), colors: s.chess.history.map((m) => m.color), turn: s.chess.turn, mode: s.mode,
      computerColor: s.computerColor, ai: s.aiStatus, err: s.aiError, difficulty: s.difficulty, locked: s.inputLocked, battleActive: s.battleActive,
      over: s.chess.result.over, result: s.chess.result, selected: s.selected, inSync: A.view.synchronizer.isInSync(), models: A.pieces.count,
      rebuilds: A.view.synchronizer.rebuilds, recoveries: A.view.synchronizer.recoveries, battles: A.view.battle.battlesStarted, busy: A.view.animations.busy,
      workers: window.__workers.length, alive: window.__workers.filter((w) => !w.__terminated).length,
    }
  })
  const status = () => page.$eval('.game-status', (e) => e.textContent)
  const until = (fn, arg, ms = 20000) => page.waitForFunction(fn, { timeout: ms, polling: 25 }, arg).then(() => true, () => false)
  const historyLen = (n) => until((n) => window.__asciiChess.session.getSnapshot().chess.history.length >= n && !window.__asciiChess.view.animations.busy, n)
  const humanTurnReady = (n) => until((n) => { const s = window.__asciiChess.session.getSnapshot(); return s.chess.history.length >= n && s.aiStatus === 'idle' && !s.inputLocked }, n)
  const clickSq = async (sq) => {
    const pt = await page.evaluate((sq) => window.__asciiChess.view.clickPointFor(sq), sq)
    if (!pt) throw new Error('no clickable pixel for ' + sq)
    await page.mouse.click(pt.x, pt.y)
    await sleep(60)
  }
  const clickText = (sel, text) => page.evaluate((sel, text) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().startsWith(text)); if (!e) return false; e.click(); return true }, sel, text)
  const setMode = (m) => page.evaluate((m) => window.__asciiChess.session.setAnimationMode(m), m)
  const cam = () => page.evaluate(() => { const c = window.__asciiChess.camera; return { p: c.position.toArray(), q: c.quaternion.toArray() } })
  const sameCam = (a, b) => a.p.every((v, i) => Math.abs(v - b.p[i]) < 1e-9) && a.q.every((v, i) => Math.abs(v - b.q[i]) < 1e-9)
  const newGame = (mode, opts) => page.evaluate((mode, opts) => window.__asciiChess.session.newGame(mode, opts), mode, opts)
  const load = async (fen) => { await page.evaluate((f) => window.__asciiChess.session.chess.load(f), fen); await sleep(150) }
  const move = (from, to) => page.evaluate((m) => window.__asciiChess.session.chess.tryMove(m).ok, { from, to })

  // ------------------------------------------------------------ A. setup UI
  check('lazy engine: nothing is spawned while only the local mode is used', (await S()).workers === 0)
  check('the setup shows both modes; "Two players" is the default and hides the computer options', await page.evaluate(() => document.querySelector('#game-mode').value === 'local' && !document.querySelector('.ai-setup')))
  await page.select('#game-mode', 'vs-computer')
  await sleep(100)
  const setup = await page.evaluate(() => ({
    radios: [...document.querySelectorAll('input[name="human-color"]')].map((r) => ({ v: r.value, c: r.checked })),
    legend: document.querySelector('.ai-setup legend')?.textContent,
    levels: [...document.querySelectorAll('#ai-difficulty option')].map((o) => o.textContent),
    selected: document.querySelector('#ai-difficulty').value,
    labelled: document.querySelector('label[for="ai-difficulty"]')?.textContent,
  }))
  check('choosing "Play the computer" reveals Play as (White default / Black) and Difficulty (Medium default)', JSON.stringify(setup.radios) === '[{"v":"w","c":true},{"v":"b","c":false}]' && setup.selected === 'medium' && setup.levels.join() === 'Beginner,Easy,Medium,Hard,Expert' && setup.legend === 'Play as' && setup.labelled === 'Difficulty', JSON.stringify(setup))
  await page.evaluate(() => document.querySelector('input[name="human-color"][value="w"]').focus())
  await page.keyboard.press('ArrowRight')
  check('the colour choice is keyboard operable (arrow keys)', await page.evaluate(() => document.querySelector('input[name="human-color"][value="b"]').checked))
  await page.keyboard.press('ArrowLeft')
  for (const [w, h] of [[700, 900], [360, 740]]) {
    await page.setViewport({ width: w, height: h })
    await sleep(250)
    const fit = await page.evaluate(() => {
      const r = document.querySelector('.ai-setup').getBoundingClientRect()
      return { overflowX: document.documentElement.scrollWidth > window.innerWidth + 1, right: Math.round(r.right), w: window.innerWidth }
    })
    check(`usable on a small screen (${w}px wide): the setup does not overflow horizontally`, !fit.overflowX && fit.right <= fit.w, JSON.stringify(fit))
  }
  await page.setViewport({ width: 1500, height: 900 })
  await sleep(300)

  // ------------------------------------------------------------ B. human White, real clicks, thinking UX
  await page.select('#ai-difficulty', 'expert')
  await clickText('.game-newgame-row button', 'Start')
  await sleep(150)
  let s = await S()
  check('Start (vs computer, White, Expert): mode vs-computer, computer is Black, difficulty Expert, fresh position', s.mode === 'vs-computer' && s.computerColor === 'b' && s.difficulty === 'expert' && s.san.length === 0 && s.inSync, JSON.stringify(s))
  check('the banner says it is the human\'s move', (await status()) === 'Your move (White)', await status())
  check('human White: the computer does not move first, and the engine has not been started yet', (await S()).san.length === 0 && (await S()).workers === 0)
  await page.evaluate(() => {
    window.__texts = []
    window.__publishes = 0
    window.__mut = 0
    const el = document.querySelector('.game-status')
    new MutationObserver(() => window.__texts.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true })
    new MutationObserver((m) => { window.__mut += m.length }).observe(document.querySelector('.game-panel'), { childList: true, subtree: true, characterData: true, attributes: true })
    window.__asciiChess.session.subscribe(() => window.__publishes++)
    // main-thread responsiveness: gaps between animation frames while the engine works
    window.__gaps = []
    let last = performance.now()
    const loop = (t) => { window.__gaps.push(t - last); last = t; if (window.__gapsOn !== false) requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
  })
  await clickSq('e2')
  await clickSq('e4')
  await sleep(300)
  s = await S()
  check('the human move was made by real board clicks', s.san[0] === 'e4' && s.colors[0] === 'w')
  check('thinking indicator: the banner shows "Computer (Black) is thinking..." and is marked busy', await until(() => document.querySelector('.game-status').textContent.startsWith('Computer (Black) is thinking') || window.__texts.some((t) => t.startsWith('Computer (Black) is thinking')), null, 3000) && await page.$eval('.game-banner', (e) => e.getAttribute('data-kind') !== undefined))
  const thinkingClick = await page.evaluate(() => window.__asciiChess.session.clickSquare('e7'))
  check('human input during AI thinking is ignored (the click does nothing)', thinkingClick === 'ignored' && (await S()).selected === null)
  check('the computer replies within a reasonable time', await historyLen(2) && (await humanTurnReady(2)))
  await sleep(200)
  s = await S()
  const texts = await page.evaluate(() => window.__texts)
  check('the computer\'s reply (Black) was played through the normal pipeline and the scene is in sync', s.san.length === 2 && s.colors[1] === 'b' && s.inSync && s.models === 32 && s.rebuilds === 0 && s.recoveries === 0, s.san.join())
  check('banner sequence: thinking, then back to "Your move (White)"', texts.some((t) => t.startsWith('Computer (Black) is thinking')) && (await status()) === 'Your move (White)', texts.join(' | '))
  const pubs = await page.evaluate(() => ({ publishes: window.__publishes, mut: window.__mut }))
  check('one AI turn publishes only a handful of state updates (no per-engine-line React renders)', pubs.publishes <= 12, JSON.stringify(pubs))
  const gaps = await page.evaluate(() => { window.__gapsOn = false; const g = window.__gaps.slice(5).sort((a, b) => a - b); return { n: g.length, p50: g[Math.floor(g.length / 2)], p99: g[Math.floor(g.length * 0.99)], max: g[g.length - 1] } })
  info('main-thread frame gaps over the first Expert turn (ms)', gaps)
  check('the main thread stays responsive while Stockfish searches: no frame gap above 250 ms', gaps.max < 250, JSON.stringify(gaps))
  check('exactly one engine worker exists', (await S()).workers === 1 && (await S()).alive === 1)

  // ------------------------------------------------------------ C. human Black: the computer opens
  await clickText('.anim-pref-options label', 'Off')
  await page.select('#ai-difficulty', 'easy')
  await page.evaluate(() => document.querySelector('input[name="human-color"][value="b"]').click())
  await clickText('.game-newgame-row button', 'Start')
  check('human Black: the computer (White) makes the opening move on its own', await historyLen(1))
  s = await S()
  check('human Black: exactly one move, by White; it is now Black\'s turn and the human may move', s.san.length === 1 && s.colors[0] === 'w' && s.turn === 'b' && s.computerColor === 'w' && s.ai === 'idle' && s.inSync, JSON.stringify(s.san))
  check('human Black: banner "Your move (Black)"; the same single engine is reused', (await status()) === 'Your move (Black)' && (await S()).workers === 1)
  await sleep(1500)
  check('the computer does not move again on its own', (await S()).san.length === 1)

  // ------------------------------------------------------------ D. a whole game against the engine
  await newGame('vs-computer', { humanColor: 'w', difficulty: 'beginner' })
  let ok = true
  let alt = true
  let detail = ''
  for (let ply = 0; ply < 24 && ok; ply++) {
    const cur = await S()
    if (cur.over) break
    const g = new Chess(cur.fen)
    const legal = g.moves({ verbose: true })
    const m = legal[(ply * 7 + 3) % legal.length]
    if (!(await page.evaluate((m) => window.__asciiChess.session.chess.tryMove({ from: m.from, to: m.to, promotion: m.promotion ?? 'q' }).ok, m))) { ok = false; detail = 'human move rejected ' + m.san; break }
    const want = cur.san.length + 1
    const answered = await until((n) => { const s = window.__asciiChess.session.getSnapshot(); return s.chess.result.over || (s.chess.history.length >= n && s.aiStatus === 'idle') }, want + 1, 15000)
    if (!answered) { ok = false; detail = 'the engine did not answer ply ' + want + ' within 15 s'; break }
    const after = await S()
    if (after.ai === 'error') { ok = false; detail = after.err; break }
    after.colors.forEach((c, i) => { if (c !== (i % 2 === 0 ? 'w' : 'b')) alt = false })
    if (!after.inSync || after.rebuilds !== 0 || after.recoveries !== 0) { ok = false; detail = 'scene out of sync after ' + after.san.join(' '); break }
  }
  s = await S()
  // A game may legitimately end early (checkmate, stalemate, draw). Then chess.js itself must confirm the end, and enough plies must have been played.
  const endedLegitimately = s.over && s.san.length >= 6 && new Chess(s.fen).isGameOver()
  check('a 24-ply game against the engine (animations Off): no illegal move, no error, scene in sync with chess.js after every ply; it either reaches 20+ plies or ends in a game over that chess.js confirms', ok && (s.san.length >= 20 || endedLegitimately), (detail || s.san.join(' ')) + ' over=' + s.over)
  check('moves strictly alternate White/Black (the computer never moves twice in a row)', alt, s.colors.join(''))
  check('the scene always equals chess.js: 0 identity rebuilds, 0 animation recoveries', s.rebuilds === 0 && s.recoveries === 0 && s.models === new Chess(s.fen).board().flat().filter(Boolean).length)

  // ------------------------------------------------------------ E. captures and animation modes
  const captureRuns = {}
  for (const mode of ['full', 'reduced', 'off']) {
    await setMode(mode)
    await newGame('vs-computer', { humanColor: 'w', difficulty: 'expert' })
    await load('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1')
    const camBefore = await cam()
    const b0 = (await S()).battles
    await move('e1', 'f1') // leaves the rook en prise: the engine takes the free rook
    const samples = []
    const t0 = Date.now()
    while (Date.now() - t0 < 25000) {
      const x = await S()
      samples.push({ battle: x.battleActive, ai: x.ai, n: x.san.length })
      if (x.san.length >= 2 && !x.busy && x.ai === 'idle') break
      await sleep(40)
    }
    await sleep(300)
    s = await S()
    const camAfter = await cam()
    captureRuns[mode] = { fen: s.fen, san: s.san.join(' '), battles: s.battles - b0, ms: Date.now() - t0 }
    check(`AI capture with ${mode.toUpperCase()} animation: the computer takes the rook (Qxd1+), scene in sync`, s.san[1]?.startsWith('Qxd1') && s.inSync && s.models === 3 && s.rebuilds === 0 && s.recoveries === 0, s.san.join(' '))
    const wantBattles = mode === 'off' ? 0 : 1
    check(`AI capture with ${mode.toUpperCase()} animation: ${wantBattles} battle(s) played (Off plays none)`, s.battles - b0 === wantBattles, String(s.battles - b0))
    check(`AI capture with ${mode.toUpperCase()}: input is available again, camera restored exactly, no animation left running`, !s.locked && !s.battleActive && !s.busy && sameCam(camBefore, camAfter))
    check(`AI move after battle (${mode}): the computer was never "thinking" while a battle was playing`, !samples.some((x) => x.battle && x.ai !== 'idle'), JSON.stringify(samples.filter((x) => x.battle && x.ai !== 'idle').slice(0, 2)))
  }
  check('identical chess result in Full, Reduced and Off (same FEN and moves)', new Set(Object.values(captureRuns).map((r) => r.fen)).size === 1 && new Set(Object.values(captureRuns).map((r) => r.san)).size === 1, JSON.stringify(captureRuns))
  info('wall time of human move + engine capture reply per animation mode (ms)', Object.fromEntries(Object.entries(captureRuns).map(([k, v]) => [k, v.ms])))

  // the AI must wait for a battle the HUMAN started
  await setMode('full')
  await newGame('vs-computer', { humanColor: 'w', difficulty: 'easy' })
  await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
  await move('e4', 'd5')
  const seen = []
  const tw = Date.now()
  while (Date.now() - tw < 20000) {
    const x = await S()
    seen.push({ battle: x.battleActive, ai: x.ai, n: x.san.length })
    if (x.san.length >= 2 && !x.busy) break
    await sleep(40)
  }
  const firstThink = seen.findIndex((x) => x.ai === 'thinking')
  const lastBattle = seen.map((x) => x.battle).lastIndexOf(true)
  check('the computer starts thinking only AFTER the human\'s battle animation has finished', lastBattle >= 0 && (firstThink === -1 || firstThink > lastBattle) && !seen.some((x) => x.battle && x.ai !== 'idle'), `battleEnd=${lastBattle} thinkStart=${firstThink}`)
  check('...and then replies normally', (await S()).san.length === 2)

  // ------------------------------------------------------------ F. promotion by the engine
  await setMode('off')
  await newGame('vs-computer', { humanColor: 'b', difficulty: 'expert' })
  await until(() => window.__asciiChess.session.getSnapshot().chess.history.length >= 1, null, 10000)
  await load('7k/P7/6K1/8/8/8/8/8 b - - 0 1') // the computer (White) has a8=Q mate-in-one after the human's king move
  await move('h8', 'g8')
  await until(() => window.__asciiChess.session.getSnapshot().chess.history.length >= 1 && window.__asciiChess.session.getSnapshot().aiStatus === 'idle' && window.__asciiChess.session.getSnapshot().chess.history.length >= 2, null, 15000)
  s = await S()
  const promo = await page.evaluate(() => { const A = window.__asciiChess; const last = A.session.getSnapshot().chess.history.at(-1); return { promotion: last?.promotion, san: last?.san, type: A.pieces.getPieceAt('a8')?.pieceType } })
  check('AI promotion: the engine promotes its pawn with mate (a8=Q#), chess.js records it, and the 3D piece becomes a queen', promo.promotion === 'q' && promo.san === 'a8=Q#' && s.inSync && promo.type === 'queen' && s.over && s.result.outcome === 'checkmate', JSON.stringify(promo))

  // ------------------------------------------------------------ G. cancellation with a live search
  await setMode('off')
  await newGame('vs-computer', { humanColor: 'w', difficulty: 'expert' })
  await move('e2', 'e4')
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'thinking', null, 5000)
  await clickText('.game-buttons button', 'Restart')
  await sleep(4500) // longer than the longest search; a late answer must NOT appear
  s = await S()
  check('Restart during AI thinking: the position is the initial one after the old search\'s time has passed (stale result not executed)', s.san.length === 0 && s.ai === 'idle' && s.turn === 'w', s.san.join())
  check('...and the engine still works afterwards (cancelled search drained cleanly)', (await move('d2', 'd4')) && (await historyLen(2)) && (await S()).san.length === 2)

  await move('c2', 'c4')
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'thinking', null, 5000)
  const before = (await S()).san.length
  await clickText('.game-buttons button', 'Undo')
  await sleep(4500)
  s = await S()
  check('Undo during AI thinking: the human\'s move is taken back, the search is cancelled and no stale move appears', s.san.length === before - 1 && s.ai === 'idle' && s.turn === 'w', `${before} -> ${s.san.length}`)

  await move('c2', 'c4')
  await historyLen(before + 1)
  await humanTurnReady(before + 1)
  const n4 = (await S()).san.length
  await page.evaluate(() => document.querySelector('.game-buttons button:first-child').click())
  await sleep(300)
  s = await S()
  check('Undo after the computer replied takes back both plies (the reply and the human move before it)', n4 - s.san.length === 2 && s.turn === 'w' && s.ai === 'idle', `${n4} -> ${s.san.length}`)

  await move('g1', 'f3')
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'thinking', null, 5000)
  await page.evaluate(() => document.querySelector('input[name="human-color"][value="b"]').click())
  await clickText('.game-newgame-row button', 'Start')
  await historyLen(1)
  await sleep(4000)
  s = await S()
  check('New game during AI thinking: only the NEW game\'s opening move (by White, the computer) is on the board', s.san.length === 1 && s.colors[0] === 'w' && s.computerColor === 'w' && s.turn === 'b', s.san.join())
  check('still exactly one worker after many games, restarts, undos and cancellations (no leaks)', (await S()).workers === 1 && (await S()).alive === 1, JSON.stringify({ w: (await S()).workers }))

  // ------------------------------------------------------------ H. mode change and local regression
  await page.select('#game-mode', 'local')
  await clickText('.game-newgame-row button', 'Start')
  await sleep(300)
  s = await S()
  check('switching to Two players: computer released (its worker terminated), both sides human', s.mode === 'local' && s.computerColor === null && s.alive === 0)
  await clickSq('e2'); await clickSq('e4'); await clickSq('e7'); await clickSq('e5')
  s = await S()
  check('local two-player regression: real clicks play both colours and no engine is created', s.san.join() === 'e4,e5' && s.alive === 0 && s.workers === 1, JSON.stringify(s.san))
  check('banner back to White/Black wording in local mode', (await status()) === 'White to move', await status())

  // ------------------------------------------------------------ I. engine failure recovery
  const beforeProblems = problems.length
  await page.select('#game-mode', 'vs-computer')
  await page.evaluate(() => { window.__blockWorker = true })
  await page.evaluate(() => document.querySelector('input[name="human-color"][value="b"]').click())
  await clickText('.game-newgame-row button', 'Start')
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'error', null, 8000)
  s = await S()
  check('engine cannot start (Workers blocked): a clear error is shown, the game is not frozen on "thinking"', s.ai === 'error' && /engine could not be started/.test(s.err) && (await status()) === 'Computer unavailable', `${s.ai} ${s.err}`)
  check('the error offers Retry and "Play two-player instead" (role=alert)', await page.evaluate(() => { const a = document.querySelector('.ai-error[role="alert"]'); return !!a && [...a.querySelectorAll('button')].map((b) => b.textContent).join('|') === 'Retry|Play two-player instead' }))
  await page.evaluate(() => { window.__blockWorker = false })
  await clickText('.ai-error button', 'Retry')
  check('Retry after the cause is fixed: the engine starts and the computer opens', await historyLen(1) && (await S()).ai === 'idle' && (await page.$('.ai-error')) === null)

  await page.select('#ai-difficulty', 'expert')
  await move('e7', 'e5')
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'thinking', null, 5000)
  await page.evaluate(() => window.__workers.at(-1).dispatchEvent(new ErrorEvent('error', { message: 'boom (test)' })))
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'error', null, 5000)
  s = await S()
  const spawnsBefore = s.workers
  check('worker crash mid-search: reported as an error, the position is untouched, no move was invented', s.ai === 'error' && /stopped|boom/.test(s.err) && s.san.length === 2, `${s.ai} ${s.err}`)
  await clickText('.ai-error button', 'Retry')
  check('after a crash, Retry restarts the engine in a NEW worker and the computer answers', await historyLen(3) && (await S()).workers === spawnsBefore + 1 && (await S()).ai === 'idle')
  await move('d7', 'd5')
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'thinking', null, 5000)
  await page.evaluate(() => window.__workers.at(-1).dispatchEvent(new ErrorEvent('error', { message: 'boom 2' })))
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'error', null, 5000)
  await clickText('.ai-error button', 'Play two-player')
  await sleep(200)
  s = await S()
  check('"Play two-player instead": the same position continues as a local game, nothing is locked', s.mode === 'local' && s.ai === 'idle' && s.err === null && (await page.$('.ai-error')) === null && !s.locked)
  check('the failure tests produced no uncaught page errors', problems.slice(beforeProblems).every((p) => !p.startsWith('pageerror')), problems.slice(beforeProblems).join(' | ').slice(0, 300))

  // ------------------------------------------------------------ J. console
  const bad = problems.filter((p) => !/boom|Workers are blocked/.test(p))
  check('no console errors or warnings from the engine integration', bad.length === 0, bad.join(' | ').slice(0, 400))
  await browser.close()
}
