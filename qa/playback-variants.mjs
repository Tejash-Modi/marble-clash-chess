// Filmstrips of battle VARIANTS (Task 011): node qa/playback-variants.mjs [--attacks] [--defeats] [--only=<id>] [--every=4] [--mode=full|reduced]
//   --attacks   every attack variant of every attacker (vs a pawn defender, standard defeat)
//   --defeats   every defeat variant of every defender type (attacked by a queen, standard attack)
// Output: qa/screenshots/variant-attack-<type>-<id>-<mode>.png / variant-defeat-<type>-<id>-<mode>.png
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import { recordPlayback } from './playback-lib.mjs'
import { SETUPS } from './playback.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const arg = (name, dflt) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? dflt
const doAttacks = process.argv.includes('--attacks')
const doDefeats = process.argv.includes('--defeats')
const only = arg('only')
const every = Number(arg('every', '4'))
const mode = arg('mode', 'full')
const server = await createServer({ server: { port: 5208, strictPort: true }, logLevel: 'error' })
await server.listen()
const V = await server.ssrLoadModule('/src/renderer/animation/BattleVariants.ts')
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 } })
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5208/#/play')
await new Promise((r) => setTimeout(r, 2500))
const frameRoot = path.join(here, 'frames-tmp')
const DEFENDER_FEN = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q' }

const strip = async (title, rec, file, cols) => {
  const sp = await browser.newPage()
  await sp.setViewport({ width: 1900, height: 1000 })
  await sp.goto('http://localhost:5208/qa/playback-strip.html')
  await sp.evaluate((t, f, c) => window.renderStrip(t, f, c), title, rec.frames.map((f) => ({ ...f, file: '/' + path.relative(path.resolve(here, '..'), f.file).split(path.sep).join('/') })), cols)
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))
  await sp.screenshot({ path: file, fullPage: true })
  await sp.close()
}
const run = async (name, setup, force, title) => {
  const dir = path.join(frameRoot, name)
  fs.mkdirSync(dir, { recursive: true })
  const rec = await recordPlayback(page, { ...setup, mode, shotEvery: every, frameDir: dir, force })
  await strip(`${title} - ${rec.duration.toFixed(2)}s, a frame every ${every} steps of 1/30 s`, rec, path.join(here, 'screenshots', `variant-${name}-${mode}.png`), 6)
  console.log(name.padEnd(40), rec.duration.toFixed(2) + 's', `${rec.frames.length} frames`)
}
if (doAttacks) {
  for (const [type, list] of Object.entries(V.ATTACK_VARIANTS)) {
    for (const v of list) {
      if (only && only !== v.id && only !== type) continue
      await run(`attack-${type}-${v.id}`, SETUPS[type], { attack: v.id, defeat: 'standard' }, `ATTACK ${type} / ${v.id} (${v.tone})`)
    }
  }
}
if (doDefeats) {
  for (const [type, list] of Object.entries(V.DEFEAT_VARIANTS)) {
    if (type === 'king') continue // a King can never be captured in chess: its defeat styles exist but are unreachable
    for (const v of list) {
      if (only && only !== v.id && only !== type) continue
      const setup = { fen: `4k3/8/8/3${DEFENDER_FEN[type]}4/8/8/8/3QK3 w - - 0 1`, move: ['d1', 'd5'] }
      await run(`defeat-${type}-${v.id}`, setup, { attack: 'standard', defeat: v.id }, `DEFEAT ${type} / ${v.id} (${v.tone}), attacked by a queen`)
    }
  }
}
fs.rmSync(frameRoot, { recursive: true, force: true })
await browser.close()
await server.close()
