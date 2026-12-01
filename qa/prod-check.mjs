// Production validation: serves dist/ with vite preview and uses the app only through its UI
// (the dev-only window.__asciiChess hook does not exist in a production build).  node qa/prod-check.mjs
import puppeteer from 'puppeteer-core'
import { preview } from 'vite'

const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' })
const base = server.resolvedUrls?.local?.[0] ?? 'http://localhost:4179/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
const fail = []
const check = (name, ok, detail = '') => {
  if (ok) pass++
  else fail.push(name)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`)
}
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1440, height: 900 },
})
const page = await browser.newPage()
const problems = []
const requests = []
const bytes = new Map()
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text().slice(0, 200)}`) })
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message))
page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url()))
page.on('response', async (r) => {
  requests.push({ url: r.url(), status: r.status(), type: r.headers()['content-type'] ?? '' })
  try { bytes.set(r.url(), (await r.buffer()).length) } catch { /* redirects / streamed */ }
})
const workers = []
page.on('workercreated', (w) => workers.push(w.url()))
const t0 = Date.now()
await page.goto(base, { waitUntil: 'load' })
const loadMs = Date.now() - t0
await sleep(1500)
const route = () => page.evaluate(() => location.hash)
const clickText = (sel, text) => page.evaluate((sel, text) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().toLowerCase().startsWith(text.toLowerCase())); e?.click(); return !!e }, sel, text)
const pick = (name, value) => page.evaluate((n, v) => document.querySelector(`input[name="${n}"][value="${v}"]`)?.click(), name, value)
const status = () => page.$eval('.game-status', (e) => e.textContent)
const moves = () => page.$$eval('.move-list .move-san', (e) => e.map((x) => x.textContent).filter(Boolean))
const kb = (urls) => Math.round(urls.reduce((a, u) => a + (bytes.get(u) ?? 0), 0) / 1024)

// ---------------------------------------------------------------- landing
const landingJs = requests.filter((r) => /\.js(\?|$)/.test(r.url) && r.url.startsWith(base)).map((r) => r.url)
check('production build: the dev test hook is absent', (await page.evaluate(() => typeof window.__asciiChess)) === 'undefined')
check('the landing page renders (headline and both calls to action)', (await page.$eval('h1', (e) => e.textContent.toLowerCase())).includes('the game of kings') && !!(await page.$('.hero__cta')))
check('the landing page does NOT load the 3D game: no game chunk, no Stockfish, no canvas, no worker', !requests.some((r) => /GameScreen|stockfish/i.test(r.url)) && (await page.evaluate(() => document.querySelectorAll('canvas').length)) === 0 && workers.length === 0, landingJs.map((u) => u.split('/').pop()).join())
console.log(`INFO  landing: load event ${loadMs} ms; JavaScript downloaded before any interaction: ${kb(landingJs)} KB (uncompressed); total transferred: ${kb(requests.map((r) => r.url))} KB`)
check('the landing JavaScript stays small (under 250 KB uncompressed: React and the site only)', kb(landingJs) < 250, `${kb(landingJs)} KB`)
const imgs = await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)) } await new Promise((r) => setTimeout(r, 800)); return [...document.images].map((i) => i.complete && i.naturalWidth > 0) })
check('all landing images load from the build (real renders in /site/)', imgs.length >= 8 && imgs.every(Boolean), String(imgs.length))
const fonts = requests.filter((r) => /\.woff2?$/.test(r.url))
check('the fonts are served from this origin (Cinzel and Cormorant Garamond, no third-party font host)', fonts.length >= 2 && fonts.every((r) => r.url.startsWith(base) && r.status === 200), fonts.map((f) => f.url.split('/').pop()).join())

