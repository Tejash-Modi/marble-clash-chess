// Dev tool: screenshots of a real capture at each animation phase.
//   node qa/battle-stills.mjs <pawn|knight|bishop|rook|queen|king|all> [outPrefix]
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const [which = 'pawn', prefix = 'battle'] = process.argv.slice(2)
const here = path.dirname(fileURLToPath(import.meta.url))
const SETUPS = {
  pawn: { fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', move: ['e4', 'd5'] },
  knight: { fen: '4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1', move: ['e3', 'd5'] },
  bishop: { fen: '4k3/8/8/3n4/8/1B6/8/4K3 w - - 0 1', move: ['b3', 'd5'] },
  rook: { fen: '4k3/8/8/3b4/8/8/8/3RK3 w - - 0 1', move: ['d1', 'd5'] },
  queen: { fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', move: ['d1', 'd5'] },
  king: { fen: '8/8/8/3q4/4K3/8/8/7k w - - 0 1', move: ['e4', 'd5'] },
}
const PHASES = [['anticipation', 120], ['strike', 60], ['impact', 110], ['defeat', 350], ['camera-out', 250]]

const server = await createServer({ server: { port: 5193, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('[console]', m.text().slice(0, 200)))
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5193/#/play')
await new Promise((r) => setTimeout(r, 2500))
const types = which === 'all' ? Object.keys(SETUPS) : [which]
for (const type of types) {
  const { fen, move } = SETUPS[type]
  await page.evaluate((fen) => { window.__asciiChess.session.chess.load(fen); window.__asciiChess.view.animations.completeAll() }, fen)
  await new Promise((r) => setTimeout(r, 400))
  const t0 = Date.now()
  await page.evaluate((m) => window.__asciiChess.session.chess.tryMove({ from: m[0], to: m[1] }), move)
  for (const [label, delay] of PHASES) {
    await page.waitForFunction((l) => window.__asciiChess.view.battle.lastLog.includes(l), { timeout: 12000, polling: 16 }, label).catch(() => {})
    await new Promise((r) => setTimeout(r, delay))
    await (await page.$('.viewport')).screenshot({ path: path.join(here, 'screenshots', `${prefix}-${type}-${label}.png`) })
  }
  await page.waitForFunction(() => !window.__asciiChess.view.animations.busy, { timeout: 12000 })
  const info = await page.evaluate(() => ({ log: window.__asciiChess.view.battle.lastLog.join(' > '), styles: window.__asciiChess.view.battle.lastStyles, fov: window.__asciiChess.camera.fov, ms: 0 }))
  console.log(type, `${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(info))
}
await browser.close()
await server.close()
