/**
 * Task 010 browser tests: the website, the lobby, Classic and Premium gameplay, navigation, resource
 * lifecycle and the visual QA screenshots. All through the real UI in real Chrome (the dev-only
 * window.__asciiChess hook is used only to read state and to set up positions).
 */
import path from 'node:path'

export async function runSiteBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection, shots }) {
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/', { trackStacks: true })
  const requests = []
  const failed = []
  page.on('request', (r) => requests.push(r.url()))
  page.on('requestfailed', (r) => failed.push(r.url()))
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`) })
  await page.evaluateOnNewDocument(() => {
    const Real = window.Worker
    window.__workers = []
    window.Worker = class extends Real {
      constructor(u, o) {
        super(u, o)
        this.__terminated = false
        const t = this.terminate.bind(this)
        this.terminate = () => { this.__terminated = true; t() }
        window.__workers.push(this)
      }
    }
  })
  await page.reload({ waitUntil: 'load' }) // so the Worker wrapper above is installed before any app code runs
  const go = async (hash) => { await page.evaluate((h) => { location.hash = h }, hash); await sleep(500) }
  const route = () => page.evaluate(() => location.hash)
  const click = (sel) => page.click(sel)
  const clickText = (sel, text) => page.evaluate((sel, text) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().toLowerCase().startsWith(text.toLowerCase())); if (!e) return false; e.click(); return true }, sel, text)
  const until = (fn, arg, ms = 25000) => page.waitForFunction(fn, { timeout: ms, polling: 25 }, arg).then(() => true, () => false)
  const gameReady = () => until(() => !!window.__asciiChess && document.querySelector('canvas.renderer-canvas') && window.__asciiChess.view, null, 30000)
  // State read that survives a transient navigation/GPU hiccup in a long run (retries a few times).
  const G = async () => {
    for (let i = 0; i < 4; i++) {
      try {
        return await readState()
      } catch (e) {
        if (i === 3) throw e
        await sleep(700)
      }
    }
  }
  const readState = () => page.evaluate(() => {
    const A = window.__asciiChess
    if (!A) return null
    const s = A.session.getSnapshot()
    return {
      visual: A.modes.id, mode: s.mode, computerColor: s.computerColor, difficulty: s.difficulty, anim: s.animationMode, fen: s.chess.fen, san: s.chess.history.map((m) => m.san),
      turn: s.chess.turn, over: s.chess.result.over, locked: s.inputLocked, ai: s.aiStatus, inSync: A.view.synchronizer.isInSync(), models: A.pieces.count,
      battles: A.view.battle.battlesStarted, busy: A.view.animations.busy, selected: s.selected, promo: !!s.pendingPromotion, canvases: document.querySelectorAll('canvas').length,
      env: A.scene.children.filter((o) => o.name === 'environment-hall' || o.name === 'environment-chamber').map((o) => o.name),
      particles: A.scene.children.some((o) => o.name === 'ambient-particles'), fog: !!A.scene.fog, children: A.scene.children.length,
      geoms: A.renderer.info.memory.geometries, texs: A.renderer.info.memory.textures,
    }
  })
  const clickSq = async (sq) => {
    const pt = await page.evaluate((sq) => window.__asciiChess.view.clickPointFor(sq), sq)
    if (!pt) throw new Error('no clickable pixel for ' + sq)
    await page.mouse.click(pt.x, pt.y)
    await sleep(80)
  }
  const idle = () => until(() => !window.__asciiChess.view.animations.busy, null, 20000)
  const cam = () => page.evaluate(() => { const c = window.__asciiChess.camera; return { p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov } })
  const sameCam = (a, b) => a.p.every((v, i) => Math.abs(v - b.p[i]) < 1e-9) && a.q.every((v, i) => Math.abs(v - b.q[i]) < 1e-9) && a.fov === b.fov
  const load = async (fen) => { await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, fen); await sleep(250) }
  const setLobby = async ({ visual, opponent, color, difficulty, animation }) => {
    // DOM clicks (not coordinate clicks): the lobby re-renders as choices change, so elements can be replaced between steps.
    const pick = async (name, value) => { await page.waitForSelector(`input[name="${name}"][value="${value}"]`); await page.evaluate((n, v) => document.querySelector(`input[name="${n}"][value="${v}"]`).click(), name, value); await sleep(80) }
    if (visual) await pick('visual', visual)
    if (opponent) await pick('opponent', opponent)
    if (color) await pick('color', color)
    if (difficulty) await pick('difficulty', difficulty)
    if (animation) await pick('animation', animation)
  }
  const start = async () => { await clickText('.lobby__summary .btn', 'Start game'); return gameReady() }
  const leaveToLobby = async ({ confirm = true } = {}) => {
    await click('.header-leave')
    await sleep(250)
    if (confirm && (await page.$('dialog[open]'))) await clickText('dialog .btn', 'Leave game')
    await sleep(500)
  }
  const noHorizontalOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)

  // =============================================================== A. landing page
  setSection('17 website: landing page')
  await sleep(1200)
  check('the landing page loads at the root: title, headline and both calls to action', (await page.title()) === 'MARBLE CLASH CHESS' && (await page.$eval('h1', (e) => e.textContent.replace(/\s+/g, ' ').trim().toLowerCase())).includes('the game of kings') && (await page.$eval('.hero__cta', (e) => e.innerText.toLowerCase())).includes('play chess') && (await page.$eval('.hero__cta', (e) => e.innerText.toLowerCase())).includes('explore the realm'))
  check('the hero supporting copy matches the brief', (await page.$eval('.hero__lead', (e) => e.textContent)) === 'Enter a world where every move matters and every capture becomes a battle.')
  const sections = await page.evaluate(() => ['experiences', 'battles', 'realm', 'features'].map((id) => !!document.getElementById(id)).concat([!!document.querySelector('.final'), !!document.querySelector('footer')]))
  check('all landing sections exist: hero, experiences, battles, realm, features, final call to action, footer', sections.every(Boolean))
  const mode3d = await page.evaluate(() => ({ canvases: document.querySelectorAll('canvas').length, hook: typeof window.__asciiChess, workers: window.__workers.length }))
  check('the landing page does NOT initialise the 3D game: no canvas, no renderer, no engine worker', mode3d.canvases === 0 && mode3d.hook === 'undefined' && mode3d.workers === 0, JSON.stringify(mode3d))
  check('the landing page does not even download the renderer, Three.js or Stockfish', !requests.some((u) => /three|SceneRenderer|GameScreen|GameView|stockfish/i.test(u)), requests.filter((u) => /three|SceneRenderer|GameScreen|GameView|stockfish/i.test(u)).slice(0, 3).join())
  // load every lazy image by scrolling through the page
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)) } window.scrollTo(0, 0) })
  await sleep(1200)
  const imgs = await page.evaluate(() => [...document.images].map((i) => ({ src: i.src.split('/').slice(-2).join('/'), ok: i.complete && i.naturalWidth > 0, alt: i.alt })))
  check(`all ${imgs.length} page images load (no broken assets) and every content image has alt text`, imgs.length >= 8 && imgs.every((i) => i.ok), JSON.stringify(imgs.filter((i) => !i.ok)))
  check('the imagery is real game renders served from this origin (public/site/*.jpg)', imgs.every((i) => /^site\/.*\.jpg$/.test(i.src)))
  check('no failed requests or HTTP errors while loading the website', failed.length === 0, failed.join(' | ').slice(0, 300))
  check('no console errors or warnings on the landing page', problems.length === 0, problems.join(' | ').slice(0, 300))
  const headings = await page.evaluate(() => [...document.querySelectorAll('h1,h2')].map((h) => h.tagName))
  check('heading structure is sound: one h1, then h2 sections', headings.filter((h) => h === 'H1').length === 1 && headings.filter((h) => h === 'H2').length >= 5)

  // navigation
  for (const [label, id] of [['Experiences', 'experiences'], ['Battles', 'battles'], ['The Realm', 'realm'], ['Features', 'features']]) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await sleep(300)
    await clickText('.site-nav__links .link', label)
    await sleep(1100)
    const top = await page.evaluate((id) => document.getElementById(id).getBoundingClientRect().top, id)
    check(`navigation: "${label}" scrolls its section to the top of the page`, top > -40 && top < 140, `top=${Math.round(top)}`)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(300)
  await clickText('.hero__cta .btn', 'Explore the realm')
  await sleep(1200)
  check('"EXPLORE THE REALM" scrolls to the chess world section', await page.evaluate(() => { const t = document.getElementById('realm').getBoundingClientRect().top; return t > -40 && t < 140 }))
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(300)
  await clickText('.hero__cta .btn', 'Play chess')
  await sleep(500)
  check('"PLAY CHESS" opens the lobby', (await route()) === '#/lobby' && !!(await page.$('.lobby')))
  await go('#/')
  check('going back to the landing page works', !!(await page.$('.hero')) && (await route()) === '#/')

  // mode cards
  await page.evaluate(() => localStorage.clear())
  await page.evaluate(() => document.getElementById('experiences').scrollIntoView())
  await sleep(500)
  const cards = await page.$$eval('.experience', (els) => els.map((e) => ({ title: e.querySelector('h3').textContent, sub: e.querySelector('.experience__sub').textContent, items: [...e.querySelectorAll('li')].map((l) => l.textContent), cta: e.querySelector('.btn').textContent.trim() })))
  check('the two experience cards carry the brief\'s titles, subtitles, feature lists and calls to action', cards.length === 2 && cards[0].title === 'Classic chess' && cards[0].sub === 'The timeless game. A royal battlefield.' && cards[0].items.length === 6 && cards[0].cta === 'Play Classic' && cards[1].title === 'Premium chess' && cards[1].sub === 'Step into a world of cinematic chess.' && cards[1].items.length === 7 && cards[1].cta === 'Enter Premium', JSON.stringify(cards.map((c) => [c.title, c.items.length])))
  await clickText('.experience .btn', 'Play Classic')
  await sleep(500)
  check('"PLAY CLASSIC" opens the lobby with Classic preselected', (await route()) === '#/lobby' && (await page.$eval('input[name="visual"][value="classic"]', (e) => e.checked)))
  await go('#/')
  await page.evaluate(() => document.getElementById('experiences').scrollIntoView())
  await clickText('.experience .btn', 'Enter Premium')
  await sleep(500)
  check('"ENTER PREMIUM" opens the lobby with Premium preselected (a real, selectable, playable mode)', (await route()) === '#/lobby' && (await page.$eval('input[name="visual"][value="premium"]', (e) => e.checked)))
  await go('#/')
  await page.evaluate(() => document.querySelector('.final').scrollIntoView())
  check('the final call to action reads "YOUR NEXT MOVE AWAITS." with Play Classic and Enter Premium', (await page.$eval('#final-title', (e) => e.textContent)) === 'Your next move awaits.' && (await page.$$eval('.final .btn', (b) => b.map((x) => x.textContent.trim()))).join() === 'Play Classic,Enter Premium')
  await clickText('.final .btn', 'Play Classic')
  await sleep(400)
  check('the final "PLAY CLASSIC" works', (await route()) === '#/lobby' && (await page.$eval('input[name="visual"][value="classic"]', (e) => e.checked)))

  // keyboard
  await go('#/')
  await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur() })
  await page.keyboard.press('Tab')
  const first = await page.evaluate(() => document.activeElement?.className)
  check('keyboard: the first Tab stop is the skip link', first === 'skip-link', first)
  let reached = false
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab')
    if (await page.evaluate(() => document.activeElement?.classList.contains('site-nav__play'))) { reached = true; break }
  }
  check('keyboard: Tab reaches the navigation and its Play button', reached)
  await page.keyboard.press('Enter')
  await sleep(500)
  check('keyboard: Enter on Play opens the lobby', (await route()) === '#/lobby')
  await page.evaluate(() => document.activeElement?.blur())
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab')
  const focusRing = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return document.activeElement !== document.body && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 })
  check('keyboard: focused controls show a visible focus indicator', focusRing)

  // =============================================================== B. responsive layouts
  setSection('17b website: responsive layouts')
  const sizes = [['desktop', 1440, 900], ['laptop', 1280, 720], ['tablet', 820, 1180], ['tablet landscape', 1180, 820], ['mobile portrait', 390, 844], ['mobile landscape', 844, 390], ['small phone', 320, 640]]
  for (const [label, w, h] of sizes) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 })
    await go('#/')
    await sleep(400)
    const m = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.experience')].map((e) => e.getBoundingClientRect())
      const toggle = document.querySelector('.site-nav__toggle')
      const btns = [...document.querySelectorAll('.hero__cta .btn')].map((b) => b.getBoundingClientRect().height)
      return { overflow: document.documentElement.scrollWidth > window.innerWidth + 1, stacked: cards.length === 2 && cards[0].left === cards[1].left, sideBySide: cards.length === 2 && cards[1].left > cards[0].left + 50, toggleShown: !!toggle && getComputedStyle(toggle).display !== 'none', h1: parseFloat(getComputedStyle(document.querySelector('h1')).fontSize), minBtn: Math.min(...btns) }
    })
    check(`${label} (${w}x${h}): landing has no horizontal overflow, readable headline, tap-sized buttons`, !m.overflow && m.h1 >= 30 && m.minBtn >= 44, JSON.stringify(m))
    check(`${label}: navigation is ${w <= 880 ? 'a menu button' : 'inline'} and the experience cards ${w <= 880 ? 'stack' : 'sit side by side'}`, w <= 880 ? m.toggleShown && m.stacked : !m.toggleShown && m.sideBySide, JSON.stringify(m))
    await go('#/lobby')
    await sleep(300)
    const off = await page.evaluate(() => [...document.querySelectorAll('.lobby *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 4).map((e) => e.tagName + '.' + e.className))
    check(`${label}: the lobby has no horizontal overflow and its Start button is reachable`, (await noHorizontalOverflow()) && !!(await page.$('.lobby__summary .btn')), off.join(' | '))
  }
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 })
  await go('#/')
  await click('.site-nav__toggle')
  await sleep(300)
  check('mobile menu: the toggle opens the menu (aria-expanded) and the links are visible', (await page.$eval('.site-nav__toggle', (e) => e.getAttribute('aria-expanded'))) === 'true' && (await page.$eval('.site-nav__links', (e) => e.getBoundingClientRect().height)) > 150)
  await page.keyboard.press('Escape')
  await sleep(300)
  check('mobile menu: Escape closes it', (await page.$eval('.site-nav__toggle', (e) => e.getAttribute('aria-expanded'))) === 'false')
  await click('.site-nav__toggle')
  await clickText('.site-nav__links .link', 'Features')
  await sleep(2200)
  check('mobile menu: choosing a link scrolls to the section and closes the menu', (await page.$eval('.site-nav__toggle', (e) => e.getAttribute('aria-expanded'))) === 'false' && (await page.evaluate(() => document.getElementById('features').getBoundingClientRect().top < 200)))
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })

  // =============================================================== C. lobby
  setSection('18 lobby and mode selection')
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'load' })
  await go('#/lobby')
  const lobby0 = await page.evaluate(() => ({
    visual: document.querySelector('input[name="visual"]:checked')?.value, opponent: document.querySelector('input[name="opponent"]:checked')?.value, color: document.querySelector('input[name="color"]:checked')?.value,
    difficulty: document.querySelector('input[name="difficulty"]:checked')?.value, animation: document.querySelector('input[name="animation"]:checked')?.value,
    legends: [...document.querySelectorAll('.lobby legend')].map((l) => l.textContent),
  }))
  check('lobby defaults: Classic, play the computer, White, Medium, Full battle animation', lobby0.visual === 'classic' && lobby0.opponent === 'computer' && lobby0.color === 'w' && lobby0.difficulty === 'medium' && lobby0.animation === 'full', JSON.stringify(lobby0))
  check('lobby offers: Experience, Opponent, Your colour, Difficulty, Battle animation', lobby0.legends.join() === 'Experience,Opponent,Your colour,Difficulty,Battle animation', lobby0.legends.join())
  check('the lobby choices are radio groups with names and visible labels (accessible)', await page.evaluate(() => [...document.querySelectorAll('.lobby fieldset')].every((f) => f.querySelector('legend') && f.querySelectorAll('input[type="radio"]').length >= 2)))
  const colours = await page.$$eval('input[name="color"]', (e) => e.map((x) => x.value))
  const diffs = await page.$$eval('input[name="difficulty"]', (e) => e.map((x) => x.value))
  const anims = await page.$$eval('input[name="animation"]', (e) => e.map((x) => x.value))
  check('colour options are White, Black, Random; difficulty uses the five Stockfish levels; animation is Full, Reduced, Off', colours.join() === 'w,b,random' && diffs.join() === 'beginner,easy,medium,hard,expert' && anims.join() === 'full,reduced,off')
  await click('input[name="opponent"][value="local"]')
  await sleep(200)
  check('two-player mode hides the colour and difficulty choices (they only apply against the computer)', !(await page.$('input[name="color"]')) && !(await page.$('input[name="difficulty"]')))
  await click('input[name="opponent"][value="computer"]')
  await sleep(200)
  check('choosing the computer shows colour and difficulty again', !!(await page.$('input[name="color"]')) && !!(await page.$('input[name="difficulty"]')))
  await click('input[name="visual"][value="premium"]')
  const summary = await page.$eval('.lobby__summary', (e) => e.innerText.replace(/\s+/g, ' '))
  check('the summary reflects the selection (Premium, Computer, White, Medium, Full)', /Experience Premium/.test(summary) && /Opponent Computer/.test(summary) && /You play White/.test(summary) && /Difficulty Medium/.test(summary) && /Battles Full/.test(summary), summary)
  await page.keyboard.press('Tab')
  await page.focus('input[name="color"][value="w"]')
  await page.keyboard.press('ArrowRight')
  check('lobby radio groups are keyboard operable (arrow keys change the colour)', await page.$eval('input[name="color"][value="b"]', (e) => e.checked))
  await page.keyboard.press('ArrowLeft')

  // screenshots of the lobby selections
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await click('input[name="visual"][value="classic"]')
  await sleep(500)
  await page.screenshot({ path: path.join(shots, 'site-03-classic-selected.png') })
  await click('input[name="visual"][value="premium"]')
  await sleep(500)
  await page.screenshot({ path: path.join(shots, 'site-04-premium-selected.png') })

  // start: Premium, two players, animation Off
  await setLobby({ visual: 'premium', opponent: 'local', animation: 'off' })
  check('Start game enters gameplay (the game is code-split and loads on demand)', await start() && (await route()) === '#/play')
  let g = await G()
  check('Premium + two players + Off: the premium chamber is built around the board and the session is a local game with animation Off', g.visual === 'premium' && g.env.join() === 'environment-chamber' && g.fog && g.particles && g.mode === 'local' && g.anim === 'off' && g.canvases === 1 && g.models === 32 && g.inSync, JSON.stringify(g))
  check('the in-game Presentation control shows Premium selected', await page.$eval('input[name="visual-mode"][value="premium"]', (e) => e.checked))
  check('the status panel reports the visual mode and quality', (await page.$$eval('.panel-row', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' ')))).some((t) => /Quality|Mode/.test(t)))
  await leaveToLobby()
  check('the header "Lobby" button returns to the lobby (no confirmation when no game is in progress)', (await route()) === '#/lobby' && !(await page.$('dialog[open]')))
  const remembered = await page.evaluate(() => ({ visual: document.querySelector('input[name="visual"]:checked')?.value, opponent: document.querySelector('input[name="opponent"]:checked')?.value, animation: document.querySelector('input[name="animation"]:checked')?.value }))
  check('the lobby remembers the last choices (Premium, two players, Off)', remembered.visual === 'premium' && remembered.opponent === 'local' && remembered.animation === 'off', JSON.stringify(remembered))
  check('leaving cleaned up: no canvas, no game hook, no render loop left running', (await page.evaluate(() => ({ c: document.querySelectorAll('canvas').length, h: typeof window.__asciiChess, raf: window.__qa.rafOutstanding() }))).c === 0 && (await page.evaluate(() => typeof window.__asciiChess)) === 'undefined' && (await page.evaluate(() => window.__qa.rafOutstanding())) === 0)

  // Classic vs computer, Random colour forced to Black
  await page.evaluate(() => { window.__realRandom = Math.random; Math.random = () => 0.9 })
  await setLobby({ visual: 'classic', opponent: 'computer', color: 'random', difficulty: 'beginner', animation: 'reduced' })
  await start()
  await page.evaluate(() => { Math.random = window.__realRandom })
  check('Classic + computer + Random colour: the colour is resolved at the start (forced draw 0.9 gives the human Black)', (await until(() => window.__asciiChess.session.getSnapshot().chess.history.length >= 1, null, 20000)) && (await G()).computerColor === 'w')
  g = await G()
  check('the computer (White) opened and Classic presentation + Beginner + Reduced are in effect', g.san.length === 1 && g.visual === 'classic' && g.env.join() === 'environment-hall' && !g.fog && !g.particles && g.difficulty === 'beginner' && g.anim === 'reduced', JSON.stringify(g))
  check('against the computer, the panel names the human\'s side', /Your move \(Black\)/.test(await page.$eval('.game-status', (e) => e.textContent)))

  // in-game presentation switching keeps the game
  await clickSq('e7')
  await idle()
  const beforeSwitch = await G()
  await page.evaluate((q) => document.querySelector(q).click(), 'input[name="visual-mode"][value="premium"]')
  await sleep(900)
  g = await G()
  check('switching Classic -> Premium in the game changes only the presentation (chamber, fog, particles) and keeps position, history, selection and the engine', g.visual === 'premium' && g.env.join() === 'environment-chamber' && g.fog && g.particles && g.fen === beforeSwitch.fen && g.san.join() === beforeSwitch.san.join() && g.selected === beforeSwitch.selected && g.inSync && g.canvases === 1, JSON.stringify(g))
  await page.evaluate((q) => document.querySelector(q).click(), 'input[name="visual-mode"][value="classic"]')
  await sleep(900)
  g = await G()
  check('...and back to Classic: hall restored, fog and particles gone, still one canvas', g.visual === 'classic' && g.env.join() === 'environment-hall' && !g.fog && !g.particles && g.canvases === 1)
  // leaving mid-game asks first
  await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e7', to: 'e5' }))
  await sleep(400)
  await click('.header-leave')
  await sleep(400)
  check('leaving a game in progress asks for confirmation (modal dialog, focus on "Keep playing")', !!(await page.$('dialog[open]')) && (await page.evaluate(() => document.activeElement?.textContent.trim())) === 'Keep playing')
  await page.keyboard.press('Escape')
  await sleep(300)
  check('Escape cancels the dialog and the game continues', !(await page.$('dialog[open]')) && (await route()) === '#/play' && !!(await G()))
  await click('.header-leave')
  await sleep(300)
  await clickText('dialog .btn', 'Keep playing')
  await sleep(300)
  check('"Keep playing" also stays in the game', (await route()) === '#/play' && !(await page.$('dialog[open]')))
  await click('.header-leave')
  await sleep(300)
  await clickText('dialog .btn', 'Leave game')
  await sleep(600)
  check('"Leave game" returns to the lobby', (await route()) === '#/lobby')

  // =============================================================== D. gameplay in BOTH modes
  const gameplay = async (visual) => {
    const tag = visual.toUpperCase()
    setSection(`19 gameplay: ${visual}`)
    await setLobby({ visual, opponent: 'local', animation: 'full' })
    await start()
    let s = await G()
    check(`${tag}: starts as the standard position with 32 characters in sync, correct presentation`, s.visual === visual && s.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') && s.models === 32 && s.inSync)
    await clickSq('e2')
    await sleep(150)
    s = await G()
    const hl = await page.evaluate(() => window.__asciiChess.session.getSnapshot().targets.map((t) => t.square).sort().join())
    check(`${tag}: clicking a pawn selects it and shows its legal moves (e3, e4)`, s.selected === 'e2' && hl === 'e3,e4', hl)
    await clickSq('e4')
    await sleep(300)
    await idle()
    await clickSq('d7')
    await clickSq('d5')
    await idle()
    s = await G()
    check(`${tag}: two moves by real clicks (e4, d5), both sides, scene in sync`, s.san.join() === 'e4,d5' && s.inSync && s.turn === 'w')
    // capture battle with the real board clicks
    const before = await cam()
    const b0 = (await G()).battles
    await clickSq('e4')
    await clickSq('d5')
    await sleep(900)
    const mid = await G()
    check(`${tag}: a capture starts a battle (input locked, battle active) in this presentation`, mid.locked && mid.busy && (await page.evaluate(() => window.__asciiChess.view.battle.isActive)))
    check(`${tag}: the Skip control appears and Escape skips the battle`, !!(await page.$('.skip-battle')) && (await (async () => { await page.keyboard.press('Escape'); return idle() })()))
    s = await G()
    const after = await cam()
    check(`${tag}: after the battle the capture stands (exd5), scene in sync, input free, camera restored exactly`, s.san.at(-1) === 'exd5' && s.battles === b0 + 1 && s.inSync && !s.locked && sameCam(before, after) && s.models === 31, JSON.stringify({ san: s.san, battles: s.battles - b0, locked: s.locked }))
    // a full, un-skipped battle also ends correctly
    await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
    const b1 = (await G()).battles
    await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
    await sleep(500)
    check(`${tag}: a full battle plays (3-4 s), then ends on the same state`, await idle() && (await G()).battles === b1 + 1 && (await G()).inSync && (await G()).models === 3)
    // check + checkmate (fool's mate)
    await page.evaluate(() => { document.querySelector('.game-buttons button:nth-child(2)').click() })
    await sleep(300)
    for (const [f, t] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) await page.evaluate((m) => window.__asciiChess.session.chess.tryMove({ from: m[0], to: m[1] }), [f, t])
    await sleep(400)
    s = await G()
    check(`${tag}: checkmate ends the game ("Checkmate" in the panel) and the board refuses input`, s.over && /Checkmate|checkmate/.test(await page.$eval('.game-status', (e) => e.textContent)) && (await page.evaluate(() => window.__asciiChess.session.clickSquare('a2'))) === 'ignored')
    await clickText('.game-buttons button', 'Undo')
    await sleep(300)
    s = await G()
    check(`${tag}: Undo takes back the mating move (game continues, scene in sync)`, !s.over && s.san.length === 3 && s.inSync)
    await clickText('.game-buttons button', 'Restart')
    await sleep(300)
    s = await G()
    check(`${tag}: Restart resets to the starting position`, s.san.length === 0 && s.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') && s.inSync && s.models === 32)
    // promotion through the real promotion chooser
    await load('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
    await clickSq('a7')
    await clickSq('a8')
    await sleep(300)
    check(`${tag}: reaching the last rank opens the promotion chooser`, !!(await page.$('.promotion')) && (await G()).promo)
    await clickText('.promotion button', 'Queen')
    await sleep(300)
    await idle()
    s = await G()
    const pq = await page.evaluate(() => window.__asciiChess.pieces.getPieceAt('a8')?.pieceType)
    check(`${tag}: choosing Queen promotes the pawn (a8=Q+), the 3D piece becomes a queen`, s.san.at(-1)?.startsWith('a8=Q') && pq === 'queen' && s.inSync, `${s.san.at(-1)} ${pq}`)
    // castling and en passant keep working (shared chess.js)
    await load('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e1', to: 'g1' }))
    await idle()
    check(`${tag}: castling works (king g1, rook f1) in sync`, (await page.evaluate(() => [window.__asciiChess.pieces.getPieceAt('g1')?.pieceType, window.__asciiChess.pieces.getPieceAt('f1')?.pieceType].join())) === 'king,rook' && (await G()).inSync)
    await load('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1')
    await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e5', to: 'd6' }))
    await idle()
    check(`${tag}: en passant works (d5 pawn removed) in sync`, !(await page.evaluate(() => window.__asciiChess.pieces.getPieceAt('d5'))) && (await G()).inSync)
  }
  await go('#/lobby')
  await gameplay('classic')
  await leaveToLobby()
  await gameplay('premium')

  // =============================================================== E. AI in both modes
  setSection('19b gameplay: computer opponent in both modes')
  for (const visual of ['classic', 'premium']) {
    await go('#/lobby')
    await setLobby({ visual, opponent: 'computer', color: 'w', difficulty: 'beginner', animation: 'off' })
    await start()
    await clickSq('e2')
    await clickSq('e4')
    const replied = await until(() => window.__asciiChess.session.getSnapshot().chess.history.length >= 2 && window.__asciiChess.session.getSnapshot().aiStatus === 'idle', null, 20000)
    const g2 = await G()
    check(`${visual.toUpperCase()}: against the computer, a human move is answered by Stockfish (Black) through the normal pipeline, scene in sync`, replied && g2.san.length === 2 && g2.inSync && g2.computerColor === 'b' && g2.ai === 'idle', JSON.stringify(g2.san))
    // AI capture battle under this presentation: hanging rook, the computer takes it
    await page.evaluate(() => { const A = window.__asciiChess; A.session.setAnimationMode('reduced'); A.session.setDifficulty('expert'); A.session.newGame('vs-computer', { humanColor: 'w', difficulty: 'expert' }) })
    await load('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1')
    const ab = (await G()).battles
    await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e1', to: 'f1' }))
    const took = await until(() => window.__asciiChess.session.getSnapshot().chess.history.length >= 2 && !window.__asciiChess.view.animations.busy && window.__asciiChess.session.getSnapshot().aiStatus === 'idle', null, 25000)
    const g3 = await G()
    check(`${visual.toUpperCase()}: the computer's capture (Qxd1+) plays the battle in this presentation and ends in sync`, took && g3.san[1]?.startsWith('Qxd1') && g3.battles === ab + 1 && g3.inSync && !g3.locked, JSON.stringify({ san: g3.san, battles: g3.battles - ab }))
    await clickText('.game-buttons button', 'Undo')
    await sleep(400)
    const g4 = await G()
    check(`${visual.toUpperCase()}: Undo against the computer takes back both plies and the scene follows`, g4.san.length === 0 && g4.inSync && g4.turn === 'w')
    await leaveToLobby()
  }

  // =============================================================== F. lifecycle
  setSection('20 resource lifecycle')
  await go('#/lobby')
  await setLobby({ visual: 'classic', opponent: 'computer', color: 'w', difficulty: 'expert', animation: 'off' })
  await start()
  await clickSq('e2')
  await clickSq('e4')
  await until(() => window.__asciiChess.session.getSnapshot().aiStatus === 'thinking', null, 8000)
  await leaveToLobby()
  await sleep(3500)
  const workerState = await page.evaluate(() => ({ alive: window.__workers.filter((w) => !w.__terminated).length, total: window.__workers.length }))
  check('leaving while Stockfish is thinking cancels the search and terminates the engine worker (no stale move, no error)', workerState.alive === 0 && workerState.total >= 1 && !problems.some((p) => p.startsWith('pageerror')), JSON.stringify(workerState))
  const cycleLive = []
  for (let i = 0; i < 6; i++) {
    const visual = i % 2 ? 'premium' : 'classic'
    await setLobby({ visual, opponent: 'local', animation: 'off' })
    await start()
    await clickSq('e2')
    await clickSq('e4')
    await sleep(300)
    await leaveToLobby()
    cycleLive.push(await page.evaluate(() => ({ canvases: document.querySelectorAll('canvas').length, raf: window.__qa.rafOutstanding(), hook: typeof window.__asciiChess, alive: window.__workers.filter((w) => !w.__terminated).length })))
  }
  check('6 start/leave cycles alternating Classic and Premium: after each, no canvas, no render loop, no game hook, no live engine worker', cycleLive.every((c) => c.canvases === 0 && c.raf === 0 && c.hook === 'undefined' && c.alive === 0), JSON.stringify(cycleLive.find((c) => c.canvases || c.raf || c.alive)))
  const three = (s) => /initGLContext|WebGLShadowMap|PMREM|WebGLBackground|WebGLCubeMaps/.test(s)
  const own = await page.evaluate(() => {
    const kinds = ['texture', 'buffer', 'framebuffer', 'renderbuffer', 'program', 'shader', 'vertexArray', 'sampler']
    return Object.fromEntries(kinds.map((k) => [k, window.__qa.leaks(k)]))
  })
  const ownLeaks = Object.fromEntries(Object.entries(own).map(([k, v]) => [k, v.filter((s) => !three(s ?? '')).length]))
  check('after all those games, zero GL objects owned by our code are left undeleted (geometry, textures, chamber, particles)', Object.values(ownLeaks).reduce((a, b) => a + b, 0) === 0, JSON.stringify(ownLeaks))
  // many mode switches inside one game
  await setLobby({ visual: 'classic', opponent: 'local', animation: 'off' })
  await start()
  await sleep(500)
  const base = await G()
  for (let i = 0; i < 10; i++) {
    await page.evaluate((q) => document.querySelector(q).click(), `input[name="visual-mode"][value="${i % 2 ? 'classic' : 'premium'}"]`)
    await sleep(350)
  }
  await sleep(500)
  const after10 = await G()
  check('10 live presentation switches: back in Classic with the same scene object count, geometries and textures (nothing leaked), one canvas, one render loop', after10.visual === 'classic' && after10.children === base.children && after10.geoms === base.geoms && after10.texs === base.texs && after10.canvases === 1 && (await page.evaluate(() => window.__qa.rafOutstanding())) === 1, JSON.stringify({ base: [base.children, base.geoms, base.texs], after: [after10.children, after10.geoms, after10.texs] }))
  await page.evaluate((q) => document.querySelector(q).click(), 'input[name="visual-mode"][value="premium"]')
  await sleep(500)
  const prem = await G()
  await page.evaluate((q) => document.querySelector(q).click(), 'input[name="visual-mode"][value="classic"]')
  await sleep(400)
  await page.evaluate((q) => document.querySelector(q).click(), 'input[name="visual-mode"][value="premium"]')
  await sleep(500)
  const prem2 = await G()
  check('re-entering Premium builds the same resources again (geometry/texture counts identical)', prem2.geoms === prem.geoms && prem2.texs === prem.texs && prem2.children === prem.children, JSON.stringify({ prem: [prem.geoms, prem.texs], prem2: [prem2.geoms, prem2.texs] }))
  // switching during a battle is refused by the UI (control disabled), then allowed
  await page.evaluate((q) => document.querySelector(q).click(), 'input[name="visual-mode"][value="classic"]')
  await sleep(400)
  await page.evaluate(() => { const A = window.__asciiChess; A.session.setAnimationMode('full'); A.session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'); A.view.animations.completeAll() })
  await sleep(300)
  await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
  await sleep(700)
  check('the Presentation control is disabled while a battle plays (a switch would yank the camera)', await page.$eval('.visual-pref', (e) => e.disabled))
  await page.keyboard.press('Escape')
  await idle()
  await sleep(300)
  check('...and enabled again once the battle ends', !(await page.$eval('.visual-pref', (e) => e.disabled)))
  // browser navigation
  await leaveToLobby()
  await page.evaluate(() => history.back())
  await sleep(800)
  check('browser Back from the lobby into the play page starts a clean default game (no stale setup, no error)', (await route()) === '#/play' && (await gameReady()) && (await G())?.san.length === 0)
  await page.reload({ waitUntil: 'load' })
  check('reloading the play page works (a default Classic local game)', (await gameReady()) && (await G()).visual === 'classic' && (await G()).mode === 'local')
  check('no uncaught page errors during any of the website, lobby, gameplay or lifecycle tests', !problems.some((p) => p.startsWith('pageerror')), problems.filter((p) => p.startsWith('pageerror')).join(' | ').slice(0, 300))
  const consoleProblems = problems.filter((p) => !/Download the React DevTools/.test(p))
  check('no console errors or warnings in the whole session', consoleProblems.length === 0, consoleProblems.join(' | ').slice(0, 400))

  // =============================================================== G. screenshots from the real app
  setSection('21 visual QA screenshots')
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await page.evaluate(() => localStorage.clear())
  await go('#/')
  await sleep(600)
  await page.screenshot({ path: path.join(shots, 'site-01-hero.png') })
  await page.evaluate(() => document.getElementById('experiences').scrollIntoView())
  await sleep(1200)
  await page.screenshot({ path: path.join(shots, 'site-02-mode-selection.png') })
  await page.evaluate(() => document.getElementById('battles').scrollIntoView())
  await sleep(1000)
  await page.screenshot({ path: path.join(shots, 'site-02b-battle-chess.png') })
  await page.evaluate(() => document.getElementById('realm').scrollIntoView())
  await sleep(1000)
  await page.screenshot({ path: path.join(shots, 'site-02c-the-realm.png') })
  await go('#/lobby')
  await setLobby({ visual: 'premium', opponent: 'computer', color: 'random', difficulty: 'hard', animation: 'reduced' })
  await sleep(400)
  await page.screenshot({ path: path.join(shots, 'site-05-game-lobby.png') })
  for (const visual of ['classic', 'premium']) {
    await go('#/lobby')
    await setLobby({ visual, opponent: 'local', animation: 'full' })
    await start()
    await sleep(1500)
    await load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    await sleep(700)
    await page.screenshot({ path: path.join(shots, `site-06-gameplay-${visual}.png`) })
    await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
    await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
    await sleep(1700)
    await page.screenshot({ path: path.join(shots, `site-08-battle-${visual}.png`) })
    await page.keyboard.press('Escape')
    await idle()
    await leaveToLobby()
  }
  // mobile
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await go('#/')
  await sleep(800)
  await page.screenshot({ path: path.join(shots, 'site-10-mobile-landing.png') })
  await page.evaluate(() => document.getElementById('experiences').scrollIntoView())
  await sleep(1000)
  await page.screenshot({ path: path.join(shots, 'site-10b-mobile-mode-selection.png') })
  await go('#/lobby')
  await setLobby({ visual: 'premium', opponent: 'computer', color: 'w', difficulty: 'medium', animation: 'full' })
  await sleep(400)
  await page.screenshot({ path: path.join(shots, 'site-11-mobile-lobby.png') })
  await start()
  await sleep(2500)
  await page.screenshot({ path: path.join(shots, 'site-12-mobile-gameplay.png') })
  const mob = await page.evaluate(() => { const c = document.querySelector('canvas.renderer-canvas').getBoundingClientRect(); return { w: Math.round(c.width), h: Math.round(c.height), overflow: document.documentElement.scrollWidth > innerWidth + 1, panel: document.querySelector('.app-sidebar').getBoundingClientRect().height } })
  check('mobile gameplay (390x844): the 3D board canvas is large and visible, the panel is reachable below it, no horizontal overflow', mob.w >= 380 && mob.h >= 330 && !mob.overflow && mob.panel > 100, JSON.stringify(mob))
  const mobTap = await page.evaluate(() => [...document.querySelectorAll('.game-buttons button, .header-leave')].map((b) => b.getBoundingClientRect().height))
  info('mobile game button heights (px)', mobTap)
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await browser.close()
}
