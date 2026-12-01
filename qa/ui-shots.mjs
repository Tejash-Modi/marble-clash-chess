// Screenshots of the battle UI (Task 008): Skip button, animation preference, small screen.
//   node qa/ui-shots.mjs
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const server = await createServer({ server: { port: 5182, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
await page.goto('http://localhost:5182/#/play')
await new Promise((r) => setTimeout(r, 2500))
const capture = () => page.evaluate(() => { const A = window.__asciiChess; A.session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'); A.view.animations.completeAll() })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

await capture()
await wait(300)
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
await page.waitForSelector('.skip-battle')
await wait(1500)
await page.screenshot({ path: path.join(here, 'screenshots', 'ui-battle-skip-desktop.png') })
await page.evaluate(() => window.__asciiChess.session.skipAnimation())

await page.setViewport({ width: 700, height: 900 })
await wait(500)
await capture()
await wait(300)
await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
await page.waitForSelector('.skip-battle')
await wait(1500)
await page.screenshot({ path: path.join(here, 'screenshots', 'ui-battle-skip-small.png') })
await browser.close()
await server.close()
