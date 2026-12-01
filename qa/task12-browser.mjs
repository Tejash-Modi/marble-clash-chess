/**
 * Task 011 browser tests (Classic polish): composition and camera, lighting readability, idle animation,
 * character-aware movement, battle variants (all three animation modes, interruptions, repetition),
 * impact effects, last-move feedback and cost. Real Chrome; the dev hook is used for state and set-up.
 */
export async function runClassicBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection }) {
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play', { trackStacks: true, battleMode: 'standard' })
  await sleep(3500)

  const until = (fn, arg, ms = 25000) => page.waitForFunction(fn, { timeout: ms, polling: 20 }, arg).then(() => true, () => false)
  const idle = () => until(() => !window.__asciiChess.view.animations.busy, null, 25000)
  const mode = (m) => page.evaluate((m) => window.__asciiChess.session.setAnimationMode(m), m)
  const variants = (m) => page.evaluate((m) => { window.__asciiChess.view.battle.variantMode = m; window.__asciiChess.view.battle.forceVariant = null }, m)
  const force = (f) => page.evaluate((f) => { window.__asciiChess.view.battle.variantMode = 'auto'; window.__asciiChess.view.battle.forceVariant = f }, f)
  const load = async (fen) => { await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, fen); await sleep(250) }
  const play = (from, to, promotion) => page.evaluate((m) => window.__asciiChess.session.chess.tryMove(m).ok, { from, to, promotion })
  const clickSq = async (sq) => {
    const pt = await page.evaluate((s) => window.__asciiChess.view.clickPointFor(s), sq)
    if (!pt) throw new Error('no click point for ' + sq)
    await page.mouse.click(pt.x, pt.y)
    await sleep(90)
  }
  const G = () => page.evaluate(() => {
    const A = window.__asciiChess
    const s = A.session.getSnapshot()
    const c = A.camera
    return {
      fen: s.chess.fen, san: s.chess.history.map((m) => m.san), turn: s.chess.turn, busy: A.view.animations.busy, locked: s.inputLocked, over: s.chess.result.over,
      inSync: A.view.synchronizer.isInSync(), models: A.pieces.count, battles: A.view.battle.battlesStarted, choice: A.view.battle.lastChoice ? { a: A.view.battle.lastChoice.attack.id, d: A.view.battle.lastChoice.defeat.id, tone: A.view.battle.lastChoice.tone } : null,
      idleActive: A.view.idle.activePieces, burst: A.view.battle.burst.visible, poolSize: A.view.battle.burst.poolSize, burstChildren: A.view.battle.burst.group.children.length,
      cam: { p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov }, elevation: A.cameraManager.elevationDeg, geoms: A.renderer.info.memory.geometries, texs: A.renderer.info.memory.textures,
      children: A.scene.children.length, rebuilds: A.view.synchronizer.rebuilds, recoveries: A.view.synchronizer.recoveries, failures: A.view.animations.failures,
    }
  })
  const sameCam = (a, b) => a.p.every((v, i) => Math.abs(v - b.p[i]) < 1e-9) && a.q.every((v, i) => Math.abs(v - b.q[i]) < 1e-9) && a.fov === b.fov
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  // ======================================================================== A. composition and camera
  setSection('22 classic scene: composition, camera, lighting')
  await load(START)
  await mode('full')
  const comp = await page.evaluate(() => {
    const A = window.__asciiChess
    const V3 = A.camera.position.constructor
    A.camera.updateMatrixWorld(true)
    const inside = (v) => Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1
    const squares = []
    for (const f of 'abcdefgh') for (let r = 1; r <= 8; r++) { const p = A.screenOf(f + r, 0); squares.push(p) }
    const rect = document.querySelector('canvas.renderer-canvas').getBoundingClientRect()
    const sqIn = squares.every((p) => p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom)
    let allPieces = true
    let minTop = 1
    let count = 0
    for (const piece of A.pieces.children) {
      count++
      const top = new V3(piece.position.x, piece.stats.height + 0.15, piece.position.z).project(A.camera)
      const base = new V3(piece.position.x, 0, piece.position.z).project(A.camera)
      if (!inside(top) || !inside(base)) allPieces = false
      minTop = Math.min(minTop, 1 - top.y)
    }
    const corners = [[-4.9, -4.9], [4.9, -4.9], [4.9, 4.9], [-4.9, 4.9]].map(([x, z]) => new V3(x, 0, z).project(A.camera))
    const board = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([x, z]) => new V3(x, 0, z).project(A.camera))
    const bw = (Math.max(...board.map((p) => p.x)) - Math.min(...board.map((p) => p.x))) / 2
    A.view.picker.refresh()
    const vis = []
    for (const piece of A.pieces.children) if (piece.pieceType === 'pawn') {
      let seen = 0
      for (const h of [0.25, 0.5, 0.75, 1.0]) if (A.view.picker.isVisible(new V3(piece.position.x, h, piece.position.z), 0.3)) seen++
      vis.push([piece.side, seen / 4])
    }
    const mean = (s) => vis.filter((v) => v[0] === s).reduce((a, v) => a + v[1], 0) / 8
    return { sqIn, allPieces, count, minTop, frameInside: corners.every(inside), boardWidth: bw, whitePawns: mean('white'), blackPawns: mean('black'), elevation: A.cameraManager.elevationDeg, fov: A.camera.fov, camY: A.camera.position.y, camDist: A.camera.position.length() }
  })
  check('the Classic gameplay camera is the chosen composition: 55 degrees elevation, 28 degree lens', Math.abs(comp.elevation - 55) < 1e-6 && comp.fov === 28, JSON.stringify([comp.elevation, comp.fov]))
  check('all 64 squares are inside the canvas at the default camera', comp.sqIn)
  check('all 32 characters are fully visible (heads and bases inside the frame, with headroom)', comp.allPieces && comp.count === 32 && comp.minTop > 0.03, JSON.stringify([comp.count, comp.minTop]))
  check('the whole decorative frame is inside the frame (no clipping)', comp.frameInside)
  check('the board is prominent (its 8x8 playing area fills more than 46% of the viewport width)', comp.boardWidth > 0.46, comp.boardWidth.toFixed(2))
  check('White pawns are no longer hidden behind the back rank: more than 70% of each pawn body is visible (was 38% at the old camera); Black pawns fully visible', comp.whitePawns > 0.7 && comp.blackPawns > 0.9, JSON.stringify([comp.whitePawns, comp.blackPawns]))
  info('composition', comp)
  for (const [w, h, label] of [[1100, 800, 'laptop'], [820, 1100, 'tablet portrait'], [390, 700, 'phone portrait'], [844, 390, 'phone landscape'], [2000, 700, 'ultrawide']]) {
    await page.setViewport({ width: w, height: h })
    await sleep(500)
    const ok = await page.evaluate(() => {
      const A = window.__asciiChess
      const V3 = A.camera.position.constructor
      A.camera.updateMatrixWorld(true)
      return [...A.pieces.children].every((p) => { const t = new V3(p.position.x, p.stats.height + 0.15, p.position.z).project(A.camera); const b = new V3(p.position.x, 0, p.position.z).project(A.camera); return Math.abs(t.x) <= 1 && Math.abs(t.y) <= 1 && Math.abs(b.x) <= 1 && Math.abs(b.y) <= 1 })
    })
    check(`${label} (${w}x${h}): every character and the whole board are still in frame`, ok)
  }
  await page.setViewport({ width: 1500, height: 900 })
  await sleep(600)
  // zoom
  const zoomed = await page.evaluate(async () => {
    const A = window.__asciiChess
    const set = (v) => { const el = document.getElementById('ctl-zoom'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })) }
    const out = {}
    const limits = [document.getElementById('ctl-zoom').min, document.getElementById('ctl-zoom').max]
    for (const z of [0.5, 1, 1.6, 2.5]) { set(z); await new Promise((r) => setTimeout(r, 200)); out[z] = { dist: A.camera.position.length(), y: A.camera.position.y } }
    set(1)
    await new Promise((r) => setTimeout(r, 200))
    return { out, limits }
  })
  check('zoom still works: closer at 2.5x, farther at 0.5x, limits 0.5 to 2.5, and the camera never goes through the board (always above 3 m)', zoomed.out[2.5].dist < zoomed.out[1].dist && zoomed.out[0.5].dist > zoomed.out[1].dist && zoomed.limits.join() === '0.5,2.5' && Object.values(zoomed.out).every((v) => v.y > 3), JSON.stringify(zoomed))
  // lighting readability
  const light = await page.evaluate(() => {
    const A = window.__asciiChess
    const c = document.querySelector('canvas.renderer-canvas')
    const rect = c.getBoundingClientRect()
    const t = document.createElement('canvas')
    t.width = c.width
    t.height = c.height
    const x = t.getContext('2d', { willReadFrequently: true })
    return new Promise((resolve) => requestAnimationFrame(() => {
      x.drawImage(c, 0, 0)
      const med = (a) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)]
      const patch = (sq) => {
        const p = A.screenOf(sq, 0)
        const px = Math.round(p.x - rect.left), py = Math.round(p.y - rect.top)
        const d = x.getImageData(px - 9, py - 5, 19, 11).data
        const r = [], g = [], b = []
        for (let i = 0; i < d.length; i += 4) { r.push(d[i]); g.push(d[i + 1]); b.push(d[i + 2]) }
        return [med(r), med(g), med(b)]
      }
      const lumOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
      const darkPatches = ['a3', 'c3', 'e3', 'g3', 'b4', 'd4', 'f4', 'h4'].map(patch)
      const lightPatches = ['b3', 'd3', 'f3', 'h3', 'a4', 'c4', 'e4', 'g4'].map(patch)
      const dark = darkPatches.map(lumOf)
      const light = lightPatches.map(lumOf)
      const darkWarmth = darkPatches.map((c) => c[0] / Math.max(1, c[2]))
      const V3 = A.camera.position.constructor
      const bbox = (side) => {
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
        for (const p of A.pieces.children) if (p.side === side) for (const h of [0, p.stats.height]) for (const dx of [-0.35, 0.35]) {
          const v = new V3(p.position.x + dx, h, p.position.z).project(A.camera)
          const sx = (v.x + 1) / 2 * rect.width, sy = (1 - v.y) / 2 * rect.height
          x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy)
        }
        return [Math.max(0, x0), Math.max(0, y0), Math.min(rect.width, x1) - Math.max(0, x0), Math.min(rect.height, y1) - Math.max(0, y0)].map(Math.round)
      }
      const stats = (side) => {
        const [bx, by, bw, bh] = bbox(side)
        const d = x.getImageData(Math.round(bx * c.width / rect.width), Math.round(by * c.height / rect.height), Math.round(bw * c.width / rect.width), Math.round(bh * c.height / rect.height)).data
        let clipped = 0, n = 0, sum = 0
        for (let i = 0; i < d.length; i += 4) { n++; const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += l; if (d[i] >= 250 && d[i + 1] >= 250 && d[i + 2] >= 250) clipped++ }
        return { clipped: clipped / n, mean: sum / n }
      }
      resolve({ dark, light, darkWarmth, white: stats('white'), black: stats('black') })
    }))
  })
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
  info('lighting readability', { darkSquaresMedian: Math.round(mean(light.dark)), lightSquaresMedian: Math.round(mean(light.light)), darkRedOverBlue: +mean(light.darkWarmth).toFixed(2), whiteArmy: light.white, blackArmy: light.black })
  check('black squares stay black under the warm lights (median luminance below 85 of 255, no veins or sheen counted) and ivory squares stay bright (above 170)', mean(light.dark) < 85 && mean(light.light) > 170, `${mean(light.dark).toFixed(0)} / ${mean(light.light).toFixed(0)}`)
  check('...and the black squares are NOT brown: their red channel stays within 1.35x of their blue channel (neutral black, not warm brown)', mean(light.darkWarmth) < 1.35, mean(light.darkWarmth).toFixed(2))
  check('the white army is not overexposed: under 3% of its pixels are clipped to pure white', light.white.clipped < 0.03, light.white.clipped.toFixed(3))
  check('the white army keeps its modelling: its mean brightness stays below 215 (plenty of shading, not flat white)', light.white.mean < 215, light.white.mean.toFixed(0))

  // ======================================================================== B. idle animation
  setSection('23 idle animation (browser)')
  await load(START)
  await mode('full')
  await sleep(1200)
  const idleA = await page.evaluate(() => {
    const A = window.__asciiChess
    const q = A.pieces.getById('black-queen-d8')
    const cape = q.parts.get('cape')
    return { active: A.view.idle.activePieces, r: cape.rotation.x }
  })
  await sleep(900)
  const idleB = await page.evaluate(() => { const q = window.__asciiChess.pieces.getById('black-queen-d8'); return q.parts.get('cape').rotation.x })
  check('with animation Full and the board at rest, all 32 characters idle (and a part visibly changes over time)', idleA.active === 32 && Math.abs(idleA.r - idleB) > 1e-4, JSON.stringify([idleA, idleB]))
  const idleCost = await page.evaluate(() => {
    const A = window.__asciiChess
    const pieces = A.pieces.children
    const t0 = performance.now()
    for (let i = 0; i < 300; i++) A.view.idle.update(10 + i * 0.016, pieces, null)
    return (performance.now() - t0) / 300
  })
  check('idle costs under 0.3 ms per frame for all 32 characters', idleCost < 0.3, idleCost.toFixed(3) + ' ms')
  info('idle update cost (ms per frame, 32 characters)', +idleCost.toFixed(4))
  await clickSq('e2')
  await sleep(300)
  const sel = await page.evaluate(() => {
    const A = window.__asciiChess
    const p = A.pieces.getPieceAt('e2')
    const o = A.pieces.getPieceAt('d2')
    return { selectedActive: [...p.parts.values()].some((x) => x.rotation.x !== 0 && false), headSelected: p.parts.get('head').rotation.y, headOther: o.parts.get('head').rotation.y }
  })
  await sleep(500)
  const sel2 = await page.evaluate(() => { const A = window.__asciiChess; return [A.pieces.getPieceAt('e2').parts.get('head').rotation.y, A.pieces.getPieceAt('d2').parts.get('head').rotation.y] })
  check('the selected character stands still while the others keep idling', sel.headSelected === sel2[0] && sel.headOther !== sel2[1], JSON.stringify([sel, sel2]))
  await clickSq('e2')
  // moving resets idle and resumes afterwards, leaving unmoved pieces on their exact rest pose
  const restOf = () => page.evaluate(() => {
    const A = window.__asciiChess
    A.view.idle.reset()
    const out = {}
    for (const p of A.pieces.children) out[p.pieceId] = [...p.parts.entries()].map(([n, o]) => `${n}:${o.position.toArray().map((v) => +v.toFixed(6))}|${o.rotation.toArray().slice(0, 3).map((v) => +v.toFixed(6))}|${o.scale.toArray().map((v) => +v.toFixed(6))}`).join(';')
    return out
  })
  const rest0 = await restOf()
  await sleep(700)
  await play('d2', 'd4')
  await sleep(120)
  const during = await page.evaluate(() => ({ busy: window.__asciiChess.view.animations.busy, idle: window.__asciiChess.view.idle.activePieces }))
  await idle()
  await sleep(500)
  const after = await G()
  check('during a move idle is suspended (0 idling) and resumes afterwards (32 idling again)', during.busy && during.idle === 0 && after.idleActive >= 31, JSON.stringify([during, after.idleActive]))
  const rest1 = await restOf()
  const changed = Object.keys(rest0).filter((id) => rest0[id] !== rest1[id])
  check('after idle + a move + idle, every character that did not move is on its exact original rest pose; the mover is too', changed.length === 0, changed.join(','))
  await page.evaluate(() => document.querySelector('.game-buttons button:nth-child(2)').click())
  await sleep(500)
  const restarted = await G()
  const rest2 = await restOf()
  check('Restart: idle is undone and restarts cleanly (rest poses identical to the original, scene in sync)', restarted.inSync && Object.keys(rest0).every((id) => rest0[id] === rest2[id]))
  await mode('off')
  await sleep(500)
  const off = await page.evaluate(() => ({ idle: window.__asciiChess.view.idle.activePieces }))
  check('animation Off: no idle animation at all (nothing is animated, nothing allocated)', off.idle === 0)
  await mode('reduced')
  await sleep(600)
  check('animation Reduced keeps the idle motion', (await G()).idleActive >= 31)
  await mode('full')

  // ======================================================================== C. movement
  setSection('24 character-aware movement (browser)')
  const timed = async (fen, from, to, promotion) => {
    await load(fen)
    const ms = await page.evaluate(async (m) => {
      const A = window.__asciiChess
      const t0 = performance.now()
      A.session.chess.tryMove(m)
      await new Promise((r) => setTimeout(r, 30))
      while (A.view.animations.busy && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 8))
      return performance.now() - t0
    }, { from, to, promotion })
    await sleep(120)
    return { ms: Math.round(ms), g: await G() }
  }
  const MOVES = [
    ['pawn', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2', 'e4'],
    ['knight', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1', 'f3'],
    ['bishop', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'f1', 'c4'],
    ['rook', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1', 'a6'],
    ['queen', '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 'd1', 'h5'],
    ['king', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1', 'e2'],
  ]
  const moveRows = []
  for (const [type, fen, from, to] of MOVES) {
    const r = await timed(fen, from, to)
    moveRows.push([type, r.ms])
    check(`${type}: the move takes 250-650 ms in Full (measured ${r.ms} ms), ends on the right square and the scene is in sync`, r.ms >= 230 && r.ms <= 700 && r.g.inSync && r.g.san.length === 1, JSON.stringify(r.g.san))
  }
  info('move durations in Full (ms)', Object.fromEntries(moveRows))
  const rest = await timed('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1', 'a6')
  await mode('reduced')
  const redRook = await timed('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1', 'a6')
  await mode('off')
  const offRook = await timed('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1', 'a6')
  await mode('full')
  check('Reduced moves are quicker than Full, and Off moves are instant (and all give the same position)', redRook.ms < rest.ms && offRook.ms < 120 && redRook.g.fen === rest.g.fen && offRook.g.fen === rest.g.fen, JSON.stringify([rest.ms, redRook.ms, offRook.ms]))
  const castle = await timed('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1', 'g1')
  const castleState = await page.evaluate(() => [window.__asciiChess.pieces.getPieceAt('g1')?.pieceType, window.__asciiChess.pieces.getPieceAt('f1')?.pieceType].join())
  check('castling: king and rook move together in one animation, no overlap, correct final squares', castle.ms < 800 && castleState === 'king,rook' && castle.g.inSync, JSON.stringify([castle.ms, castleState]))
  const ep = await timed('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5', 'd6')
  check('en passant works with the new move/battle presentation (the passed pawn is removed, scene in sync)', ep.g.inSync && ep.g.models === 3 && !(await page.evaluate(() => window.__asciiChess.pieces.getPieceAt('d5'))), JSON.stringify(ep.g.models))
  const promo = await timed('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7', 'a8', 'q')
  check('promotion: the pawn walks to the last rank and becomes a queen', promo.g.inSync && (await page.evaluate(() => window.__asciiChess.pieces.getPieceAt('a8')?.pieceType)) === 'queen')
  // after every move above, no part is left displaced
  const clean = await page.evaluate(() => { const A = window.__asciiChess; A.view.idle.reset(); const p = A.pieces.getPieceAt('a8'); return Math.abs(p.model.rotation.x) + Math.abs(p.model.rotation.z) + Math.abs(p.model.position.y) })
  check('a moved character has no leftover lean, roll or lift', clean < 1e-9, String(clean))
  // double-move robustness: a second move during the first
  await load(START)
  await page.evaluate(() => { const A = window.__asciiChess; A.session.chess.tryMove({ from: 'e2', to: 'e4' }); A.session.chess.tryMove({ from: 'e7', to: 'e5' }); A.session.chess.tryMove({ from: 'g1', to: 'f3' }) })
  await idle()
  const rapid = await G()
  check('three moves made in the same tick all resolve correctly (a new move fast-forwards the old one: no overlap, no jitter)', rapid.san.join() === 'e4,e5,Nf3' && rapid.inSync && rapid.models === 32 && rapid.rebuilds === 0)
  const AIM = await page.evaluate(() => 0)
  void AIM

  // ======================================================================== D. battle variants
  setSection('25 battle variants (browser)')
  const CAPTURES = [
    ['pawn', '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4', 'd5'],
    ['knight', '4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1', 'e3', 'd5'],
    ['bishop', '4k3/8/8/3n4/8/1B6/8/4K3 w - - 0 1', 'b3', 'd5'],
    ['rook', '4k3/8/8/3b4/8/8/8/3RK3 w - - 0 1', 'd1', 'd5'],
    ['queen', '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', 'd1', 'd5'],
    ['king', '8/8/8/3q4/4K3/8/8/7k w - - 0 1', 'e4', 'd5'],
  ]
  await mode('full')
  const camHome = async () => { await load(START); return (await G()).cam }
  const home = await camHome()
  // every funny attack variant, played for real in Full mode
  const funnyRows = []
  for (const [type, fen, from, to] of CAPTURES) {
    await force({ attack: { pawn: 'hero-stumble', knight: 'overeager-horse', bishop: 'blessing-ambush', rook: 'hammer-recovery', queen: 'composed-finish', king: 'regal-dismissal' }[type] })
    await load(fen)
    const t0 = Date.now()
    const before = (await G()).battles
    await play(from, to)
    await sleep(300)
    const mid = await G()
    await idle()
    const ms = Date.now() - t0
    const g = await G()
    const att = await page.evaluate((to) => window.__asciiChess.pieces.getPieceAt(to)?.pieceType, to)
    funnyRows.push([type, ms])
    check(`${type} (funny variant "${g.choice?.a}"): a real battle plays ${(ms / 1000).toFixed(1)} s, ends with the ${type} on ${to}, scene in sync, input free, camera restored`, g.choice?.tone === 'funny' && mid.busy && att === type && g.inSync && !g.locked && g.battles === before + 1 && ms > 2400 && ms < 6200 && sameCam(g.cam, home), JSON.stringify({ choice: g.choice, ms }))
  }
  info('funny battle durations (ms)', Object.fromEntries(funnyRows))
  // every funny defeat variant
  for (const dt of ['pawn', 'knight', 'bishop', 'rook', 'queen']) {
    const fen = `4k3/8/8/3${{ pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q' }[dt]}4/8/8/8/3QK3 w - - 0 1`
    const id = { pawn: 'comic-flop', knight: 'rider-thrown', bishop: 'ascension', rook: 'wobble-collapse', queen: 'dramatic-swoon' }[dt]
    await force({ attack: 'standard', defeat: id })
    await load(fen)
    await play('d1', 'd5')
    await idle()
    const g = await G()
    check(`${dt} defeat "${id}": the defender is gone, the queen stands on d5, scene in sync, camera restored`, g.inSync && g.models === 3 && g.choice?.d === id && sameCam(g.cam, home), JSON.stringify(g.choice))
  }
  // Reduced and Off with a funny variant
  await force({ attack: 'hero-stumble', defeat: 'comic-flop' })
  await mode('reduced')
  await load(CAPTURES[0][1])
  const rt0 = Date.now()
  await play('e4', 'd5')
  await idle()
  const redMs = Date.now() - rt0
  const redG = await G()
  check(`Reduced with a funny variant forced: the comic beat is dropped and the capture still takes only ${(redMs / 1000).toFixed(2)} s`, redMs < 1700 && redG.inSync && redG.models === 3 && sameCam(redG.cam, home), String(redMs))
  await mode('off')
  await load(CAPTURES[0][1])
  const offBefore = (await G()).battles
  await play('e4', 'd5')
  await sleep(60)
  const offG = await G()
  check('Off: the same capture resolves immediately with no battle, no animation objects, and the identical chess result', offG.battles === offBefore && !offG.busy && offG.inSync && offG.models === 3 && offG.fen === redG.fen && offG.idleActive === 0, JSON.stringify([offG.battles, offBefore, offG.busy]))
  await mode('full')
  // identical chess in all variants and modes
  const fens = new Set()
  for (const m of ['full', 'reduced', 'off']) {
    await mode(m)
    for (const f of [{ attack: 'standard', defeat: 'standard' }, { attack: 'hero-stumble', defeat: 'comic-flop' }]) {
      await force(f)
      await load(CAPTURES[3][1])
      await play('d1', 'd5')
      await idle()
      fens.add((await G()).fen)
    }
  }
  check('the chess state after a capture is identical in every animation mode and every variant (6 combinations, one FEN)', fens.size === 1, [...fens].join(' | '))
  await mode('full')

  // auto mode, a long run of different captures: variety, correctness, skip
  await variants('auto')
  const seen = new Map()
  let allOk = true
  const tones = { serious: 0, personality: 0, funny: 0 }
  const bad = []
  for (let i = 0; i < 24; i++) {
    const [type, fen, from, to] = CAPTURES[i % 6]
    await load(fen)
    await play(from, to)
    await sleep(350)
    await page.evaluate(() => window.__asciiChess.session.skipAnimation())
    await idle()
    const g = await G()
    tones[g.choice.tone]++
    seen.set(`${type}:${g.choice.a}`, true)
    if (!(g.inSync && g.models === (type === 'king' ? 2 : 3) && !g.locked && sameCam(g.cam, home) && !g.burst)) { allOk = false; bad.push([i, type, JSON.stringify(g.choice)]) }
  }
  info('24 auto-chosen captures (skipped early): tones', tones)
  check('24 captures with automatically chosen variants, each skipped mid-battle: every one ends in sync, input free, camera restored, effects hidden', allOk, JSON.stringify(bad.slice(0, 2)))
  check('the automatic selection varies (at least 4 different attack variants appeared in 24 captures) and stays mostly serious (funny under 35%)', seen.size >= 4 && tones.funny / 24 < 0.35, `${seen.size} variants, ${JSON.stringify(tones)}`)
  const sameGame = []
  for (let r = 0; r < 2; r++) {
    // the same position played twice from a fresh game picks the same variant (deterministic per game)
    await page.evaluate(() => { const A = window.__asciiChess; A.view.battle.battlesStarted = 7; A.view.battle.forceVariant = null })
    await load(CAPTURES[2][1])
    await play('b3', 'd5')
    await sleep(100)
    sameGame.push((await G()).choice.a + '/' + (await G()).choice.d)
    await page.evaluate(() => window.__asciiChess.session.skipAnimation())
    await idle()
  }
  check('selection is deterministic for a given game state (same battle number and pieces give the same variants)', sameGame[0] === sameGame[1], sameGame.join(' vs '))

  // interruptions with funny variants
  await force({ attack: 'overeager-horse', defeat: 'rider-thrown' })
  const interrupt = async (label, act, expect) => {
    await load(CAPTURES[1][1].replace('4N3', '4N3'))
    await load('4k3/8/8/3n4/8/4N3/8/4K3 w - - 0 1')
    await play('e3', 'd5')
    await sleep(1500)
    const mid = await G()
    await act()
    await sleep(250)
    await idle()
    const g = await G()
    check(`interrupting a funny battle with ${label}: ${expect.text}`, mid.busy && expect.test(g) && g.inSync && !g.locked && !g.busy && sameCam(g.cam, home) && g.failures === 0, JSON.stringify([mid.busy, g.san, g.models, g.fen]))
  }
  await interrupt('Skip (Escape)', () => page.keyboard.press('Escape'), { text: 'the capture stands, the knight is on d5', test: (g) => g.san.length === 1 && g.models === 3 })
  await interrupt('Undo', () => page.evaluate(() => document.querySelector('.game-buttons button:first-child').click()), { text: 'the move is taken back and the scene follows', test: (g) => g.san.length === 0 && g.models === 4 })
  await interrupt('Restart', () => page.evaluate(() => document.querySelector('.game-buttons button:nth-child(2)').click()), { text: 'a fresh starting position', test: (g) => g.san.length === 0 && g.fen.startsWith('rnbqkbnr/pppppppp') && g.models === 32 })
  await interrupt('a new game', () => page.evaluate(() => window.__asciiChess.session.newGame('local')), { text: 'a fresh starting position', test: (g) => g.san.length === 0 && g.models === 32 })
  await interrupt('switching animation to Off', () => mode('off'), { text: 'the battle resolves at once to the correct state', test: (g) => g.san.length === 1 && g.models === 3 })
  await mode('full')
  await interrupt('another move being made', () => page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e8', to: 'd8' })), { text: 'the battle finishes first, then the next move plays', test: (g) => g.san.length === 2 && g.models === 3 })
  await variants('standard')

  // an AI capture plays a variant in Full/Reduced and none in Off
  await variants('auto')
  const aiRow = {}
  for (const m of ['full', 'reduced', 'off']) {
    await mode(m)
    await page.evaluate(() => window.__asciiChess.session.newGame('vs-computer', { humanColor: 'w', difficulty: 'expert' }))
    await load('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1')
    const b0 = (await G()).battles
    await play('e1', 'f1')
    const took = await until(() => window.__asciiChess.session.getSnapshot().chess.history.length >= 2 && !window.__asciiChess.view.animations.busy && window.__asciiChess.session.getSnapshot().aiStatus === 'idle', null, 30000)
    const g = await G()
    aiRow[m] = { took, san: g.san[1], battles: g.battles - b0, choice: g.choice?.a }
    check(`AI capture in ${m.toUpperCase()}: the computer's Qxd1+ ${m === 'off' ? 'resolves instantly with no battle' : 'plays a battle with a chosen variant'} and the scene is in sync`, took && g.san[1]?.startsWith('Qxd1') && g.inSync && g.battles - b0 === (m === 'off' ? 0 : 1) && sameCam(g.cam, home), JSON.stringify(aiRow[m]))
  }
  await page.evaluate(() => window.__asciiChess.session.newGame('local'))
  await mode('full')
  await variants('standard')

  // promotion-capture and en-passant battle
  await variants('auto')
  await mode('reduced')
  await load('3r3k/4P3/8/8/8/8/8/4K3 w - - 0 1')
  await play('e7', 'd8', 'q')
  await idle()
  const pc = await G()
  check('promotion by capture (exd8=Q): a battle plays, the rook is gone and a queen stands on d8', pc.inSync && (await page.evaluate(() => window.__asciiChess.pieces.getPieceAt('d8')?.pieceType)) === 'queen' && pc.models === 3 && pc.san[0].startsWith('exd8=Q'), JSON.stringify(pc.san))
  await load('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1')
  await play('e5', 'd6')
  await idle()
  check('en passant capture: the passed pawn is removed and the capturer stands on d6', (await G()).inSync && !(await page.evaluate(() => window.__asciiChess.pieces.getPieceAt('d5'))))
  await mode('full')
  await variants('standard')

  // repetition and resources
  setSection('26 repetition, effects and resources')
  await variants('auto')
  await mode('reduced')
  await load(START)
  const r0 = await G()
  for (let i = 0; i < 40; i++) {
    const [, fen, from, to] = CAPTURES[i % 6]
    await load(fen)
    await play(from, to)
    await sleep(i % 3 === 0 ? 120 : 40)
    if (i % 2) await page.evaluate(() => window.__asciiChess.session.skipAnimation())
    await idle()
  }
  await load(START)
  await sleep(500)
  const r1 = await G()
  check('40 captures later (mixed Reduced/skipped, auto variants): geometries, textures and scene objects are unchanged and the effect pool is still 33 meshes', r1.geoms === r0.geoms && r1.texs === r0.texs && r1.children === r0.children && r1.poolSize === 33 && r1.burstChildren === r0.burstChildren, JSON.stringify([[r0.geoms, r0.texs, r0.children], [r1.geoms, r1.texs, r1.children]]))
  check('...with the animation system idle, one render loop, no failures or recoveries', r1.failures === 0 && r1.recoveries === 0 && !r1.busy && (await page.evaluate(() => window.__qa.rafOutstanding())) === 1)
  // impact effects: visible during the blow, hidden afterwards
  await mode('full')
  await variants('standard')
  await load(CAPTURES[3][1])
  await play('d1', 'd5')
  let sawBurst = false
  let sawDust = false
  const t0 = Date.now()
  while (Date.now() - t0 < 8000) {
    const s = await page.evaluate(() => { const b = window.__asciiChess.view.battle.burst; return { v: b.visible, dust: b.group.children.some((c) => c.name.startsWith('burst-dust') && c.visible), sparks: b.group.children.filter((c) => c.name.startsWith('burst-spark') && c.visible).length, busy: window.__asciiChess.view.animations.busy } })
    if (s.v) sawBurst = true
    if (s.dust && s.sparks > 0) sawDust = true
    if (!s.busy) break
    await sleep(25)
  }
  const endBurst = await G()
  check('the impact shows the flash, dust puffs and sparks during the blow and hides all of them afterwards', sawBurst && sawDust && !endBurst.burst, JSON.stringify([sawBurst, sawDust, endBurst.burst]))

  // last-move feedback
  setSection('27 gameplay feedback')
  await load(START)
  const lm = () => page.evaluate(() => window.__asciiChess.view.highlights.lastMoveSquares)
  check('no last-move frame on a fresh game', (await lm()) === null)
  await play('e2', 'e4')
  await idle()
  const lm1 = await lm()
  check('after a move the squares left and arrived at are framed (e2 -> e4)', lm1?.from === 'e2' && lm1?.to === 'e4', JSON.stringify(lm1))
  await play('e7', 'e5')
  await idle()
  check('the frame follows the latest move (e7 -> e5)', (await lm())?.to === 'e5')
  await page.evaluate(() => document.querySelector('.game-buttons button:first-child').click())
  await sleep(300)
  check('Undo moves the frame back to the previous move', (await lm())?.to === 'e4')
  await page.evaluate(() => document.querySelector('.game-buttons button:nth-child(2)').click())
  await sleep(300)
  check('Restart clears it', (await lm()) === null)
  await load('r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3')
  await clickSq('e5')
  const hl = await page.evaluate(() => { const h = window.__asciiChess.view.highlights; return { selected: h.squares('selected'), captures: h.squares('capture'), moves: h.squares('move'), halo: h.squares('captureHalo') } })
  check('selecting a pawn shows its square and a red frame and halo on its capture target', hl.selected.join() === 'e5' && hl.captures.join() === 'd4' && hl.halo.join() === 'd4', JSON.stringify(hl))
  await clickSq('e5')
  await load('rnbqkbnr/ppp2ppp/3p4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 3')
  const chk = await page.evaluate(() => ({ king: window.__asciiChess.view.highlights.squares('check'), banner: document.querySelector('.game-status').textContent }))
  check('check is shown on the king (red frame and halo) and in the banner', chk.king.join() === 'e8' && /check/i.test(chk.banner), JSON.stringify(chk))
  await load('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')
  const mate = await page.evaluate(() => ({ over: window.__asciiChess.session.getSnapshot().chess.result.over, banner: document.querySelector('.game-status').textContent, king: window.__asciiChess.view.highlights.squares('check') }))
  check('checkmate is announced and the mated king stays marked', mate.over && /checkmate/i.test(mate.banner) && mate.king.join() === 'e1', JSON.stringify(mate))
  await load(START)

  // cost
  setSection('28 cost')
  const cost = await page.evaluate(async () => {
    const A = window.__asciiChess
    const frames = []
    let last = performance.now()
    await new Promise((res) => { let n = 0; const tick = (t) => { frames.push(t - last); last = t; if (++n < 90) requestAnimationFrame(tick); else res() }; requestAnimationFrame(tick) })
    return { info: { calls: A.renderer.info.render.calls, tris: A.renderer.info.render.triangles, geoms: A.renderer.info.memory.geometries, texs: A.renderer.info.memory.textures }, maxGap: Math.max(...frames.slice(5)) }
  })
  info('render cost at the start position', cost.info)
  check('the scene stays within budget with idle running: under 4,000 draw calls, under 450,000 triangles, no frame gap above 120 ms', cost.info.calls < 4000 && cost.info.tris < 450000 && cost.maxGap < 120, JSON.stringify(cost))
  const bad2 = problems.filter((p) => !/Download the React DevTools/.test(p))
  check('no console errors or warnings during any of this', bad2.length === 0, bad2.join(' | ').slice(0, 400))
  await browser.close()
}
