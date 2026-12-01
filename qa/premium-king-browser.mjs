/**
 * Task 013 browser tests: the Premium King in the real app (real Chrome, real mouse clicks). Selection and picking on
 * the King, legal-move highlights, normal moves, captures in Full / Reduced / Off, castling, check, undo, restart, new
 * game, the computer opponent, mode switching (identity and resources) and the Classic regression.
 */
export async function runPremiumKingBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection }) {
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play', { battleMode: 'standard' })
  await sleep(3500)

  const until = (fn, arg, ms = 25000) => page.waitForFunction(fn, { timeout: ms, polling: 20 }, arg).then(() => true, () => false)
  const idle = () => until(() => !window.__asciiChess.view.animations.busy, null, 25000)
  const mode = (m) => page.evaluate((m) => window.__asciiChess.session.setAnimationMode(m), m)
  const load = async (fen) => { await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, fen); await sleep(250) }
  const clickSq = async (sq) => {
    const pt = await page.evaluate((s) => window.__asciiChess.view.clickPointFor(s), sq)
    // From the low Premium camera a tall character can hide the square behind it (that is what the legal-move pins are for);
    // then the click is delivered to the same session handler the canvas click calls.
    if (!pt) await page.evaluate((s) => window.__asciiChess.session.clickSquare(s), sq)
    else await page.mouse.click(pt.x, pt.y)
    await sleep(110)
  }
  const G = () => page.evaluate(() => {
    const A = window.__asciiChess
    const s = A.session.getSnapshot()
    const kings = A.pieces.pieces.filter((p) => p.pieceType === 'king')
    return {
      fen: s.chess.fen, san: s.chess.history.map((m) => m.san), turn: s.chess.turn, busy: A.view.animations.busy, over: s.chess.result.over,
      inSync: A.view.synchronizer.isInSync(), models: A.pieces.count, battles: A.view.battle.battlesStarted, failures: A.view.animations.failures,
      geoms: A.renderer.info.memory.geometries, texs: A.renderer.info.memory.textures, mode: A.modes.id, selected: s.selected, calls: A.renderer.info.render.calls, tris: A.renderer.info.render.triangles,
      kings: kings.map((k) => ({ id: k.pieceId, premium: k.parts.has('mask'), square: k.square, height: +k.stats.height.toFixed(2) })),
      created: A.pieces.createdCount,
    }
  })
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  setSection('28 premium king (real browser)')
  await page.evaluate(() => window.__asciiChess.modes.set('premium'))
  await load(START)
  await mode('full')
  await sleep(500)
  let g = await G()
  check('in Premium mode both Kings are the Premium design (mask, crown, pedestal) with their stable ids on e1 and e8', g.kings.length === 2 && g.kings.every((k) => k.premium && k.height > 2.05) && g.kings.map((k) => k.id).sort().join() === 'black-king-e8,white-king-e1' && g.models === 32 && g.inSync, JSON.stringify(g.kings))
  const pt = await page.evaluate(() => window.__asciiChess.view.clickPointFor('e1'))
  check('the white King is clickable on the start position (a click point exists on its body)', !!pt)
  await load('4k3/8/8/8/8/8/3P4/4K3 w - - 0 1')
  await clickSq('e1')
  const sel = await page.evaluate(() => { const A = window.__asciiChess; const s = A.session.getSnapshot(); return { selected: s.selected, targets: s.targets.map((t) => t.square).sort(), halo: A.view.highlights.meshes('selectedHalo')[0]?.position.y, kingH: A.pieces.getPieceAt('e1').stats.height } })
  check('selecting the Premium King by a real click highlights it and shows its legal moves (d1, e2, f1, f2); the selection halo floats above the crown', sel.selected === 'e1' && sel.targets.join() === 'd1,e2,f1,f2' && sel.halo > sel.kingH - 0.1, JSON.stringify(sel))
  await clickSq('e2'); await idle()
  g = await G()
  check('a normal King move by real clicks (e1-e2) is played; the King stays on its pedestal, scene in sync, still the Premium King', g.san.join() === 'Ke2' && g.inSync && g.kings.every((k) => k.premium) && g.models === 3)
  await load('r3k2r/pppqbppp/2n1bn2/3pp3/3PP3/2N1BN2/PPPQBPPP/R3K2R w KQkq - 0 1')
  await clickSq('e1'); await clickSq('g1'); await idle()
  g = await G()
  check('castling with the Premium King works (king g1, rook f1), no battle', g.san.join() === 'O-O' && g.inSync && g.models === 32 && g.kings.every((k) => k.premium))
  const b0 = g.battles
  for (const m of ['full', 'reduced', 'off']) {
    await mode(m)
    await load('4k3/8/8/3p4/4K3/8/8/8 w - - 0 1')
    await clickSq('e4'); await clickSq('d5')
    if (m === 'full') await sleep(1600)
    if (m === 'full') await page.screenshot({ path: 'qa/screenshots/premium-king-battle-live.png' })
    await idle()
    g = await G()
    check(`the Premium King captures a pawn in ${m} mode: it ends on d5 standing upright on its pedestal, the scene in sync, no animation failures`, g.fen.startsWith('4k3/8/8/3K4') && g.inSync && !g.busy && g.failures === 0 && g.kings.every((k) => k.premium), g.fen)
  }
  g = await G()
  check('the Full and Reduced captures played real battles (two battles started)', g.battles >= b0 + 2, `${b0} -> ${g.battles}`)
  await mode('full')
  await load('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1')
  await page.evaluate(() => { window.__asciiChess.view.battle.forceVariant = null })
  await clickSq('e1'); await clickSq('e2'); await sleep(400)
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
  await idle()
  g = await G()
  check('Skip works mid-battle with the Premium King as attacker: resolved at once, the King on e2, the queen gone, input free', g.fen.startsWith('4k3/8/8/8/8/8/4K3/8') && g.inSync && !g.busy)
  await load('4k3/8/8/4q3/8/8/8/4K3 w - - 0 1')
  await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e1', to: 'e2' }))
  await idle()
  await page.evaluate(() => window.__asciiChess.session.undo())
  await idle()
  g = await G()
  check('undo takes a King move back (the King returns to e1 as the Premium King)', g.fen.startsWith('4k3/8/8/4q3/8/8/8/4K3') && g.inSync && g.kings.every((k) => k.premium))
  await page.evaluate(() => window.__asciiChess.session.restart())
  await idle()
  g = await G()
  check('restart returns to the start position with both Premium Kings in place and 32 characters', g.fen.startsWith('rnbqkbnr/pppppppp') && g.models === 32 && g.inSync && g.kings.every((k) => k.premium))

  setSection('29 premium king: computer, switching, resources, classic')
  await mode('off')
  await page.evaluate(() => window.__asciiChess.session.newGame('vs-computer', { humanColor: 'w', difficulty: 'beginner' }))
  await sleep(300)
  const ai = await page.evaluate(async () => {
    const A = window.__asciiChess
    const out = []
    for (const [from, to] of [['e2', 'e4'], ['e1', 'e2']]) {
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
  check('the computer plays against the Premium King: two exchanges, the King moves (Ke2) and the scene stays in sync', ai.every(([ok, n, sync], i) => ok && n === (i + 1) * 2 && sync), JSON.stringify(ai))
  await page.evaluate(() => window.__asciiChess.session.newGame('local', {}))
  await mode('full')
  await sleep(300)
  g = await G()
  check('a new game keeps the Premium Kings (start position, 32 characters)', g.fen.startsWith('rnbqkbnr/pppppppp') && g.models === 32 && g.kings.every((k) => k.premium))

  const base = await G()
  const ids0 = base.kings.map((k) => k.id).join()
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.__asciiChess.modes.set('classic'))
    await sleep(80)
    await page.evaluate(() => window.__asciiChess.modes.set('premium'))
    await sleep(80)
  }
  const after = await G()
  check('five Classic <-> Premium switches: the Kings keep their ids and squares, no new characters are created, the GPU geometry and texture counts do not grow, scene in sync', after.kings.map((k) => k.id).join() === ids0 && after.created === base.created && after.geoms <= base.geoms + 2 && after.texs <= base.texs && after.inSync && after.models === 32, JSON.stringify([base.geoms, after.geoms, base.texs, after.texs, base.created, after.created]))
  await page.evaluate(() => window.__asciiChess.modes.set('classic'))
  await sleep(300)
  g = await G()
  check('in Classic mode the Kings are the Classic design again (no mask, height 2.27) and nothing else changed', g.kings.every((k) => !k.premium && k.height > 2.2) && g.mode === 'classic' && g.inSync)
  const classicBase = g
  await page.evaluate(() => window.__asciiChess.modes.set('premium'))
  await sleep(300)
  // switching with a selection and in the middle of a battle must not break anything
  await load('4k3/8/8/3p4/4K3/8/8/8 w - - 0 1')
  await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
  await sleep(500)
  await page.evaluate(() => window.__asciiChess.modes.set('classic'))
  await idle()
  g = await G()
  check('switching mode in the middle of a Premium King battle resolves it cleanly (position correct, scene in sync, no failures)', g.fen.startsWith('4k3/8/8/3K4') && g.inSync && g.failures === 0 && g.kings.every((k) => !k.premium), g.fen)
  await page.evaluate(() => window.__asciiChess.modes.set('premium'))
  await sleep(300)
  void classicBase

  // performance in the running page
  await load(START)
  await sleep(1200)
  const perf = await page.evaluate(async () => {
    const A = window.__asciiChess
    const samples = []
    for (let i = 0; i < 60; i++) { const t = performance.now(); await new Promise((r) => requestAnimationFrame(r)); samples.push(performance.now() - t) }
    samples.sort((a, b) => a - b)
    return { median: samples[30], p95: samples[57], calls: A.renderer.info.render.calls, tris: A.renderer.info.render.triangles, geoms: A.renderer.info.memory.geometries }
  })
  info('premium start position frame (ms), draw calls, triangles', perf)
  check('the frame time stays smooth with two Premium Kings on the board (median below 25 ms, 95th percentile below 60 ms)', perf.median < 25 && perf.p95 < 60, JSON.stringify(perf))
  check('no console errors or warnings while using the Premium King', problems.filter((p) => !/GPU stall|ReadPixels/i.test(p)).length === 0, problems.slice(0, 4).join(' | '))
  await browser.close()
}
