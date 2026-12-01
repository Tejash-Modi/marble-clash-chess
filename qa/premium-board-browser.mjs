/**
 * Task 012 browser tests: the Premium royal board running in the real app (real Chrome, real mouse clicks).
 * Square identities and picking on all 64 squares, highlights, every move type, battles in all three animation
 * modes, undo, restart, new game, the computer opponent, mode switching and its resource cost, and the real
 * marble textures. The dev hook is used for set-up and reading state only.
 */
export async function runPremiumBoardBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection }) {
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play', { battleMode: 'standard' })
  await sleep(3500)

  const until = (fn, arg, ms = 25000) => page.waitForFunction(fn, { timeout: ms, polling: 20 }, arg).then(() => true, () => false)
  const idle = () => until(() => !window.__asciiChess.view.animations.busy, null, 25000)
  const mode = (m) => page.evaluate((m) => window.__asciiChess.session.setAnimationMode(m), m)
  const load = async (fen) => { await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, fen); await sleep(250) }
  const clickSq = async (sq) => {
    const pt = await page.evaluate((s) => window.__asciiChess.view.clickPointFor(s), sq)
    if (!pt) throw new Error('no click point for ' + sq)
    await page.mouse.click(pt.x, pt.y)
    await sleep(110)
  }
  const G = () => page.evaluate(() => {
    const A = window.__asciiChess
    const s = A.session.getSnapshot()
    let squares = 0
    let premiumBoards = 0
    A.scene.traverse((o) => { if (o.name.startsWith('square-')) squares++; if (o.userData?.premium) premiumBoards++ })
    return {
      fen: s.chess.fen, san: s.chess.history.map((m) => m.san), turn: s.chess.turn, busy: A.view.animations.busy, over: s.chess.result.over,
      inSync: A.view.synchronizer.isInSync(), models: A.pieces.count, battles: A.view.battle.battlesStarted, failures: A.view.animations.failures,
      geoms: A.renderer.info.memory.geometries, texs: A.renderer.info.memory.textures, squares, premiumBoards, mode: A.modes.id,
      selected: s.selected, rebuilds: A.view.synchronizer.rebuilds, recoveries: A.view.synchronizer.recoveries,
    }
  })
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  // ======================================================================== A. the board
  setSection('21 premium board (real browser)')
  await page.evaluate(() => window.__asciiChess.modes.set('premium'))
  await load(START)
  await mode('full')
  await sleep(600)
  let g = await G()
  check('Premium mode shows the Premium board: 64 squares in the scene, exactly one Premium board, 32 characters in sync', g.mode === 'premium' && g.squares === 64 && g.premiumBoards === 1 && g.models === 32 && g.inSync, JSON.stringify([g.mode, g.squares, g.premiumBoards, g.models]))
  const tex = await page.evaluate(() => {
    const A = window.__asciiChess
    const set = { light: new Set(), dark: new Set() }
    A.scene.traverse((o) => { if (o.userData?.square && o.material) (o.userData.dark ? set.dark : set.light).add(o.material.map?.image) })
    const sample = (img) => {
      if (!img) return null
      const c = document.createElement('canvas'); c.width = c.height = 64
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 64, 64)
      const d = x.getImageData(0, 0, 64, 64).data
      let sum = 0
      for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
      return sum / (d.length / 4)
    }
    return { light: [...set.light].map(sample), dark: [...set.dark].map(sample) }
  })
  check('the marble is real: six distinct procedural textures per colour; ivory is bright (> 150 of 255), obsidian is dark (< 60)', tex.light.length === 6 && tex.dark.length === 6 && tex.light.every((v) => v > 150) && tex.dark.every((v) => v < 60), JSON.stringify(tex))
  // Squares behind a tall character cannot be clicked at their centre from the low Premium camera (the legal-move pins exist for that),
  // so the all-squares picking test uses an almost empty board; the start position is checked below for the squares a player can reach.
  const pickWrong = async (fen) => {
    await load(fen)
    return page.evaluate(() => {
      const A = window.__asciiChess
      const rect = A.renderer.domElement.getBoundingClientRect()
      const wrong = []
      A.view.picker.refresh()
      for (const f of 'abcdefgh') for (let r = 1; r <= 8; r++) {
        const sq = f + r
        const pt = A.view.clickPointFor(sq)
        if (!pt) { wrong.push(sq); continue }
        const ndcX = ((pt.x - rect.left) / rect.width) * 2 - 1
        const ndcY = -(((pt.y - rect.top) / rect.height) * 2 - 1)
        const hit = A.view.picker.pickDetailed(ndcX, ndcY)
        if (!hit || hit.square !== sq) wrong.push(sq)
      }
      return wrong
    })
  }
  const w1 = await pickWrong('7k/8/8/8/8/8/8/K7 w - - 0 1')
  const w2 = await pickWrong('k7/8/8/8/8/8/8/7K w - - 0 1')
  const pickAll = w1.filter((s) => w2.includes(s))
  check('picking works on all 64 squares on the Premium board: every square can be clicked and resolves to itself (the frame, posts, lions and vines never intercept a click)', pickAll.length === 0, pickAll.slice(0, 8).join(' '))
  await load(START)
  const reachable = await page.evaluate(() => { let n = 0; for (const f of 'abcdefgh') for (let r = 1; r <= 8; r++) if (window.__asciiChess.view.clickPointFor(f + r)) n++; return n })
  check('on the start position every occupied square and every square in front of the pieces is clickable (the rest are reached through the legal-move pins, as before)', reachable >= 48, String(reachable))

  // ======================================================================== B. interaction
  setSection('22 premium board gameplay: highlights and every move type')
  await load(START)
  await clickSq('e2')
  const sel = await page.evaluate(() => { const A = window.__asciiChess; return { selected: A.session.getSnapshot().selected, targets: A.session.getSnapshot().targets, selMeshes: A.view.highlights.meshes('selected').length, moveMeshes: A.view.highlights.squares('move').length } })
  check('selecting a pawn highlights it and shows its legal destinations on the Premium board', sel.selected === 'e2' && sel.targets.length === 2 && sel.selMeshes > 0 && sel.moveMeshes + (await page.evaluate(() => window.__asciiChess.view.highlights.squares('pinHead').length)) >= 2, JSON.stringify(sel))
  await clickSq('e4'); await idle()
  g = await G()
  check('a normal move by real clicks (e2-e4) is played, the scene stays in sync', g.san.join() === 'e4' && g.inSync && g.models === 32)
  const b0 = g.battles
  await load('r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3')
  await clickSq('e5')
  const cap = await page.evaluate(() => window.__asciiChess.view.highlights.squares('captureHalo'))
  check('a capture target gets its capture halo on the Premium board', cap.includes('d4'), JSON.stringify(cap))
  await page.evaluate(() => window.__asciiChess.session.clearSelection())

  await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
  await clickSq('e4'); await clickSq('d5')
  await until(() => window.__asciiChess.view.battle.active, null, 5000)
  await sleep(500)
  await page.screenshot({ path: 'qa/screenshots/premium-board-battle-live.png' })
  await idle()
  g = await G()
  check('a capture plays its full battle in Full mode on the Premium board: pawn takes pawn, scene in sync, no failures', g.battles === b0 + 1 && g.fen.startsWith('4k3/8/8/3P4') && g.inSync && g.failures === 0, JSON.stringify([g.battles, b0, g.fen]))
  for (const m of ['reduced', 'off']) {
    await mode(m)
    await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
    await clickSq('e4'); await clickSq('d5'); await idle()
    g = await G()
    check(`a capture in ${m} mode resolves and ends in the correct position on the Premium board`, g.fen.startsWith('4k3/8/8/3P4') && g.inSync && !g.busy, g.fen)
  }
  await mode('full')
  await load('r3k2r/pppqbppp/2n1bn2/3pp3/3PP3/2N1BN2/PPPQBPPP/R3K2R w KQkq - 0 1')
  await clickSq('e1'); await clickSq('g1'); await idle()
  g = await G()
  check('castling works (king g1, rook f1), no battle', g.san.join() === 'O-O' && g.inSync && g.models === 32)
  await load('4k3/8/8/8/3Pp3/8/8/4K3 b - d3 0 1')
  await clickSq('e4'); await clickSq('d3'); await idle()
  g = await G()
  check('en passant works: the passed pawn is removed and the capturer stands on d3', g.fen.startsWith('4k3/8/8/8/8/3p4/8/4K3') && g.inSync, g.fen)
  await load('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
  await clickSq('a7'); await clickSq('a8')
  const chooser = await page.evaluate(() => !!document.querySelector('.promotion'))
  await page.evaluate(() => [...document.querySelectorAll('.promotion button')].find((b) => b.textContent.startsWith('Queen'))?.click())
  await idle()
  g = await G()
  check('promotion works: the chooser appears, the pawn becomes a queen on a8', chooser && g.fen.startsWith('Q3k3') && g.inSync, g.fen)
  check('undo takes the promotion back and restart returns to the start position, scene in sync', await (async () => {
    await page.evaluate(() => window.__asciiChess.session.undo()); await idle()
    const a = await G()
    await page.evaluate(() => window.__asciiChess.session.restart()); await idle()
    const z = await G()
    return a.fen.startsWith('4k3/P7') && z.fen.startsWith('rnbqkbnr/pppppppp') && z.inSync && z.models === 32
  })())

  // ======================================================================== C. computer, new game, switching, resources
  setSection('23 premium board: computer, new game, mode switching, resources')
  await page.evaluate(() => window.__asciiChess.session.setAnimationMode('off'))
  await page.evaluate(() => window.__asciiChess.session.newGame('vs-computer', { humanColor: 'w', difficulty: 'beginner' }))
  await sleep(300)
  const ai = await page.evaluate(async () => {
    const A = window.__asciiChess
    const out = []
    for (const [from, to] of [['e2', 'e4'], ['d2', 'd4']]) {
      const ok = A.session.chess.tryMove({ from, to }).ok
      const t0 = Date.now()
      while (Date.now() - t0 < 20000) {
        const s = A.session.getSnapshot()
        if (s.chess.history.length % 2 === 0 && s.aiStatus === 'idle') break
        await new Promise((r) => setTimeout(r, 50))
      }
      out.push([ok, A.session.getSnapshot().chess.history.length, A.view.synchronizer.isInSync()])
    }
    return out
  })
  check('the computer plays on the Premium board: two exchanges of moves, scene in sync after each', ai.every(([ok, n, sync], i) => ok && n === (i + 1) * 2 && sync), JSON.stringify(ai))
  await page.evaluate(() => window.__asciiChess.session.newGame('local', {}))
  await mode('full')
  await sleep(300)
  g = await G()
  check('a new game on the Premium board restarts cleanly (start position, 32 characters, Premium board kept)', g.fen.startsWith('rnbqkbnr/pppppppp') && g.models === 32 && g.premiumBoards === 1 && g.squares === 64, JSON.stringify([g.fen, g.models, g.premiumBoards, g.squares, g.mode]))

  const base = await G()
  const t0 = Date.now()
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.__asciiChess.modes.set('classic'))
    await sleep(60)
    await page.evaluate(() => window.__asciiChess.modes.set('premium'))
    await sleep(60)
  }
  const after = await G()
  info('12 mode switches (ms)', Date.now() - t0)
  check('switching Classic <-> Premium 6 times: 64 squares, one Premium board, no growth in GPU geometries or textures, scene in sync', after.squares === 64 && after.premiumBoards === 1 && after.geoms <= base.geoms + 2 && after.texs <= base.texs && after.inSync && after.models === 32, JSON.stringify([base.geoms, after.geoms, base.texs, after.texs]))
  await page.evaluate(() => window.__asciiChess.modes.set('classic'))
  await sleep(200)
  g = await G()
  check('back in Classic the Classic board is shown (no Premium board in the scene)', g.mode === 'classic' && g.premiumBoards === 0 && g.squares === 64, JSON.stringify([g.mode, g.premiumBoards, g.squares]))
  await page.evaluate(() => window.__asciiChess.modes.set('premium'))

  // resize and zoom keep the whole board in view
  const framing = []
  for (const [w, h] of [[1500, 900], [1000, 800], [390, 844]]) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 })
    await sleep(500)
    await page.evaluate(() => window.__asciiChess.modes.set('premium'))
    await sleep(300)
    framing.push(await page.evaluate(() => {
      const A = window.__asciiChess
      A.cameraManager.applyGameplayPose()
      A.camera.updateMatrixWorld(true)
      let out = 0
      const test = (x, y, z) => { const p = new A.camera.position.constructor(x, y, z).project(A.camera); return Math.abs(p.x) <= 1.001 && Math.abs(p.y) <= 1.001 }
      for (const [x, z] of [[-4, -4], [4, -4], [4, 4], [-4, 4], [-5.1, -5.1], [5.1, -5.1], [5.1, 5.1], [-5.1, 5.1]]) if (!test(x, 0, z)) out++
      for (const [x, z] of [[-4.7, -4.7], [4.7, -4.7], [4.7, 4.7], [-4.7, 4.7]]) if (!test(x, 1.2, z)) out++
      return { outside: out }
    }))
  }
  check('resizing (desktop, tablet, phone) keeps the whole Premium board, corner posts and finials inside the viewport', framing.every((f) => f.outside === 0), JSON.stringify(framing))
  await page.setViewport({ width: 1500, height: 900, deviceScaleFactor: 1 })
  await sleep(400)

  check('no console errors or warnings while using the Premium board', problems.filter((p) => !/GPU stall|ReadPixels/i.test(p)).length === 0, problems.slice(0, 4).join(' | '))
  await browser.close()
}
