// Measures how much each board highlight changes the ASCII output at the default
// 14px size: node qa/highlight-metrics.mjs [label] [shotPrefix]
// Ambient animation is paused so the only difference between the two frames is
// the highlight itself. Reports changed pixels and how many are green/red/gold.
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const [label = 'run', shotPrefix] = process.argv.slice(2)
const here = path.dirname(fileURLToPath(import.meta.url))
const server = await createServer({ server: { port: 5195, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--ignore-gpu-blocklist'],
  defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5195/#/play')
await new Promise((r) => setTimeout(r, 2500))
await page.click('input[type=checkbox]') // pause the ambient animation
await new Promise((r) => setTimeout(r, 400))

const results = await page.evaluate(async () => {
  const A = window.__asciiChess
  const frames = (n) => new Promise((res) => { let k = 0; const t = () => (++k >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t) })
  const grab = async () => {
    await frames(3)
    return new Promise((r) => requestAnimationFrame(() => {
      const c = document.querySelector('canvas.renderer-canvas')
      const t = document.createElement('canvas'); t.width = c.width; t.height = c.height
      const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0)
      r(x.getImageData(0, 0, t.width, t.height).data)
    }))
  }
  const diff = (a, b) => {
    let changed = 0, green = 0, red = 0, gold = 0, white = 0
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) <= 48) continue
      changed++
      const r = b[i], g = b[i + 1], bl = b[i + 2]
      if (g > 150 && g > r * 1.25 && g > bl * 1.25) green++
      else if (r > 150 && r > g * 1.8 && r > bl * 1.8) red++
      else if (r > 180 && g > 140 && bl < 120 && r - bl > 100) gold++
      else if (r > 200 && g > 200 && bl > 200) white++
    }
    return { changed, green, red, gold, white }
  }
  const out = {}
  const s = A.session
  const reset = async () => { s.restart(); A.view.animations.completeAll(); s.clearSelection(); await frames(2) }

  await reset()
  let base = await grab()
  s.clickSquare('e2')
  out.select_e2 = diff(base, await grab())

  await reset()
  for (const m of [['e2', 'e4'], ['d7', 'd5']]) { s.chess.tryMove({ from: m[0], to: m[1] }); A.view.animations.completeAll() }
  s.clearSelection()
  base = await grab()
  s.clickSquare('e4')
  out.capture_and_move = diff(base, await grab())

  await reset()
  for (const m of [['e2', 'e4'], ['f7', 'f6']]) { s.chess.tryMove({ from: m[0], to: m[1] }); A.view.animations.completeAll() }
  base = await grab()
  s.chess.tryMove({ from: 'd1', to: 'h5' }); A.view.animations.completeAll()
  s.clearSelection()
  const withCheck = await grab()
  // baseline for check = same position, check highlight excluded by comparing against a frame with highlights hidden
  A.view.highlights.group.visible = false
  const noHl = await grab()
  A.view.highlights.group.visible = true
  out.check_only = diff(noHl, withCheck)
  void base
  return out
})
console.log(JSON.stringify({ label, ...results }, null, 1))
if (shotPrefix) {
  // Screenshots at the same moments.
  const shot = async (name) => { await new Promise((r) => setTimeout(r, 500)); await (await page.$('.viewport')).screenshot({ path: path.join(here, 'screenshots', `${shotPrefix}-${name}.png`) }) }
  await page.evaluate(() => { const s = window.__asciiChess.session; s.restart(); window.__asciiChess.view.animations.completeAll(); s.clickSquare('e2') })
  await shot('select-e2')
  await page.evaluate(() => { const A = window.__asciiChess; A.session.restart(); for (const m of [['e2', 'e4'], ['d7', 'd5']]) { A.session.chess.tryMove({ from: m[0], to: m[1] }); A.view.animations.completeAll() } A.session.clickSquare('e4') })
  await shot('capture')
  await page.evaluate(() => { const A = window.__asciiChess; A.session.restart(); for (const m of [['e2', 'e4'], ['f7', 'f6'], ['d1', 'h5']]) { A.session.chess.tryMove({ from: m[0], to: m[1] }); A.view.animations.completeAll() } })
  await shot('check')
}
await browser.close()
await server.close()
