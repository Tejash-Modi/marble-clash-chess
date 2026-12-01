// Premium King screenshots from the running app: node qa/premium-king-shots.mjs [outDir] [--only=name]
// Files: <outDir>/premium-king-*.png
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(process.cwd(), 'qa', 'screenshots')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7)
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5251, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1000, height: 1000 } })
const page = await browser.newPage()
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5251/#/play')
await new Promise((r) => setTimeout(r, 3500))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await page.addStyleTag({ content: '.app-header,.app-sidebar{display:none!important}.app-main{grid-template-columns:1fr!important}.viewport{border:0!important}' })
await page.setViewport({ width: 1000, height: 1000 })
await wait(700)
await page.evaluate(() => window.__asciiChess.modes.set('premium'))
await page.evaluate(() => { const A = window.__asciiChess; A.session.chess.load('4k3/8/8/8/8/8/8/4K3 w - - 0 1'); A.view.animations.completeAll() })
await wait(400)
const solo = (side) => page.evaluate((side) => { const A = window.__asciiChess; for (const p of A.pieces.children) p.visible = p.pieceType === 'king' && p.side === side; return true }, side)
// az: 0 = front (the camera on the king's -Z side looking back at him), 90 = his right (+X)
const view = (name, side, az, { dist = 6.2, h = 1.2, look = 1.0, fov = 24 } = {}) => async () => {
  if (only && !name.includes(only)) return
  await solo(side)
  await page.evaluate(({ side, az, dist, h, look, fov }) => {
    const A = window.__asciiChess
    const king = A.pieces.children.find((p) => p.pieceType === 'king' && p.side === side)
    const c = A.camera
    const a = (az * Math.PI) / 180
    // a king faces -Z when white and +Z when black; azimuth is relative to his own facing
    const face = side === 'white' ? 1 : -1
    c.fov = fov
    c.position.set(king.position.x + face * Math.sin(a) * dist, h, king.position.z - face * Math.cos(a) * dist)
    c.lookAt(king.position.x, look, king.position.z)
    c.updateProjectionMatrix(); c.updateMatrixWorld()
  }, { side, az, dist, h, look, fov })
  await wait(500)
  await page.screenshot({ path: path.join(out, `premium-king-${name}.png`) })
  console.log(name)
}
const views = [
  view('01-front', 'white', 0),
  view('02-front-right', 'white', 45),
  view('03-right', 'white', 90),
  view('04-back-right', 'white', 135),
  view('05-back', 'white', 180),
  view('06-back-left', 'white', 225),
  view('07-left', 'white', 270),
  view('08-front-left', 'white', 315),
  view('09-closeup-head', 'white', 15, { dist: 1.1, h: 1.55, look: 1.55, fov: 26 }),
  view('10-closeup-hands-sword', 'white', 10, { dist: 1.2, h: 1.15, look: 1.1, fov: 26 }),
  view('11-closeup-pedestal', 'white', 20, { dist: 1.5, h: 0.5, look: 0.15, fov: 26 }),
  view('12-black-front', 'black', 0),
  view('13-black-back', 'black', 180),
  view('14-black-three-quarter', 'black', 40),
]
for (const v of views) await v()
// on the board with all pieces, from the Premium gameplay camera and close
await page.evaluate(() => { const A = window.__asciiChess; for (const p of A.pieces.children) p.visible = true; A.session.chess.load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'); A.view.animations.completeAll(); A.cameraManager.applyGameplayPose() })
await wait(600)
if (!only || 'on-board'.includes(only)) { await page.screenshot({ path: path.join(out, 'premium-king-15-on-board.png') }); console.log('on-board') }
await page.evaluate(() => { const c = window.__asciiChess.camera; c.fov = 24; c.position.set(0.5, 2.6, 8.2); c.lookAt(0.5, 0.9, 3.5); c.updateProjectionMatrix(); c.updateMatrixWorld() })
await wait(500)
if (!only || 'lineup'.includes(only)) { await page.screenshot({ path: path.join(out, 'premium-king-16-lineup-with-pieces.png') }); console.log('lineup') }
// a battle with the king attacking
await page.evaluate(() => { const A = window.__asciiChess; A.cameraManager.applyGameplayPose(); A.session.setAnimationMode('full'); A.view.battle.variantMode = 'standard'; A.session.chess.load('4k3/8/8/3p4/4K3/8/8/8 w - - 0 1'); A.view.animations.completeAll() })
await wait(400)
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
await wait(1900)
if (!only || 'battle'.includes(only)) { await page.screenshot({ path: path.join(out, 'premium-king-17-battle.png') }); console.log('battle') }
await page.evaluate(() => window.__asciiChess.session.skipAnimation())
await wait(300)
await browser.close()
await server.close()
