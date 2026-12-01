// Screenshots of the two visual modes in the real app: node qa/mode-shots.mjs [outDir]
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = process.argv[2] ?? path.join(process.cwd(), 'qa', 'screenshots')
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5189, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5189/#/play')
await new Promise((r) => setTimeout(r, 3500))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = async (name) => { await wait(900); await (await page.$('.viewport')).screenshot({ path: path.join(out, name + '.png') }); console.log(name) }
for (const mode of ['classic', 'premium']) {
  await page.evaluate((m) => window.__asciiChess.modes.set(m), mode)
  await page.evaluate(() => { const A = window.__asciiChess; A.session.chess.load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'); A.view.animations.completeAll() })
  await shot(`mode-${mode}-default`)
  await page.evaluate(() => { const A = window.__asciiChess; A.session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'); A.view.animations.completeAll() })
  await wait(300)
  await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
  await wait(1500)
  await shot(`mode-${mode}-battle`)
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
}
await browser.close()
await server.close()