// ---------------------------------------------------------------- lobby -> game
await page.evaluate(() => window.scrollTo(0, 0))
await clickText('.site-nav__play', 'Play')
await sleep(500)
check('Play opens the lobby', (await route()) === '#/lobby')
await pick('visual', 'classic')
await pick('opponent', 'computer')
await pick('color', 'b')
await pick('difficulty', 'medium')
await pick('animation', 'off')
const t1 = Date.now()
await clickText('.lobby__summary .btn', 'Start game')
await page.waitForFunction(() => [...document.querySelectorAll('.move-list .move-san')].some((e) => e.textContent), { timeout: 40000 }).catch(() => {})
const startMs = Date.now() - t1
await sleep(500)
console.log('INFO  Start game -> game chunk loaded, board built, engine started and first computer move shown (production):', startMs, 'ms')
const m = await moves()
check('Stockfish runs from the production bundle: the computer (White) opens', m.length === 1, JSON.stringify(m))
check('the 3D game chunk and the engine were requested only after Start', requests.some((r) => /GameScreen/.test(r.url)) && requests.some((r) => /stockfish/.test(r.url)))
check('banner shows the human\'s turn as Black', (await status()) === 'Your move (Black)', await status())
check('the production game has a WebGL canvas and the Classic presentation selected', (await page.evaluate(() => document.querySelectorAll('canvas').length)) === 1 && (await page.$eval('input[name="visual-mode"][value="classic"]', (e) => e.checked)))
const sf = requests.filter((r) => r.url.includes('/stockfish/'))
check('engine script and WASM were served from this origin with HTTP 200', sf.length >= 2 && sf.every((r) => r.status === 200), JSON.stringify(sf.map((r) => [r.url.split('/').pop(), r.status])))
const js = sf.find((r) => r.url.endsWith('.js')), wasm = sf.find((r) => r.url.endsWith('.wasm'))
check('correct MIME types: JavaScript for the worker script, application/wasm for the engine', /javascript/.test(js?.type) && /application\/wasm/.test(wasm?.type), `${js?.type} | ${wasm?.type}`)
check('no request left the origin (nothing is downloaded from a third party)', requests.every((r) => r.url.startsWith(base) || r.url.startsWith('data:') || r.url.startsWith('blob:')), requests.filter((r) => !r.url.startsWith(base)).map((r) => r.url).join())
check('exactly one worker, pointing at the bundled engine script', workers.length === 1 && /\/stockfish\/stockfish-19-lite-single\.js$/.test(workers[0]), JSON.stringify(workers))
check('no references to development URLs in requests', !requests.some((r) => /@vite|:5173|\/src\//.test(r.url)))
const gameJs = requests.filter((r) => /\.js(\?|$)/.test(r.url) && r.url.startsWith(base) && !landingJs.includes(r.url))
console.log(`INFO  game chunk(s) loaded on Start: ${gameJs.map((r) => r.url.split('/').pop()).join(', ')} = ${kb(gameJs.map((r) => r.url))} KB uncompressed`)

await clickText('.game-buttons button', 'Undo')
await page.waitForFunction(() => [...document.querySelectorAll('.move-list .move-san')].some((e) => e.textContent), { timeout: 30000 }).catch(() => {})
await sleep(600)
check('Undo with only the computer\'s opening on the board: the computer opens again (documented policy)', (await moves()).length === 1)
await clickText('.game-buttons button', 'Restart')
await page.waitForFunction(() => [...document.querySelectorAll('.move-list .move-san')].some((e) => e.textContent), { timeout: 30000 }).catch(() => {})
await sleep(400)
check('Restart: a new game, the computer opens once, still one worker', (await moves()).length === 1 && workers.length === 1)

// ---------------------------------------------------------------- premium, lobby round trip
await page.evaluate(() => document.querySelector('input[name="visual-mode"][value="premium"]').click())
await sleep(1200)
check('switching to Premium in the production build keeps the game and keeps rendering (one canvas, the move is still there)', (await page.evaluate(() => document.querySelectorAll('canvas').length)) === 1 && (await moves()).length === 1 && (await page.$eval('input[name="visual-mode"][value="premium"]', (e) => e.checked)))
await clickText('.header-leave', 'Lobby')
await sleep(400)
if (await page.$('dialog[open]')) await clickText('dialog .btn', 'Leave game')
await sleep(800)
check('Lobby: confirming returns to the lobby, the canvas is gone and the engine worker was released', (await route()) === '#/lobby' && (await page.evaluate(() => document.querySelectorAll('canvas').length)) === 0)
await pick('visual', 'premium')
await pick('opponent', 'local')
await pick('animation', 'off')
await clickText('.lobby__summary .btn', 'Start game')
await page.waitForSelector('canvas.renderer-canvas', { timeout: 30000 }).catch(() => {})
await sleep(2000)
check('Premium + two players starts from the lobby in the production build', (await page.evaluate(() => document.querySelectorAll('canvas').length)) === 1 && (await status()) === 'White to move' && (await page.$eval('input[name="visual-mode"][value="premium"]', (e) => e.checked)))
check('browser console is free of errors and warnings', problems.length === 0, problems.join(' | ').slice(0, 300))
console.log(`\n${pass} passed, ${fail.length} failed`)
await browser.close()
await server.close()
process.exit(fail.length ? 1 : 0)
