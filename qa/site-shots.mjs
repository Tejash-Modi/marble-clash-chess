// Captures the website's imagery from the REAL running game (both visual modes): node qa/site-shots.mjs
// Output: public/site/*.jpg. Nothing is mocked: every image is a frame rendered by the game's own renderer.
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = path.join(process.cwd(), 'public', 'site')
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5190, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1600, height: 900 },
})
const page = await browser.newPage()
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 200)) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5190/#/play')
await new Promise((r) => setTimeout(r, 3500))
// Only the 3D canvas: hide the game chrome so each capture is the renderer's own output.
await page.addStyleTag({ content: '.app-header,.app-sidebar{display:none!important}.app-main{grid-template-columns:1fr!important}.viewport{border:0!important}' })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const MIDDLEGAME = 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 6'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const size = async (w, h) => { await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); await wait(900) }
const mode = (m) => page.evaluate((m) => window.__asciiChess.modes.set(m), m)
const load = async (fen) => { await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, fen); await wait(300) }
const cam = (pos, look, fov, offsetX = 0) => page.evaluate((pos, look, fov, offsetX) => {
  const c = window.__asciiChess.camera
  if (fov) c.fov = fov
  c.position.set(...pos); c.lookAt(...look)
  if (offsetX) c.setViewOffset(c.view?.fullWidth ?? innerWidth, innerHeight, offsetX, 0, innerWidth, innerHeight)
  else c.clearViewOffset()
  c.updateProjectionMatrix(); c.updateMatrixWorld()
}, pos, look, fov, offsetX)
const shot = async (name) => { await wait(700); await (await page.$('.viewport')).screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 80 }); console.log(name) }
const resetCam = () => page.evaluate(() => { const A = window.__asciiChess; A.cameraManager.setZoom(1); A.camera.clearViewOffset(); A.cameraManager.setViewport(innerWidth, innerHeight); A.cameraManager.applyGameplayPose() })

// hero (Premium): the board shifted right so the headline has room on the left
await size(1600, 900)
await mode('premium')
await load(MIDDLEGAME)
await resetCam()
await page.evaluate(() => { const A = window.__asciiChess; A.cameraManager.setZoom(0.82); A.camera.setViewOffset(innerWidth, innerHeight, -300, 10, innerWidth, innerHeight); A.camera.updateProjectionMatrix() })
await shot('hero')

// the two experiences (default gameplay camera, start position)
await size(1200, 750)
for (const m of ['classic', 'premium']) {
  await mode(m)
  await load(START)
  await resetCam()
  await shot(m)
}
// a battle (Premium), mid-fight
await mode('premium')
await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
await wait(300)
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
await wait(1750)
await shot('battle')
await page.evaluate(() => window.__asciiChess.session.skipAnimation())
await wait(500)

// the world: four views of the classic board
await mode('classic')
await size(1600, 900)
await load(MIDDLEGAME)
await resetCam()
await shot('world-board')
await size(1200, 900)
await load(START)
await cam([-9.5, 5.5, 9.5], [-4.6, 0, 4.6], 28)
await shot('world-gold')
await cam([0, 3.2, 8.2], [0, 0.6, 3.6], 36)
await shot('world-chars')
await cam([-2.2, 3.1, 5.4], [-2.2, 0, 3.0], 28)
await shot('world-marble')
await browser.close()
await server.close()
