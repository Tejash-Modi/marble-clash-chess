// Premium royal board screenshots from the running app: node qa/premium-board-shots.mjs [outDir] [--only=name]
// Files: <outDir>/premium-board-*.png
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(process.cwd(), 'qa', 'screenshots')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7)
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5231, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 } })
const page = await browser.newPage()
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5231/#/play')
await new Promise((r) => setTimeout(r, 3500))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const t0 = Date.now()
await page.evaluate(() => window.__asciiChess.modes.set('premium'))
console.log('premium switch ms', Date.now() - t0)
await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, START)
const cam = (pos, look, fov) => page.evaluate((pos, look, fov) => { const c = window.__asciiChess.camera; c.fov = fov; c.position.set(...pos); c.lookAt(...look); c.updateProjectionMatrix(); c.updateMatrixWorld() }, pos, look, fov)
const reset = () => page.evaluate(() => window.__asciiChess.cameraManager.applyGameplayPose())
const hidePieces = (hide) => page.evaluate((h) => { window.__asciiChess.pieces.visible = !h }, hide)
const shot = async (name, ui = false) => {
  if (only && !name.includes(only)) return
  await wait(700)
  const target = ui ? page : await page.$('.viewport')
  await target.screenshot({ path: path.join(out, `premium-board-${name}.png`) })
  console.log(name)
}

await shot('01-default-gameplay-view')
await hidePieces(true)
await cam([0, 15, 12], [0, -0.2, 0.4], 24); await shot('02-full-board-closeup')
await cam([0, 1.6, 10.5], [0, -0.55, 4.8], 30); await shot('03-front-fascia-closeup')
await cam([0, -0.2, 7.8], [0, -0.55, 4.8], 14); await shot('04-crown-medallion-closeup')
await cam([-1.6, 1.1, 8.6], [-4.7, 0.2, 5.4], 18); await shot('05-lion-guardian-closeup')
await cam([-0.5, 2.6, 4.8], [-0.5, 0, 2.5], 12); await shot('06-marble-square-closeup')
await cam([2.4, 1.8, 7.6], [3.2, -0.2, 4.6], 14); await shot('07-gold-filigree-closeup')
await cam([-5.5, 2.2, 9.5], [-4.2, 0.2, 4.8], 20); await shot('08-front-left-corner')
await cam([0, 9, 16], [0, -0.3, 0], 22); await shot('09-overview-no-pieces')
await hidePieces(false)
await reset()
await shot('10-board-with-pieces-full-ui', true)
await page.evaluate(() => { const A = window.__asciiChess; A.session.setAnimationMode('full'); A.view.battle.variantMode = 'standard'; A.session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'); A.view.animations.completeAll() })
await wait(400)
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
await wait(1800)
await shot('11-battle')
await page.evaluate(() => window.__asciiChess.session.skipAnimation())
await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, START)
await wait(300)
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true })
await wait(1200)
await page.evaluate(() => window.__asciiChess.modes.set('premium'))
await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, START)
await wait(500)
await shot('12-mobile-view', true)
await browser.close()
await server.close()
