// Classic-mode gameplay screenshots (Task 011): node qa/classic-shots.mjs [outDir]
// Real clicks and real animation timing in the real app; the dev hook is used only to set up positions and read click points.
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = process.argv[2] ?? path.join(process.cwd(), 'qa', 'screenshots')
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5209, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 } })
const page = await browser.newPage()
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 200)) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5209/#/play')
await new Promise((r) => setTimeout(r, 3500))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const load = async (fen) => { await page.evaluate((f) => { const A = window.__asciiChess; A.session.chess.load(f); A.view.animations.completeAll() }, fen); await wait(450) }
const click = async (sq) => { const pt = await page.evaluate((s) => window.__asciiChess.view.clickPointFor(s), sq); if (!pt) throw new Error('no click point ' + sq); await page.mouse.click(pt.x, pt.y); await wait(120) }
const shotAll = async (name) => { await wait(300); await page.screenshot({ path: path.join(out, `classic-${name}.png`) }); console.log(name) }
const shotView = async (name) => { await wait(300); await (await page.$('.viewport')).screenshot({ path: path.join(out, `classic-${name}.png`) }); console.log(name) }
const cam = (pos, look, fov) => page.evaluate((pos, look, fov) => { const c = window.__asciiChess.camera; c.fov = fov; c.position.set(...pos); c.lookAt(...look); c.updateProjectionMatrix(); c.updateMatrixWorld() }, pos, look, fov)
const resetCam = () => page.evaluate(() => { const A = window.__asciiChess; A.cameraManager.applyGameplayPose() })
const idle = () => page.waitForFunction(() => !window.__asciiChess.view.animations.busy, { timeout: 20000 })
await page.evaluate(() => { window.__asciiChess.session.setAnimationMode('full') })

await load(START)
await shotAll('01-default-board-and-initial-position')
await cam([0, 7.5, 9], [0, 0, 1.5], 26); await shotView('02-board-closeup')
await resetCam()
await cam([0, 2.3, 9.8], [0, 0.9, 3.5], 26); await shotView('03-character-lineup-white')
await cam([0, 2.6, 1.8], [0, 0.9, -3.5], 26); await shotView('03b-character-lineup-black')
await resetCam()

await click('e2'); await shotAll('04-selected-piece-and-legal-moves-pawn')
await click('e2')
await click('g1'); await shotAll('05-legal-moves-knight')
await click('g1')

await load('r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3')
await click('e5'); await shotAll('06-capture-target')
await click('e5')

await load('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')
await shotAll('07-checkmate')
await load('rnbqkbnr/ppp2ppp/3p4/4p3/4P3/3B1N2/PPPP1PPP/RNBQK2R b KQkq - 1 4')
await load('rnbqk1nr/pppp1ppp/8/2b1p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3')
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'f1', to: 'b5' })); await idle()
await shotAll('08-check')

// normal movement, mid-move frames (real timing)
await load(START)
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e2', to: 'e4' })); await wait(140); await shotView('09-pawn-move-mid')
await idle(); await shotAll('09b-last-move-highlight')
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'g8', to: 'f6' })); await wait(200); await shotView('10-knight-move-mid')
await idle()
await load('r3k2r/pppqbppp/2n1bn2/3pp3/3PP3/2N1BN2/PPPQBPPP/R3K2R w KQkq - 0 1')
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e1', to: 'c1' })); await wait(230); await shotView('11-castling-mid')
await idle(); await shotAll('11b-castling-done')
await load('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
await click('a7'); await click('a8'); await shotAll('12-promotion-chooser')
await page.evaluate(() => [...document.querySelectorAll('.promotion button')].find((b) => b.textContent.startsWith('Queen')).click()); await idle(); await shotAll('12b-promotion-queen')

// battles in auto mode: full and reduced
await page.evaluate(() => { window.__asciiChess.view.battle.variantMode = 'standard' })
await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' })); await wait(1900); await shotView('13-full-battle-impact')
await wait(1500); await shotView('13b-battle-ending')
await idle()
// a humorous battle: pawn hero-stumble attack vs a pawn that flops comically
await page.evaluate(() => { const b = window.__asciiChess.view.battle; b.variantMode = 'auto'; b.forceVariant = { attack: 'hero-stumble', defeat: 'comic-flop' } })
await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' })); await wait(1850); await shotView('13c-humorous-battle')
await page.evaluate(() => window.__asciiChess.session.skipAnimation()); await idle()
await page.evaluate(() => { const b = window.__asciiChess.view.battle; b.forceVariant = null; b.variantMode = 'standard' })
await page.evaluate(() => window.__asciiChess.session.setAnimationMode('reduced'))
await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' })); await wait(650); await shotView('14-reduced-battle-mid')
await page.evaluate(() => window.__asciiChess.session.skipAnimation()); await idle()
await page.evaluate(() => window.__asciiChess.session.setAnimationMode('full'))
await load(START)
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true }); await wait(1200)
await shotAll('15-mobile-gameplay')
await browser.close()
await server.close()
